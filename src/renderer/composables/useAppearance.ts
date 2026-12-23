import { computed, readonly, shallowRef } from 'vue';

export type Appearance = 'light' | 'dark';
export type Density = 'compact' | 'comfortable';

const appearance = shallowRef<Appearance>('light');
const density = shallowRef<Density>('compact');
const isDark = computed(() => appearance.value === 'dark');

function readPreference(key: string) {
  try { return globalThis.localStorage?.getItem(key); } catch { return null; }
}

function savePreference(key: string, value: string) {
  try { globalThis.localStorage?.setItem(key, value); } catch { /* Use the current session only. */ }
}

function applyPreferences() {
  const root = globalThis.document?.documentElement;
  if (!root) return;
  root.dataset.appearance = appearance.value;
  root.dataset.density = density.value;
  root.classList.toggle('dark', isDark.value);
}

export function initializeAppearance() {
  appearance.value = readPreference('matrix:appearance') === 'dark' ? 'dark' : 'light';
  density.value = readPreference('matrix:density') === 'comfortable' ? 'comfortable' : 'compact';
  applyPreferences();
}

function setAppearance(value: Appearance) {
  appearance.value = value;
  applyPreferences();
  savePreference('matrix:appearance', value);
}

function setDensity(value: Density) {
  density.value = value;
  applyPreferences();
  savePreference('matrix:density', value);
}

function toggleAppearance() {
  setAppearance(isDark.value ? 'light' : 'dark');
}

export function useAppearance() {
  return { appearance: readonly(appearance), density: readonly(density), isDark, toggleAppearance, setAppearance, setDensity };
}
