'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';

import DashboardAnalytics from '@/components/dashboard/dashboard-analytics';
import { DashboardTrialBanner } from '@/components/dashboard/dashboard-trial-banner';
import ErrorBoundary from '@/components/toaster/toaster';
import { useEntitlements } from '@/hooks/use-entitlements';

/** Full analytics dashboard; Free plan redirects to /free-dashboard. */
export function DashboardPlanRedirect() {
  const router = useRouter();
  const { loading, plan } = useEntitlements();
  const planId = plan?.planId;
  const isFree = planId === 'FREE';

  useEffect(() => {
    if (loading || !planId) return;
    if (isFree) router.replace('/free-dashboard');
  }, [loading, planId, isFree, router]);

  if (loading || !planId || isFree) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="w-full space-y-6">
      <ErrorBoundary>
        <DashboardTrialBanner />
        <DashboardAnalytics />
      </ErrorBoundary>
    </div>
  );
}
