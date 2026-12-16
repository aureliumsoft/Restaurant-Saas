import type { DashboardModuleKey } from '@/constant/dashboardModules';

/** Lucide icon keys resolved in the Apps flow UI. */
export type AppsFlowIconKey =
  | 'qrCode'
  | 'shoppingBag'
  | 'chefHat'
  | 'bellRing'
  | 'creditCard'
  | 'layoutDashboard'
  | 'scanLine'
  | 'ticket'
  | 'utensils'
  | 'printer'
  | 'monitor'
  | 'listOrdered'
  | 'tv'
  | 'store'
  | 'mapPin'
  | 'layoutGrid'
  | 'users'
  | 'folderTree'
  | 'package'
  | 'galleryVerticalEnd'
  | 'boxes'
  | 'truck'
  | 'alertTriangle'
  | 'slidersHorizontal'
  | 'archive'
  | 'wallet'
  | 'fileBarChart'
  | 'settings'
  | 'shield'
  | 'clock'
  | 'checkCircle'
  | 'plusCircle'
  | 'pencil'
  | 'eye'
  | 'layers';

export type AppsFlowStep = {
  id: string;
  titleKey: string;
  captionKey: string;
  icon: AppsFlowIconKey;
};

export type AppsFlowDefinition = {
  titleKey: string;
  subtitleKey: string;
  steps: AppsFlowStep[];
};

const flowKey = (scope: string, part: string) =>
  `dashboard.apps.flows.${scope}.${part}` as const;

function steps(
  scope: string,
  defs: Array<{ id: string; icon: AppsFlowIconKey }>
): AppsFlowStep[] {
  return defs.map((d) => ({
    id: d.id,
    icon: d.icon,
    titleKey: flowKey(scope, `steps.${d.id}.title`),
    captionKey: flowKey(scope, `steps.${d.id}.caption`),
  }));
}

function flow(
  scope: string,
  defs: Array<{ id: string; icon: AppsFlowIconKey }>
): AppsFlowDefinition {
  return {
    titleKey: flowKey(scope, 'title'),
    subtitleKey: flowKey(scope, 'subtitle'),
    steps: steps(scope, defs),
  };
}

export const SYSTEM_FLOW: AppsFlowDefinition = flow('system', [
  { id: 'arrive', icon: 'qrCode' },
  { id: 'order', icon: 'shoppingBag' },
  { id: 'kitchen', icon: 'chefHat' },
  { id: 'ready', icon: 'bellRing' },
  { id: 'pay', icon: 'creditCard' },
  { id: 'dashboard', icon: 'layoutDashboard' },
]);

export const MODULE_FLOWS: Partial<
  Record<Exclude<DashboardModuleKey, 'dashboard' | 'apps'>, AppsFlowDefinition>
> = {
  pos: flow('pos', [
    { id: 'shift', icon: 'clock' },
    { id: 'ticket', icon: 'ticket' },
    { id: 'items', icon: 'utensils' },
    { id: 'pay', icon: 'creditCard' },
    { id: 'send', icon: 'printer' },
    { id: 'close', icon: 'checkCircle' },
  ]),
  kds: flow('kds', [
    { id: 'receive', icon: 'monitor' },
    { id: 'prep', icon: 'chefHat' },
    { id: 'bump', icon: 'checkCircle' },
    { id: 'ready', icon: 'bellRing' },
    { id: 'clear', icon: 'listOrdered' },
  ]),
  'order-display': flow('orderDisplay', [
    { id: 'queue', icon: 'tv' },
    { id: 'preparing', icon: 'clock' },
    { id: 'ready', icon: 'bellRing' },
    { id: 'pickup', icon: 'users' },
    { id: 'complete', icon: 'checkCircle' },
  ]),
  branched: flow('branched', [
    { id: 'list', icon: 'store' },
    { id: 'create', icon: 'plusCircle' },
    { id: 'hours', icon: 'clock' },
    { id: 'menu', icon: 'utensils' },
    { id: 'switch', icon: 'mapPin' },
  ]),
  tables: flow('tables', [
    { id: 'floor', icon: 'layoutGrid' },
    { id: 'seat', icon: 'users' },
    { id: 'order', icon: 'ticket' },
    { id: 'serve', icon: 'bellRing' },
    { id: 'clear', icon: 'checkCircle' },
  ]),
  menu: flow('menu', [
    { id: 'open', icon: 'utensils' },
    { id: 'structure', icon: 'layers' },
    { id: 'publish', icon: 'eye' },
    { id: 'channels', icon: 'store' },
    { id: 'update', icon: 'pencil' },
  ]),
  categories: flow('categories', [
    { id: 'list', icon: 'folderTree' },
    { id: 'create', icon: 'plusCircle' },
    { id: 'order', icon: 'listOrdered' },
    { id: 'visibility', icon: 'eye' },
    { id: 'link', icon: 'package' },
  ]),
  variations: flow('variations', [
    { id: 'define', icon: 'galleryVerticalEnd' },
    { id: 'sizes', icon: 'layers' },
    { id: 'price', icon: 'creditCard' },
    { id: 'attach', icon: 'package' },
    { id: 'order', icon: 'shoppingBag' },
  ]),
  product: flow('product', [
    { id: 'create', icon: 'plusCircle' },
    { id: 'details', icon: 'pencil' },
    { id: 'price', icon: 'creditCard' },
    { id: 'categories', icon: 'folderTree' },
    { id: 'live', icon: 'eye' },
  ]),
  inventory: flow('inventory', [
    { id: 'stock', icon: 'boxes' },
    { id: 'receive', icon: 'truck' },
    { id: 'deplete', icon: 'shoppingBag' },
    { id: 'alert', icon: 'alertTriangle' },
    { id: 'adjust', icon: 'pencil' },
  ]),
  'final-view': flow('finalView', [
    { id: 'layout', icon: 'listOrdered' },
    { id: 'arrange', icon: 'layers' },
    { id: 'preview', icon: 'eye' },
    { id: 'publish', icon: 'checkCircle' },
    { id: 'channels', icon: 'store' },
  ]),
  recommendations: flow('recommendations', [
    { id: 'rules', icon: 'slidersHorizontal' },
    { id: 'link', icon: 'package' },
    { id: 'upsell', icon: 'shoppingBag' },
    { id: 'preview', icon: 'eye' },
    { id: 'live', icon: 'checkCircle' },
  ]),
  records: flow('records', [
    { id: 'list', icon: 'archive' },
    { id: 'filter', icon: 'slidersHorizontal' },
    { id: 'detail', icon: 'eye' },
    { id: 'refund', icon: 'creditCard' },
    { id: 'export', icon: 'fileBarChart' },
  ]),
  expenses: flow('expenses', [
    { id: 'add', icon: 'plusCircle' },
    { id: 'categorize', icon: 'folderTree' },
    { id: 'track', icon: 'wallet' },
    { id: 'review', icon: 'eye' },
    { id: 'report', icon: 'fileBarChart' },
  ]),
  reports: flow('reports', [
    { id: 'pick', icon: 'fileBarChart' },
    { id: 'range', icon: 'clock' },
    { id: 'metrics', icon: 'layoutDashboard' },
    { id: 'compare', icon: 'layers' },
    { id: 'export', icon: 'archive' },
  ]),
  settings: flow('settings', [
    { id: 'profile', icon: 'store' },
    { id: 'team', icon: 'users' },
    { id: 'roles', icon: 'shield' },
    { id: 'channels', icon: 'slidersHorizontal' },
    { id: 'save', icon: 'checkCircle' },
  ]),
};

export function resolveAppsFlow(
  moduleKey: string | null | undefined
): AppsFlowDefinition {
  if (!moduleKey) return SYSTEM_FLOW;
  const keyed = MODULE_FLOWS[moduleKey as keyof typeof MODULE_FLOWS];
  return keyed ?? SYSTEM_FLOW;
}
