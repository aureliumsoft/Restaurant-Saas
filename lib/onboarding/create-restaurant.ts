import { db } from '@/lib/db';
import { ensurePresetRolesAndOwnerEmployee } from '@/lib/restaurant-roles';

export async function createRestaurantWithDefaults(opts: {
  name: string;
  subdomain: string;
  ownerUserId: string;
}) {
  const restaurant = await db.restaurant.create({
    data: {
      name: opts.name,
      slug: opts.subdomain,
      subdomain: opts.subdomain,
      ownerId: opts.ownerUserId,
    },
  });

  await ensurePresetRolesAndOwnerEmployee(restaurant.id, opts.ownerUserId);

  // Default Free plan: active with no registration fee; dashboard accessible.
  await db.restaurantSubscription.upsert({
    where: { restaurantId: restaurant.id },
    create: {
      restaurantId: restaurant.id,
      plan: 'FREE',
      status: 'ACTIVE',
      trialEndsAt: null,
      currentPeriodEnd: null,
      autoRenew: false,
      registrationFeePaid: false,
    },
    update: {},
  });

  return restaurant;
}
