import { computeHaversineDistanceKm } from '@/lib/geo/distance';

/** Same gate the website uses when a branch has a delivery radius. */
export function deliveryRadiusBlockMessage(input: {
  radiusKm: number | null;
  branchLat: number | null;
  branchLng: number | null;
  customerLat: number | null | undefined;
  customerLng: number | null | undefined;
}): string | null {
  const { radiusKm, branchLat, branchLng, customerLat, customerLng } = input;
  if (radiusKm == null || branchLat == null || branchLng == null) return null;
  if (customerLat == null || customerLng == null) {
    return 'Please provide a valid delivery location on the map.';
  }
  const distanceKm = computeHaversineDistanceKm(
    branchLat,
    branchLng,
    customerLat,
    customerLng
  );
  if (distanceKm > radiusKm) {
    return `Delivery address is outside the allowed radius (${radiusKm} km).`;
  }
  return null;
}
