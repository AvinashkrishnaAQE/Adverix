import type { Metadata, Viewport } from 'next';
import { Noto_Sans } from 'next/font/google';
import type { ReactNode } from 'react';

import { Providers } from '@/components/providers';

import './globals.css';

// Bundled with the app (downloaded at build time), so every machine renders the same font.
const sans = Noto_Sans({ subsets: ['latin'], variable: '--font-sans', display: 'swap' });

export const metadata: Metadata = {
  title: 'Adverix · AI adversarial testing',
  description: 'Red-team LLM chatbots over their REST API.',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: dark)', color: '#0b0d12' },
    { media: '(prefers-color-scheme: light)', color: '#f5f6f8' },
  ],
};

// Applies the saved theme before first paint, so light-mode users don't see a dark flash.
const themeScript = `try{var t=JSON.parse(localStorage.getItem('adverix-theme')||'{}').state;if(t&&t.theme==='light'){document.documentElement.classList.remove('dark')}}catch(e){}`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`dark ${sans.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className={`min-h-screen ${sans.className}`}>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
