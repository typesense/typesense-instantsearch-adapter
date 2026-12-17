import algoliasearchHelperV3 from "algoliasearch-helper-v3";
import algoliasearchHelperV4 from "algoliasearch-helper-v4";
import { Client as TypesenseClient } from "typesense";
import TypesenseInstantsearchAdapter from "../src/TypesenseInstantsearchAdapter";

// algoliasearch-helper 4 (InstantSearch.js 5, React InstantSearch 8, Vue InstantSearch 5) sends facet searches
// through client.search() as `{ type: "facet", facet, params }`. algoliasearch-helper 3 calls
// client.searchForFacetValues() with `params.facetName`. Both must keep working.
describe("Facet search", () => {
  beforeAll(require("./support/beforeAll.cjs"), 60 * 1000);

  const server = {
    nodes: [{ host: "localhost", port: "8108", protocol: "http" }],
    apiKey: "xyz",
    cacheSearchResultsForSeconds: 0,
  };
  const typesense = new TypesenseClient(server);

  function createAdapter(options = {}) {
    const adapter = new TypesenseInstantsearchAdapter({
      server,
      additionalSearchParameters: { query_by: "name,description" },
      ...options,
    });
    const requests = [];
    const perform = adapter.typesenseClient.multiSearch.perform.bind(adapter.typesenseClient.multiSearch);
    adapter.typesenseClient.multiSearch.perform = (body, commonParams) => {
      requests.push({ body: JSON.parse(JSON.stringify(body)), commonParams });
      return perform(body, commonParams);
    };
    return { adapter, searchClient: adapter.searchClient, requests };
  }

  async function facetCounts(field, facetQuery, extraParams = {}) {
    const result = await typesense
      .collections("products")
      .documents()
      .search({
        q: "*",
        query_by: "name,description",
        facet_by: field,
        per_page: 0,
        ...(facetQuery ? { facet_query: `${field}:${facetQuery}` } : {}),
        ...extraParams,
      });
    return result.facet_counts.find((f) => f.field_name === field).counts.map(({ value, count }) => ({ value, count }));
  }

  const valuesAndCounts = (facetHits) => facetHits.map(({ value, count }) => ({ value, count }));

  describe("with algoliasearch-helper 4", () => {
    it("returns facet hits with counts and highlighting", async () => {
      const { searchClient, requests } = createAdapter();
      const search = jest.spyOn(searchClient, "search");
      const searchForFacetValues = jest.spyOn(searchClient, "searchForFacetValues");
      const helper = algoliasearchHelperV4(searchClient, "products", {
        disjunctiveFacets: ["brand"],
        facets: ["categories"],
        highlightPreTag: "<em>",
        highlightPostTag: "</em>",
      });

      const result = await helper.searchForFacetValues("brand", "sam", 5);

      expect(search).toHaveBeenCalledWith([expect.objectContaining({ type: "facet", facet: "brand" })]);
      expect(searchForFacetValues).not.toHaveBeenCalled();
      expect(requests).toHaveLength(1);
      expect(requests[0].body.searches).toEqual([
        expect.objectContaining({
          collection: "products",
          q: "*",
          facet_by: "brand",
          facet_query: "brand:sam",
          max_facet_values: 5,
          per_page: 0,
        }),
      ]);
      expect(valuesAndCounts(result.facetHits)).toEqual(await facetCounts("brand", "sam"));
      expect(result.facetHits[0]).toEqual(
        expect.objectContaining({
          value: "Samsung",
          highlighted: "<em>Sam</em>sung",
          escapedValue: "Samsung",
          isRefined: false,
        }),
      );
    });

    it("searches several facets independently", async () => {
      const { searchClient } = createAdapter();
      const helper = algoliasearchHelperV4(searchClient, "products", {
        disjunctiveFacets: ["brand"],
        facets: ["categories"],
      });

      const [brands, categories] = await Promise.all([
        helper.searchForFacetValues("brand", "sam", 5),
        helper.searchForFacetValues("categories", "cell", 3),
      ]);

      expect(valuesAndCounts(brands.facetHits)).toEqual(await facetCounts("brand", "sam"));
      expect(valuesAndCounts(categories.facetHits)).toEqual(
        await facetCounts("categories", "cell", { max_facet_values: 3 }),
      );
    });

    it("applies the existing filters and marks refined values", async () => {
      const { searchClient, requests } = createAdapter();
      const helper = algoliasearchHelperV4(searchClient, "products", {
        disjunctiveFacets: ["brand"],
        facets: ["categories"],
        query: "case",
      });
      helper.addFacetRefinement("categories", "iPhone Accessories").addDisjunctiveFacetRefinement("brand", "Apple");

      const result = await helper.searchForFacetValues("brand", "a", 10);

      // The helper clears the refinements of the disjunctive facet being searched, but keeps the other filters
      expect(requests[0].body.searches[0]).toEqual(
        expect.objectContaining({
          q: "case",
          filter_by: "categories:=[`iPhone Accessories`]",
          facet_query: "brand:a",
        }),
      );
      expect(valuesAndCounts(result.facetHits)).toEqual(
        await facetCounts("brand", "a", {
          q: "case",
          filter_by: "categories:=[`iPhone Accessories`]",
          max_facet_values: 10,
        }),
      );
      expect(result.facetHits.find((hit) => hit.value === "Apple").isRefined).toBe(true);
      expect(result.facetHits.filter((hit) => hit.isRefined)).toHaveLength(1);
    });

    it("returns the most frequent values for an empty facet query without fetching hits", async () => {
      const { searchClient, requests } = createAdapter();
      const helper = algoliasearchHelperV4(searchClient, "products", {
        disjunctiveFacets: ["brand"],
        query: "",
        hitsPerPage: 20,
      });

      const result = await helper.searchForFacetValues("brand", "", 3);

      expect(requests[0].body.searches[0]).toEqual(expect.objectContaining({ q: "*", per_page: 0 }));
      expect(requests[0].body.searches[0].facet_query).toBeUndefined();
      expect(valuesAndCounts(result.facetHits)).toEqual(await facetCounts("brand", "", { max_facet_values: 3 }));
    });
  });

  describe("with mixed requests in one search() call", () => {
    it("keeps the order of facet and hit results", async () => {
      const { searchClient, requests } = createAdapter();
      const brandRequest = {
        indexName: "products",
        type: "facet",
        facet: "brand",
        params: { facetQuery: "sam", maxFacetHits: 5, query: "phone" },
      };
      const hitsRequest = { indexName: "products", params: { query: "phone", page: 1, hitsPerPage: 3 } };
      const categoriesRequest = {
        indexName: "products",
        type: "facet",
        facet: "categories",
        params: { facetQuery: "cell", maxFacetHits: 2, query: "phone" },
      };

      const { results } = await searchClient.search([brandRequest, hitsRequest, categoriesRequest]);

      expect(results).toHaveLength(3);
      expect(valuesAndCounts(results[0].facetHits)).toEqual(await facetCounts("brand", "sam", { q: "phone" }));
      expect(results[1].hits).toHaveLength(3);
      expect(results[1].page).toBe(1);
      expect(valuesAndCounts(results[2].facetHits)).toEqual(
        await facetCounts("categories", "cell", { q: "phone", max_facet_values: 2 }),
      );

      // One request for hits, one for facets
      expect(requests).toHaveLength(2);
      expect(requests[0].body.searches).toEqual([expect.objectContaining({ q: "phone", page: 2, per_page: 3 })]);
      expect(requests[1].body.searches.map((search) => search.facet_query)).toEqual(["brand:sam", "categories:cell"]);

      // The requests passed in are not modified
      expect(brandRequest.params).toEqual({ facetQuery: "sam", maxFacetHits: 5, query: "phone" });
    });

    it("passes hit request parameters through unchanged", async () => {
      const { adapter, searchClient } = createAdapter();
      const searches = [];
      adapter.typesenseClient.multiSearch.perform = async (body) => {
        searches.push(...body.searches);
        return {
          results: body.searches.map(() => ({
            found: 0,
            out_of: 0,
            page: 1,
            hits: [],
            search_time_ms: 0,
            request_params: { per_page: 10 },
            facet_counts: [],
          })),
        };
      };

      await searchClient.search([
        { indexName: "products", type: "facet", facet: "brand", params: { facetQuery: "sam" } },
        {
          indexName: "products",
          params: { query: "phone", page: 1, hitsPerPage: 1, typesenseVectorQuery: "embedding:([], k:20)" },
        },
      ]);

      expect(searches).toContainEqual(
        expect.objectContaining({ q: "phone", page: 2, per_page: 1, vector_query: "embedding:([], k:20)" }),
      );
    });
  });

  describe("with algoliasearch-helper 3", () => {
    it("still calls searchForFacetValues with facetName", async () => {
      const { searchClient, requests } = createAdapter();
      const search = jest.spyOn(searchClient, "search");
      const searchForFacetValues = jest.spyOn(searchClient, "searchForFacetValues");
      const helper = algoliasearchHelperV3(searchClient, "products", { disjunctiveFacets: ["brand"] });

      const result = await helper.searchForFacetValues("brand", "sam", 5);

      expect(searchForFacetValues).toHaveBeenCalledWith([
        expect.objectContaining({ params: expect.objectContaining({ facetName: "brand", facetQuery: "sam" }) }),
      ]);
      expect(search).not.toHaveBeenCalled();
      expect(requests[0].body.searches[0].facet_query).toBe("brand:sam");
      expect(valuesAndCounts(result.facetHits)).toEqual(await facetCounts("brand", "sam"));
      expect(result.facetHits[0].isRefined).toBe(false);
    });

    it("returns maxFacetHits values for the searched facet without fetching hits", async () => {
      const { searchClient, requests } = createAdapter();
      const helper = algoliasearchHelperV3(searchClient, "products", {
        disjunctiveFacets: ["brand"],
        facets: ["categories"],
        maxValuesPerFacet: 30,
        hitsPerPage: 15,
      });

      const result = await helper.searchForFacetValues("brand", "", 3);

      expect(requests[0].body.searches[0]).toEqual(
        expect.objectContaining({ facet_by: "brand", max_facet_values: 3, per_page: 0 }),
      );
      expect(valuesAndCounts(result.facetHits)).toEqual(await facetCounts("brand", "", { max_facet_values: 3 }));
    });
  });

  describe("with facet_by in additionalSearchParameters", () => {
    [
      ["algoliasearch-helper 3", algoliasearchHelperV3],
      ["algoliasearch-helper 4", algoliasearchHelperV4],
    ].forEach(([helperName, algoliasearchHelper]) => {
      it(`searches the requested facet with ${helperName}`, async () => {
        const { searchClient, requests } = createAdapter({
          additionalSearchParameters: { query_by: "name,description", facet_by: "categories" },
        });
        const helper = algoliasearchHelper(searchClient, "products", { disjunctiveFacets: ["brand"] });

        const matching = await helper.searchForFacetValues("brand", "sam", 5);
        const top = await helper.searchForFacetValues("brand", "", 5);

        expect(requests.map((request) => request.body.searches[0].facet_by)).toEqual(["brand", "brand"]);
        expect(valuesAndCounts(matching.facetHits)).toEqual(await facetCounts("brand", "sam"));
        expect(valuesAndCounts(top.facetHits)).toEqual(await facetCounts("brand", "", { max_facet_values: 5 }));
      });
    });

    it("keeps the options given for the searched facet", async () => {
      const facetBy = "categories,brand(sort_by: _alpha:asc)";
      const { searchClient, requests } = createAdapter({
        additionalSearchParameters: { query_by: "name,description", facet_by: facetBy },
      });
      const helper = algoliasearchHelperV4(searchClient, "products", { disjunctiveFacets: ["brand"] });

      const result = await helper.searchForFacetValues("brand", "", 5);

      expect(requests[0].body.searches[0].facet_by).toBe("brand(sort_by: _alpha:asc)");
      expect(valuesAndCounts(result.facetHits)).toEqual(
        await facetCounts("brand", "", { facet_by: "brand(sort_by: _alpha:asc)", max_facet_values: 5 }),
      );
      const values = result.facetHits.map((hit) => hit.value);
      expect(values).toEqual([...values].sort((a, b) => a.localeCompare(b)));
    });

    [
      ["algoliasearch-helper 3", algoliasearchHelperV3],
      ["algoliasearch-helper 4", algoliasearchHelperV4],
    ].forEach(([helperName, algoliasearchHelper]) => {
      it(`keeps the options given for the searched facet when facet_by is an array with ${helperName}`, async () => {
        const { searchClient, requests } = createAdapter({
          additionalSearchParameters: {
            query_by: "name,description",
            facet_by: ["categories", "brand(sort_by: _alpha:asc)"],
          },
        });
        const helper = algoliasearchHelper(searchClient, "products", { disjunctiveFacets: ["brand"] });

        const result = await helper.searchForFacetValues("brand", "s", 5);

        expect(requests[0].body.searches[0].facet_by).toBe("brand(sort_by: _alpha:asc)");
        expect(valuesAndCounts(result.facetHits)).toEqual(
          await facetCounts("brand", "s", { facet_by: "brand(sort_by: _alpha:asc)", max_facet_values: 5 }),
        );
      });

      it(`sends the searched facet's strategy from a facet_strategy list with ${helperName}`, async () => {
        const { searchClient, requests } = createAdapter({
          additionalSearchParameters: {
            query_by: "name,description",
            facet_by: "categories,brand",
            facet_strategy: "exhaustive,top_values",
          },
        });
        const helper = algoliasearchHelper(searchClient, "products", { disjunctiveFacets: ["brand"] });

        const result = await helper.searchForFacetValues("brand", "sam", 5);

        expect(requests[0].body.searches[0]).toEqual(
          expect.objectContaining({ facet_by: "brand", facet_strategy: "top_values" }),
        );
        expect(valuesAndCounts(result.facetHits)).toEqual(
          await facetCounts("brand", "sam", { facet_strategy: "top_values" }),
        );
      });

      it(`leaves out a configured facet_query with ${helperName}`, async () => {
        const { searchClient, requests } = createAdapter({
          additionalSearchParameters: {
            query_by: "name,description",
            facet_by: "categories,brand",
            facet_query: "categories:cell",
          },
        });
        const helper = algoliasearchHelper(searchClient, "products", { disjunctiveFacets: ["brand"] });

        const top = await helper.searchForFacetValues("brand", "", 5);
        const matching = await helper.searchForFacetValues("brand", "sam", 5);

        expect(requests.map((request) => request.body.searches[0].facet_query)).toEqual([undefined, "brand:sam"]);
        expect(valuesAndCounts(top.facetHits)).toEqual(await facetCounts("brand", "", { max_facet_values: 5 }));
        expect(valuesAndCounts(matching.facetHits)).toEqual(await facetCounts("brand", "sam"));
      });
    });

    it("sends the configured facet_by and facet_query for hit searches, even with facetName in the params", async () => {
      const additionalSearchParameters = {
        query_by: "name,description",
        facet_by: "categories,brand(sort_by: _alpha:asc)",
        facet_query: "categories:cell",
      };
      const { searchClient, requests } = createAdapter({ additionalSearchParameters });

      await searchClient.search([
        { indexName: "products", params: { query: "phone", facetName: "brand", facets: ["brand", "categories"] } },
      ]);

      expect(requests[0].body.searches[0]).toEqual(
        expect.objectContaining({ facet_by: additionalSearchParameters.facet_by, facet_query: "categories:cell" }),
      );
    });

    it("still sends the configured facet_by for hit searches", async () => {
      const { searchClient, requests } = createAdapter({
        additionalSearchParameters: { query_by: "name,description", facet_by: "categories" },
      });

      await searchClient.search([{ indexName: "products", params: { query: "phone", facets: ["brand"] } }]);

      expect(requests[0].body.searches[0].facet_by).toBe("categories");
    });
  });

  describe("with union search enabled", () => {
    it("sends facet searches as a regular multi search", async () => {
      const { adapter, searchClient, requests } = createAdapter({ union: true });
      const helper = algoliasearchHelperV4(searchClient, "products", { disjunctiveFacets: ["brand"] });

      const result = await helper.searchForFacetValues("brand", "sam", 5);

      expect(requests[0].body.union).toBeUndefined();
      expect(valuesAndCounts(result.facetHits)).toEqual(await facetCounts("brand", "sam"));
      expect(adapter.configuration.union).toBe(true);
    });

    it("keeps union for hits when facets are requested alongside them", async () => {
      const { searchClient, requests } = createAdapter({ union: true });

      const { results } = await searchClient.search([
        { indexName: "products", type: "facet", facet: "brand", params: { facetQuery: "sam", query: "phone" } },
        { indexName: "products", params: { query: "phone", hitsPerPage: 2 } },
      ]);

      expect(valuesAndCounts(results[0].facetHits)).toEqual(await facetCounts("brand", "sam", { q: "phone" }));
      expect(results[1].hits).toHaveLength(2);
      expect(requests.map((request) => request.body.union)).toEqual([true, undefined]);
    });

    it("supports the legacy searchForFacetValues method", async () => {
      const { searchClient, requests } = createAdapter({ union: true });

      const [result] = await searchClient.searchForFacetValues([
        { indexName: "products", params: { facetName: "brand", facetQuery: "sam", facets: ["brand"] } },
      ]);

      expect(requests[0].body.union).toBeUndefined();
      expect(valuesAndCounts(result.facetHits)).toEqual(await facetCounts("brand", "sam"));
    });
  });

  describe("with conversational search enabled", () => {
    // A conversational search needs an LLM model, so this checks the requests the adapter sends
    function createConversationalAdapter() {
      const { adapter, searchClient } = createAdapter({
        additionalSearchParameters: { query_by: "name", conversation: true, conversation_model_id: "conv-model" },
        collectionSpecificSearchParameters: { products: { query_by: "name", conversationId: "conv-1" } },
      });
      const calls = [];
      adapter.typesenseClient.multiSearch.perform = async (body, commonParams) => {
        calls.push({ searches: body.searches, commonParams });
        return {
          results: body.searches.map(() => ({
            found: 1,
            out_of: 1,
            page: 1,
            hits: [],
            search_time_ms: 0,
            request_params: { per_page: 0 },
            facet_counts: [{ field_name: "brand", counts: [{ value: "Samsung", highlighted: "Samsung", count: 1 }] }],
          })),
        };
      };
      return { searchClient, calls };
    }

    it("sends facet searches without conversation parameters", async () => {
      const { searchClient, calls } = createConversationalAdapter();

      await searchClient.search([
        { indexName: "products", params: { query: "phones" } },
        { indexName: "products", type: "facet", facet: "brand", params: { facetQuery: "sa", query: "shirts" } },
        { indexName: "products", type: "facet", facet: "brand", params: { facetQuery: "sa", query: "hats" } },
      ]);

      expect(calls).toHaveLength(2);
      expect(calls[0].commonParams).toEqual(
        expect.objectContaining({ q: "phones", conversation: true, conversation_model_id: "conv-model" }),
      );
      expect(calls[1].commonParams).toEqual({});
      expect(calls[1].searches.map((search) => search.q)).toEqual(["shirts", "hats"]);
      calls[1].searches.forEach((search) => {
        expect(Object.keys(search).filter((key) => key.startsWith("conversation"))).toEqual([]);
      });
    });

    it("sends legacy searchForFacetValues requests without conversation parameters", async () => {
      const { searchClient, calls } = createConversationalAdapter();

      await searchClient.searchForFacetValues([
        { indexName: "products", params: { facetName: "brand", facetQuery: "sa", facets: ["brand"], query: "shirts" } },
      ]);

      expect(calls[0].commonParams).toEqual({});
      expect(calls[0].searches[0]).toEqual(expect.objectContaining({ q: "shirts", facet_query: "brand:sa" }));
      expect(Object.keys(calls[0].searches[0]).filter((key) => key.startsWith("conversation"))).toEqual([]);
    });
  });
});
