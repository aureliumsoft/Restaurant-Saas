import { NextResponse } from 'next/server';
import { z } from 'zod';

import { db } from '@/lib/db';
import { requireRestaurantSession } from '@/lib/restaurant/require-session';

const bodySchema = z.object({
  codEnabled: z.boolean().optional(),
  riderPayPerKm: z.number().finite().min(0).max(10000).optional(),
});

export async function GET() {
  const session = await requireRestaurantSession({
    moduleKey: 'delivery',
    action: 'access',
  });
  if (!session.ok) return session.response;
  const row = await db.restaurant.findUnique({
    where: { id: session.ctx.restaurant.id },
    select: { codEnabled: true, riderPayPerKm: true },
  });
  return NextResponse.json({ data: row });
}

export async function PUT(req: Request) {
  const session = await requireRestaurantSession({
    moduleKey: 'delivery',
    action: 'edit',
  });
  if (!session.ok) return session.response;
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid delivery settings' }, { status: 400 });
  }
  const data = await db.restaurant.update({
    where: { id: session.ctx.restaurant.id },
    data: parsed.data,
    select: { codEnabled: true, riderPayPerKm: true },
  });
  return NextResponse.json({ data });
}
