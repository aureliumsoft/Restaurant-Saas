import { db } from '@/lib/db';

export type VoiceBranch = {
  id: string;
  name: string;
  address: string | null;
  phone: string | null;
};

export type VoiceRestaurant = {
  id: string;
  name: string;
  slug: string;
  currencyCode: string;
  deliveryEnabled: boolean;
};

export type VoiceCallTarget = {
  restaurant: VoiceRestaurant;
  branch: VoiceBranch;
};

function digitsOnly(value: string): string {
  return value.replace(/\D/g, '');
}

function phonesMatch(stored: string | null | undefined, called: string): boolean {
  const a = digitsOnly(stored ?? '');
  const b = digitsOnly(called);
  if (a.length < 8 || b.length < 8) return false;
  const width = Math.min(a.length, b.length, 10);
  return a.slice(-width) === b.slice(-width);
}

const restaurantSelect = {
  id: true,
  name: true,
  slug: true,
  currencyCode: true,
  deliveryEnabled: true,
} as const;

const branchSelect = {
  id: true,
  name: true,
  address: true,
  phone: true,
  isActive: true,
  planQuotaLocked: true,
} as const;

function usableBranch<T extends { isActive: boolean; planQuotaLocked: boolean }>(
  branch: T
): boolean {
  return branch.isActive && !branch.planQuotaLocked;
}

export async function resolveVoiceCallTarget(input: {
  restaurantSlug?: string | null;
  calledNumber?: string | null;
}): Promise<VoiceCallTarget | { error: string; status: number }> {
  const slug = input.restaurantSlug?.trim() ?? '';
  const calledNumber = input.calledNumber?.trim() ?? '';

  if (!slug && !calledNumber) {
    return {
      status: 400,
      error: 'restaurantSlug or calledNumber is required',
    };
  }

  if (slug) {
    const restaurant = await db.restaurant.findUnique({
      where: { slug },
      select: {
        ...restaurantSelect,
        branches: { select: branchSelect, orderBy: { createdAt: 'asc' } },
      },
    });
    if (!restaurant) {
      return { status: 404, error: 'Restaurant not found' };
    }
    const open = restaurant.branches.filter(usableBranch);
    const matched = calledNumber
      ? open.find((branch) => phonesMatch(branch.phone, calledNumber))
      : undefined;
    const branch = matched ?? open[0];
    if (!branch) {
      return { status: 400, error: 'This restaurant has no active branch' };
    }
    return {
      restaurant: {
        id: restaurant.id,
        name: restaurant.name,
        slug: restaurant.slug,
        currencyCode: restaurant.currencyCode,
        deliveryEnabled: restaurant.deliveryEnabled,
      },
      branch: {
        id: branch.id,
        name: branch.name,
        address: branch.address,
        phone: branch.phone,
      },
    };
  }

  const branches = await db.branch.findMany({
    where: {
      isActive: true,
      planQuotaLocked: false,
      phone: { not: null },
    },
    select: {
      ...branchSelect,
      restaurant: { select: restaurantSelect },
    },
  });
  const match = branches.find((branch) =>
    phonesMatch(branch.phone, calledNumber)
  );
  if (!match) {
    return {
      status: 404,
      error: 'No restaurant branch matches that phone number',
    };
  }
  return {
    restaurant: match.restaurant,
    branch: {
      id: match.id,
      name: match.name,
      address: match.address,
      phone: match.phone,
    },
  };
}
