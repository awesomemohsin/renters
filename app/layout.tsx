import { Analytics } from '@vercel/analytics/next'
import type { Metadata, Viewport } from 'next'
import { Hind_Siliguri, Plus_Jakarta_Sans } from 'next/font/google'
import { cookies } from 'next/headers'
import { GlobalUnsavedGuard } from '@/components/global-unsaved-guard'
import { LanguageProvider } from '@/components/language-provider'
import { PwaOfflineManager } from '@/components/pwa-offline-manager'
import type { Language } from '@/lib/i18n'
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
    apple: '/logo.png',
  },
}

export const viewport: Viewport = {
  colorScheme: 'light',
  themeColor: '#4f46e5',
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  const cookieStore = await cookies()
  const initialLang: Language = cookieStore.get('renters_lang')?.value === 'en' ? 'en' : 'bn'

  return (
    <html
      lang={initialLang}
      className={`light ${plusJakarta.variable} ${hindSiliguri.variable}`}
      style={{ colorScheme: 'light' }}
    >
      <body className="font-sans antialiased">
        <LanguageProvider initialLang={initialLang}>
          <PwaOfflineManager />
          {children}
          <GlobalUnsavedGuard />
        </LanguageProvider>
        {process.env.NODE_ENV === 'production' && <Analytics />}
      </body>
    </html>
  )
}
