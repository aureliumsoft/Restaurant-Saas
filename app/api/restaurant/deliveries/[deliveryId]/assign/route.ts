import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { z } from 'zod';

import { getBranchScopeFromRequest } from '@/lib/branch/branch-scope';
import { db } from '@/lib/db';
import { assignDeliveryRider } from '@/lib/delivery/service';
import { requireRestaurantSession } from '@/lib/restaurant/require-session';
import { assertModuleNotPaid } from '@/lib/subscription-plan-enforcement';
import { resolveRouteParams } from '@/lib/resolve-route-id';
import { publishOrderLifecycleUpdate } from '@/lib/realtime/publish';

const bodySchema = z.object({
  riderId: z.string().uuid(),
});

export async function POST(
  req: NextRequest,
  ctx: { params: Promise<{ deliveryId: string }> }
) {
  const session = await requireRestaurantSession({
    moduleKeys: ['delivery', 'pos'],
    action: 'edit',
  });
  if (!session.ok) return session.response;
  const planDenied = await assertModuleNotPaid(
    session.ctx.restaurant.id,
    'delivery',
    'Delivery'
  );
  if (planDenied) return planDenied;
  const { deliveryId } = await resolveRouteParams(ctx.params, ['deliveryId']);
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success || !deliveryId) {
    return NextResponse.json({ error: 'Choose a rider' }, { status: 400 });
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
    await assignDeliveryRider({
      restaurantId: session.ctx.restaurant.id,
      deliveryId,
      riderId: parsed.data.riderId,
      actorUserId: session.ctx.user.id,
    });
    publishOrderLifecycleUpdate({ restaurantId: session.ctx.restaurant.id });
    return NextResponse.json({ ok: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Could not assign rider';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
