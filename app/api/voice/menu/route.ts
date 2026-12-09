import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';

import { voiceAgentAuthorized } from '@/lib/voice/agent-auth';
import { resolveVoiceCallTarget } from '@/lib/voice/resolve-call-target';
import { loadVoiceMenu } from '@/lib/voice/voice-menu';

export async function GET(req: NextRequest) {
  if (!process.env.VOICE_AGENT_SECRET?.trim()) {
    return NextResponse.json(
      { error: 'VOICE_AGENT_SECRET is not configured' },
      { status: 503 }
    );
  }
  if (!voiceAgentAuthorized(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const slug = req.nextUrl.searchParams.get('restaurantSlug');
  const calledNumber = req.nextUrl.searchParams.get('calledNumber');
  const target = await resolveVoiceCallTarget({
    restaurantSlug: slug,
    calledNumber,
  });
  if ('error' in target) {
    return NextResponse.json({ error: target.error }, { status: target.status });
  }

  const items = await loadVoiceMenu(target.restaurant.id, target.branch.id);
  return NextResponse.json({
    restaurant: target.restaurant,
    branch: target.branch,
    items,
  });
}
