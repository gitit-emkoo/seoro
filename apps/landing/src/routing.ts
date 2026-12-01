import { HOME_SEO, ROUTE_SEO } from './seo/pages'

export type Route = 'home' | 'terms' | 'privacy' | 'contact'

const HASH_TO_PATH: Record<string, string> = {
  contact: '/contact',
  support: '/contact',
  terms: '/terms',
  privacy: '/privacy',
}

export function routeFromLocation(): Route {
  const path = window.location.pathname.replace(/\/$/, '') || '/'
  if (path === '/contact' || path === '/support') return 'contact'
  if (path === '/terms') return 'terms'
  if (path === '/privacy') return 'privacy'

  const hash = window.location.hash.replace(/^#/, '')
  if (hash === 'contact' || hash === 'support') return 'contact'
  if (hash === 'terms') return 'terms'
  if (hash === 'privacy') return 'privacy'
  return 'home'
}

/** Old `#contact` style links → path URLs so crawlers get route OG HTML. */
export function migrateHashRoute() {
  const hash = window.location.hash.replace(/^#/, '')
  const nextPath = HASH_TO_PATH[hash]
  if (!nextPath) return
  if ((window.location.pathname.replace(/\/$/, '') || '/') !== '/') return
  window.history.replaceState(null, '', nextPath)
}

export function applyDocumentSeo(route: Route) {
  const seo =
    route === 'contact'
      ? ROUTE_SEO.contact
      : route === 'terms'
        ? ROUTE_SEO.terms
        : route === 'privacy'
          ? ROUTE_SEO.privacy
          : HOME_SEO

  document.title = seo.title

  const description = document.querySelector('meta[name="description"]')
  if (description) description.setAttribute('content', seo.description)

  const canonical = document.querySelector('link[rel="canonical"]')
  if (canonical) {
    canonical.setAttribute('href', `${window.location.origin}${seo.path === '/' ? '/' : seo.path}`)
  }
}
