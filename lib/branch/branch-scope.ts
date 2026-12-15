import type { NextRequest } from 'next/server';
import { Prisma } from '@prisma/client';

import { resolveBranchTimeZone } from '@/lib/branch-timezone';
import { db } from '@/lib/db';
import { RESTAURANT_ROLE_SLUG } from '@/lib/restaurant-roles';
import { resolveRouteId } from '@/lib/resolve-route-id';
import { withUrlIds } from '@/lib/with-url-id';

export type BranchOption = {
  id: string;
  urlId: string;
  name: string;
  address: string | null;
  phone: string | null;
  timeZone: string;
};

export type BranchScope = {
  restaurantId: string;
  /** Branches the user may view/switch to. */
  allowedBranchIds: string[];
  /** Currently active branch for filtering (null = no filter / legacy). */
  activeBranchId: string | null;
  canSwitchBranch: boolean;
  isOwnerOrAdmin: boolean;
  branches: BranchOption[];
};

export function branchCookieName(restaurantId: string) {
  return `rs_branch_${restaurantId}`;
}

export function readActiveBranchCookie(
  req: NextRequest,
  restaurantId: string
): string | null {
  const raw = req.cookies.get(branchCookieName(restaurantId))?.value?.trim();
  return raw && raw.length > 0 ? raw : null;
}

export async function userIsOwnerOrAdmin(
  userId: string,
  restaurantId: string
): Promise<boolean> {
  const restaurant = await db.restaurant.findUnique({
    where: { id: restaurantId },
    select: { ownerId: true },
  });
  if (!restaurant) return false;
  if (restaurant.ownerId === userId) return true;

  const employee = await db.employee.findUnique({
    where: { userId_restaurantId: { userId, restaurantId } },
    select: { role: { select: { slug: true } } },
  });
  return (
    employee?.role.slug === RESTAURANT_ROLE_SLUG.ADMIN ||
    employee?.role.slug === RESTAURANT_ROLE_SLUG.OWNER
  );
}

export async function getEmployeeAssignedBranchIds(
  userId: string,
  restaurantId: string
): Promise<string[]> {
  const employee = await db.employee.findUnique({
    where: { userId_restaurantId: { userId, restaurantId } },
    select: {
      branches: { select: { branchId: true } },
    },
  });
  return employee?.branches.map((b) => b.branchId) ?? [];
}

export async function resolveBranchScope(
  userId: string,
  restaurantId: string,
  activeBranchIdFromRequest: string | null
): Promise<BranchScope | null> {
  const restaurant = await db.restaurant.findUnique({
    where: { id: restaurantId },
    select: { countryCode: true },
  });
  const branches = (
    await db.branch.findMany({
      where: { restaurantId, isActive: true },
      orderBy: { name: 'asc' },
      select: {
        id: true,
        name: true,
        address: true,
        phone: true,
        timeZone: true,
      },
    })
  ).map((branch) => ({
    ...branch,
    timeZone: resolveBranchTimeZone(branch.timeZone, restaurant?.countryCode),
  }));

  if (branches.length === 0) {
    return {
      restaurantId,
      allowedBranchIds: [],
      activeBranchId: null,
      canSwitchBranch: false,
      isOwnerOrAdmin: await userIsOwnerOrAdmin(userId, restaurantId),
      branches: [],
    };
  }

  const isOwnerOrAdmin = await userIsOwnerOrAdmin(userId, restaurantId);
  const assignedIds = await getEmployeeAssignedBranchIds(userId, restaurantId);

  const allowedBranchIds = isOwnerOrAdmin
    ? branches.map((b) => b.id)
    : assignedIds.filter((id) => branches.some((b) => b.id === id));

  /** Only owner/admin may switch branches in the dashboard header. */
  const canSwitchBranch = isOwnerOrAdmin && branches.length > 1;

  const preferredBranchId = isOwnerOrAdmin ? activeBranchIdFromRequest : null;

  let activeBranchId: string | null = null;
  if (
    preferredBranchId &&
    allowedBranchIds.includes(preferredBranchId)
  ) {
    activeBranchId = preferredBranchId;
  } else if (allowedBranchIds.length === 1) {
    activeBranchId = allowedBranchIds[0] ?? null;
  } else if (!isOwnerOrAdmin && allowedBranchIds.length > 0) {
    activeBranchId = allowedBranchIds[0] ?? null;
  } else if (isOwnerOrAdmin && allowedBranchIds.length > 0) {
    activeBranchId = allowedBranchIds[0] ?? null;
  }

  const visibleBranches = isOwnerOrAdmin
    ? branches
    : branches.filter((b) => allowedBranchIds.includes(b.id));

  return {
    restaurantId,
    allowedBranchIds,
    activeBranchId,
    canSwitchBranch,
    isOwnerOrAdmin,
    branches: withUrlIds(visibleBranches),
  };
}

export async function getBranchScopeFromRequest(
  req: NextRequest,
  userId: string,
  restaurantId: string
): Promise<BranchScope | null> {
  const fromQuery =
    resolveRouteId(req.nextUrl.searchParams.get('branchId')) || null;
  const fromCookie = readActiveBranchCookie(req, restaurantId);
  const preferred = fromQuery || fromCookie;
  return resolveBranchScope(userId, restaurantId, preferred);
}

/** SQL filter for Order rows by active branch. */
export function orderBranchSql(branchId: string | null): Prisma.Sql {
  if (!branchId) return Prisma.empty;
  return Prisma.sql`AND o."branchId" = ${branchId}`;
}

export function orderBranchWhere(branchId: string | null) {
  if (!branchId) return {};
  return { branchId };
}

/** Limit a delivery query to the branch this login is currently using. */
export function activeBranchWhere(
  scope: BranchScope | null | undefined
): { branchId: string } | Record<string, never> {
  if (!scope?.activeBranchId) return {};
  return { branchId: scope.activeBranchId };
}

export function tableBranchWhere(branchId: string | null) {
  if (!branchId) return {};
  return { branchId };
}

export async function validateBranchForRestaurant(
  branchId: string,
  restaurantId: string
): Promise<boolean> {
  const row = await db.branch.findFirst({
    where: { id: branchId, restaurantId, isActive: true },
    select: { id: true },
  });
  return Boolean(row);
}

export async function syncEmployeeBranches(
  employeeId: string,
  branchIds: string[],
  restaurantId: string
) {
  const validIds = (
    await db.branch.findMany({
      where: { restaurantId, id: { in: branchIds }, isActive: true },
      select: { id: true },
    })
  ).map((b) => b.id);

  await db.employeeBranch.deleteMany({ where: { employeeId } });
  if (validIds.length > 0) {
    await db.employeeBranch.createMany({
      data: validIds.map((branchId) => ({ employeeId, branchId })),
      skipDuplicates: true,
    });
  }
}
