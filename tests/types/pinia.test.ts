import { useTabStore } from '../../src/renderer/stores/tabStore';
import { useHistoryStore } from '../../src/renderer/stores/historyStore';
import { useNotesStore } from '../../src/renderer/stores/notesStore';
import { useTasksStore } from '../../src/renderer/stores/tasksStore';
import { useDatabaseStore } from '../../src/renderer/stores/uistore/databaseStoreUI';
import { usePackagesSearchStoreUI } from '../../src/renderer/stores/uistore/packejesSearchStoreUI';
import { useSearchUIStore } from '../../src/renderer/stores/uistore/serchStoreUI';

const tabs = useTabStore();
const search = useSearchUIStore();
const id = tabs.addTab();
search.setFieldValue(id, 'mail', 'test@example.org');
search.getReportState(id)?.report?.records.forEach(record => void record.fields);
useDatabaseStore().setSort('count');
usePackagesSearchStoreUI().toggleFormat('excel');
// @ts-expect-error Report sessions cannot own UI tabs.
tabs.closeTab('report-1');
// @ts-expect-error Only searchable protobuf fields may be selected.
search.toggleField(id, 'limit');
// @ts-expect-error Disk records are indexed by numeric offsets.
void search.readLargeResults(id, 'token', 'source', '0', 36);
// @ts-expect-error Report actions belong to numeric tabs.
void search.collectReport('batch-1');
// @ts-expect-error Sorting uses catalog column keys.
useDatabaseStore().setSort('missing');
// @ts-expect-error Batch formats are registry IDs.
usePackagesSearchStoreUI().toggleFormat('docx');
// @ts-expect-error History accepts string values.
void useHistoryStore().addHistoryItem('mail', 12);
// @ts-expect-error Task identifiers preserve the IPC string type.
void useTasksStore().toggleTaskDone(42);
// @ts-expect-error Collection state is read-only outside its owner.
useNotesStore().state.notes.push({ id: '1', text: '', createdAt: '' });
