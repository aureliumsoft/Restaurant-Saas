'use client';

import { useEffect, useRef } from 'react';

/**
 * Plays `onNew` when ids appear that were not seen before.
 * First snapshot only primes the set (no sound on mount / reset).
 */
export function usePlayOnNewIds(
  ids: ReadonlyArray<string> | null | undefined,
  onNew: () => void,
  enabled = true,
  /** When this changes (e.g. branchId), re-prime without playing. */
  resetKey?: string | null
) {
  const knownRef = useRef<Set<string> | null>(null);
  const onNewRef = useRef(onNew);
  onNewRef.current = onNew;
  const enabledRef = useRef(enabled);
  enabledRef.current = enabled;

  useEffect(() => {
    knownRef.current = null;
  }, [resetKey]);

  // Stabilize array identity by content so callers can pass fresh arrays.
  const idsKey = ids == null ? null : ids.join('\0');

  useEffect(() => {
    if (!enabledRef.current) {
      knownRef.current = null;
      return;
    }
    if (idsKey == null || ids == null) return;

    const next = new Set(ids);
    const known = knownRef.current;
    if (known == null) {
      knownRef.current = next;
      return;
    }

    let arrived = false;
    for (const id of next) {
      if (!known.has(id)) {
        arrived = true;
        break;
      }
    }
    knownRef.current = next;
    if (arrived) onNewRef.current();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- idsKey tracks content
  }, [idsKey]);
}
