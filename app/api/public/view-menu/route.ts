import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';

import { loadViewMenuCatalog, loadViewMenuProduct } from '@/lib/menu/view-menu';
import { resolveRouteId } from '@/lib/resolve-route-id';

export async function GET(req: NextRequest) {
  const slug = req.nextUrl.searchParams.get('slug')?.trim() ?? '';
  const branchId = resolveRouteId(req.nextUrl.searchParams.get('branchId'));
  const itemId = resolveRouteId(req.nextUrl.searchParams.get('itemId'));
  if (!slug || !branchId) {
    return NextResponse.json(
      { error: 'Missing restaurant or branch.' },
      { status: 400 }
    );
  }

  try {
    if (itemId) {
      const product = await loadViewMenuProduct(slug, branchId, itemId);
      if (!product) {
        return NextResponse.json({ error: 'Product not found.' }, { status: 404 });
      }
      return NextResponse.json({ data: product });
    }

    const catalog = await loadViewMenuCatalog(slug, branchId);
    if (!catalog) {
      return NextResponse.json({ error: 'Menu not found.' }, { status: 404 });
    }
    return NextResponse.json({ data: catalog });
  } catch (error) {
    console.error('view-menu', error);
    return NextResponse.json({ error: 'Failed to load menu.' }, { status: 500 });
  }
}
