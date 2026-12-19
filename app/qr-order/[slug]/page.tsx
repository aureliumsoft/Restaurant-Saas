import { redirect } from 'next/navigation';

import { QrOrderUnavailable } from '@/components/qr-order/qr-order-unavailable';
import { db } from '@/lib/db';
import { qrOrderTableDeepLink } from '@/lib/qr-order-path';
import { resolveRouteId } from '@/lib/resolve-route-id';
import { encodeUrlId } from '@/lib/url-id';

type Props = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

function firstParam(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value[0]?.trim() ?? '';
  return value?.trim() ?? '';
}

/**
 * Legacy `/qr-order/[branchId]?tableID=` → slug path with encrypted ids.
 * The first segment is named `slug` so it matches `/qr-order/[slug]/...`.
 */
export default async function QrOrderLegacyBranchPage({
  params,
  searchParams,
}: Props) {
  const { slug: rawBranchId } = await params;
  const query = await searchParams;
  const branchId = resolveRouteId(decodeURIComponent(rawBranchId));
  const tableRaw =
    firstParam(query.tableID) ||
    firstParam(query.tableId) ||
    firstParam(query.table_id);
  const tableId = resolveRouteId(tableRaw);

  const branch = branchId
    ? await db.branch.findUnique({
        where: { id: branchId },
        select: {
          id: true,
          restaurant: { select: { slug: true } },
        },
      })
    : null;

  if (!branch?.restaurant?.slug || !tableId) {
    return <QrOrderUnavailable />;
  }

  const next = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (key === 'tableID' || key === 'tableId' || key === 'table_id') continue;
    const first = firstParam(value);
    if (first) next.set(key, first);
  }
  const qs = next.toString();
  redirect(
    `${qrOrderTableDeepLink(branch.restaurant.slug, branch.id, tableId, {
      branchUrlId: encodeUrlId(branch.id),
      tableUrlId: encodeUrlId(tableId),
    })}${qs ? `?${qs}` : ''}`
  );
}
