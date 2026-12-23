import type { UploadSelection } from './recordsRepository';
import path from 'node:path';

/** Local paths are repository inputs and never cross IPC. */
export async function selectRecordUploadFiles({ dialog, fileSystem }: UploadSelection) {
  const selection = await dialog.showOpenDialog({ title: 'Добавить файлы к записи', properties: ['openFile', 'multiSelections'] });
  if (selection.canceled || !selection.filePaths?.length) return null;
  return Promise.all(selection.filePaths.map(async (filePath) => {
    const stat = await fileSystem.stat(filePath);
    if (!stat.isFile()) throw new Error('Для загрузки можно выбрать только файлы');
    return { path: filePath, name: path.basename(filePath), size: stat.size };
  }));
}
