'use client';

import { ModulePremiumShell } from '@/components/premium/module-premium-shell';
import { PosLayoutShell } from '@/components/pos/pos-layout-shell';

export default function PosLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <PosLayoutShell>
      <ModulePremiumShell
        module="pos"
        className="flex h-full min-h-0 flex-1 flex-col"
      >
        {children}
      </ModulePremiumShell>
    </PosLayoutShell>
  );
}
