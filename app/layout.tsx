import type { Metadata } from 'next';
import localFont from 'next/font/local';
import type { ReactNode } from 'react';
import './globals.css';

// Fuentes guardadas en el proyecto (licencia OFL): no se pide nada a Google.
const barlow = localFont({
  variable: '--font-text',
  src: [
    { path: './fonts/barlow-400.woff2', weight: '400' },
    { path: './fonts/barlow-600.woff2', weight: '600' },
    { path: './fonts/barlow-700.woff2', weight: '700' },
  ],
});
const barlowCondensed = localFont({
  variable: '--font-title',
  src: [
    { path: './fonts/barlow-condensed-700.woff2', weight: '700' },
    { path: './fonts/barlow-condensed-800.woff2', weight: '800' },
  ],
});

export const metadata: Metadata = {
  title: { default: 'EventFlow', template: '%s · EventFlow' },
  description: 'Organización de actividades y eventos',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="es" data-scroll-behavior="smooth" className={`${barlow.variable} ${barlowCondensed.variable}`}><body>{children}</body></html>;
}
