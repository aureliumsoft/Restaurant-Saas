import { RiderStatement } from '@/components/delivery/rider-statement';
import { resolveRouteParams } from '@/lib/resolve-route-id';

export default async function RiderStatementPage({
  params,
}: {
  params: Promise<{ riderId: string }>;
}) {
  const { riderId } = await resolveRouteParams(params, ['riderId']);
  return <RiderStatement riderId={riderId} />;
}
