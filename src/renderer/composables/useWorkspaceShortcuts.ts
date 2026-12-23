import { onMounted, onUnmounted, type Ref } from 'vue';

export function useWorkspaceShortcuts(content: Readonly<Ref<HTMLElement | null>>, openNavigation: () => void) {
  function handleKey(event: KeyboardEvent) {
    if (event.defaultPrevented || event.isComposing || event.altKey || event.shiftKey ||
        !(event.ctrlKey || event.metaKey)) return;

    const dialog = document.querySelector('dialog[open]');
    if (event.code === 'KeyK' && !dialog && !event.repeat) {
      event.preventDefault();
      openNavigation();
    }
    if (event.code !== 'KeyF') return;
    const scope = document.activeElement?.closest('dialog[open]') ?? dialog ?? content.value;
    const fields = scope?.querySelectorAll<HTMLInputElement>('input[type="search"], .search-value-input');
    if (!fields) return;
    const target = Array.from(fields).find(field =>
      field.matches(':enabled') && !field.closest('[inert]') && field.checkVisibility());
    if (!target) return;
    event.preventDefault();
    target.focus();
    target.select();
  }

  onMounted(() => window.addEventListener('keydown', handleKey));
  onUnmounted(() => window.removeEventListener('keydown', handleKey));
}
