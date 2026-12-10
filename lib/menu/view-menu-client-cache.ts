import type { ViewMenuProduct } from '@/lib/menu/view-menu';

export type ViewMenuProductPayload = ViewMenuProduct & {
  restaurantName: string;
  branchName: string;
  currencyCode: string;
  countryCode: string;
};

const DETAIL_TTL_MS = 2 * 60 * 60 * 1000;

type CacheEntry = {
  data: ViewMenuProductPayload;
  expiresAt: number;
};

const memoryCache = new Map<string, CacheEntry>();
const inflight = new Map<string, Promise<ViewMenuProductPayload | null>>();

function cacheKey(slug: string, branchUrlId: string, itemUrlId: string) {
  return `${slug}|${branchUrlId}|${itemUrlId}`;
}

function buildUrl(slug: string, branchUrlId: string, itemUrlId: string) {
  const params = new URLSearchParams({
    slug,
    branchId: branchUrlId,
  });
  return `/api/public/view-menu/items/${encodeURIComponent(itemUrlId)}?${params.toString()}`;
}

export function peekViewMenuProduct(
  slug: string,
  branchUrlId: string,
  itemUrlId: string
): ViewMenuProductPayload | null {
  const key = cacheKey(slug, branchUrlId, itemUrlId);
  const hit = memoryCache.get(key);
  if (!hit) return null;
  if (Date.now() > hit.expiresAt) {
    memoryCache.delete(key);
    return null;
  }
  return hit.data;
}

function writeCache(
  slug: string,
  branchUrlId: string,
  itemUrlId: string,
  data: ViewMenuProductPayload
) {
  memoryCache.set(cacheKey(slug, branchUrlId, itemUrlId), {
    data,
    expiresAt: Date.now() + DETAIL_TTL_MS,
  });
  try {
    sessionStorage.setItem(
      `foodluk-view-menu-product:${cacheKey(slug, branchUrlId, itemUrlId)}`,
      JSON.stringify({ data, expiresAt: Date.now() + DETAIL_TTL_MS })
    );
  } catch {
    // Quota / private mode — memory cache still helps.
  }
}

function readSession(
  slug: string,
  branchUrlId: string,
  itemUrlId: string
): ViewMenuProductPayload | null {
  if (typeof sessionStorage === 'undefined') return null;
  try {
    const raw = sessionStorage.getItem(
      `foodluk-view-menu-product:${cacheKey(slug, branchUrlId, itemUrlId)}`
    );
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CacheEntry;
    if (!parsed?.data || Date.now() > parsed.expiresAt) return null;
    memoryCache.set(cacheKey(slug, branchUrlId, itemUrlId), parsed);
    return parsed.data;
  } catch {
    return null;
  }
}

export async function fetchViewMenuProduct(
  slug: string,
  branchUrlId: string,
  itemUrlId: string
): Promise<ViewMenuProductPayload | null> {
  const cached =
    peekViewMenuProduct(slug, branchUrlId, itemUrlId) ??
    readSession(slug, branchUrlId, itemUrlId);
  if (cached) return cached;

  const key = cacheKey(slug, branchUrlId, itemUrlId);
  const pending = inflight.get(key);
  if (pending) return pending;

  const request = (async () => {
    const res = await fetch(buildUrl(slug, branchUrlId, itemUrlId), {
      cache: 'default',
    });
    if (!res.ok) return null;
    const body = (await res.json()) as { data?: ViewMenuProductPayload };
    const data = body.data ?? null;
    if (data) writeCache(slug, branchUrlId, itemUrlId, data);
    return data;
  })().finally(() => {
    inflight.delete(key);
  });

  inflight.set(key, request);
  return request;
}

/** Warm detail cache from menu cards (pointer / focus). */
export function prefetchViewMenuProduct(
  slug: string,
  branchUrlId: string,
  itemUrlId: string
) {
  if (
    peekViewMenuProduct(slug, branchUrlId, itemUrlId) ||
    readSession(slug, branchUrlId, itemUrlId)
  ) {
    return;
  }
  void fetchViewMenuProduct(slug, branchUrlId, itemUrlId);
}
