import type { SocialKind, SocialPlatform } from './types.js'

export const SITE = 'https://sznofficial.com'

/** /jobs filtered to one place (the board's ?resort= filter, lib/jobs/filters.ts). */
export function jobsPath(opts: { resort?: string | null; company?: string | null } = {}): string {
  const q = new URLSearchParams()
  if (opts.resort) q.set('resort', opts.resort)
  if (opts.company) q.set('company', opts.company)
  const s = q.toString()
  return `/jobs${s ? `?${s}` : ''}`
}

export const companyPath = (id: string) => `/companies/${encodeURIComponent(id)}`
export const guidePath = (slug: string) => `/guides/${encodeURIComponent(slug)}`

/** Short campaign name: <kind>-<YYYY-MM-DD> (the post's suggested day). */
export function campaignName(kind: SocialKind, isoDate: string): string {
  return `${kind.replace(/_/g, '-')}-${isoDate.slice(0, 10)}`
}

/**
 * The link a platform's caption carries: the page plus UTM tags, so PostHog
 * shows which platform and which post sent the visit. (The edge page cache
 * ignores utm_* when it keys a page, so tagged links cost no extra renders.)
 */
export function withUtm(pathOrUrl: string, platform: SocialPlatform, campaign: string, content?: string): string {
  const url = new URL(pathOrUrl, SITE)
  url.searchParams.set('utm_source', platform)
  url.searchParams.set('utm_medium', 'social')
  url.searchParams.set('utm_campaign', campaign)
  if (content) url.searchParams.set('utm_content', content)
  return url.toString()
}

/** What a slide prints for a link: host and path, no scheme, no query. */
export function urlLabel(pathOrUrl: string): string {
  const url = new URL(pathOrUrl, SITE)
  const path = url.pathname === '/' ? '' : url.pathname
  return `${url.host}${path}`
}
