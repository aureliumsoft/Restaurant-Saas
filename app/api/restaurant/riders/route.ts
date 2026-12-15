import { NextResponse } from 'next/server';
import { z } from 'zod';

import { db } from '@/lib/db';
import { requireRestaurantSession } from '@/lib/restaurant/require-session';

const createSchema = z.object({
  employeeId: z.string().uuid(),
  legalName: z.string().trim().min(1).max(160),
  idNumber: z.string().trim().max(80).optional().default(''),
  phone: z.string().trim().max(40).optional().default(''),
});

export async function GET() {
  const session = await requireRestaurantSession({
    moduleKey: 'delivery',
    action: 'access',
  });
  if (!session.ok) return session.response;
  const restaurantId = session.ctx.restaurant.id;
  const [riders, staff] = await Promise.all([
    db.rider.findMany({
      where: { restaurantId },
      orderBy: { legalName: 'asc' },
      include: {
        employee: { select: { id: true, user: { select: { name: true, email: true } } } },
      },
    }),
    db.employee.findMany({
      where: { restaurantId, rider: null },
      select: {
        id: true,
        user: { select: { name: true, email: true } },
      },
      orderBy: { createdAt: 'asc' },
    }),
  ]);
  return NextResponse.json({
    data: {
      riders: riders.map((rider) => ({
        id: rider.id,
        legalName: rider.legalName,
        idNumber: rider.idNumber,
        phone: rider.phone,
        onShift: rider.onShift,
        isActive: rider.isActive,
        staffName: rider.employee.user.name,
        staffEmail: rider.employee.user.email,
      })),
      staff: staff.map((employee) => ({
        id: employee.id,
        name: employee.user.name,
        email: employee.user.email,
      })),
    },
  });
}

export async function POST(req: Request) {
  const session = await requireRestaurantSession({
    moduleKey: 'delivery',
    action: 'edit',
  });
  if (!session.ok) return session.response;
  const parsed = createSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: 'Enter the rider legal name' }, { status: 400 });
  }
  const employee = await db.employee.findFirst({
    where: {
      id: parsed.data.employeeId,
      restaurantId: session.ctx.restaurant.id,
    },
    select: { id: true },
  });
  if (!employee) {
    return NextResponse.json({ error: 'Staff member not found' }, { status: 404 });
  }
  try {
    const rider = await db.rider.create({
      data: {
        restaurantId: session.ctx.restaurant.id,
        employeeId: employee.id,
        legalName: parsed.data.legalName,
        idNumber: parsed.data.idNumber,
        phone: parsed.data.phone,
      },
    });
    return NextResponse.json({ data: { id: rider.id } }, { status: 201 });
  } catch {
    return NextResponse.json(
      { error: 'That staff member is already a rider' },
      { status: 409 }
    );
  }
}
