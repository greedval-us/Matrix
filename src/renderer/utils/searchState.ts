import type { SearchField } from '../../shared/ipc/search';
import type { SearchTab } from '../services/search/searchTabWorkflow';
import type { ParsedResult } from '../../shared/utils/ResultParser.ts';
import type { Field } from './Field.ts';
import { shallowReactive } from 'vue';

export type { SearchField, SearchTab, ParsedResult };

export function createSearchResultState(): Omit<SearchTab, 'loading'> & {
  results: ParsedResult[];
} {
  return {
    results: shallowReactive([]),
    largeResults: null,
    error: '',
    meta: null,
    received: 0,
    hasSearched: false,
  };
}
export function createSearchState(searchValue = ''): ReturnType<typeof createSearchResultState> & {
  selectedFields: Partial<Record<SearchField, Field>>;
  collapsedFields: Partial<Record<SearchField, boolean>>;
  loading: boolean;
  searchValue: string;
} {
  return {
    selectedFields: {},
    collapsedFields: {},
    ...createSearchResultState(),
    loading: false,
    searchValue,
  };
}
