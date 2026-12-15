import { NextResponse } from 'next/server';
import { z } from 'zod';

import { db } from '@/lib/db';
import { requireRestaurantSession } from '@/lib/restaurant/require-session';
import { resolveRouteParams } from '@/lib/resolve-route-id';

const patchSchema = z.object({
  legalName: z.string().trim().min(1).max(160).optional(),
  idNumber: z.string().trim().max(80).optional(),
  phone: z.string().trim().max(40).optional(),
  onShift: z.boolean().optional(),
  isActive: z.boolean().optional(),
});

export async function PATCH(
  req: Request,
  ctx: { params: Promise<{ riderId: string }> }
) {
  const session = await requireRestaurantSession({
    moduleKey: 'delivery',
    action: 'edit',
  });
  if (!session.ok) return session.response;
  const { riderId } = await resolveRouteParams(ctx.params, ['riderId']);
  const parsed = patchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success || !riderId) {
    return NextResponse.json({ error: 'Invalid rider' }, { status: 400 });
  }
  const existing = await db.rider.findFirst({
    where: { id: riderId, restaurantId: session.ctx.restaurant.id },
    select: { id: true },
  });
  if (!existing) {
    return NextResponse.json({ error: 'Rider not found' }, { status: 404 });
  }
  const data = await db.rider.update({
    where: { id: existing.id },
    data: parsed.data,
    select: {
      id: true,
      legalName: true,
      idNumber: true,
      phone: true,
      onShift: true,
      isActive: true,
    },
  });
  return NextResponse.json({ data });
}
