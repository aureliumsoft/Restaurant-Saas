import { urlSegment } from '@/lib/url-segment';

/** Guest QR ordering app: `/qr-order/[slug]/[branchId]/[tableId]`. */
export function qrOrderTableDeepLink(
  slug: string,
  branchId: string,
  tableId: string,
  opts?: {
    branchUrlId?: string | null;
    tableUrlId?: string | null;
  }
): string {
  const restaurantSlug = encodeURIComponent(slug.trim());
  const branchSeg = encodeURIComponent(
    urlSegment(branchId, opts?.branchUrlId)
  );
  const tableSeg = encodeURIComponent(urlSegment(tableId, opts?.tableUrlId));
  return `/qr-order/${restaurantSlug}/${branchSeg}/${tableSeg}`;
}

export function qrOrderTableAbsoluteUrl(
  origin: string,
  slug: string,
  branchId: string,
  tableId: string,
  opts?: {
    branchUrlId?: string | null;
    tableUrlId?: string | null;
  }
): string {
  const path = qrOrderTableDeepLink(slug, branchId, tableId, opts);
  return `${origin.replace(/\/$/, '')}${path}`;
}

export function qrOrderCartStorageKey(
  slug: string,
  branchId: string,
  tableId: string
) {
  return `qr-order-cart:${slug}:${branchId}:${tableId}`;
}

export function parseQrOrderTableId(
  searchParams: URLSearchParams | { get(name: string): string | null }
): string | null {
  const raw =
    searchParams.get('tableID')?.trim() ||
    searchParams.get('tableId')?.trim() ||
    searchParams.get('table_id')?.trim() ||
    null;
  return raw || null;
}
