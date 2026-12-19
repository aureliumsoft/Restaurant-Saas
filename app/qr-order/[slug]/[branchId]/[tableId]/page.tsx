import { redirect } from 'next/navigation';

import { FeatureDisabledScreen } from '@/components/common/feature-disabled-screen';
import { PlanUpgradeScreen } from '@/components/premium/plan-upgrade-screen';
import { QrOrderClient } from '@/components/qr-order/qr-order-client';
import { QrOrderUnavailable } from '@/components/qr-order/qr-order-unavailable';
import { db } from '@/lib/db';
import { getPublicModuleGate } from '@/lib/entitlements';
import { redirectToViewMenuIfPaid } from '@/lib/menu/redirect-blocked-public-menu';
import { qrOrderTableDeepLink } from '@/lib/qr-order-path';
import { resolveRouteId } from '@/lib/resolve-route-id';
import { encodeUrlId, isEncodedUrlId } from '@/lib/url-id';

type Props = {
  params: Promise<{ slug: string; branchId: string; tableId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

function firstParam(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value[0]?.trim() ?? '';
  return value?.trim() ?? '';
}

export default async function QrOrderTablePage({
  params,
  searchParams,
}: Props) {
  const raw = await params;
  const query = await searchParams;
  const slug = decodeURIComponent(raw.slug).trim();
  const branchSegment = decodeURIComponent(raw.branchId);
  const tableSegment = decodeURIComponent(raw.tableId);
  const branchId = resolveRouteId(branchSegment);
  const tableId = resolveRouteId(tableSegment);
  const branchUrlId = branchId ? encodeUrlId(branchId) : branchSegment;
  const tableUrlId = tableId ? encodeUrlId(tableId) : tableSegment;

  const branch = branchId
    ? await db.branch.findUnique({
        where: { id: branchId },
        select: {
          id: true,
          isActive: true,
          restaurantId: true,
          restaurant: {
            select: {
              slug: true,
              name: true,
              dineInEnabled: true,
              themePrimaryColor: true,
              logoUrl: true,
            },
          },
        },
      })
    : null;

  const restaurant = branch?.restaurant ?? null;

  const table = tableId
    ? await db.diningTable.findUnique({
        where: { id: tableId },
        select: { id: true, restaurantId: true, branchId: true },
      })
    : null;

  if (
    !branch ||
    !restaurant ||
    !branch.isActive ||
    !table ||
    table.restaurantId !== branch.restaurantId ||
    (table.branchId && table.branchId !== branch.id)
  ) {
    return <QrOrderUnavailable />;
  }

  const slugMismatch = restaurant.slug !== slug;
  const branchNeedsEncode = Boolean(branchId) && !isEncodedUrlId(branchSegment);
  const tableNeedsEncode = Boolean(tableId) && !isEncodedUrlId(tableSegment);
  if (slugMismatch || branchNeedsEncode || tableNeedsEncode) {
    const next = new URLSearchParams();
    for (const [key, value] of Object.entries(query)) {
      const first = firstParam(value);
      if (first) next.set(key, first);
    }
    const qs = next.toString();
    redirect(
      `${qrOrderTableDeepLink(restaurant.slug, branch.id, tableId, {
        branchUrlId,
        tableUrlId,
      })}${qs ? `?${qs}` : ''}`
    );
  }

  await redirectToViewMenuIfPaid(restaurant.slug, 'kiosk', branch.id);
  const planGate = await getPublicModuleGate(restaurant.slug, 'kiosk');
  if (planGate.found && planGate.paid) {
    return (
      <div className="qr-order-root">
        <PlanUpgradeScreen
          featureLabel="Kiosk"
          restaurantName={planGate.restaurantName ?? undefined}
        />
      </div>
    );
  }

  if (!restaurant.dineInEnabled) {
    return (
      <div className="qr-order-root">
        <FeatureDisabledScreen
          feature="kiosk"
          restaurantName={restaurant.name}
          homeUrl="/"
        />
      </div>
    );
  }

  return (
    <div className="qr-order-root">
      <QrOrderClient
        slug={restaurant.slug}
        restaurantName={restaurant.name}
        branchId={branch.id}
        branchUrlId={branchUrlId}
        tableId={tableId}
        tableUrlId={tableUrlId}
        themePrimaryColor={restaurant.themePrimaryColor}
        logoUrl={restaurant.logoUrl}
      />
    </div>
  );
}
