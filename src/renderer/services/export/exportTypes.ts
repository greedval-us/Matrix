import type { GroupableResult } from '../../utils/searchResults.ts';

/** Spreadsheet cells retain numbers and booleans until the target format encodes them. */
export type ExportValue = string | number | boolean | null | undefined;
export type ExportResult = GroupableResult<ExportValue>;
