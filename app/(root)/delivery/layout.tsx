'use client';

import { ModulePremiumShell } from '@/components/premium/module-premium-shell';

export default function DeliveryLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <ModulePremiumShell module="delivery">{children}</ModulePremiumShell>;
}
