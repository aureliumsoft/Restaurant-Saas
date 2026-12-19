'use client';

import { useLayoutEffect } from 'react';

/** Keep guest QR ordering on a light surface even when the app theme is dark. */
export function QrOrderLightTheme() {
  useLayoutEffect(() => {
    const html = document.documentElement;
    const body = document.body;
    const previousHtmlScheme = html.style.colorScheme;
    const previousBodyBg = body.style.backgroundColor;
    const previousBodyColor = body.style.color;

    const applyLight = () => {
      html.classList.remove('dark');
      html.classList.add('qr-order-light');
      html.style.colorScheme = 'light';
      body.style.backgroundColor = '#f4f6f8';
      body.style.color = '#0f172a';
    };

    applyLight();
    const observer = new MutationObserver(applyLight);
    observer.observe(html, { attributes: true, attributeFilter: ['class'] });

    return () => {
      observer.disconnect();
      html.classList.remove('qr-order-light');
      html.style.colorScheme = previousHtmlScheme;
      body.style.backgroundColor = previousBodyBg;
      body.style.color = previousBodyColor;
    };
  }, []);

  return null;
}
