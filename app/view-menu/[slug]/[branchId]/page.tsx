import { redirect } from 'next/navigation';

import { ViewMenuScreen } from '@/components/view-menu/view-menu-screen';
import { resolveRouteId } from '@/lib/resolve-route-id';
import { encodeUrlId, isEncodedUrlId } from '@/lib/url-id';

export default async function ViewMenuPage({
  params,
}: {
  params: Promise<{ slug: string; branchId: string }>;
}) {
  const { slug, branchId } = await params;
  const decodedSlug = decodeURIComponent(slug);
  const segment = decodeURIComponent(branchId);
  const realBranchId = resolveRouteId(segment);
  const branchUrlId = encodeUrlId(realBranchId);
  if (!isEncodedUrlId(segment)) {
    redirect(
      `/view-menu/${encodeURIComponent(decodedSlug)}/${encodeURIComponent(branchUrlId)}`
    );
  }
  return <ViewMenuScreen slug={decodedSlug} branchUrlId={branchUrlId} />;
}
