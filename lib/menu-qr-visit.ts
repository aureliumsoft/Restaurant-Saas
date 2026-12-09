import { db } from '@/lib/db';
import { resolveRouteId } from '@/lib/resolve-route-id';

const VISITOR_ID_MAX = 64;

/** UTC calendar day key for MenuQrVisit unique constraint. */
export function utcVisitDay(d = new Date()): string {
  return d.toISOString().slice(0, 10);
}

export function normalizeVisitorId(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const id = raw.trim().slice(0, VISITOR_ID_MAX);
  if (id.length < 8) return null;
  return id;
}

export async function recordMenuQrVisit(opts: {
  slug?: string | null;
  restaurantId?: string | null;
  branchUrlId?: string | null;
  visitorId: string;
  userAgent?: string | null;
}): Promise<{ created: boolean; restaurantId: string } | null> {
  const visitorId = normalizeVisitorId(opts.visitorId);
  if (!visitorId) return null;

  let restaurantId = opts.restaurantId?.trim() || null;
  if (!restaurantId && opts.slug?.trim()) {
    const restaurant = await db.restaurant.findUnique({
      where: { slug: opts.slug.trim() },
      select: { id: true },
    });
    restaurantId = restaurant?.id ?? null;
  }
  if (!restaurantId) return null;

  const branchId = opts.branchUrlId
    ? resolveRouteId(opts.branchUrlId)
    : null;
  const visitDay = utcVisitDay();
  const userAgent = opts.userAgent?.trim().slice(0, 500) || null;

  try {
    await db.menuQrVisit.create({
      data: {
        restaurantId,
        branchId: branchId || null,
        visitorId,
        visitDay,
        userAgent,
      },
    });
    return { created: true, restaurantId };
  } catch (e) {
    // Unique conflict = already visited today — treat as success.
    const code =
      e && typeof e === 'object' && 'code' in e
        ? String((e as { code?: string }).code)
        : '';
    if (code === 'P2002') {
      return { created: false, restaurantId };
    }
    throw e;
  }
}

export function visitorSeriesDays(days: 7 | 15 | 30): string[] {
  const out: string[] = [];
  const now = new Date();
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - i)
    );
    out.push(d.toISOString().slice(0, 10));
  }
  return out;
}
