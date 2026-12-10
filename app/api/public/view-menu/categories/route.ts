import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';

import { loadViewMenuCategoriesMeta } from '@/lib/menu/view-menu';
import { resolveRouteId } from '@/lib/resolve-route-id';

const MENU_CACHE_HEADERS = {
  'Cache-Control': 'public, s-maxage=30, stale-while-revalidate=120',
};

export async function GET(req: NextRequest) {
  const slug = req.nextUrl.searchParams.get('slug')?.trim() ?? '';
  const branchId = resolveRouteId(req.nextUrl.searchParams.get('branchId'));
  if (!slug || !branchId) {
    return NextResponse.json(
      { error: 'Missing restaurant or branch.' },
      { status: 400 }
    );
  }

  try {
    const data = await loadViewMenuCategoriesMeta(slug, branchId);
    if (!data) {
      return NextResponse.json({ error: 'Menu not found.' }, { status: 404 });
    }
    return NextResponse.json({ data }, { headers: MENU_CACHE_HEADERS });
  } catch (error) {
    console.error('view-menu categories', error);
    return NextResponse.json(
      { error: 'Failed to load menu categories.' },
      { status: 500 }
    );
  }
}
