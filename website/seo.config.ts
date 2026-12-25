import { getPublicUrl } from '@/lib/public-url'

const publicUrl = getPublicUrl()

const seoConfig = {
  metadataBase: new URL(publicUrl),
  title: {
    template: '%s - Bamboo CSS',
    default: 'Bamboo CSS - Type-safe CSS-in-JS compiled at build time',
  },
  description:
    'Type-safe CSS-in-JS compiled by Vite. Build components with variants, share atomic utilities and load CSS by route.',
  themeColor: '#F6E458',
  openGraph: {
    url: publicUrl,
  },
  manifest: '/site.webmanifest',
  icons: [
    { rel: 'icon', url: '/favicon.ico' },
    { rel: 'apple-touch-icon', url: '/apple-touch-icon.png' },
    { rel: 'mask-icon', url: '/favicon.ico' },
    { rel: 'image/x-icon', url: '/favicon.ico' },
  ],
}

export default seoConfig
