import type { Metadata, Viewport } from 'next'
import { Plus_Jakarta_Sans, DM_Mono } from 'next/font/google'
import { ThemeProvider } from 'next-themes'
import './globals.css'

import meta from '@/data/meta.json'
import CollapsibleNav from '@/components/CollapsibleNav'
import GlobalSearch from '@/components/GlobalSearch'
import ThemeToggle from '@/components/ThemeToggle'
import ChatWidget from '@/components/ChatWidget'
import InstallPrompt from '@/components/pwa/install-prompt'
import ServiceWorkerRegister from '@/components/pwa/sw-register'
import { Toaster } from '@/components/ui/sonner'
import WhatsNew from '@/components/WhatsNew'
import Footer from '@/components/Footer'
import VCardPanel from '@/components/VCardPanel'
import { AppStatusProvider } from '@/context/app-status-context'
import { ProvisioningProvider } from '@/context/provisioning-context'

const jakarta = Plus_Jakarta_Sans({
  variable: '--font-jakarta',
  subsets: ['latin'],
  weight: ['400', '500', '600', '700', '800'],
})

const dmMono = DM_Mono({
  variable: '--font-dm-mono',
  subsets: ['latin'],
  weight: ['300', '400'],
})

export const metadata: Metadata = {
  title: meta.seo.title,
  description: meta.app.description,
  keywords: meta.seo.keywords,
  authors: [{ name: meta.seo.author }],
  metadataBase: new URL(meta.app.url),
  manifest: '/manifest.webmanifest',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: meta.app.short_name,
  },
  openGraph: {
    title: meta.seo.title,
    description: meta.seo.og_description,
    url: meta.app.url,
    siteName: meta.app.name,
    locale: 'en_US',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: meta.seo.title,
    description: meta.seo.og_description,
    creator: meta.seo.twitter,
  },
}

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: dark)', color: '#0a1628' },
    { media: '(prefers-color-scheme: light)', color: '#f7f3ed' },
  ],
  width: 'device-width',
  initialScale: 1,
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body
        className={`${jakarta.variable} ${dmMono.variable} antialiased`}
      >
        <ThemeProvider
          defaultTheme="dark"
          attribute="class"
          enableSystem
          disableTransitionOnChange
        >
          <AppStatusProvider>
          <ProvisioningProvider>
            <div className="flex min-h-screen">
              <CollapsibleNav />
              <div className="flex-1 flex flex-col">
                <header className="sticky top-0 z-40 flex h-14 items-center justify-between gap-4 border-b border-border bg-[var(--card)]/60 pl-14 pr-4 sm:px-6 backdrop-blur-md">
                  <GlobalSearch />
                  <ThemeToggle />
                </header>
                <main className="mesh-gradient flex-1 overflow-x-hidden p-4 sm:p-6">{children}</main>
                <Footer />
              </div>
            </div>
            <ChatWidget />
            <VCardPanel />
            <InstallPrompt />
            <ServiceWorkerRegister />
            <Toaster />
            <WhatsNew />
          </ProvisioningProvider>
          </AppStatusProvider>
        </ThemeProvider>
      </body>
    </html>
  )
}
