import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';

import { loadViewMenuCategoryItems } from '@/lib/menu/view-menu';
import { resolveRouteId, resolveRouteParams } from '@/lib/resolve-route-id';

const MENU_CACHE_HEADERS = {
  'Cache-Control': 'public, s-maxage=30, stale-while-revalidate=120',
};

export async function GET(
  req: NextRequest,
  ctx: { params: Promise<{ categoryId: string }> }
) {
  const { categoryId: rawCategoryId } = await resolveRouteParams(ctx.params, [
    'categoryId',
  ]);
  const categoryId = resolveRouteId(rawCategoryId);
  const slug = req.nextUrl.searchParams.get('slug')?.trim() ?? '';
  const branchId = resolveRouteId(req.nextUrl.searchParams.get('branchId'));
  const page = Number(req.nextUrl.searchParams.get('page') ?? '1') || 1;
  const limit = Number(req.nextUrl.searchParams.get('limit') ?? '200') || 200;

  if (!slug || !branchId || !categoryId) {
    return NextResponse.json(
      { error: 'Missing restaurant, branch, or category.' },
      { status: 400 }
    );
  }

  try {
    const data = await loadViewMenuCategoryItems(
      slug,
      branchId,
      categoryId,
      page,
      limit
    );
    if (!data) {
      return NextResponse.json({ error: 'Category not found.' }, { status: 404 });
    }
    return NextResponse.json({ data }, { headers: MENU_CACHE_HEADERS });
  } catch (error) {
    console.error('view-menu category items', error);
    return NextResponse.json(
      { error: 'Failed to load category items.' },
      { status: 500 }
    );
  }
}
