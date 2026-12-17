import { expectAssignable, expectError, expectNotAssignable, expectNotType } from "tsd";
import TypesenseInstantsearchAdapter, { TypesenseInstantsearchAdapterOptions } from ".";
import { NodeConfiguration } from "typesense/lib/Typesense/Configuration";
import type algoliasearchHelperV3 from "algoliasearch-helper-v3";
import type algoliasearchHelperV4 from "algoliasearch-helper-v4";

// `searchClient` must fit the `searchClient` option of InstantSearch v4 (algoliasearch-helper 3)
// and v5 (algoliasearch-helper 4) without importing either package's types.
declare const adapter: TypesenseInstantsearchAdapter;
type HelperV3Client = Parameters<algoliasearchHelperV3.AlgoliaSearchHelper["setClient"]>[0];
type HelperV4Client = Parameters<algoliasearchHelperV4.AlgoliaSearchHelper["setClient"]>[0];
expectAssignable<HelperV3Client>(adapter.searchClient);
expectAssignable<HelperV4Client>(adapter.searchClient);
expectAssignable<HelperV4Client>(adapter.clearCache());
expectNotType<any>(adapter.searchClient);
expectError<number>(adapter.searchClient);
adapter.searchClient.search([{ indexName: "products", type: "facet", facet: "brand", params: { facetQuery: "ni" } }]);
adapter.searchClient.search([{ indexName: "products", params: { query: "phone" } }]);
// The adapter reads `params` of every request and `facet` of facet requests
expectError(adapter.searchClient.search([{ indexName: "products" }]));
expectError(adapter.searchClient.search([{ indexName: "products", type: "facet", params: { facetQuery: "ni" } }]));
adapter.searchClient.addAlgoliaAgent?.("my-app", "1.0.0");
adapter.searchClient.searchForFacetValues([
  { indexName: "products", params: { facetName: "brand", facetQuery: "ni" } },
]);

expectAssignable<TypesenseInstantsearchAdapterOptions>({
  server: {
    apiKey: "foo",
    nodes: [{ host: "example.com", port: 1234, protocol: "http" }],
  },
  additionalSearchParameters: { query_by: "a,b,c" },
  interpretNegativeNumericFacetFiltersAsExclusions: true,
  collectionSpecificSearchParameters: {
    books: {
      query_by: "a, b, c",
    },
    books1: {
      query_by: "h, i, j",
    },
  },
});

expectAssignable<TypesenseInstantsearchAdapterOptions>({
  server: {
    apiKey: "foo",
    nodes: [{ host: "example.com", port: 1234, protocol: "http" }],
  },
  additionalSearchParameters: { hiddenHits: "1, 2, 3" },
  collectionSpecificSearchParameters: {
    books: {
      hiddenHits: "5160, 3780",
    },
  },
});

expectAssignable<TypesenseInstantsearchAdapterOptions>({
  server: {
    apiKey: "foo",
    nodes: [{ host: "example.com", port: 1234, protocol: "http" }],
  },
  additionalSearchParameters: { query_by: "a,b,c" },
  collectionSpecificSearchParameters: {
    books: {
      includeFields: "title",
    },
    books1: {
      excludeFields: "hello",
    },
  },
});

expectAssignable<TypesenseInstantsearchAdapterOptions>({
  server: {
    apiKey: "foo",
    nodes: [{ host: "example.com", port: 1234, protocol: "http" }],
  },
  additionalSearchParameters: { includeFields: "title" },
  collectionSpecificSearchParameters: {
    books: {
      query_by: "a,b,c",
    },
    books1: {
      query_by: "h,i,j",
    },
  },
});

expectAssignable<TypesenseInstantsearchAdapterOptions>({
  server: {
    apiKey: "foo",
    nodes: [{ host: "example.com", port: 1234, protocol: "http" }],
  },
  additionalSearchParameters: { includeFields: "title" },
  collectionSpecificSearchParameters: {
    books: {
      query_by: "a,b,c",
    },
    books1: {
      includeFields: "hello",
    },
  },
});

expectAssignable<TypesenseInstantsearchAdapterOptions>({
  server: {
    apiKey: "foo",
    nodes: [{ host: "example.com", port: 1234, protocol: "http" }],
  },
  additionalSearchParameters: { includeFields: "title", query_by: "a,b,c" },
});

expectAssignable<TypesenseInstantsearchAdapterOptions>({
  server: {
    apiKey: "foo",
    nodes: [{ host: "example.com", port: 1234, protocol: "http" }],
  },
  collectionSpecificSearchParameters: {
    books: {
      query_by: "title",
      includeFields: "title",
    },
    books1: {
      query_by: "title",
      excludeFields: "hello",
    },
  },
});

expectAssignable<TypesenseInstantsearchAdapterOptions>({
  server: {
    apiKey: "foo",
    nodes: [{ host: "example.com", port: 1234, protocol: "http" }],
  },
  additionalSearchParameters: { query_by: "a,b,c" },
});

expectAssignable<TypesenseInstantsearchAdapterOptions>({
  server: {
    apiKey: "foo",
    nodes: [{ host: "example.com", port: 1234, protocol: "http" }],
  },
  additionalSearchParameters: { query_by: "a,b,c", highlightFullFields: "abc" },
});

expectAssignable<TypesenseInstantsearchAdapterOptions>({
  server: {
    apiKey: "foo",
    nodes: [{ host: "example.com", port: 1234, protocol: "http" }],
  },
  additionalSearchParameters: { query_by: "a,b,c", sort_by: "a" },
});

const genericInfix = "off,yes,not";

new TypesenseInstantsearchAdapter({
  server: {
    apiKey: "foo",
    nodes: [{ host: "example.com", port: 1234, protocol: "http" }],
  },
  additionalSearchParameters: { query_by: "d", infix: "off,fallback, off, always" },
});

expectError(
  new TypesenseInstantsearchAdapter({
    server: {
      apiKey: "foo",
      nodes: [{ host: "example.com", port: 1234, protocol: "http" }],
    },
    additionalSearchParameters: { query_by: "d", infix: genericInfix },
  }),
);

expectError(
  new TypesenseInstantsearchAdapter({
    server: {
      apiKey: "foo",
      nodes: [{ host: "example.com", port: 1234, protocol: "http" }],
    },
    additionalSearchParameters: { query_by: "d", infix: "off,yes,not" },
  }),
);

expectNotAssignable<TypesenseInstantsearchAdapterOptions>({
  server: {
    nodes: [
      {
        port: "443",
        host: "server.harisaran.live",
        protocol: "https",
      },
    ],
  },
});

expectNotAssignable<TypesenseInstantsearchAdapterOptions>({
  server: {
    nodes: [
      {
        port: "443",
        host: "server.harisaran.live",
        protocol: "https",
      },
    ],
    apiKey: "foo",
  },
});
