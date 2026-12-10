import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';

import { loadViewMenuProduct } from '@/lib/menu/view-menu';
import { resolveRouteId, resolveRouteParams } from '@/lib/resolve-route-id';

const PRODUCT_CACHE_HEADERS = {
  'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300',
};

export async function GET(
  req: NextRequest,
  ctx: { params: Promise<{ itemId: string }> }
) {
  const { itemId: rawItemId } = await resolveRouteParams(ctx.params, ['itemId']);
  const itemId = resolveRouteId(rawItemId);
  const slug = req.nextUrl.searchParams.get('slug')?.trim() ?? '';
  const branchId = resolveRouteId(req.nextUrl.searchParams.get('branchId'));

  if (!slug || !branchId || !itemId) {
    return NextResponse.json(
      { error: 'Missing restaurant, branch, or product.' },
      { status: 400 }
    );
  }

  try {
    const product = await loadViewMenuProduct(slug, branchId, itemId);
    if (!product) {
      return NextResponse.json({ error: 'Product not found.' }, { status: 404 });
    }
    return NextResponse.json(
      { data: product },
      { headers: PRODUCT_CACHE_HEADERS }
    );
  } catch (error) {
    console.error('view-menu product', error);
    return NextResponse.json(
      { error: 'Failed to load product.' },
      { status: 500 }
    );
  }
}
