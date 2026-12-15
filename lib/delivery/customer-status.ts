const LABELS: Record<string, string> = {
  pending: 'Placed',
  making: 'Preparing',
  ready: 'Ready',
  assigned: 'Assigned',
  picked_up: 'Picked up',
  delivered: 'Delivered',
  failed: 'Failed',
  completed: 'Completed',
  complete: 'Completed',
  canceled: 'Canceled',
  cancelled: 'Canceled',
};

const I18N_KEYS: Record<string, string> = {
  pending: 'deliveryStatusPlaced',
  making: 'deliveryStatusPreparing',
  ready: 'deliveryStatusReady',
  assigned: 'deliveryStatusAssigned',
  picked_up: 'deliveryStatusPickedUp',
  delivered: 'deliveryStatusDelivered',
  failed: 'deliveryStatusFailed',
  completed: 'deliveryStatusCompleted',
  complete: 'deliveryStatusCompleted',
  canceled: 'deliveryStatusCanceled',
  cancelled: 'deliveryStatusCanceled',
};

/** i18n key for a customer-facing order status. */
export function customerOrderStatusI18nKey(status: string): string | null {
  return I18N_KEYS[status.trim().toLowerCase()] ?? null;
}

/** Customer-facing label for an order status string. */
export function customerOrderStatusLabel(status: string): string {
  const key = status.trim().toLowerCase();
  return LABELS[key] ?? status;
}

/** Label while a delivery is still in the kitchen (queued). */
export function customerDeliveryStatusLabel(
  orderStatus: string,
  deliveryStatus: string | null | undefined
): string {
  if (!deliveryStatus || deliveryStatus === 'QUEUED') {
    return customerOrderStatusLabel(orderStatus);
  }
  switch (deliveryStatus) {
    case 'READY':
      return 'Ready';
    case 'ASSIGNED':
      return 'Assigned';
    case 'PICKED_UP':
      return 'Picked up';
    case 'DELIVERED':
      return 'Delivered';
    case 'FAILED':
      return 'Failed';
    case 'CANCELED':
      return 'Canceled';
    default:
      return customerOrderStatusLabel(orderStatus);
  }
}
