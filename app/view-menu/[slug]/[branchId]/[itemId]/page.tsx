import { redirect } from 'next/navigation';

import { ViewMenuProductScreen } from '@/components/view-menu/view-menu-product-screen';
import { resolveRouteId } from '@/lib/resolve-route-id';
import { encodeUrlId, isEncodedUrlId } from '@/lib/url-id';

export default async function ViewMenuProductPage({
  params,
}: {
  params: Promise<{ slug: string; branchId: string; itemId: string }>;
}) {
  const { slug, branchId, itemId } = await params;
  const decodedSlug = decodeURIComponent(slug);
  const branchSegment = decodeURIComponent(branchId);
  const itemSegment = decodeURIComponent(itemId);
  const branchUrlId = encodeUrlId(resolveRouteId(branchSegment));
  const itemUrlId = encodeUrlId(resolveRouteId(itemSegment));
  if (!isEncodedUrlId(branchSegment) || !isEncodedUrlId(itemSegment)) {
    redirect(
      `/view-menu/${encodeURIComponent(decodedSlug)}/${encodeURIComponent(branchUrlId)}/${encodeURIComponent(itemUrlId)}`
    );
  }
  return (
    <ViewMenuProductScreen
      slug={decodedSlug}
      branchUrlId={branchUrlId}
      itemUrlId={itemUrlId}
    />
  );
}
