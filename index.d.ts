// These types don't import from instantsearch.js: React InstantSearch 8 and Vue InstantSearch 5 apps
// don't install it, and an unresolved import would turn `searchClient` into `any`.
// They stay assignable to the `searchClient` option of InstantSearch v4 and v5.
type InstantSearchRequest =
  | { indexName: string; type?: "default"; params: object }
  /** algoliasearch-helper 4 (InstantSearch.js 5) sends facet searches through search() */
  | { indexName: string; type: "facet"; facet: string; params: object };

interface SearchClient {
  search(requests: readonly InstantSearchRequest[]): Promise<{ results: any[] }>;
  /**
   * Used by algoliasearch-helper 3 (InstantSearch.js 4), which always calls it with
   * `[{ indexName, params: { facetName, facetQuery, ... } }]`. Loosely typed because the helper declares
   * it with the signature of whichever algoliasearch client is installed.
   */
  searchForFacetValues(requests: any): Promise<any>;
  clearCache(): SearchClient;
  /** Not implemented by the adapter. Declared, like on Algolia's clients, so `addAlgoliaAgent?.()` type-checks. */
  addAlgoliaAgent?(segment: string, version?: string): void;
}

import type { ConfigurationOptions } from "typesense/lib/Typesense/Configuration";
import type { DocumentSchema, SearchParamsWithPreset } from "typesense/lib/Typesense/Documents";
import { default as TypesenseSearchClient } from "typesense/lib/Typesense/SearchClient";

interface BaseSearchParameters<T extends DocumentSchema, Infix extends string = string>
  extends Partial<Omit<SearchParamsWithPreset<T, Infix>, "q" | "filter_by">> {
  /**
   * @deprecated Please use the snake_cased version of this parameter
   */
  queryByWeights?: string;
  /**
   * @deprecated Please use the snake_cased version of this parameter
   */
  sortBy?: string;
  /**
   * @deprecated Please use the snake_cased version of this parameter
   */
  maxFacetValues?: number;
  /**
   * @deprecated Please use the snake_cased version of this parameter
   */
  perPage?: number;
  /**
   * @deprecated Please use the snake_cased version of this parameter
   */
  includeFields?: string;
  /**
   * @deprecated Please use the snake_cased version of this parameter
   */
  excludeFields?: string;
  /**
   * @deprecated Please use the snake_cased version of this parameter
   */
  highlightFields?: string;
  /**
   * @deprecated Please use the snake_cased version of this parameter
   */
  highlightFullFields?: string;
  /**
   * @deprecated Please use the snake_cased version of this parameter
   */
  numTypos?: string;
  /**
   * @deprecated Please use the snake_cased version of this parameter
   */
  typoTokensThreshold?: number;
  /**
   * @deprecated Please use the snake_cased version of this parameter
   */
  dropTokensThreshold?: number;
  /**
   * @deprecated Please use the snake_cased version of this parameter
   */
  pinnedHits?: string;
  /**
   * @deprecated Please use the snake_cased version of this parameter
   */
  hiddenHits?: string;
  /**
   * @deprecated Please use the snake_cased version of this parameter
   */
  enableOverrides?: boolean;
  /**
   * @deprecated Please use the snake_cased version of this parameter
   */
  preSegmentedQuery?: boolean;
  /**
   * @deprecated Please use the snake_cased version of this parameter
   */
  limitHits?: number;
  /**
   * @deprecated Please use the snake_cased version of this parameter
   */
  groupBy?: string;
  /**
   * @deprecated Please use the snake_cased version of this parameter
   */
  groupLimit?: number;
  /**
   * @deprecated Please use the snake_cased version of this parameter
   */
  exhaustiveSearch?: boolean;
}

interface BaseAdapterOptions {
  server: ConfigurationOptions;
  geoLocationField?: string;
  facetableFieldsWithSpecialCharacters?: string[];
  renderingContent?: object;
  flattenGroupedHits?: boolean;
  facetByOptions?: object;
  collectionSpecificFacetByOptions?: object;
  filterByOptions?: object;
  collectionSpecificFilterByOptions?: object;
  sortByOptions?: object;
  collectionSpecificSortByOptions?: object;
  /**
   * For Typesense versions before v30, set to true to use override_tags.
   * For v30+, leave as false (default) to use curation_tags.
   */
  useOverrideTags?: boolean;
  /**
   * Flips negative refinement encoding.
   * AND groups become `field:![a,b]`, OR groups become `field:!a || field:!b`.
   */
  flipNegativeRefinementOperator?: boolean;
  /**
   * Reads `field:-5` as "exclude 5", like Algolia. By default it matches -5.
   * `field:\-5` matches -5 either way.
   */
  interpretNegativeNumericFacetFiltersAsExclusions?: boolean;
}

type CollectionSearchParameters<Infix extends string = string> = Record<
  string,
  BaseSearchParameters<DocumentSchema, Infix>
>;

interface AdditionalSearchParametersWithQueryBy<T extends DocumentSchema, Infix extends string = string>
  extends BaseAdapterOptions {
  additionalSearchParameters: BaseSearchParameters<T, Infix>;
}

interface AdditionalSearchParametersOptionalQueryBy<T extends DocumentSchema, Infix extends string = string>
  extends BaseAdapterOptions {
  additionalSearchParameters?: BaseSearchParameters<T, Infix>;
}

interface CollectionSpecificSearchParametersWithQueryBy<Infix extends string = string> extends BaseAdapterOptions {
  collectionSpecificSearchParameters: CollectionSearchParameters<Infix>;
}

interface CollectionSpecificSearchParametersOptionalQueryBy<Infix extends string = string> extends BaseAdapterOptions {
  collectionSpecificSearchParameters?: CollectionSearchParameters<Infix>;
}

type AdapterOptionsWithQueryByInAdditionalSearchParameters<
  T extends DocumentSchema,
  Infix extends string = string,
> = AdditionalSearchParametersWithQueryBy<T, Infix> & CollectionSpecificSearchParametersOptionalQueryBy<Infix>;
type AdapterOptionWithQueryByInCollectionSpecificSearchParameters<
  T extends DocumentSchema,
  Infix extends string = string,
> = AdditionalSearchParametersOptionalQueryBy<T, Infix> & CollectionSpecificSearchParametersWithQueryBy<Infix>;

type TypesenseInstantsearchAdapterOptions<T extends DocumentSchema = DocumentSchema, Infix extends string = string> =
  | AdapterOptionWithQueryByInCollectionSpecificSearchParameters<T, Infix>
  | AdapterOptionsWithQueryByInAdditionalSearchParameters<T, Infix>;

export default class TypesenseInstantsearchAdapter<
  T extends DocumentSchema = DocumentSchema,
  Infix extends string = string,
> {
  readonly searchClient: SearchClient;
  readonly typesenseClient: TypesenseSearchClient;
  constructor(options: TypesenseInstantsearchAdapterOptions<T, Infix>);
  clearCache(): SearchClient;
  updateConfiguration(options: TypesenseInstantsearchAdapterOptions<T, Infix>): boolean;
}
