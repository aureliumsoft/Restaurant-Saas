'use client';

import { useCallback, useMemo } from 'react';
import useSWR from 'swr';
import axios from 'axios';

import { useRealtimeRefresh } from '@/hooks/use-realtime-refresh';

export type TableServiceRequestRow = {
  id: string;
  type: 'SERVICE' | 'BILL';
  status: string;
  message: string | null;
  diningTableId: string;
  tableLabel: string;
  createdAt: string;
};

async function fetchTableServiceRequests(
  branchId: string | null
): Promise<TableServiceRequestRow[]> {
  const res = await axios.get<{ data: TableServiceRequestRow[] }>(
    '/api/restaurant/table-orders/requests',
    { params: branchId ? { branchId } : undefined }
  );
  return res.data.data ?? [];
}

export function useTableServiceRequests(
  branchId: string | null,
  enabled = true
) {
  const key =
    enabled && branchId
      ? (['pos-table-service-requests', branchId] as const)
      : null;

  const { data, error, isLoading, mutate } = useSWR(
    key,
    () => fetchTableServiceRequests(branchId),
    { revalidateOnFocus: true, refreshInterval: 0 }
  );

  const refresh = useCallback(() => {
    void mutate();
  }, [mutate]);

  useRealtimeRefresh('refreshTableRequests', refresh, {
    runOnMount: false,
  });

  const requests = data ?? [];
  const ids = useMemo(() => requests.map((row) => row.id), [requests]);

  const closeRequest = useCallback(
    async (requestId: string) => {
      await axios.patch('/api/restaurant/table-orders/requests', {
        requestId,
        status: 'CLOSED',
      });
      await mutate(
        (current) => (current ?? []).filter((row) => row.id !== requestId),
        { revalidate: true }
      );
    },
    [mutate]
  );

  return {
    requests,
    ids,
    count: requests.length,
    loading: Boolean(key) && isLoading && !data,
    error,
    refresh,
    closeRequest,
  };
}
