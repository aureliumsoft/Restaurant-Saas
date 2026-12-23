'use client';

import { useMemo } from 'react';

import { useKioskPendingCash } from '@/hooks/use-kiosk-pending-cash';
import { useOpenTableOrders } from '@/hooks/use-open-table-orders';
import { usePlayOnNewIds } from '@/hooks/use-play-on-new-ids';
import { usePosWorkingOrders } from '@/hooks/use-pos-working-orders';
import { playPosArrivalSound } from '@/lib/order-arrival-sound';

/**
 * POS: play the public POS notification tune when a new website / kiosk /
 * working / table order appears for the active branch.
 */
export function usePosOrderArrivalSound(branchId: string | null) {
  const { orders: working, loading: workingLoading } =
    usePosWorkingOrders(branchId);
  const { orders: kiosk, loading: kioskLoading } =
    useKioskPendingCash(branchId);
  const { cards: tableCards, loading: tableLoading } =
    useOpenTableOrders(branchId);

  const ready =
    Boolean(branchId) && !workingLoading && !kioskLoading && !tableLoading;

  const ids = useMemo(() => {
    if (!ready) return null;
    return [
      ...working.map((o) => `w:${o.id}`),
      ...kiosk.map((o) => `k:${o.id}`),
      ...tableCards.flatMap((card) =>
        card.orders.map((o) => `t:${o.id}`)
      ),
    ];
  }, [ready, working, kiosk, tableCards]);

  usePlayOnNewIds(ids, playPosArrivalSound, ready, branchId);
}
