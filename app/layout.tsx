import { Analytics } from '@vercel/analytics/next'
import type { Metadata, Viewport } from 'next'
import { Hind_Siliguri, Plus_Jakarta_Sans } from 'next/font/google'
import { GlobalUnsavedGuard } from '@/components/global-unsaved-guard'
import { LanguageProvider } from '@/components/language-provider'
import { PwaOfflineManager } from '@/components/pwa-offline-manager'
import { ScrollRestoration } from '@/components/scroll-restoration'
import './globals.css'

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700', '800'],
  variable: '--font-plus-jakarta',
  display: 'swap',
})

const hindSiliguri = Hind_Siliguri({
  subsets: ['bengali', 'latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-hind-siliguri',
  display: 'swap',
})

export const metadata: Metadata = {
  title: 'Renters | Smart Property & Utility Management Desk',
  description:
    'Full-stack rental, 13-meter electricity distribution, standalone WiFi device tracking, and 2FA-secured property management workspace.',
  generator: 'Renters',
  manifest: '/manifest.webmanifest',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'Renters',
  },
  icons: {
    icon: [
      { url: '/favicon.ico', sizes: 'any' },
      { url: '/logo.png', type: 'image/png' },
    ],
    shortcut: '/favicon.ico',
    apple: '/icon-512.png',
  },
}

export const viewport: Viewport = {
  colorScheme: 'light',
  themeColor: '#ffffff',
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html
      lang="bn"
      className={`light ${plusJakarta.variable} ${hindSiliguri.variable}`}
      style={{ colorScheme: 'light' }}
    >
      <body className="font-sans antialiased">
        <LanguageProvider>
          <PwaOfflineManager />
          <ScrollRestoration />
          {children}
          <GlobalUnsavedGuard />
        </LanguageProvider>
        {process.env.NODE_ENV === 'production' && <Analytics />}
      </body>
    </html>
  )
}
