import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { z } from 'zod';

import { recordMenuQrVisit } from '@/lib/menu-qr-visit';

export const runtime = 'nodejs';

const bodySchema = z.object({
  slug: z.string().trim().min(1).max(120).optional(),
  restaurantId: z.string().trim().min(1).max(64).optional(),
  branchUrlId: z.string().trim().min(1).max(200).optional(),
  visitorId: z.string().trim().min(8).max(64),
});

/** Record an anonymous menu QR / view-menu visit (one per visitor per day). */
export async function POST(req: NextRequest) {
  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }

  const parsed = bodySchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid body' }, { status: 400 });
  }

  const { slug, restaurantId, branchUrlId, visitorId } = parsed.data;
  if (!slug && !restaurantId) {
    return NextResponse.json(
      { error: 'slug or restaurantId required' },
      { status: 400 }
    );
  }

  try {
    const result = await recordMenuQrVisit({
      slug,
      restaurantId,
      branchUrlId,
      visitorId,
      userAgent: req.headers.get('user-agent'),
    });
    if (!result) {
      return NextResponse.json({ error: 'Restaurant not found' }, { status: 404 });
    }
    return NextResponse.json({
      data: { ok: true, created: result.created },
    });
  } catch (e) {
    console.error('menu-qr-visit', e);
    return NextResponse.json({ error: 'Failed to record visit' }, { status: 500 });
  }
}
