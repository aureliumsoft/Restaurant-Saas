import type { ReactNode } from 'react';

import { QrOrderLightTheme } from '@/components/qr-order/qr-order-light-theme';

import './qr-order.css';

export default function QrOrderLayout({ children }: { children: ReactNode }) {
  return (
    <div className="qr-order-root w-full">
      <QrOrderLightTheme />
      {children}
    </div>
  );
}
