import type { Handlers, SearchEvents } from '../../src/main/ipc/handlers';
import { IPC_CHANNELS as channels } from '../../src/shared/constants/ipcChannels.ts';

type Records = Handlers<'records'>;
const remove: Records[typeof channels.records.deleteRecord] = async (_, { rowId }): Promise<{ deleted: true }> => {
  rowId.toUpperCase();
  // @ts-expect-error Row identifiers are strings, including large unsigned IDs.
  rowId.toFixed();
  return { deleted: true };
};
void remove;

// @ts-expect-error A save dialog returns a path or null.
const invalidDialog: Handlers<'dialog'>['dialog:saveFile'] = () => false;
// @ts-expect-error A handler group must cover all of its requests.
const missingRead: Handlers<'file'> = { 'file:write': () => true };
// @ts-expect-error Progress is delivered by Main to the renderer.
const invalidEvent: keyof SearchEvents = channels.search.progress;
