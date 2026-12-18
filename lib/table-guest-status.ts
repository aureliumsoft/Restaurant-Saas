/**
 * Guest/staff display status for a dine-in order on a table.
 * Kitchen ticket `completed` maps to Ready; staff `servedAt` → Served.
 */
export type TableOrderDisplayStatus =
  | 'held'
  | 'preparing'
  | 'ready'
  | 'served'
  | 'canceled';

export function tableOrderDisplayStatus(input: {
  orderStatus: string | null | undefined;
  kitchenStatus: string | null | undefined;
  kitchenSent: boolean;
  servedAt: Date | string | null | undefined;
}): TableOrderDisplayStatus {
  const order = String(input.orderStatus ?? '').trim().toLowerCase();
  if (
    order === 'canceled' ||
    order === 'cancelled' ||
    order === 'failed' ||
    order === 'cancel'
  ) {
    return 'canceled';
  }
  if (input.servedAt) return 'served';

  const kitchen = String(input.kitchenStatus ?? '').trim().toLowerCase();
  if (kitchen === 'completed' || kitchen === 'ready' || kitchen === 'complete') {
    return 'ready';
  }
  if (
    input.kitchenSent ||
    kitchen === 'pending' ||
    kitchen === 'making'
  ) {
    return 'preparing';
  }
  return 'held';
}
