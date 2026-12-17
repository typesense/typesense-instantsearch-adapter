"use strict";

import { Configuration } from "./Configuration.js";
import { SearchClient as TypesenseSearchClient } from "typesense";
import { SearchRequestAdapter } from "./SearchRequestAdapter.js";
import { SearchResponseAdapter } from "./SearchResponseAdapter.js";
import { FacetSearchResponseAdapter } from "./FacetSearchResponseAdapter.js";

export default class TypesenseInstantsearchAdapter {
  constructor(options) {
    this.updateConfiguration(options);
    this.searchClient = {
      clearCache: () => this.clearCache(),
      search: (instantsearchRequests) => this.searchTypesenseAndAdapt(instantsearchRequests),
      searchForFacetValues: (instantsearchRequests) =>
        this.searchTypesenseForFacetValuesAndAdapt(instantsearchRequests),
    };
  }

  async searchTypesenseAndAdapt(instantsearchRequests) {
    // Newer InstantSearch helpers send facet searches through search().
    // Keep them outside union searches, then restore the original result order.
    const facetRequests = instantsearchRequests.filter((request) => request.type === "facet");
    if (facetRequests.length) {
      const hits = instantsearchRequests.filter((request) => request.type !== "facet");
      const [hitResults, facetResults] = await Promise.all([
        hits.length ? this.searchTypesenseAndAdapt(hits) : { results: [] },
        this.searchTypesenseForFacetValuesAndAdapt(facetRequests),
      ]);
      let hitIndex = 0;
      let facetIndex = 0;
      return {
        results: instantsearchRequests.map((request) =>
          request.type === "facet" ? facetResults[facetIndex++] : hitResults.results[hitIndex++],
        ),
      };
    }

    let typesenseResponse;
    try {
      typesenseResponse = await this._adaptAndPerformTypesenseRequest(instantsearchRequests);

      // Check if this is a union search response
      if (typesenseResponse.union_request_params) {
        // Handle union search response - single unified response
        this._validateTypesenseResult(typesenseResponse);
        const responseAdapter = new SearchResponseAdapter(
          typesenseResponse,
          instantsearchRequests[0], // Use first request as base
          this.configuration,
          [typesenseResponse], // Pass single response as allTypesenseResults
          typesenseResponse,
        );
        let adaptedResponse = responseAdapter.adapt();

        // InstantSearch expects one result per request, so return the same adapted response for each request
        const adaptedResponses = instantsearchRequests.map(() => adaptedResponse);

        return {
          results: adaptedResponses,
        };
      } else {
        // Handle regular multi-search response - multiple separate responses
        const adaptedResponses = typesenseResponse.results.map((typesenseResult, index) => {
          this._validateTypesenseResult(typesenseResult);
          const responseAdapter = new SearchResponseAdapter(
            typesenseResult,
            instantsearchRequests[index],
            this.configuration,
            typesenseResponse.results,
            typesenseResponse,
          );
          let adaptedResponse = responseAdapter.adapt();

          return adaptedResponse;
        });

        return {
          results: adaptedResponses,
        };
      }
    } catch (error) {
      console.error(error);
      throw error;
    }
  }

  async searchTypesenseForFacetValuesAndAdapt(facetSearchRequests) {
    // algoliasearch-helper 3 sends `params.facetName`, algoliasearch-helper 4 sends `facet`
    const instantsearchRequests = facetSearchRequests.map((request) => this._adaptFacetSearchRequest(request));
    let typesenseResponse;
    try {
      typesenseResponse = await this._adaptAndPerformTypesenseRequest(
        instantsearchRequests,
        this._facetSearchConfiguration(),
      );

      const adaptedResponses = typesenseResponse.results.map((typesenseResult, index) => {
        this._validateTypesenseResult(typesenseResult);
        const responseAdapter = new FacetSearchResponseAdapter(
          typesenseResult,
          instantsearchRequests[index],
          this.configuration,
        );
        return responseAdapter.adapt();
      });

      return adaptedResponses;
    } catch (error) {
      console.error(error);
      throw error;
    }
  }

  // Marks the request as a facet search for SearchRequestAdapter, whichever helper sent it
  _adaptFacetSearchRequest({ facet, params = {}, ...request }) {
    const facetName = facet ?? params.facetName;
    return {
      ...request,
      type: "facet",
      params: {
        ...params,
        facetName,
        facets: [facetName],
        maxValuesPerFacet: params.maxFacetHits ?? params.maxValuesPerFacet,
        // Facet searches only read facet_counts, even when facetQuery is empty
        hitsPerPage: 0,
      },
    };
  }

  // Facet searches only read facet counts. Send them as a plain multi search: a union would merge them,
  // and conversation parameters would share the first request's query and ask for an answer.
  _facetSearchConfiguration() {
    const withoutConversation = (parameters = {}) =>
      Object.fromEntries(Object.entries(parameters).filter(([key]) => !key.startsWith("conversation")));

    return {
      ...this.configuration,
      union: false,
      additionalSearchParameters: withoutConversation(this.configuration.additionalSearchParameters),
      collectionSpecificSearchParameters: Object.fromEntries(
        Object.entries(this.configuration.collectionSpecificSearchParameters).map(([collection, parameters]) => [
          collection,
          withoutConversation(parameters),
        ]),
      ),
    };
  }

  async _adaptAndPerformTypesenseRequest(instantsearchRequests, configuration = this.configuration) {
    const requestAdapter = new SearchRequestAdapter(instantsearchRequests, this.typesenseClient, configuration);
    const typesenseResponse = await requestAdapter.request();
    return typesenseResponse;
  }

  clearCache() {
    this.typesenseClient = new TypesenseSearchClient(this.configuration.server);
    return this.searchClient;
  }

  updateConfiguration(options) {
    this.configuration = new Configuration(options);
    this.configuration.validate();
    this.typesenseClient = new TypesenseSearchClient(this.configuration.server);
    return true;
  }

  _validateTypesenseResult(typesenseResult) {
    if (typesenseResult.error) {
      throw new Error(`${typesenseResult.code} - ${typesenseResult.error}`);
    }
    if (!typesenseResult.hits && !typesenseResult.grouped_hits) {
      throw new Error(`Did not find any hits. ${typesenseResult.code} - ${typesenseResult.error}`);
    }
  }
}
