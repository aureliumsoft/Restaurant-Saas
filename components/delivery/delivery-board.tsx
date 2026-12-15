'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import axios from 'axios';
import { Loader2 } from 'lucide-react';
import { toast } from 'react-toastify';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';

type RiderOption = { id: string; legalName: string; phone: string };
type DeliveryRow = {
  id: string;
  status: string;
  customerName: string;
  customerPhone: string;
  addressLine: string;
  distanceKm: number | null;
  cashDue: number;
  branchName: string | null;
  shortOrderId: string;
  ticketNumber: number | null;
  total: number;
  rider: { id: string; legalName: string } | null;
};

type ShortCash = {
  id: string;
  shortOrderId: string;
  customerName: string;
  cashDue: number;
  cashCollected: number;
};

const STATUS_LABEL: Record<string, string> = {
  READY: 'Ready',
  ASSIGNED: 'Assigned',
  PICKED_UP: 'Picked up',
};

export function DeliveryBoard() {
  const [loading, setLoading] = useState(true);
  const [rows, setRows] = useState<DeliveryRow[]>([]);
  const [shortCash, setShortCash] = useState<ShortCash[]>([]);
  const [riders, setRiders] = useState<RiderOption[]>([]);
  const [choice, setChoice] = useState<Record<string, string>>({});
  const [cashDraft, setCashDraft] = useState<Record<string, string>>({});
  const [savingId, setSavingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await axios.get<{
      data: {
        deliveries: DeliveryRow[];
        riders: RiderOption[];
        shortCash: ShortCash[];
      };
    }>('/api/restaurant/deliveries');
    setRows(res.data.data.deliveries);
    setRiders(res.data.data.riders);
    setShortCash(res.data.data.shortCash);
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        await load();
      } catch {
        if (!cancelled) toast.error('Could not load deliveries');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [load]);

  async function recordCash(row: ShortCash) {
    const remaining = Math.max(0, row.cashDue - row.cashCollected);
    const amount = Number(cashDraft[row.id] ?? remaining.toFixed(2));
    if (!Number.isFinite(amount) || amount <= 0) {
      toast.error('Enter the cash collected');
      return;
    }
    setSavingId(row.id);
    try {
      await axios.post(`/api/restaurant/deliveries/${row.id}/cash`, { amount });
      toast.success('Cash recorded');
      await load();
    } catch (error) {
      const message = axios.isAxiosError(error)
        ? error.response?.data?.error
        : null;
      toast.error(typeof message === 'string' ? message : 'Could not record the cash');
    } finally {
      setSavingId(null);
    }
  }

  async function assign(deliveryId: string) {
    const riderId = choice[deliveryId];
    if (!riderId) {
      toast.error('Choose a rider');
      return;
    }
    setSavingId(deliveryId);
    try {
      await axios.post(`/api/restaurant/deliveries/${deliveryId}/assign`, { riderId });
      toast.success('Rider assigned');
      await load();
    } catch (error) {
      const message = axios.isAxiosError(error)
        ? error.response?.data?.error
        : null;
      toast.error(typeof message === 'string' ? message : 'Could not assign rider');
    } finally {
      setSavingId(null);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Delivery</h1>
          <p className="text-sm text-muted-foreground">
            Orders the kitchen has marked ready.
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" asChild>
            <Link href="/delivery/run">My stops</Link>
          </Button>
          <Button asChild>
            <Link href="/delivery/riders">Riders</Link>
          </Button>
        </div>
      </div>

      {loading ? (
        <div className="flex justify-center py-16">
          <Loader2 className="h-6 w-6 animate-spin" />
        </div>
      ) : rows.length === 0 ? (
        <Card>
          <CardContent className="py-10 text-center text-sm text-muted-foreground">
            No orders are waiting for a rider.
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-3">
          {rows.map((row) => (
            <Card key={row.id}>
              <CardHeader className="pb-2">
                <CardTitle className="flex items-center justify-between gap-3 text-base">
                  <span>#{row.shortOrderId}</span>
                  <span className="text-sm font-medium text-muted-foreground">
                    {STATUS_LABEL[row.status] ?? row.status}
                  </span>
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
                <p className="font-medium">{row.customerName}</p>
                <p>
                  <a className="underline" href={`tel:${row.customerPhone}`}>
                    {row.customerPhone}
                  </a>
                </p>
                <p>{row.addressLine}</p>
                <p className="text-muted-foreground">
                  {row.branchName ? `${row.branchName} · ` : ''}
                  {row.distanceKm != null ? `${row.distanceKm.toFixed(2)} km · ` : ''}
                  {row.cashDue > 0 ? `Cash due ${row.cashDue.toFixed(2)}` : 'Paid'}
                  {row.rider ? ` · ${row.rider.legalName}` : ''}
                </p>
                {row.status === 'PICKED_UP' ? (
                  <p className="text-muted-foreground">
                    {row.rider ? `With ${row.rider.legalName}` : 'Picked up'}
                  </p>
                ) : (
                <div className="flex flex-col gap-2 sm:flex-row">
                  <select
                    className="h-10 rounded-md border bg-background px-3"
                    value={choice[row.id] ?? row.rider?.id ?? ''}
                    onChange={(event) =>
                      setChoice((current) => ({
                        ...current,
                        [row.id]: event.target.value,
                      }))
                    }
                  >
                    <option value="">Choose rider</option>
                    {riders.map((rider) => (
                      <option key={rider.id} value={rider.id}>
                        {rider.legalName}
                      </option>
                    ))}
                  </select>
                  <Button
                    type="button"
                    disabled={savingId === row.id}
                    onClick={() => void assign(row.id)}
                  >
                    {row.rider ? 'Reassign' : 'Assign'}
                  </Button>
                </div>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {!loading && shortCash.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Cash still due</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {shortCash.map((row) => {
              const remaining = Math.max(0, row.cashDue - row.cashCollected);
              return (
                <div key={row.id} className="flex flex-col gap-2 border-t py-2 sm:flex-row sm:items-end">
                  <div className="min-w-0 flex-1 text-sm">
                    <p className="font-medium">#{row.shortOrderId}</p>
                    <p className="text-muted-foreground">
                      {row.customerName} · collected {row.cashCollected.toFixed(2)} of{' '}
                      {row.cashDue.toFixed(2)}
                    </p>
                  </div>
                  <Input
                    type="number"
                    min={0}
                    step="0.01"
                    className="sm:w-32"
                    value={cashDraft[row.id] ?? remaining.toFixed(2)}
                    onChange={(event) =>
                      setCashDraft((current) => ({
                        ...current,
                        [row.id]: event.target.value,
                      }))
                    }
                  />
                  <Button
                    type="button"
                    disabled={savingId === row.id}
                    onClick={() => void recordCash(row)}
                  >
                    Record
                  </Button>
                </div>
              );
            })}
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
