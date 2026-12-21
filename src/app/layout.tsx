import type { Metadata, Viewport } from 'next';
import { Toaster } from 'sonner';

import { PwaRegister } from '@/components/pwa-register';

import './globals.css';

export const metadata: Metadata = {
  metadataBase: process.env.NEXT_PUBLIC_SITE_URL
    ? new URL(process.env.NEXT_PUBLIC_SITE_URL)
    : undefined,
  title: {
    default: 'Димс Банк',
    template: '%s · Димс Банк',
  },
  description: 'Демо-банк «Димс»: переводы, кредиты и вклады в димсах (D₽). Реальные деньги не используются.',
  applicationName: 'Димс Банк',
  manifest: '/manifest.webmanifest',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'Димс Банк',
  },
  icons: {
    icon: [
      { url: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { url: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
    ],
    apple: [{ url: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' }],
  },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  themeColor: '#08090d',
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  viewportFit: 'cover',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ru" className="dark">
      <body className="min-h-dvh bg-background font-sans text-foreground">
        {children}
        <Toaster
          theme="dark"
          position="top-center"
          richColors
          closeButton
          toastOptions={{
            style: {
              borderRadius: '1rem',
              border: '1px solid rgba(255,255,255,0.08)',
            },
          }}
        />
        <PwaRegister />
      </body>
    </html>
  );
}
