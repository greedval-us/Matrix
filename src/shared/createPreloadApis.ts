import type { RendererPort, DesktopApi } from './ipc/desktop';
import { IPC_CHANNELS as channels } from './constants/ipcChannels.ts';

// Keep the bridge restricted to named operations. Electron events never cross it.
export function createPreloadApis(ipcRenderer: RendererPort): DesktopApi {
  const invoke = ipcRenderer.invoke.bind(ipcRenderer);
  return {
    updateAPI: {
      getState: () => invoke(channels.update.getState),
      check: () => invoke(channels.update.check),
      download: () => invoke(channels.update.download),
      cancel: () => invoke(channels.update.cancel),
      install: () => invoke(channels.update.install),
      saveCopy: () => invoke(channels.update.saveCopy),
      onState: (callback) => {
        const listener: (event: unknown, state: Parameters<typeof callback>[0]) => void = (
          _event,
          state,
        ) => callback(state);
        ipcRenderer.on(channels.update.state, listener);
        return () => ipcRenderer.removeListener(channels.update.state, listener);
      },
    },
    recordsAPI: {
      getCapabilities: () => invoke(channels.records.getCapabilities),
      list: (payload) => invoke(channels.records.list, payload),
      readPage: (payload) => invoke(channels.records.readPage, payload),
      listFiles: (payload) => invoke(channels.records.listFiles, payload),
      createRecord: (payload) => invoke(channels.records.createRecord, payload),
      updateRecord: (payload) => invoke(channels.records.updateRecord, payload),
      deleteRecord: (payload) => invoke(channels.records.deleteRecord, payload),
      uploadFiles: (payload) => invoke(channels.records.uploadFiles, payload),
      downloadFile: (payload) => invoke(channels.records.downloadFile, payload),
      removeFile: (payload) => invoke(channels.records.removeFile, payload),
    },
    fileDialog: {
      openFile: () => invoke(channels.dialog.openFile),
      openFolder: () => invoke(channels.dialog.openFolder),
    },
    fileAPI: {
      saveDialog: (defaultName, filters) =>
        invoke(channels.dialog.saveFile, { defaultName, filters }),
      read: (filePath) => invoke(channels.file.read, filePath),
      write: (filePath, data, isBinary = false) =>
        invoke(channels.file.write, { filePath, data, isBinary }),
    },
    storeAPI: {
      get: (key) => invoke(channels.store.get, key),
      set: (key, value) => invoke(channels.store.set, { key, value }),
      delete: (key) => invoke(channels.store.delete, key),
      has: (key) => invoke(channels.store.has, key),
      clear: () => invoke(channels.store.clear),
      getNotes: () => invoke(channels.store.notes.get),
      addNote: (text) => invoke(channels.store.notes.add, text),
      updateNote: (id, text) => invoke(channels.store.notes.update, { id, text }),
      deleteNote: (id) => invoke(channels.store.notes.delete, id),
      getTasks: () => invoke(channels.store.tasks.get),
      addTask: (title, text) => invoke(channels.store.tasks.add, { title, text }),
      updateTask: (id, title, text) => invoke(channels.store.tasks.update, { id, title, text }),
      toggleTaskDone: (id) => invoke(channels.store.tasks.toggle, id),
      deleteTask: (id) => invoke(channels.store.tasks.delete, id),
      getHistory: () => invoke(channels.store.history.get),
      addHistoryItem: (key, value) => invoke(channels.store.history.add, { key, value }),
      deleteHistoryItem: (id) => invoke(channels.store.history.delete, id),
      clearHistory: () => invoke(channels.store.history.clear),
    },
    searchAPI: {
      createClient: (tabId) => invoke(channels.search.createClient, tabId),
      run: (tabId, payload, largeResults) =>
        largeResults === true
          ? invoke(channels.search.run, tabId, payload, true)
          : invoke(channels.search.run, tabId, payload),
      cancel: (tabId) => ipcRenderer.send(channels.search.cancel, tabId),
      destroyClient: (tabId) => invoke(channels.search.destroyClient, tabId),
      readResults: (tabId, token, source, start, limit) =>
        invoke(channels.search.readResults, tabId, token, source, start, limit),
      clearResults: (tabId) => invoke(channels.search.clearResults, tabId),
      exportResults: (tabId, token, format) =>
        invoke(channels.search.exportResults, tabId, token, format),
      listDatabases: (payload) => invoke(channels.search.listDatabases, payload),
      getConfig: () => invoke(channels.search.getConfig),
      setConfig: (config) => invoke(channels.search.setConfig, config),
      testConnection: (config) => invoke(channels.search.testConnection, config),
      getIndexStatus: () => invoke(channels.search.getIndexStatus),
      onProgress(callback) {
        const listener: (event: unknown, payload: Parameters<typeof callback>[0]) => void = (
          _event,
          payload,
        ) => callback(payload);
        ipcRenderer.on(channels.search.progress, listener);
        return () => ipcRenderer.removeListener(channels.search.progress, listener);
      },
    },
  };
}
