import { NextResponse } from 'next/server';
import { z } from 'zod';

import { recordRiderPayment } from '@/lib/delivery/service';
import { requireRestaurantSession } from '@/lib/restaurant/require-session';
import { resolveRouteParams } from '@/lib/resolve-route-id';

const bodySchema = z.object({
  amount: z.number().finite().positive(),
});

export async function POST(
  req: Request,
  ctx: { params: Promise<{ riderId: string }> }
) {
  const session = await requireRestaurantSession({
    moduleKey: 'delivery',
    action: 'edit',
  });
  if (!session.ok) return session.response;
  const { riderId } = await resolveRouteParams(ctx.params, ['riderId']);
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success || !riderId) {
    return NextResponse.json({ error: 'Enter the amount paid' }, { status: 400 });
  }
  try {
    await recordRiderPayment({
      restaurantId: session.ctx.restaurant.id,
      riderId,
      amount: parsed.data.amount,
      actorUserId: session.ctx.user.id,
    });
    return NextResponse.json({ ok: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Could not record payment';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
