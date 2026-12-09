import { NextResponse } from 'next/server';

import { db } from '@/lib/db';
import { visitorSeriesDays } from '@/lib/menu-qr-visit';
import { requireRestaurantSession } from '@/lib/restaurant/require-session';

export const runtime = 'nodejs';

function parseDays(raw: string | null): 7 | 15 | 30 {
  if (raw === '15') return 15;
  if (raw === '30') return 30;
  return 7;
}

export async function GET(req: Request) {
  const session = await requireRestaurantSession();
  if (!session.ok) return session.response;

  const restaurantId = session.ctx.restaurant.id;
  const days = parseDays(new URL(req.url).searchParams.get('days'));
  const dayKeys = visitorSeriesDays(days);
  const rangeStart = new Date(`${dayKeys[0]}T00:00:00.000Z`);

  try {
    const [productCount, categoryCount, visitorTotal, visitsInRange] =
      await Promise.all([
        db.menuItem.count({ where: { restaurantId } }),
        db.menuCategory.count({ where: { restaurantId } }),
        db.menuQrVisit.count({ where: { restaurantId } }),
        db.menuQrVisit.groupBy({
          by: ['visitDay'],
          where: {
            restaurantId,
            visitedAt: { gte: rangeStart },
          },
          _count: { _all: true },
        }),
      ]);

    const byDay = new Map(
      visitsInRange.map((row) => [row.visitDay, row._count._all])
    );
    const visitorSeries = dayKeys.map((date) => ({
      date,
      count: byDay.get(date) ?? 0,
    }));

    return NextResponse.json({
      data: {
        productCount,
        categoryCount,
        visitorTotal,
        days,
        visitorSeries,
      },
    });
  } catch (e) {
    console.error('free-dashboard', e);
    return NextResponse.json(
      { error: 'Failed to load free dashboard' },
      { status: 500 }
    );
  }
}
