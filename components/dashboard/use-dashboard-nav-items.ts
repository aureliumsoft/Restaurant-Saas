'use client';

import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';

import { useEntitlements } from '@/hooks/use-entitlements';
import { useStaffPermissions } from '@/hooks/use-staff-permissions';
import { entitlementModuleForNav } from '@/lib/entitlements';
import {
  navGroupsForPermissions,
  navItemsForPermissions,
  type DashboardNavGroup,
} from '@/lib/dashboard-nav';
import { dashboardModuleTitleKey } from '@/lib/dashboard-nav-i18n';
import type { NavItem } from '@/types/Navbar';

/** Core Free sidebar modules (paid modules move to Apps). */
const FREE_SIDEBAR_KEYS = new Set([
  'dashboard',
  'apps',
  'menu',
  'categories',
  'product',
  'settings',
]);

function translateNavItems(
  items: NavItem[],
  t: (key: string) => string
): NavItem[] {
  return items.map((item) =>
    item.moduleKey
      ? { ...item, title: t(dashboardModuleTitleKey(item.moduleKey)) }
      : item
  );
}

function withPremiumFlags(
  items: NavItem[],
  isPaid: (key: string) => boolean
): NavItem[] {
  return items.map((item) => {
    if (!item.moduleKey) return item;
    if (item.moduleKey === 'apps') return { ...item, premium: false };
    const entKey = entitlementModuleForNav(item.moduleKey);
    if (!entKey) return item;
    return { ...item, premium: isPaid(entKey) };
  });
}

function adaptForFreePlan(items: NavItem[]): NavItem[] {
  return items
    .filter((item) => item.moduleKey && FREE_SIDEBAR_KEYS.has(item.moduleKey))
    .map((item) => {
      if (item.moduleKey === 'dashboard') {
        return { ...item, path: '/free-dashboard', premium: false };
      }
      return { ...item, premium: false };
    });
}

/**
 * Nav stays visible for Paid modules and when order-channel toggles are off.
 * Paid modules get `premium: true` (crown in sidebar).
 * Free plan: only core modules + Apps; paid modules leave the sidebar.
 * Apps is shown for all plans (after Settings).
 */
export function useDashboardNavGroups(): DashboardNavGroup[] {
  const { t } = useTranslation();
  const { permissions, loading } = useStaffPermissions();
  const { isPaid, loading: entLoading, plan } = useEntitlements();
  const isFree = plan?.planId === 'FREE';

  return useMemo(() => {
    if (loading || entLoading) return [];
    const groups = navGroupsForPermissions(permissions);
    return groups
      .map((group) => {
        let items = translateNavItems(
          withPremiumFlags(group.items, isPaid),
          t
        );
        if (isFree) {
          items = adaptForFreePlan(items);
        }
        return { ...group, items };
      })
      .filter((group) => group.items.length > 0);
  }, [loading, entLoading, permissions, isPaid, isFree, t]);
}

export function useDashboardNavItems(): NavItem[] {
  const { t } = useTranslation();
  const { permissions, loading } = useStaffPermissions();
  const { isPaid, loading: entLoading, plan } = useEntitlements();
  const isFree = plan?.planId === 'FREE';

  return useMemo(() => {
    if (loading || entLoading) return [];
    let items = translateNavItems(
      withPremiumFlags(navItemsForPermissions(permissions), isPaid),
      t
    );
    if (isFree) {
      items = adaptForFreePlan(items);
    }
    return items;
  }, [loading, entLoading, permissions, isPaid, isFree, t]);
}
