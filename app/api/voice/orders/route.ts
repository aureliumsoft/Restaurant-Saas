import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';

import { parseOrderIdempotencyKey } from '@/lib/order-idempotency-server';
import { voiceAgentAuthorized } from '@/lib/voice/agent-auth';
import {
  phoneOrderBodySchema,
  placePhoneOrder,
} from '@/lib/voice/place-phone-order';
import { resolveVoiceCallTarget } from '@/lib/voice/resolve-call-target';

export async function POST(req: NextRequest) {
  if (!process.env.VOICE_AGENT_SECRET?.trim()) {
    return NextResponse.json(
      { error: 'VOICE_AGENT_SECRET is not configured' },
      { status: 503 }
    );
  }
  if (!voiceAgentAuthorized(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const json = await req.json().catch(() => null);
  const parsed = phoneOrderBodySchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Invalid phone order', details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const target = await resolveVoiceCallTarget({
    restaurantSlug: parsed.data.restaurantSlug,
    calledNumber: parsed.data.calledNumber,
  });
  if ('error' in target) {
    return NextResponse.json({ error: target.error }, { status: target.status });
  }

  const placed = await placePhoneOrder({
    target,
    body: parsed.data,
    idempotencyKey: parseOrderIdempotencyKey(req),
  });
  if (!placed.ok) {
    if (placed.status === 200 && placed.result && !placed.result.ok && placed.result.response) {
      return placed.result.response;
    }
    return NextResponse.json({ error: placed.error }, { status: placed.status });
  }

  return NextResponse.json({ data: placed.order }, { status: 201 });
}
