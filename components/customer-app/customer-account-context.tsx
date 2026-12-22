'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  readCachedRestaurantThemePrimary,
  writeCachedRestaurantThemePrimary,
} from '@/lib/restaurant-theme-persist';

export type CustomerAccountInfo = {
  id: string;
  email: string;
  name: string;
  phone: string | null;
  restaurantId: string;
  restaurantSlug: string;
};

type CustomerSheetView = 'account' | 'orders';

type CustomerAccountContextValue = {
  restaurantSlug: string | null;
  themePrimaryColor: string | null;
  setRestaurantContext: (opts: {
    restaurantSlug?: string | null;
    themePrimaryColor?: string | null;
  }) => void;
  account: CustomerAccountInfo | null;
  loading: boolean;
  refreshSession: () => Promise<void>;
  sheetOpen: boolean;
  sheetView: CustomerSheetView;
  openAccountSheet: (opts?: {
    restaurantSlug?: string | null;
    view?: CustomerSheetView;
  }) => void;
  closeAccountSheet: () => void;
  setSheetOpen: (open: boolean) => void;
  logout: () => Promise<void>;
};

const CustomerAccountContext =
  createContext<CustomerAccountContextValue | null>(null);

export function CustomerAccountProvider({
  children,
  initialSlug = null,
  initialThemePrimaryColor = null,
}: {
  children: ReactNode;
  initialSlug?: string | null;
  initialThemePrimaryColor?: string | null;
}) {
  const [restaurantSlug, setRestaurantSlug] = useState<string | null>(
    initialSlug?.trim() || null
  );
  const [themePrimaryColor, setThemePrimaryColor] = useState<string | null>(
    initialThemePrimaryColor
  );
  const [account, setAccount] = useState<CustomerAccountInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [sheetView, setSheetView] = useState<CustomerSheetView>('account');
  const sessionRequestRef = useRef(0);

  const setRestaurantContext = useCallback(
    (opts: {
      restaurantSlug?: string | null;
      themePrimaryColor?: string | null;
    }) => {
      const nextSlug =
        opts.restaurantSlug !== undefined
          ? opts.restaurantSlug?.trim() || null
          : undefined;
      if (nextSlug !== undefined) {
        setRestaurantSlug(nextSlug);
      }
      if (opts.themePrimaryColor !== undefined) {
        setThemePrimaryColor(opts.themePrimaryColor ?? null);
        writeCachedRestaurantThemePrimary(
          nextSlug !== undefined ? nextSlug : restaurantSlug,
          opts.themePrimaryColor
        );
      }
    },
    [restaurantSlug]
  );

  useLayoutEffect(() => {
    if (!restaurantSlug || themePrimaryColor) return;
    const cached = readCachedRestaurantThemePrimary(restaurantSlug);
    if (!cached) return;
    setThemePrimaryColor(cached);
    writeCachedRestaurantThemePrimary(restaurantSlug, cached);
  }, [restaurantSlug, themePrimaryColor]);

  const refreshSession = useCallback(async () => {
    if (!restaurantSlug) {
      setAccount(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    const requestId = ++sessionRequestRef.current;
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 10000);
    try {
      const res = await fetch(
        `/api/customer-auth/session?restaurantSlug=${encodeURIComponent(restaurantSlug)}`,
        { cache: 'no-store', signal: controller.signal }
      );
      const json = (await res.json().catch(() => ({}))) as {
        data?: { account?: CustomerAccountInfo | null };
      };
      if (requestId !== sessionRequestRef.current) return;
      setAccount(json?.data?.account ?? null);
    } catch {
      if (requestId !== sessionRequestRef.current) return;
      setAccount(null);
    } finally {
      window.clearTimeout(timeoutId);
      if (requestId === sessionRequestRef.current) {
        setLoading(false);
      }
    }
  }, [restaurantSlug]);

  useEffect(() => {
    void refreshSession();
  }, [refreshSession]);

  const openAccountSheet = useCallback(
    (opts?: {
      restaurantSlug?: string | null;
      view?: CustomerSheetView;
    }) => {
      const slug = opts?.restaurantSlug?.trim();
      if (slug) setRestaurantSlug(slug);
      setSheetView(opts?.view ?? 'account');
      setSheetOpen(true);
    },
    []
  );

  const closeAccountSheet = useCallback(() => setSheetOpen(false), []);

  const logout = useCallback(async () => {
    try {
      await fetch('/api/customer-auth/logout', { method: 'POST' });
    } catch {
      /* ignore */
    }
    setAccount(null);
    setSheetOpen(false);
  }, []);

  const value = useMemo(
    () => ({
      restaurantSlug,
      themePrimaryColor,
      setRestaurantContext,
      account,
      loading,
      refreshSession,
      sheetOpen,
      sheetView,
      openAccountSheet,
      closeAccountSheet,
      setSheetOpen,
      logout,
    }),
    [
      restaurantSlug,
      themePrimaryColor,
      setRestaurantContext,
      account,
      loading,
      refreshSession,
      sheetOpen,
      sheetView,
      openAccountSheet,
      closeAccountSheet,
      logout,
    ]
  );

  return (
    <CustomerAccountContext.Provider value={value}>
      {children}
    </CustomerAccountContext.Provider>
  );
}

export function useCustomerAccount() {
  const ctx = useContext(CustomerAccountContext);
  if (!ctx) {
    throw new Error(
      'useCustomerAccount must be used within CustomerAccountProvider'
    );
  }
  return ctx;
}

/** Safe hook when provider may be missing (order pages outside shell). */
export function useCustomerAccountOptional() {
  return useContext(CustomerAccountContext);
}
