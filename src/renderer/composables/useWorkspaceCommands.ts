import { computed } from 'vue';
import { useRouter } from 'vue-router';
import { ListTodo, Moon, Plus, StickyNote, Sun, PanelsTopLeft, type LucideIcon } from 'lucide-vue-next';
import { navigation } from '../constants/navigation.ts';
import { useModalsStore } from '../stores/modals';
import { useTabStore } from '../stores/tabStore';
import { NavigationIndex, type NavigationEntry } from '../utils/navigationIndex.ts';
import { useAppearance } from './useAppearance.ts';

export interface WorkspaceCommand extends NavigationEntry {
  id: string;
  icon: LucideIcon;
  execute: () => void;
}

export function useWorkspaceCommands() {
  const router = useRouter();
  const modals = useModalsStore();
  const tabs = useTabStore();
  const { isDark, toggleAppearance } = useAppearance();

  const openTab = (id?: number) => {
    if (id === undefined) tabs.addTab();
    else tabs.setActive(id);
    void router.push('/search');
  };

  return computed(() => new NavigationIndex<WorkspaceCommand>([
    ...navigation.map(({ to, label, icon }) => ({
      id: to, label, icon, category: 'Раздел', execute: () => router.push(to),
    })),
    { id: 'new-tab', label: 'Новая вкладка поиска', icon: Plus, category: 'Действие', execute: () => openTab() },
    { id: 'note', label: 'Добавить заметку', icon: StickyNote, category: 'Действие', execute: modals.openNoteModal },
    { id: 'task', label: 'Добавить задачу', icon: ListTodo, category: 'Действие', execute: modals.openTaskModal },
    { id: 'theme', label: isDark.value ? 'Включить светлую тему' : 'Включить тёмную тему',
      icon: isDark.value ? Sun : Moon, category: 'Действие', execute: toggleAppearance },
    ...tabs.state.tabs.map(({ id, title }, index) => ({
      id: 'tab-' + id, label: title, icon: PanelsTopLeft, category: 'Вкладка ' + (index + 1), execute: () => openTab(id),
    })),
  ]));
}
