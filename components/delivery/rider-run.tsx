'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import axios from 'axios';
import { Loader2 } from 'lucide-react';
import { toast } from 'react-toastify';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';

type Stop = {
  id: string;
  status: string;
  customerName: string;
  customerPhone: string;
  addressLine: string;
  cashDue: number;
  distanceKm: number | null;
  shortOrderId: string;
  total: number;
};

export function RiderRun() {
  const [loading, setLoading] = useState(true);
  const [riderName, setRiderName] = useState<string | null>(null);
  const [stops, setStops] = useState<Stop[]>([]);
  const [cash, setCash] = useState<Record<string, string>>({});
  const [savingId, setSavingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await axios.get<{
      data: { rider: { legalName: string } | null; deliveries: Stop[] };
    }>('/api/restaurant/my-deliveries');
    setRiderName(res.data.data.rider?.legalName ?? null);
    setStops(res.data.data.deliveries);
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        await load();
      } catch {
        if (!cancelled) toast.error('Could not load your stops');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [load]);

  async function update(stop: Stop, action: 'PICKED_UP' | 'DELIVERED' | 'FAILED') {
    setSavingId(stop.id);
    try {
      const cashCollected =
        action === 'DELIVERED' && stop.cashDue > 0
          ? Number(cash[stop.id] ?? stop.cashDue)
          : undefined;
      await axios.post(`/api/restaurant/my-deliveries/${stop.id}`, {
        action,
        cashCollected,
      });
      toast.success('Stop updated');
      await load();
    } catch (error) {
      const message = axios.isAxiosError(error) ? error.response?.data?.error : null;
      toast.error(typeof message === 'string' ? message : 'Could not update the stop');
    } finally {
      setSavingId(null);
    }
  }

  return (
    <div className="mx-auto max-w-lg space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">My stops</h1>
          <p className="text-sm text-muted-foreground">{riderName ?? 'Rider'}</p>
        </div>
        <Button variant="outline" asChild>
          <Link href="/delivery">Dispatch</Link>
        </Button>
      </div>

      {loading ? (
        <div className="flex justify-center py-16">
          <Loader2 className="h-6 w-6 animate-spin" />
        </div>
      ) : !riderName ? (
        <Card>
          <CardContent className="py-8 text-sm text-muted-foreground">
            This login is not linked to a rider. Add the rider from the riders page.
          </CardContent>
        </Card>
      ) : stops.length === 0 ? (
        <Card>
          <CardContent className="py-8 text-sm text-muted-foreground">
            No stops assigned.
          </CardContent>
        </Card>
      ) : (
        stops.map((stop) => (
          <Card key={stop.id}>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">#{stop.shortOrderId}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <p className="font-medium">{stop.customerName}</p>
              <p>
                <a className="underline" href={`tel:${stop.customerPhone}`}>
                  {stop.customerPhone}
                </a>
              </p>
              <p>{stop.addressLine}</p>
              <p className="text-muted-foreground">
                {stop.status === 'ASSIGNED' ? 'Assigned' : 'Picked up'}
                {stop.distanceKm != null ? ` · ${stop.distanceKm.toFixed(2)} km` : ''}
              </p>
              {stop.status === 'ASSIGNED' ? (
                <div className="flex gap-2">
                  <Button type="button" disabled={savingId === stop.id} onClick={() => void update(stop, 'PICKED_UP')}>
                    Picked up
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={savingId === stop.id}
                    onClick={() => void update(stop, 'FAILED')}
                  >
                    Failed
                  </Button>
                </div>
              ) : (
                <div className="space-y-2">
                  {stop.cashDue > 0 ? (
                    <label className="block space-y-1">
                      <span>Cash collected</span>
                      <Input
                        type="number"
                        min={0}
                        step="0.01"
                        value={cash[stop.id] ?? String(stop.cashDue)}
                        onChange={(event) =>
                          setCash((current) => ({ ...current, [stop.id]: event.target.value }))
                        }
                      />
                    </label>
                  ) : null}
                  <div className="flex gap-2">
                    <Button type="button" disabled={savingId === stop.id} onClick={() => void update(stop, 'DELIVERED')}>
                      Delivered
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      disabled={savingId === stop.id}
                      onClick={() => void update(stop, 'FAILED')}
                    >
                      Failed
                    </Button>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        ))
      )}
    </div>
  );
}
