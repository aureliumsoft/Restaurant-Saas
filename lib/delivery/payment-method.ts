export const CASH_ON_DELIVERY_METHOD = 'Cash on delivery';

export function isCashOnDeliveryMethod(method: string | null | undefined): boolean {
  const value = (method ?? '').trim().toLowerCase();
  return value === 'cash on delivery' || value === 'pay on delivery';
}
