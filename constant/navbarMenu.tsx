import {
  Home,
  Package,
  ScanLine,
  Bike,
  Monitor,
  Tv,
  Store,
  Archive,
  Settings,
  FolderTree,
  LayoutGrid,
  SlidersHorizontal,
  type LucideIcon,
  GalleryVerticalEnd,
  Boxes,
  FileBarChart,
  Wallet,
  ListOrdered,
  UtensilsCrossed,
} from 'lucide-react';
import { DASHBOARD_MODULES } from '@/constant/dashboardModules';
import { NavItem } from '@/types/Navbar';

export const MODULE_ICONS: Record<
  (typeof DASHBOARD_MODULES)[number]['moduleKey'],
  LucideIcon
> = {
  dashboard: Home,
  apps: LayoutGrid,
  pos: ScanLine,
  delivery: Bike,
  kds: Monitor,
  'order-display': Tv,
  branched: Store,
  menu: UtensilsCrossed,
  categories: FolderTree,
  product: Package,
  inventory: Boxes,
  variations: GalleryVerticalEnd,
  tables: LayoutGrid,
  'final-view': ListOrdered,
  recommendations: SlidersHorizontal,
  records: Archive,
  expenses: Wallet,
  reports: FileBarChart,
  settings: Settings,
};

export const NAVBAR_ITEMS: NavItem[] = DASHBOARD_MODULES.map((m) => {
  const Icon = MODULE_ICONS[m.moduleKey];
  return {
    title: m.title,
    path: m.path,
    moduleKey: m.moduleKey,
    icon: <Icon className="h-4 w-4" />,
  };
});
