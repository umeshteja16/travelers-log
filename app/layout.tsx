import type { Metadata, Viewport } from 'next';
import { Caprasimo, Figtree, JetBrains_Mono } from 'next/font/google';
import RegisterSW from '@/components/RegisterSW';
import './globals.css';

const mono = JetBrains_Mono({ subsets: ['latin'], weight: ['400', '500'], variable: '--font-mono' });

const heading = Caprasimo({ subsets: ['latin'], weight: '400', variable: '--journal-heading' });
const body = Figtree({ subsets: ['latin'], weight: ['400', '500', '600', '700'], style: ['normal', 'italic'], variable: '--journal-body' });

export const metadata: Metadata = {
  title: "Traveler's Log",
  description: 'A private, tactile, single-user organic markdown journal.',
  manifest: '/manifest.webmanifest',
  icons: {
    icon: [
      { url: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { url: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
    ],
    apple: [{ url: '/icons/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: "Traveler's Log",
  },
};

export const viewport: Viewport = {
  viewportFit: 'cover',
  interactiveWidget: 'resizes-content',
  themeColor: '#efe3cd',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={[mono.variable, heading.variable, body.variable].join(' ')} data-theme="light">
      <body suppressHydrationWarning>
        <RegisterSW />
        {children}
      </body>
    </html>
  );
}
