import type { Metadata } from 'next';
import type { ReactNode } from 'react';

import { Providers } from '@/components/providers';

import './globals.css';

export const metadata: Metadata = {
  title: 'Adverix · AI adversarial testing',
  description: 'Red-team LLM chatbots over their REST API.',
};

// Applies the saved theme before first paint, so light-mode users don't see a dark flash.
const themeScript = `try{var t=JSON.parse(localStorage.getItem('adverix-theme')||'{}').state;if(t&&t.theme==='light'){document.documentElement.classList.remove('dark')}}catch(e){}`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className="dark" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-screen font-sans">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
