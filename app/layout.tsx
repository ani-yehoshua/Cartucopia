import type { Metadata, Viewport } from 'next';
import { Analytics } from '@vercel/analytics/next';
import { ErrorBoundary } from '@/components/error-boundary';
import Providers from '@/components/providers';
import './globals.css';

export const metadata: Metadata = {
  title: 'Cartucopia',
  description: 'Cartucopia — a shared kitchen for better meal plans and less grocery waste.',
  robots: { index: true, follow: true },
  openGraph: {
    title: 'Cartucopia',
    description: 'A shared kitchen for better meal plans and less grocery waste.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Cartucopia',
    description: 'A shared kitchen for better meal plans and less grocery waste.',
  },
  icons: {
    icon: { url: '/cartucopia-icon.svg', type: 'image/svg+xml' },
    apple: '/cartucopia-icon.svg',
  },
  manifest: '/manifest.webmanifest',
  appleWebApp: { capable: true, title: 'Cartucopia', statusBarStyle: 'default' },
  other: { 'apple-mobile-web-app-capable': 'yes' },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  themeColor: '#FFF8EE',
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        {/* eslint-disable-next-line @next/next/no-page-custom-font -- same stylesheet the original app loaded */}
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&family=Fraunces:opsz,wght@9..144,600;9..144,700&display=swap"
        />
      </head>
      <body>
        <ErrorBoundary>
          <Providers>{children}</Providers>
        </ErrorBoundary>
        <Analytics />
      </body>
    </html>
  );
}
