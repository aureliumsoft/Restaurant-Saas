const STORAGE_KEY = 'foodluk_menu_visitor_id';

function randomId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID().replace(/-/g, '').slice(0, 32);
  }
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 14)}`;
}

/** Stable anonymous visitor id in localStorage (browser only). */
export function getOrCreateMenuVisitorId(): string {
  try {
    const existing = localStorage.getItem(STORAGE_KEY)?.trim();
    if (existing && existing.length >= 8) return existing.slice(0, 64);
    const id = randomId();
    localStorage.setItem(STORAGE_KEY, id);
    return id;
  } catch {
    return randomId();
  }
}

/** Fire-and-forget visit ping after public menu loads. */
export function pingMenuQrVisit(opts: {
  slug: string;
  branchUrlId: string;
}): void {
  if (typeof window === 'undefined') return;
  try {
    const visitorId = getOrCreateMenuVisitorId();
    void fetch('/api/public/menu-qr-visit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        slug: opts.slug,
        branchUrlId: opts.branchUrlId,
        visitorId,
      }),
      keepalive: true,
    }).catch(() => undefined);
  } catch {
    // ignore
  }
}
