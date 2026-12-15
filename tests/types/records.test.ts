import type { RecordRow } from '../../src/shared/ipc/records';
import type { RecordsGateway, Row } from '../../src/renderer/services/records/recordsTypes';
import type { useRecordsTable } from '../../src/renderer/composables/useRecordsTable';

declare const records: ReturnType<typeof useRecordsTable>;
declare const gateway: RecordsGateway;
declare const row: Row;

records.requestEdit(row);
records.requestRemove({ row, file: { id: '2', name: 'file', size: null, mimeType: '' } });
void gateway.updateRecord({ rowId: row.id, values: { note: 'new' }, expectedValues: { note: 'old' } });
// @ts-expect-error A legacy row may contain unknown sizes and non-string values.
const wire: RecordRow = row;
// @ts-expect-error Editing requires the original values for conflict detection.
void gateway.updateRecord({ rowId: row.id, values: { note: 'new' } });
// @ts-expect-error File actions need the owning row.
records.requestRemove({ file: { id: '2', name: 'file', size: 12, mimeType: '' } });
// @ts-expect-error Editor values cross IPC as strings.
records.setEditorValue('note', 42);
// @ts-expect-error The list contract accepts only supported page sizes.
void gateway.readPage({ query: '', page: 1, pageSize: 33, sort: null });
