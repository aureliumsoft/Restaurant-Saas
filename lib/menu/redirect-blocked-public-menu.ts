import { redirect } from 'next/navigation';

import { getPublicModuleGate } from '@/lib/entitlements';
import type { ModuleKey } from '@/lib/entitlements/types';
import { viewMenuPathForSlug } from '@/lib/menu/view-menu';

/**
 * Lower plans lock website ordering and kiosk. Guests go to the view-only menu
 * instead of the upgrade screen. Returns only when the module is included.
 */
export async function redirectToViewMenuIfPaid(
  slug: string,
  moduleKey: ModuleKey,
  preferredBranchId?: string | null
) {
  const gate = await getPublicModuleGate(slug, moduleKey);
  if (!gate.found || !gate.paid) return;
  const path = await viewMenuPathForSlug(slug, preferredBranchId);
  if (path) redirect(path);
}
