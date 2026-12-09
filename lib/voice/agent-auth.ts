import { timingSafeEqual } from 'crypto';

import type { NextRequest } from 'next/server';

/** Shared secret between the local call agent and Foodluk. No cloud model key. */
export function voiceAgentAuthorized(req: NextRequest): boolean {
  const expected = process.env.VOICE_AGENT_SECRET?.trim() ?? '';
  if (!expected) return false;
  const header = req.headers.get('authorization') ?? '';
  const token = header.toLowerCase().startsWith('bearer ')
    ? header.slice(7).trim()
    : '';
  if (!token || token.length !== expected.length) return false;
  return timingSafeEqual(Buffer.from(token), Buffer.from(expected));
}
