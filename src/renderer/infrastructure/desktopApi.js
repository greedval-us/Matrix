// @ts-check
/**
 * @template {keyof import('../../shared/ipc/desktop').DesktopApi} K
 * @param {K} name
 * @returns {import('../../shared/ipc/desktop').DesktopApi[K]}
 */
function requireApi(name) {
  const api = globalThis.window?.[name];
  if (!api) throw new Error(`Desktop API ${name} is unavailable`);
  return api;
}

export const getSearchApi = () => requireApi('searchAPI');
export const getStoreApi = () => requireApi('storeAPI');
export const getFileApi = () => requireApi('fileAPI');
export const getFileDialogApi = () => requireApi('fileDialog');
export const getRecordsApi = () => requireApi('recordsAPI');
export const getUpdateApi = () => requireApi('updateAPI');
