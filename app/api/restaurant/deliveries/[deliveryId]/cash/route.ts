import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { z } from 'zod';

import { getBranchScopeFromRequest } from '@/lib/branch/branch-scope';
import { db } from '@/lib/db';
import { recordAdditionalDeliveryCash } from '@/lib/delivery/service';
import { requireRestaurantSession } from '@/lib/restaurant/require-session';
import { resolveRouteParams } from '@/lib/resolve-route-id';

const bodySchema = z.object({
  amount: z.number().finite().positive(),
});

export async function POST(
  req: NextRequest,
  ctx: { params: Promise<{ deliveryId: string }> }
) {
  const session = await requireRestaurantSession({
    moduleKey: 'delivery',
    action: 'edit',
  });
  if (!session.ok) return session.response;
  const { deliveryId } = await resolveRouteParams(ctx.params, ['deliveryId']);
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success || !deliveryId) {
    return NextResponse.json({ error: 'Enter the cash collected' }, { status: 400 });
  }
  const existing = await db.delivery.findFirst({
    where: { id: deliveryId, restaurantId: session.ctx.restaurant.id },
    select: { branchId: true },
  });
  if (!existing) {
    return NextResponse.json({ error: 'Delivery not found' }, { status: 404 });
  }
  const scope = await getBranchScopeFromRequest(
    req,
    session.ctx.user.id,
    session.ctx.restaurant.id
  );
  if (scope?.activeBranchId && existing.branchId !== scope.activeBranchId) {
    return NextResponse.json(
      { error: 'This order is for another branch' },
      { status: 403 }
    );
  }
  try {
    await recordAdditionalDeliveryCash({
      restaurantId: session.ctx.restaurant.id,
      deliveryId,
      amount: parsed.data.amount,
      actorUserId: session.ctx.user.id,
    });
    return NextResponse.json({ ok: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Could not record the cash';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
