import { Activity, Database, House, PackageSearch, SearchCheck, Settings, Table2 } from 'lucide-vue-next';
import { sidebarItems } from '../../shared/constants/sidebarItems.ts';

const icons = {
  House,
  SearchCheckIcon: SearchCheck,
  PackageSearch,
  Database,
  Table2,
  Settings,
  InfoIcon: Activity,
};

export const navigation = sidebarItems.map(item => ({
  ...item,
  icon: icons[item.icon],
}));
