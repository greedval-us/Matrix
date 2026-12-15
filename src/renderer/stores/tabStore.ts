import { defineStore } from 'pinia';
import { ref } from 'vue';
import { createSearchState } from '../utils/searchState.js';
import { createMonotonicIdGenerator } from '../utils/monotonicId.js';
export { createSearchState } from '../utils/searchState.js';

export interface Tab { id: number; title: string }
interface TabState {
  tabs: Tab[];
  activeTabId: number | null;
  editingTabId: number | null;
  editTitle: string;
  searchStates: Record<number, ReturnType<typeof createSearchState>>;
}

function initialState(): TabState {
  return { tabs: [], activeTabId: null, editingTabId: null, editTitle: '', searchStates: {} };
}

const nextTabId = createMonotonicIdGenerator();

export const useTabStore = defineStore('tabs', () => {
  const closeListeners = new Set<(id: number) => void>();
  const state = ref(initialState());

  function addTab(searchValue = '') {
    const tab = { id: nextTabId(), title: searchValue || 'Новый поиск' };
    state.value.tabs.push(tab);
    state.value.searchStates[tab.id] = createSearchState(searchValue);
    state.value.activeTabId = tab.id;
    return tab.id;
  }

  function closeTab(id: number) {
    if (state.value.tabs.length <= 1) return;
    const index = state.value.tabs.findIndex((tab) => tab.id === id);
    if (index === -1) return;
    notifyBeforeClose(id);
    state.value.tabs.splice(index, 1);
    delete state.value.searchStates[id];
    if (state.value.activeTabId === id)
      state.value.activeTabId = state.value.tabs[Math.max(0, index - 1)]?.id ?? null;
    if (state.value.editingTabId === id) state.value.editingTabId = null;
  }

  function onBeforeTabClose(listener: (id: number) => void) {
    closeListeners.add(listener);
    return () => closeListeners.delete(listener);
  }

  function notifyBeforeClose(id: number) {
    for (const listener of closeListeners) listener(id);
  }

  function setActive(id: number) {
    if (state.value.tabs.some((tab) => tab.id === id)) state.value.activeTabId = id;
  }

  function getSearchState(id: number) {
    return state.value.searchStates[id];
  }

  function startEdit(tab: Tab) {
    state.value.editingTabId = tab.id;
    state.value.editTitle = tab.title;
  }

  function finishEdit(tab: Tab) {
    const current = state.value.tabs.find((item) => item.id === tab.id);
    if (current) current.title = state.value.editTitle.trim() || current.title;
    state.value.editingTabId = null;
    state.value.editTitle = '';
  }

  function updateEditTitle(value: string) {
    state.value.editTitle = value;
  }

  function updateTabTitleBySearch(id: number, value: string) {
    const tab = state.value.tabs.find((item) => item.id === id);
    if (tab && state.value.editingTabId !== id) tab.title = value || tab.title;
    if (state.value.searchStates[id]) state.value.searchStates[id].searchValue = value;
  }

  function resetTabs() {
    for (const tab of state.value.tabs) notifyBeforeClose(tab.id);
    state.value = initialState();
    addTab();
  }

  return {
    state,
    addTab,
    closeTab,
    onBeforeTabClose,
    setActive,
    getSearchState,
    startEdit,
    finishEdit,
    updateEditTitle,
    updateTabTitleBySearch,
    resetTabs,
  };
});
