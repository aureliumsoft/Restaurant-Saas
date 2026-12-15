/** Dashboard sidebar modules used for RBAC (keys must stay stable). */
export const DASHBOARD_MODULES = [
  { moduleKey: 'dashboard', title: 'Dashboard', path: '/dashboard' },
  { moduleKey: 'apps', title: 'Apps', path: '/apps' },
  { moduleKey: 'pos', title: 'POS', path: '/pos' },
  { moduleKey: 'delivery', title: 'Delivery', path: '/delivery' },
  { moduleKey: 'kds', title: 'KDS', path: '/kds' },
  {
    moduleKey: 'order-display',
    title: 'Order Display',
    path: '/order-display',
  },
  { moduleKey: 'branched', title: 'Branches', path: '/settings?section=branches' },
  { moduleKey: 'tables', title: 'Tables', path: '/settings?section=branches' },
  { moduleKey: 'menu', title: 'Menu', path: '/menu' },
  { moduleKey: 'categories', title: 'Categories', path: '/categories' },
  { moduleKey: 'variations', title: 'Variations', path: '/variations' },
  { moduleKey: 'product', title: 'Products', path: '/product' },
  { moduleKey: 'inventory', title: 'Inventory', path: '/inventory' },
  { moduleKey: 'final-view', title: 'Menu Layout', path: '/final-view' },
  { moduleKey: 'recommendations', title: 'Menu Config', path: '/configurations' },
  { moduleKey: 'records', title: 'Transactions', path: '/records' },
  { moduleKey: 'expenses', title: 'Expenses', path: '/expenses' },
  { moduleKey: 'reports', title: 'Reports', path: '/reports' },
  { moduleKey: 'settings', title: 'Settings', path: '/settings' },
] as const;

export type DashboardModuleKey = (typeof DASHBOARD_MODULES)[number]['moduleKey'];

export const DASHBOARD_MODULE_KEY_SET = new Set<string>(
  DASHBOARD_MODULES.map((m) => m.moduleKey)
);

export const PERMISSION_ACTIONS = ['access', 'edit', 'delete'] as const;
export type PermissionAction = (typeof PERMISSION_ACTIONS)[number];
