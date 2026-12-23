import type { ExportResult } from './exportTypes.ts';
import { groupSearchResults } from '../../utils/searchResults.ts';
import { nonEmptyResultFields } from '../../../shared/utils/resultFields.ts';

export const NO_DATA_LABEL = 'Нет данных';

export function exportGroups(data: ExportResult[]) {
  return groupSearchResults(data).map((group) => ({
    ...group,
    data: group.data.map(nonEmptyResultFields).filter((fields) => fields.length),
  }));
}
