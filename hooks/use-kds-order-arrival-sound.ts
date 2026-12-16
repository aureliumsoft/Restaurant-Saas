'use client';

import { useMemo } from 'react';

import { usePlayOnNewIds } from '@/hooks/use-play-on-new-ids';
import { playKdsArrivalSound } from '@/lib/order-arrival-sound';

/**
 * KDS: play the public KDS notification tune when a new kitchen ticket arrives.
 */
export function useKdsOrderArrivalSound(
  ticketIds: ReadonlyArray<string> | null | undefined,
  enabled = true
) {
  const ids = useMemo(
    () => (ticketIds == null ? null : [...ticketIds]),
    [ticketIds]
  );
  usePlayOnNewIds(ids, playKdsArrivalSound, enabled);
}
