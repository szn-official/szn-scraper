/**
 * Read a company's homepage for its logo, cover image, socials and a short
 * description. Pure parsing (no network) so it is unit-testable; the fetching
 * and validation live in ../enrich.ts.
 *
 * Regex-based on purpose: we only need <head> tags, anchors and JSON-LD, and
 * the scraper avoids heavy HTML-parser dependencies.
 */
import { decodeEntities } from './text.js'
import { fold } from './geo.js'
import { isGeneratedBio } from './company-bio.js'

export type SocialKey = 'instagram' | 'facebook' | 'tiktok' | 'linkedin' | 'youtube' | 'twitter'
export type SocialLinks = Partial<Record<SocialKey, string>>

export interface IconCandidate {
  url: string
  /** Largest declared edge in px (0 when not declared). */
  size: number
  kind: 'apple-touch-icon' | 'manifest' | 'jsonld-logo' | 'og-logo' | 'tile' | 'header-logo' | 'icon' | 'mask-icon'
}

export interface SiteMeta {
  title?: string
  siteName?: string
  description?: string
  ogImage?: string
  /**
   * Banner candidates, best first: og:image, twitter:image, the
   * organisation's JSON-LD image, then large hero/slider images near the top
   * of the page. Checked (size, landscape, not a logo) by the enricher.
   */
  covers: string[]
  /** Web app manifest URL (its icons are often the best square logo). */
  manifest?: string
  icons: IconCandidate[]
  socials: SocialLinks
}

function attrs(tag: string): Record<string, string> {
  const out: Record<string, string> = {}
  const re = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*("([^"]*)"|'([^']*)'|([^\s"'>]+))/g
  let m: RegExpExecArray | null
  while ((m = re.exec(tag))) out[m[1].toLowerCase()] = decodeEntities(m[3] ?? m[4] ?? m[5] ?? '')
  return out
}

export function absolutise(href: string | undefined, base: string): string | undefined {
  if (!href) return undefined
  const h = href.trim()
  if (!h || h.startsWith('data:') || h.startsWith('javascript:') || h.startsWith('blob:')) return undefined
  try {
    const u = new URL(h, base)
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return undefined
    // Hotlinked on an https site: prefer https (mixed content is blocked).
    if (u.protocol === 'http:') u.protocol = 'https:'
    return u.toString()
  } catch {
    return undefined
  }
}

function maxSize(sizes: string | undefined): number {
  if (!sizes) return 0
  if (/any/i.test(sizes)) return 512
  let best = 0
  for (const m of sizes.matchAll(/(\d+)\s*x\s*(\d+)/gi)) best = Math.max(best, Number(m[1]), Number(m[2]))
  return best
}

/** The parts of a page we read, from the raw HTML. */
export function parseSiteMeta(html: string, baseUrl: string): SiteMeta {
  // Stop at </head> for meta/link tags where present (cheaper, fewer false hits).
  const headEnd = html.search(/<\/head>/i)
  const head = headEnd > 0 ? html.slice(0, headEnd) : html.slice(0, 200_000)
  let base = baseUrl
  const baseTag = head.match(/<base\s[^>]*>/i)
  if (baseTag) base = absolutise(attrs(baseTag[0]).href, baseUrl) ?? baseUrl

  const meta: SiteMeta = { icons: [], socials: {}, covers: [] }
  const titleM = head.match(/<title[^>]*>([\s\S]*?)<\/title>/i)
  if (titleM) meta.title = clean(titleM[1])

  for (const m of head.matchAll(/<meta\s[^>]*>/gi)) {
    const a = attrs(m[0])
    const key = (a.property || a.name || a.itemprop || '').toLowerCase()
    const content = a.content
    if (!content) continue
    if (/^(og:image(:secure_url|:url)?|twitter:image(:src)?)$/.test(key)) { const u = absolutise(content, base); if (u) meta.covers.push(u) }
    if (key === 'og:site_name') meta.siteName = clean(content)
    else if ((key === 'og:image' || key === 'og:image:secure_url' || key === 'og:image:url') && !meta.ogImage) meta.ogImage = absolutise(content, base)
    else if ((key === 'twitter:image' || key === 'twitter:image:src') && !meta.ogImage) meta.ogImage = absolutise(content, base)
    else if (key === 'og:logo') { const u = absolutise(content, base); if (u) meta.icons.push({ url: u, size: 0, kind: 'og-logo' }) }
    else if (key === 'msapplication-tileimage') { const u = absolutise(content, base); if (u) meta.icons.push({ url: u, size: 144, kind: 'tile' }) }
    else if (key === 'description' && !meta.description) meta.description = clean(content)
    else if (key === 'og:description' && !meta.description) meta.description = clean(content)
  }

  for (const m of head.matchAll(/<link\s[^>]*>/gi)) {
    const a = attrs(m[0])
    const rel = (a.rel || '').toLowerCase()
    const url = absolutise(a.href, base)
    if (!url) continue
    if (rel.split(/\s+/).includes('manifest')) { meta.manifest ??= url; continue }
    if (rel.includes('apple-touch-icon')) meta.icons.push({ url, size: maxSize(a.sizes) || 180, kind: 'apple-touch-icon' })
    else if (/(^|\s)icon(\s|$)/.test(rel) || rel === 'shortcut icon') {
      const svg = /\.svg(\?|$)/i.test(url) || /svg/i.test(a.type || '')
      meta.icons.push({ url, size: svg ? 512 : maxSize(a.sizes), kind: 'icon' })
    }
  }

  // JSON-LD: Organization (or similar) logo + sameAs profiles.
  for (const m of html.matchAll(/<script[^>]+type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    let data: unknown
    try { data = JSON.parse(m[1].trim()) } catch { continue }
    for (const node of flattenLd(data)) {
      const type = ([] as unknown[]).concat(node['@type'] ?? []).map(String).join(' ')
      if (!/Organization|Corporation|LocalBusiness|Hotel|Resort|SkiResort|Brand|Website|WebSite|LodgingBusiness|TravelAgency/i.test(type)) continue
      const logo = node.logo
      const logoUrl = typeof logo === 'string' ? logo : (logo && typeof logo === 'object' ? String((logo as Record<string, unknown>).url ?? (logo as Record<string, unknown>).contentUrl ?? '') : '')
      const abs = absolutise(logoUrl, base)
      if (abs && /Organization|Corporation|LocalBusiness|Hotel|Resort|Brand|LodgingBusiness|TravelAgency/i.test(type)) {
        meta.icons.push({ url: abs, size: 0, kind: 'jsonld-logo' })
      }
      if (/Organization|LocalBusiness|Hotel|Resort|LodgingBusiness|TravelAgency/i.test(type)) {
        for (const im of ([] as unknown[]).concat(node.image ?? []).slice(0, 3)) {
          const iu = typeof im === 'string' ? im : (im && typeof im === 'object' ? String((im as Record<string, unknown>).url ?? (im as Record<string, unknown>).contentUrl ?? '') : '')
          const abs2 = absolutise(iu, base)
          if (abs2) meta.covers.push(abs2)
        }
      }
      for (const s of ([] as unknown[]).concat(node.sameAs ?? [])) {
        if (typeof s === 'string') addSocial(meta.socials, s)
      }
    }
  }

  for (const u of heroImages(html, base)) meta.covers.push(u)
  meta.covers = [...new Set(meta.covers)]

  // The site header's own logo image (<header>, else the top of <body>).
  for (const url of headerLogos(html, base)) meta.icons.push({ url, size: 0, kind: 'header-logo' })

  // Anchors anywhere on the page (footers carry the social links).
  for (const m of html.matchAll(/<a\s[^>]*href\s*=\s*("([^"]*)"|'([^']*)')[^>]*>/gi)) {
    const href = decodeEntities(m[2] ?? m[3] ?? '')
    if (/instagram|facebook|fb\.com|tiktok|linkedin|youtube|youtu\.be|twitter|x\.com/i.test(href)) addSocial(meta.socials, href)
  }
  return meta
}

/**
 * <img> tags that are the site's logo: inside <header> (or the first part of
 * <body>), with "logo" in the src, class, id or alt, or inside a link/div
 * whose class says logo/brand. Lazy-load attributes are read too.
 */
export function headerLogos(html: string, base: string): string[] {
  const hStart = html.search(/<header[\s>]/i)
  let scope: string
  if (hStart >= 0) {
    const hEnd = html.indexOf('</header>', hStart)
    scope = html.slice(hStart, hEnd > 0 ? hEnd : hStart + 60_000)
  } else {
    const b = html.search(/<body[\s>]/i)
    scope = html.slice(Math.max(0, b), Math.max(0, b) + 40_000)
  }
  const out: string[] = []
  const re = /<(a|div|span)\s[^>]*class\s*=\s*["']([^"']*)["'][^>]*>|<img\s[^>]*>/gi
  let brandCtx = 0
  for (let m = re.exec(scope); m && out.length < 4; m = re.exec(scope)) {
    if (m[1]) { brandCtx = /logo|brand/i.test(m[2]) ? 3 : Math.max(0, brandCtx - 1); continue }
    const a = attrs(m[0])
    const lazy = a['data-src'] || a['data-lazy-src'] || a['data-original']
    const src = (a.src && !a.src.startsWith('data:') ? a.src : lazy) || ''
    if (!src) continue
    const hay = m[0] // any attribute may say logo (class, id, alt, elementtiming, data-*)
    const inBrand = brandCtx > 0
    brandCtx = 0 // a logo/brand container holds one logo image
    if (!/logo/i.test(hay) && !inBrand) continue
    const u = absolutise(src, base)
    if (u && !out.includes(u)) out.push(u)
  }
  return out
}

/**
 * Large photos near the top of the page (a hero, slider or header image): an
 * <img> whose srcset offers >= 1200 px or whose class/src says hero, slider,
 * banner, header, cover or stage, and CSS background images there. Logos and
 * icons are skipped; at most 6.
 */
export function heroImages(html: string, base: string): string[] {
  const b = Math.max(0, html.search(/<body[\s>]/i))
  const scope = html.slice(b, b + 150_000)
  const out: string[] = []
  for (const m of scope.matchAll(/<img\s[^>]*>/gi)) {
    if (out.length >= 6) break
    const a = attrs(m[0])
    let best = '', bw = 0
    for (const part of (a.srcset || a['data-srcset'] || '').split(',')) {
      const [u, w] = part.trim().split(/\s+/)
      const n = w && /^\d+w$/.test(w) ? Number(w.slice(0, -1)) : 0
      if (u && n > bw) { bw = n; best = u }
    }
    const src = best || a['data-src'] || a['data-lazy-src'] || a.src || ''
    const hay = `${a.class ?? ''} ${a.id ?? ''} ${src}`
    if (!src || /logo|icon|avatar|badge|flag|sprite|\.svg(\?|$)/i.test(hay)) continue
    const width = Number((a.width || '').replace(/\D/g, '')) || 0
    if (bw < 1200 && width < 1200 && !/hero|slider|slide|banner|header|cover|stage|keyvisual|teaser/i.test(hay)) continue
    const u = absolutise(src, base)
    if (u && !out.includes(u)) out.push(u)
  }
  for (const m of scope.slice(0, 100_000).matchAll(/background(?:-image)?\s*:\s*url\(\s*['"]?([^'")]+)/gi)) {
    if (out.length >= 6) break
    const raw = decodeEntities(m[1])
    if (!/\.(jpe?g|webp|png|avif)(\?|$)/i.test(raw) || /logo|icon|pattern|texture/i.test(raw)) continue
    const u = absolutise(raw, base)
    if (u && !out.includes(u)) out.push(u)
  }
  return out
}

function flattenLd(data: unknown): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = []
  const walk = (v: unknown, depth: number) => {
    if (depth > 4 || !v) return
    if (Array.isArray(v)) { for (const x of v) walk(x, depth + 1); return }
    if (typeof v !== 'object') return
    const o = v as Record<string, unknown>
    out.push(o)
    if (o['@graph']) walk(o['@graph'], depth + 1)
    if (o.publisher) walk(o.publisher, depth + 1)
    if (o.brand) walk(o.brand, depth + 1)
  }
  walk(data, 0)
  return out
}

function clean(s: string): string {
  return decodeEntities(s).replace(/\s+/g, ' ').trim()
}

// ── Socials ────────────────────────────────────────────────────────────────

const RESERVED: Record<SocialKey, RegExp> = {
  instagram: /^(p|reel|reels|tv|stories|explore|accounts|direct|about|legal|developer|share)$/i,
  facebook: /^(sharer|sharer\.php|share|share\.php|dialog|plugins|tr|login|help|policies|privacy|events|groups|watch|photo|photo\.php|story\.php|permalink\.php|hashtag|l\.php|business|ads|marketplace|gaming)$/i,
  tiktok: /^(share|embed|tag|music|discover|video|t|legal|about)$/i,
  linkedin: /^(sharearticle|shareArticle|share|feed|jobs|login|signup|legal|pulse|posts|learning|help)$/i,
  youtube: /^(watch|embed|shorts|results|playlist|redirect|share|t|feed|about|howyoutubeworks)$/i,
  twitter: /^(intent|share|home|search|hashtag|i|login|signup|tos|privacy|explore|settings|messages|notifications)$/i,
}

/**
 * Normalise a link to one platform's profile URL, or undefined for share
 * links, single posts/videos and anything that isn't a profile.
 */
export function normaliseSocial(href: string): { key: SocialKey; url: string } | undefined {
  let u: URL
  try { u = new URL(href.trim(), 'https://example.invalid') } catch { return undefined }
  if (u.hostname === 'example.invalid') return undefined
  const host = u.hostname.toLowerCase().replace(/^(www|m|mobile|web|[a-z]{2}(-[a-z]{2})?)\./, '')
  const parts = u.pathname.split('/').filter(Boolean)
  if (/[?&](u|url|text|status)=/.test(u.search) && !/youtube/.test(host)) return undefined
  const first = parts[0] ?? ''
  const handle = (s: string) => /^[A-Za-z0-9_.\-@%]{2,80}$/.test(s)

  if (host === 'instagram.com') {
    if (!first || RESERVED.instagram.test(first) || !handle(first)) return undefined
    return { key: 'instagram', url: `https://www.instagram.com/${first}/` }
  }
  if (host === 'facebook.com' || host === 'fb.com' || host === 'fb.me') {
    if (!first || RESERVED.facebook.test(first)) return undefined
    if (first === 'pages' && parts.length >= 2) return { key: 'facebook', url: `https://www.facebook.com/${parts.slice(0, 3).join('/')}` }
    if (first === 'profile.php') {
      const id = u.searchParams.get('id')
      return id && /^\d+$/.test(id) ? { key: 'facebook', url: `https://www.facebook.com/profile.php?id=${id}` } : undefined
    }
    if (!handle(first) || parts.length > 2) return undefined
    return { key: 'facebook', url: `https://www.facebook.com/${first}` }
  }
  if (host === 'tiktok.com') {
    if (!first.startsWith('@') || parts.length > 1 || !handle(first)) return undefined
    return { key: 'tiktok', url: `https://www.tiktok.com/${first}` }
  }
  if (host === 'linkedin.com') {
    if ((first === 'company' || first === 'school' || first === 'showcase') && parts[1] && handle(parts[1])) {
      return { key: 'linkedin', url: `https://www.linkedin.com/${first}/${parts[1]}/` }
    }
    return undefined
  }
  if (host === 'youtube.com') {
    if (first.startsWith('@') && handle(first)) return { key: 'youtube', url: `https://www.youtube.com/${first}` }
    if ((first === 'channel' || first === 'c' || first === 'user') && parts[1] && handle(parts[1])) {
      return { key: 'youtube', url: `https://www.youtube.com/${first}/${parts[1]}` }
    }
    return undefined
  }
  if (host === 'twitter.com' || host === 'x.com') {
    if (!first || RESERVED.twitter.test(first) || parts.length > 1 || !/^[A-Za-z0-9_]{1,15}$/.test(first)) return undefined
    return { key: 'twitter', url: `https://x.com/${first}` }
  }
  return undefined
}

function addSocial(into: SocialLinks, href: string) {
  const n = normaliseSocial(href)
  if (n && !into[n.key]) into[n.key] = n.url
}

// ── Helpers for enrichment decisions ──────────────────────────────────────

const GENERIC_WORDS = new Set([
  'ski', 'skiing', 'resort', 'resorts', 'mountain', 'mountains', 'mtn', 'the', 'and', 'hotel', 'hotels', 'group',
  'company', 'club', 'school', 'snow', 'sports', 'sport', 'employer', 'holidays', 'chalets', 'chalet', 'lodge',
  'village', 'via', 'france', 'travail', 'area', 'collection', 'tours', 'travel', 'heli', 'helicopter', 'park',
])

/** Distinctive words of a company name, folded (e.g. "Arapahoe Basin" -> arapahoe, basin). */
export function nameTokens(name: string): string[] {
  return fold(name).split(/[^a-z0-9]+/).filter(w => w.length >= 4 && !GENERIC_WORDS.has(w))
}

/**
 * True when the page plausibly belongs to the company: a distinctive word of
 * its name appears in the page title, site name or host. Guards against
 * parked domains and wrong guesses.
 */
export function pageMatchesCompany(name: string, meta: Pick<SiteMeta, 'title' | 'siteName'>, finalUrl: string): boolean {
  const toks = nameTokens(name)
  let host = ''
  try { host = new URL(finalUrl).hostname } catch { /* ignore */ }
  const hay = fold(`${meta.title ?? ''} ${meta.siteName ?? ''} ${host.replace(/[.-]/g, ' ')}`).replace(/[^a-z0-9]+/g, ' ')
  const squashed = hay.replace(/ /g, '')
  if (!toks.length) {
    // All-generic name ("Ski Racing Employer"): fall back to the whole name squashed.
    const all = fold(name).replace(/[^a-z0-9]/g, '')
    return all.length >= 4 && squashed.includes(all.slice(0, Math.min(all.length, 10)))
  }
  return toks.some(t => hay.split(' ').includes(t) || squashed.includes(t))
}

/** The scraper's own placeholder description, safe to replace (see company-bio.ts). */
export function isGenericDescription(desc: string | null | undefined): boolean {
  return isGeneratedBio(desc)
}

/** A meta description worth showing as a company's About text. */
export function usableDescription(desc: string | undefined): string | undefined {
  if (!desc) return undefined
  const d = desc.replace(/\s+/g, ' ').trim()
  if (d.length < 50 || d.length > 600) return undefined
  if (/cookie|javascript|enable js|404|page not found|access denied|just a moment/i.test(d)) return undefined
  return d
}
