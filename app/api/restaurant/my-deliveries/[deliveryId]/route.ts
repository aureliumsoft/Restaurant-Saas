import { NextResponse } from 'next/server';
import { z } from 'zod';

import { riderAdvanceDelivery } from '@/lib/delivery/service';
import { requireRestaurantSession } from '@/lib/restaurant/require-session';
import { publishOrderLifecycleUpdate } from '@/lib/realtime/publish';
import { resolveRouteParams } from '@/lib/resolve-route-id';

const bodySchema = z.object({
  action: z.enum(['PICKED_UP', 'DELIVERED', 'FAILED']),
  cashCollected: z.number().finite().min(0).optional(),
  note: z.string().trim().max(300).optional(),
});

export async function POST(
  req: Request,
  ctx: { params: Promise<{ deliveryId: string }> }
) {
  const session = await requireRestaurantSession({
    moduleKey: 'delivery',
    action: 'access',
  });
  if (!session.ok) return session.response;
  const { deliveryId } = await resolveRouteParams(ctx.params, ['deliveryId']);
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success || !deliveryId) {
    return NextResponse.json({ error: 'Invalid stop update' }, { status: 400 });
  }
  try {
    await riderAdvanceDelivery({
      restaurantId: session.ctx.restaurant.id,
      deliveryId,
      actorUserId: session.ctx.user.id,
      next: parsed.data.action,
      cashCollected: parsed.data.cashCollected,
      note: parsed.data.note,
    });
    publishOrderLifecycleUpdate({ restaurantId: session.ctx.restaurant.id });
    return NextResponse.json({ ok: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Could not update the stop';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
