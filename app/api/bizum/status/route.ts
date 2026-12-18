import { NextResponse } from 'next/server';

import { readBizumIntent } from '@/lib/bizum-intent';
import { requireRestaurantSession } from '@/lib/restaurant/require-session';

export const runtime = 'nodejs';

export async function GET(req: Request) {
  const session = await requireRestaurantSession();
  if (!session.ok) return session.response;

  const orderRef = new URL(req.url).searchParams.get('orderRef')?.trim() ?? '';
  if (!orderRef) {
    return NextResponse.json({ error: 'orderRef is required.' }, { status: 400 });
  }

  const intent = await readBizumIntent(orderRef);
  if (!intent || intent.restaurantId !== session.ctx.restaurant.id) {
    return NextResponse.json({ error: 'Bizum payment was not found.' }, { status: 404 });
  }

  const status =
    intent.status === 'paid' || intent.status === 'completed' || intent.status === 'consumed'
      ? 'paid'
      : intent.status === 'denied' || intent.status === 'failed'
        ? 'denied'
        : 'pending';
  return NextResponse.json({ orderRef, status });
}
