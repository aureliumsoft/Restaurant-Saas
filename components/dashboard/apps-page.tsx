'use client';

import Link from 'next/link';
import { Crown, LayoutGrid, Loader2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useMemo } from 'react';

import { PremiumCrown } from '@/components/premium/premium-crown';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { DASHBOARD_MODULES } from '@/constant/dashboardModules';
import { MODULE_ICONS } from '@/constant/navbarMenu';
import { useEntitlements } from '@/hooks/use-entitlements';
import { entitlementModuleForNav } from '@/lib/entitlements';
import { dashboardModuleTitleKey } from '@/lib/dashboard-nav-i18n';

const HIDDEN_FROM_APPS = new Set([
  'dashboard',
  'apps',
  'menu',
  'categories',
  'product',
  'settings',
]);

export function AppsPage() {
  const { t } = useTranslation();
  const { loading, isPaid } = useEntitlements();

  const apps = useMemo(() => {
    return DASHBOARD_MODULES.filter((m) => {
      if (HIDDEN_FROM_APPS.has(m.moduleKey)) return false;
      const entKey = entitlementModuleForNav(m.moduleKey);
      if (!entKey) return true;
      return isPaid(entKey);
    });
  }, [isPaid]);

  if (loading) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="w-full space-y-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight">
          <LayoutGrid className="h-6 w-6" aria-hidden />
          {t('dashboard.apps.title', { defaultValue: 'Apps' })}
        </h1>
        <p className="text-sm text-muted-foreground">
          {t('dashboard.apps.subtitle', {
            defaultValue:
              'Upgrade to unlock these modules. Locked features for your current plan.',
          })}
        </p>
      </div>

      {apps.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {t('dashboard.apps.empty', {
            defaultValue: 'No locked apps for this plan.',
          })}
        </p>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {apps.map((m) => {
            const Icon = MODULE_ICONS[m.moduleKey];
            const title = t(dashboardModuleTitleKey(m.moduleKey));
            return (
              <Card key={m.moduleKey} className="relative overflow-hidden">
                <CardHeader className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-muted">
                      {Icon ? <Icon className="h-5 w-5" aria-hidden /> : null}
                    </span>
                    <Badge
                      variant="outline"
                      className="gap-1 border-amber-300 text-amber-800 dark:text-amber-200"
                    >
                      <Crown className="h-3 w-3" aria-hidden />
                      {t('dashboard.apps.locked', { defaultValue: 'Locked' })}
                    </Badge>
                  </div>
                  <div>
                    <CardTitle className="text-base">{title}</CardTitle>
                    <CardDescription>
                      {t('dashboard.apps.cardHint', {
                        defaultValue: 'Included on higher plans',
                      })}
                    </CardDescription>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button asChild size="sm" className="rounded-xl">
                      <Link href={m.path}>
                        {t('dashboard.apps.open', { defaultValue: 'Open' })}
                      </Link>
                    </Button>
                    <Button
                      asChild
                      size="sm"
                      variant="outline"
                      className="rounded-xl"
                    >
                      <Link href="/pricing">
                        {t('premium.upgrade', { defaultValue: 'Upgrade' })}
                      </Link>
                    </Button>
                    <span className="ml-auto">
                      <PremiumCrown size="sm" />
                    </span>
                  </div>
                </CardHeader>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
