'use client';

import { useLayoutEffect } from 'react';

/**
 * Keep guest QR ordering on a light surface.
 * Do not observe <html> class changes — next-themes rewrites that class and a
 * MutationObserver fight will freeze the page.
 */
export function QrOrderLightTheme() {
  useLayoutEffect(() => {
    const html = document.documentElement;
    const body = document.body;
    const previousHtmlScheme = html.style.colorScheme;
    const previousBodyBg = body.style.backgroundColor;
    const previousBodyColor = body.style.color;
    const hadDark = html.classList.contains('dark');

    html.classList.add('qr-order-light');
    html.style.colorScheme = 'light';
    body.style.backgroundColor = '#f7f7f5';
    body.style.color = '#0f172a';

    return () => {
      html.classList.remove('qr-order-light');
      if (hadDark) html.classList.add('dark');
      html.style.colorScheme = previousHtmlScheme;
      body.style.backgroundColor = previousBodyBg;
      body.style.color = previousBodyColor;
    };
  }, []);

  return null;
}
