'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';

import { FreeDashboard } from '@/components/dashboard/free-dashboard';
import { useEntitlements } from '@/hooks/use-entitlements';

/** Free-only dashboard; other plans go to /dashboard. */
export function FreeDashboardGate() {
  const router = useRouter();
  const { loading, plan } = useEntitlements();
  const planId = plan?.planId;
  const isFree = planId === 'FREE';

  useEffect(() => {
    if (loading || !planId) return;
    if (!isFree) router.replace('/dashboard');
  }, [loading, planId, isFree, router]);

  if (loading || !planId) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  if (!isFree) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  return <FreeDashboard />;
}
