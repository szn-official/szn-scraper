/**
 * Company enrichment: fill a scraped company's logo, cover image, socials and
 * About text from its own homepage. Runs in the scraper (GitHub Actions),
 * never on a page request. Logos are copied into Supabase Storage and our URL
 * is stored (lib/logo-store.ts, 29 Dec 2026); the external URL is kept only
 * when copying isn't possible (no storage key, SVG, download failed). Covers
 * (banners) are picked from og:image, twitter:image, JSON-LD image and hero
 * images (>= 1200 px, landscape, not a logo) and copied the same way when
 * under the bucket's 2 MB limit (30 Dec 2026), else kept as the URL.
 *
 * Politeness and cost:
 * - one homepage request per company per run, robots.txt respected, the
 *   scraper's own User-Agent, short timeouts and no retries;
 * - a company is read at most once per 30 days (company_profile.enriched_at),
 *   and only while something is still missing;
 * - images are checked with a Range request for their first 64 KB.
 *
 * Only fills gaps: a value that is already set is never replaced, and
 * companies an employer owns are never touched (user_id is NULL for scraped
 * companies; admin-imported ones belong to an admin account).
 */
import type { PrismaClient, Prisma } from '@szn/database'
import { pngIsLight } from './lib/png-light.js'
import { selfHostCover, selfHostLogo, supabaseLogoStore, isSelfHostedLogo, type LogoStore } from './lib/logo-store.js'
import { PoliteHttp, RobotsDisallowedError } from './lib/http.js'
import { imageSize } from './lib/image-probe.js'
import {
  pageMatchesCompany, parseSiteMeta,
  type IconCandidate, type SiteMeta, type SocialKey, type SocialLinks,
} from './lib/site-meta.js'
import { fold } from './lib/geo.js'
import { isJunkPhotoUrl } from '../lib/job-photos.js'
import { NOT_A_HOMEPAGE, hostOf } from './lib/company-clean.js'

export { hostOf }

export const ENRICH_INTERVAL_DAYS = 30
/** A company with live jobs but no logo is read again after this many days. */
export const RETRY_NO_LOGO_DAYS = 7

/**
 * Brands whose scraped record carries their parent group's careers site
 * (Alterra, POWDR) or none. Their own homepages, so each gets its own logo
 * rather than the group's. Keys are folded company names.
 */
export const BRAND_WEBSITES: Record<string, string> = {
  'arapahoe basin': 'https://www.arapahoebasin.com',
  'blue mountain resort': 'https://www.bluemountain.ca',
  'big bear mountain resort': 'https://www.bigbearmountainresort.com',
  'solitude mountain resort': 'https://www.solitudemountain.com',
  'stratton mountain': 'https://www.stratton.com',
  'winter park resort': 'https://www.winterparkresort.com',
  'june mountain': 'https://www.junemountain.com',
  'mike wiegele helicopter skiing': 'https://www.wiegele.com',
  'cmh heli skiing': 'https://www.cmhheli.com',
  'schweitzer': 'https://www.schweitzer.com',
  'crystal mountain': 'https://www.crystalmountainresort.com',
  'deer valley resort': 'https://www.deervalley.com',
  'sugarbush resort': 'https://www.sugarbush.com',
  'palisades tahoe': 'https://www.palisadestahoe.com',
  'steamboat': 'https://www.steamboat.com',
  'snowshoe mountain': 'https://www.snowshoemtn.com',
  'ski butlers': 'https://www.skibutlers.com',
  'tremblant': 'https://www.tremblant.ca',
  'mammoth mountain': 'https://www.mammothmountain.com',
  'powderbird': 'https://www.powderbird.com',
  'mt bachelor': 'https://www.mtbachelor.com',
  'woodward park city': 'https://www.woodwardparkcity.com',
  'soda springs resort': 'https://www.skisodasprings.com',
  'copper mountain resort': 'https://www.coppercolorado.com',
  'eldora mountain resort': 'https://www.eldora.com',
  'boreal': 'https://www.rideboreal.com',
  'snowbird': 'https://www.snowbird.com',
  'six senses crans montana': 'https://www.sixsenses.com',
  'grandvalira resorts andorra': 'https://www.grandvalira.com',
  // Scraped from an ATS feed with no website on record (Dec 2026 logo pass).
  'hakuba hotel group': 'https://hakubahospitalitygroup.com',
  'northern lights village': 'https://www.northernlightsvillage.com',
  'alpazur hotels': 'https://www.alpazur.com',
  'zist': 'https://www.zist.fr',
  'experimental group': 'https://www.experimentalgroup.com',
  'maison bouvier': 'https://maison-bouvier.com',
  'saariselka ski sport resort': 'https://skisaariselka.com',
  'holiday club are': 'https://www.holidayclub.se',
  'idre himmelfjall': 'https://www.idrehimmelfjall.se',
  'lodgen spiseri hemsedal': 'https://lodgenspiseri.no',
  'stovepipe wells': 'https://www.stovepipedeathvalley.com',
  'branas': 'https://www.branas.se',
  'santas hotels': 'https://santashotels.fi',
  'htm niseko': 'https://www.htmniseko.com',
  'tanndalen': 'https://www.tanndalen.com',
}


export interface EnrichCandidate {
  id: string
  name: string
  website: string | null
  logo_url: string | null
  cover_image_url: string | null
  social_links: Prisma.JsonValue
  description: string
  user_id: string | null
  /** A live job's posting URL: its careers site is the fallback page for branding. */
  careers_url?: string | null
}

export interface EnrichReport {
  candidates: number
  attempted: number
  fetched: number
  logoFilled: number
  coverFilled: number
  socialsFilled: number
  descriptionFilled: number
  websiteFilled: number
  skipped: Record<string, number>
  errors: string[]
  jobImagesFilled: number
  /** New logos copied into our storage (the rest of logoFilled kept the external URL). */
  logoSelfHosted?: number
  /** New covers copied into our storage (the rest of coverFilled kept the external URL, e.g. over 2 MB). */
  coverSelfHosted?: number
  /** Logos already on file that were hotlinked and are now copied into our storage. */
  logosRehosted?: number
  totals?: { companies: number; withLogo: number; withCover: number; withSocials: number; activeJobs: number; activeJobsWithImage: number }
  durationMs: number
}

export interface EnrichOptions {
  log?: (m: string) => void
  /** Max companies read per run (keeps the scraper run short). */
  limit?: number
  /** Stop starting new companies after this many ms. */
  budgetMs?: number
  concurrency?: number
  http?: PoliteHttp
  /** Compute changes but write nothing. */
  dryRun?: boolean
  /** Where logos are copied (default: Supabase Storage from env; null = keep external URLs). */
  store?: LogoStore | null
  /** Hotlinked logos already on file to copy per run (default 40). */
  rehostLimit?: number
}


/**
 * The homepage to read for a company, or why there isn't one. A website that
 * several companies share is a parent group's or a job board's, so it would
 * give every brand the same logo: skip it unless the brand map knows better.
 */
export function homepageFor(c: Pick<EnrichCandidate, 'name' | 'website'>, sharedHosts: Set<string>): { url?: string; reason?: string; fromBrandMap?: boolean } {
  const mapped = BRAND_WEBSITES[fold(c.name).replace(/[^a-z0-9]+/g, ' ').trim()]
  if (mapped) return { url: `${mapped.replace(/\/$/, '')}/`, fromBrandMap: true }
  const host = hostOf(c.website)
  if (!host) return { reason: 'no_website' }
  if (NOT_A_HOMEPAGE.test(host)) return { reason: 'job_board_website' }
  if (sharedHosts.has(host)) return { reason: 'shared_website' }
  // Keep the host as the company gave it (www or not); careers.example.com -> www.example.com.
  let given = host
  try { given = new URL(/^https?:\/\//i.test(c.website!) ? c.website! : `https://${c.website}`).hostname.toLowerCase() } catch { /* keep */ }
  const stripped = given.replace(/^(careers|jobs|job|employment|work|recruitment|apply|carrieres|karriere)\./, '')
  const root = stripped !== given && stripped.split('.').length === 2 ? `www.${stripped}` : stripped
  return { url: `https://${root}/` }
}

function asSocials(v: Prisma.JsonValue): SocialLinks {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return {}
  const out: SocialLinks = {}
  for (const [k, val] of Object.entries(v)) if (typeof val === 'string' && val) out[k as SocialKey] = val
  return out
}

/** CMS/ATS default icons that are nobody's brand. */
export const GENERIC_ICON = /(s\.w\.org\/|wp-includes\/images\/w-logo|\/wp-content\/plugins\/|squarespace\.com\/universal\/default-favicon|wix\.com\/favicon|wixstatic\.com\/.*default.*favicon|cdn\.shopify\.com\/shopifycloud\/|webflow\.com\/img\/(favicon|webclip)|teamtailor-cdn\.com\/assets\/favicon|gravatar\.com|placeholder|default[-_]?favicon|\/favicon-default)/i
/** A logo meant for dark backgrounds (it would vanish on our white tile). */
export const LIGHT_LOGO_NAME = /(^|[-_./])(white|wht|reverse[d]?|negative|inverse|inverted|knockout)([-_./]|$)/i

const RANK: Record<IconCandidate['kind'], number> = {
  'apple-touch-icon': 0, manifest: 0, 'jsonld-logo': 1, 'og-logo': 1, tile: 2, 'header-logo': 3, icon: 4, 'mask-icon': 9,
}

/**
 * Logo candidates in the order worth trying: app icons (square, sized for
 * screens) first, then declared brand logos, then the header logo, then large
 * favicons. Tiny favicons (< 64 px), Safari mask icons (one colour), generic
 * CMS icons and logos made for dark backgrounds are dropped.
 */
export function logoOrder(icons: IconCandidate[]): IconCandidate[] {
  const seen = new Set<string>()
  return icons
    .filter(i => i.kind !== 'mask-icon')
    .filter(i => i.kind !== 'icon' || i.size >= 64)
    .filter(i => !GENERIC_ICON.test(i.url))
    .filter(i => { try { return !LIGHT_LOGO_NAME.test(new URL(i.url).pathname) } catch { return false } })
    .sort((a, b) => RANK[a.kind] - RANK[b.kind] || b.size - a.size)
    .filter(i => (seen.has(i.url) ? false : (seen.add(i.url), true)))
}

/** Back-compat name used by older callers/tests. */
export const iconOrder = logoOrder

const MAX_LOGO_BYTES = 2_000_000
const MAX_COVER_BYTES = 8_000_000

/** An SVG whose every declared colour is near-white (a logo for dark headers). */
export function svgIsLight(svg: string): boolean {
  const t = svg.toLowerCase()
  const cols = [...t.matchAll(/(?:fill|stroke|stop-color)\s*[:=]\s*["']?\s*(#[0-9a-f]{3,8}|white|black|currentcolor|rgb\([^)]*\))/g)].map(m => m[1])
  if (!cols.length) return false // default fill is black
  return cols.every(c => {
    if (c === 'white') return true
    if (!c.startsWith('#')) return false
    let h = c.slice(1)
    if (h.length === 3 || h.length === 4) h = h.slice(0, 3).split('').map(x => x + x).join('')
    const r = parseInt(h.slice(0, 2), 16), g = parseInt(h.slice(2, 4), 16), b = parseInt(h.slice(4, 6), 16)
    return 0.299 * r + 0.587 * g + 0.114 * b > 225
  })
}

export interface LogoProbe { ok: boolean; square: boolean; reason?: string }

/**
 * Check a logo URL as a visitor's browser would load it: 200, really an image
 * (not a bot-wall HTML page), https, not a tiny favicon, not white-on-nothing.
 * Square-ish images (app icons) are what the logo tile shows best.
 */
export async function probeLogo(http: PoliteHttp, url: string): Promise<LogoProbe> {
  if (!/^https:\/\//i.test(url)) return { ok: false, square: false, reason: 'not_https' }
  try {
    const r = await http.head(url)
    if (!r.contentType.startsWith('image/')) return { ok: false, square: false, reason: 'not_image' }
    if (r.length !== null && (r.length < 100 || r.length > MAX_LOGO_BYTES)) return { ok: false, square: false, reason: 'size' }
    if (r.contentType.includes('svg')) {
      const text = new TextDecoder().decode(r.bytes)
      if (r.bytes.length <= 100 || !/<svg/i.test(text)) return { ok: false, square: false, reason: 'bad_svg' }
      if (svgIsLight(text)) return { ok: false, square: false, reason: 'light' }
      const vb = text.match(/viewBox\s*=\s*["']\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)/i)
      const ratio = vb ? Number(vb[1]) / Math.max(1, Number(vb[2])) : 1
      return { ok: true, square: ratio >= 0.75 && ratio <= 1.34 }
    }
    if (r.bytes.length < 300) return { ok: false, square: false, reason: 'tiny' }
    // White-on-transparent PNG (made for dark headers): invisible on our white tile.
    if (r.contentType.includes('png') && pngIsLight(r.bytes)) return { ok: false, square: false, reason: 'light' }
    const size = imageSize(r.bytes)
    if (!size) return { ok: r.bytes.length >= 500, square: false, reason: r.bytes.length >= 500 ? undefined : 'tiny' }
    const { width: w, height: h } = size
    const square = w / Math.max(1, h) >= 0.75 && w / Math.max(1, h) <= 1.34
    if (square ? Math.min(w, h) < 64 : (h < 40 || w < 120)) return { ok: false, square, reason: 'small' }
    return { ok: true, square }
  } catch {
    return { ok: false, square: false, reason: 'fetch_failed' }
  }
}

/** Check a logo URL: 200, an image, a sensible size, not a tiny favicon. */
export async function validLogo(http: PoliteHttp, url: string): Promise<boolean> {
  return (await probeLogo(http, url)).ok
}

/** Icons a web app manifest lists (one small JSON request). */
async function manifestIcons(http: PoliteHttp, url: string): Promise<IconCandidate[]> {
  try {
    const m = await http.json<{ icons?: { src?: string; sizes?: string; purpose?: string }[] }>(url)
    return (m.icons ?? [])
      .filter(i => i.src && !/maskable|monochrome/i.test(i.purpose ?? ''))
      .flatMap((i): IconCandidate[] => {
        const sizes = [...(i.sizes ?? '').matchAll(/(\d+)\s*x\s*(\d+)/gi)].map(x => Math.max(Number(x[1]), Number(x[2])))
        try {
          return [{ url: new URL(i.src!, url).toString().replace(/^http:/, 'https:'), size: Math.max(0, ...sizes), kind: 'manifest' }]
        } catch {
          return []
        }
      })
  } catch {
    return []
  }
}

/**
 * The best logo a page offers: the first square candidate that checks out,
 * else the first wide one (a header wordmark). At most `max` image checks.
 */
export async function pickLogo(http: PoliteHttp, meta: SiteMeta, pageUrl: string, max = 6): Promise<string | undefined> {
  const origin = new URL(pageUrl).origin
  let icons = [...meta.icons, { url: `${origin}/apple-touch-icon.png`, size: 180, kind: 'apple-touch-icon' as const }]
  if (meta.manifest && !meta.icons.some(i => i.kind === 'apple-touch-icon' && i.size >= 128)) icons = [...icons, ...(await manifestIcons(http, meta.manifest))]
  let wide: string | undefined
  for (const ic of logoOrder(icons).slice(0, max)) {
    const p = await probeLogo(http, ic.url)
    if (!p.ok) continue
    if (p.square) return ic.url
    wide ??= ic.url
  }
  return wide
}

/** A banner is shown up to ~1200 px wide (company page 4:1 / 5:2, job cards): smaller looks soft. */
export const COVER_MIN_WIDTH = 1200

/** Check a cover URL: a landscape photo at least COVER_MIN_WIDTH wide, not a strip. */
export async function validCover(http: PoliteHttp, url: string): Promise<boolean> {
  try {
    const r = await http.head(url)
    if (!r.contentType.startsWith('image/') || r.contentType.includes('svg') || r.contentType.includes('icon')) return false
    if (r.length !== null && (r.length < 20_000 || r.length > MAX_COVER_BYTES)) return false
    const size = imageSize(r.bytes)
    if (!size) return true // progressive JPEG headers can sit past 64 KB; type + size passed
    const ratio = size.width / Math.max(1, size.height)
    return size.width >= COVER_MIN_WIDTH && ratio >= 1.25 && ratio <= 4
  } catch {
    return false
  }
}

/**
 * The page's best banner: the first candidate (og:image, twitter:image,
 * JSON-LD image, hero images; SiteMeta.covers) that isn't a logo, icon,
 * screenshot or stand-in (isJunkPhotoUrl) and checks out as a large landscape
 * photo. At most `max` image checks. Text-heavy promo graphics can't be told
 * from photos by size alone; the reviewed backfill catches those.
 */
export async function pickCover(http: PoliteHttp, meta: Pick<SiteMeta, 'covers' | 'ogImage'>, logoUrl?: string, max = 4): Promise<string | undefined> {
  const list = [...new Set([...(meta.covers ?? []), ...(meta.ogImage ? [meta.ogImage] : [])])]
  let tried = 0
  for (const u of list) {
    if (tried >= max) break
    if (u === logoUrl || isJunkPhotoUrl(u)) continue
    try { if (/logo|favicon|icon/i.test(new URL(u).pathname)) continue } catch { continue }
    tried++
    if (await validCover(http, u)) return u
  }
  return undefined
}

/** A stored cover that is a real image (the legacy /images/placeholders/* stock paths count as none). */
export function hasCover(v: string | null | undefined): boolean {
  return !!v && !v.startsWith('/images/placeholders/')
}

export interface CompanyPatch {
  logo_url?: string
  cover_image_url?: string
  social_links?: SocialLinks
  description?: string
  website?: string
}

/** Read one company's homepage and work out which gaps it fills. */
export async function enrichOne(http: PoliteHttp, c: EnrichCandidate, homepage: string, fromBrandMap: boolean): Promise<{ patch: CompanyPatch; fetched: boolean; reason?: string }> {
  let page: { url: string; text: string; contentType: string }
  try {
    page = await http.page(homepage)
  } catch (err) {
    if (err instanceof RobotsDisallowedError) return { patch: {}, fetched: false, reason: 'robots_disallowed' }
    return { patch: {}, fetched: true, reason: 'fetch_failed' }
  }
  if (!/html/i.test(page.contentType)) return { patch: {}, fetched: true, reason: 'not_html' }
  const meta = parseSiteMeta(page.text, page.url)
  if (!pageMatchesCompany(c.name, meta, page.url)) return { patch: {}, fetched: true, reason: 'name_mismatch' }

  const patch: CompanyPatch = {}
  if (!c.logo_url) {
    const logo = await pickLogo(http, meta, page.url)
    if (logo) patch.logo_url = logo
  }
  if (!hasCover(c.cover_image_url)) {
    const cover = await pickCover(http, meta, patch.logo_url ?? c.logo_url ?? undefined)
    if (cover) patch.cover_image_url = cover
  }
  const have = asSocials(c.social_links)
  const add: SocialLinks = {}
  for (const [k, v] of Object.entries(meta.socials) as [SocialKey, string][]) if (!have[k]) add[k] = v
  if (Object.keys(add).length) patch.social_links = { ...have, ...add }
  // No About text from the homepage: a site's meta description is booking copy,
  // often not in English. Bios are curated (data/company-bios.json) or the
  // scraper's placeholder (company-bio.ts) until one is.
  // A scraped brand whose record held its parent group's site: store its own.
  const host = hostOf(c.website)
  if (c.user_id === null && fromBrandMap && (!host || host !== hostOf(page.url))) patch.website = new URL(page.url).origin
  return { patch, fetched: true }
}

/**
 * The employer's own careers site for a live job's posting URL, as a second
 * page to read for branding when the homepage gives no logo or cover: a
 * branded careers host (careers.example.com, example.teamtailor.com) or the
 * company's own domain. Job boards and aggregators are never used.
 */
export function careersPageFor(c: Pick<EnrichCandidate, 'careers_url' | 'website'>): string | undefined {
  if (!c.careers_url) return undefined
  let u: URL
  try { u = new URL(c.careers_url) } catch { return undefined }
  if (u.protocol !== 'https:') return undefined
  const host = u.hostname.toLowerCase()
  // An employer's own subdomain on a careers-site builder carries its branding.
  const atsSite = /^[a-z0-9-]+\.(teamtailor\.com|bamboohr\.com|breezy\.hr|recruitee\.com|softy\.pro|hiringthing\.com|applytojob\.com)$/.test(host)
    && !/^(www|app|jobs|careers|api)\./.test(host)
  if (!atsSite && NOT_A_HOMEPAGE.test(host)) return undefined
  const own = hostOf(c.website)
  const branded = atsSite
    || /^(careers?|jobs?|emplois?|carrieres?|karriere|recrutement|carriere|jobb\w*)\./.test(host)
    || (!!own && (host === own || host.endsWith(`.${own}`)))
  if (!branded) return undefined
  // Workday, iCIMS, UltiPro and friends are generic portals: their pages carry the ATS's brand.
  if (/myworkdayjobs|icims|ultipro|ukg|taleo|successfactors|paylocity|adp\.com|oraclecloud|dayforce|jobvite|greenhouse|lever\.co|smartrecruiters|workable/.test(host)) return undefined
  return `${u.origin}/`
}

/** Companies that may be enriched now (see module comment). */
export async function loadCandidates(db: PrismaClient, limit: number): Promise<{ rows: EnrichCandidate[]; sharedHosts: Set<string> }> {
  const rows = await db.$queryRaw<EnrichCandidate[]>`
    SELECT c.id, c.name, c.website, c.logo_url, c.cover_image_url, c.social_links, c.description, c.user_id,
      (SELECT j.external_url FROM sznapp.job_post j WHERE j.company_id = c.id AND j.status = 'active' AND j.external_url ~ '^https://'
        ORDER BY j.created_at DESC LIMIT 1) AS careers_url
    FROM sznapp.company_profile c
    LEFT JOIN sznapp."user" u ON u.id = c.user_id
    WHERE c.archived_at IS NULL
      AND (c.user_id IS NULL OR u.role = 'admin')
      AND (c.enriched_at IS NULL OR c.enriched_at < now() - make_interval(days => ${ENRICH_INTERVAL_DAYS})
           -- hiring now and still no logo: look again weekly (sites change, walls lift)
           OR (coalesce(c.logo_url, '') = '' AND c.enriched_at < now() - make_interval(days => ${RETRY_NO_LOGO_DAYS})
               AND EXISTS (SELECT 1 FROM sznapp.job_post j WHERE j.company_id = c.id AND j.status = 'active')))
      AND (coalesce(c.logo_url, '') = '' OR coalesce(c.cover_image_url, '') = '' OR c.cover_image_url LIKE '/images/placeholders/%'
           OR c.social_links IS NULL OR c.social_links::text IN ('null', '{}', '[]'))
    ORDER BY (SELECT count(*) FROM sznapp.job_post j WHERE j.company_id = c.id AND j.status = 'active') DESC, c.created_at ASC
    LIMIT ${limit}`
  const hosts = await db.$queryRaw<{ website: string | null }[]>`
    SELECT website FROM sznapp.company_profile WHERE archived_at IS NULL AND coalesce(website, '') <> ''`
  const count = new Map<string, number>()
  for (const h of hosts) {
    const host = hostOf(h.website)
    if (host) count.set(host, (count.get(host) ?? 0) + 1)
  }
  return { rows, sharedHosts: new Set([...count].filter(([, n]) => n > 1).map(([h]) => h)) }
}

async function writePatch(db: PrismaClient, id: string, p: CompanyPatch, fetched: boolean) {
  // Fill-only: each column keeps any value it already has.
  await db.$executeRaw`
    UPDATE sznapp.company_profile SET
      logo_url = CASE WHEN coalesce(logo_url, '') = '' THEN coalesce(${p.logo_url ?? null}, logo_url) ELSE logo_url END,
      cover_image_url = CASE WHEN coalesce(cover_image_url, '') = '' OR cover_image_url LIKE '/images/placeholders/%' THEN coalesce(${p.cover_image_url ?? null}, cover_image_url) ELSE cover_image_url END,
      social_links = CASE WHEN ${p.social_links ? JSON.stringify(p.social_links) : null}::jsonb IS NULL THEN social_links
                          ELSE ${p.social_links ? JSON.stringify(p.social_links) : null}::jsonb || coalesce(CASE WHEN jsonb_typeof(social_links) = 'object' THEN social_links END, '{}'::jsonb) END,
      website = CASE WHEN ${p.website ?? null}::text IS NOT NULL AND user_id IS NULL THEN ${p.website ?? null} ELSE website END,
      enriched_at = CASE WHEN ${fetched} THEN now() ELSE enriched_at END
    WHERE id = ${id}`
}

/**
 * Copy logos that are still hotlinked into our storage (a few per run, oldest
 * companies first). Only companies the scraper or an admin owns and nobody has
 * claimed: an employer's own logo is theirs. The swap is conditional on the
 * URL not having changed meanwhile. The image itself is unchanged.
 */
export async function rehostLogos(db: PrismaClient, http: PoliteHttp, store: LogoStore, limit: number, log: (m: string) => void = () => {}): Promise<number> {
  const rows = await db.$queryRaw<{ id: string; name: string; logo_url: string }[]>`
    SELECT c.id, c.name, c.logo_url FROM sznapp.company_profile c
    WHERE c.logo_url ~ '^https://' AND c.logo_url NOT LIKE ${store.publicBase + '%'}
      AND c.logo_url NOT LIKE '%.supabase.co/storage/v1/object/public/%'
      AND (c.user_id IS NULL OR EXISTS (SELECT 1 FROM sznapp."user" u WHERE u.id = c.user_id AND u.role::text = 'admin'))
      AND NOT EXISTS (SELECT 1 FROM sznapp.company_claim cc WHERE cc.company_id = c.id AND cc.status IN ('approved', 'pending'))
    ORDER BY random() -- a logo that can't be copied (SVG, site down) never blocks the rest
    LIMIT ${limit}`
  let n = 0
  for (const r of rows) {
    if (isSelfHostedLogo(r.logo_url, store.publicBase)) continue
    const h = await selfHostLogo(http, store, r.id, r.logo_url)
    if (!h.stored) { log(`${r.name}: logo stays external (${h.reason})`); continue }
    n += await db.$executeRaw`UPDATE sznapp.company_profile SET logo_url = ${h.url} WHERE id = ${r.id} AND logo_url = ${r.logo_url}`
    log(`${r.name}: logo copied to ${h.key} (was ${r.logo_url})`)
  }
  return n
}

/**
 * A scraped job at a resort we hold a photo for gets that photo as its image
 * (fill-only). Existing images are never replaced.
 */
export async function fillJobImagesFromResorts(db: PrismaClient): Promise<number> {
  return db.$executeRaw`
    UPDATE sznapp.job_post j SET image_url = l.hero_image
    FROM sznapp.location l
    WHERE j.location_id = l.id AND j.source = 'external' AND j.status = 'active'
      AND coalesce(j.image_url, '') = '' AND l.hero_image ~ '^https://'`
}

export async function enrichmentTotals(db: PrismaClient): Promise<NonNullable<EnrichReport['totals']>> {
  const [c] = await db.$queryRaw<{ companies: bigint; with_logo: bigint; with_cover: bigint; with_socials: bigint }[]>`
    SELECT count(*) AS companies,
           count(*) FILTER (WHERE coalesce(logo_url, '') <> '') AS with_logo,
           count(*) FILTER (WHERE coalesce(cover_image_url, '') <> '') AS with_cover,
           count(*) FILTER (WHERE jsonb_typeof(social_links) = 'object' AND social_links <> '{}'::jsonb) AS with_socials
    FROM sznapp.company_profile WHERE archived_at IS NULL`
  const [j] = await db.$queryRaw<{ active: bigint; with_image: bigint }[]>`
    SELECT count(*) AS active, count(*) FILTER (WHERE coalesce(image_url, '') <> '') AS with_image
    FROM sznapp.job_post WHERE status = 'active' AND hidden = false`
  return {
    companies: Number(c.companies), withLogo: Number(c.with_logo), withCover: Number(c.with_cover), withSocials: Number(c.with_socials),
    activeJobs: Number(j.active), activeJobsWithImage: Number(j.with_image),
  }
}

export async function enrichCompanies(db: PrismaClient, opts: EnrichOptions = {}): Promise<EnrichReport> {
  const start = Date.now()
  const log = (m: string) => opts.log?.(`[enrich] ${m}`)
  const http = opts.http ?? new PoliteHttp(800, 0, 10_000)
  const report: EnrichReport = {
    candidates: 0, attempted: 0, fetched: 0, logoFilled: 0, coverFilled: 0, socialsFilled: 0, descriptionFilled: 0, websiteFilled: 0,
    skipped: {}, errors: [], jobImagesFilled: 0, durationMs: 0,
  }
  const skip = (r: string) => { report.skipped[r] = (report.skipped[r] ?? 0) + 1 }
  const store = opts.store === undefined ? supabaseLogoStore() : opts.store
  const { rows, sharedHosts } = await loadCandidates(db, opts.limit ?? 120)
  report.candidates = rows.length
  const budget = opts.budgetMs ?? 6 * 60_000
  const queue = [...rows]
  const worker = async () => {
    for (let c = queue.shift(); c; c = queue.shift()) {
      if (Date.now() - start > budget) { skip('time_budget'); continue }
      const home = homepageFor(c, sharedHosts)
      const careers = careersPageFor(c)
      if (!home.url && !careers) { skip(home.reason ?? 'no_homepage'); continue }
      report.attempted++
      try {
        const first = home.url ? await enrichOne(http, c, home.url, !!home.fromBrandMap) : { patch: {} as CompanyPatch, fetched: false, reason: home.reason }
        let { patch, fetched, reason } = first
        // Homepage gave no logo/cover (or couldn't be read): try the employer's own careers site.
        if (careers && careers !== home.url && ((!c.logo_url && !patch.logo_url) || (!hasCover(c.cover_image_url) && !patch.cover_image_url))) {
          const second = await enrichOne(http, { ...c, logo_url: c.logo_url || patch.logo_url || null, cover_image_url: (hasCover(c.cover_image_url) ? c.cover_image_url : null) || patch.cover_image_url || null, social_links: patch.social_links ?? c.social_links, description: patch.description ?? c.description }, careers, false)
          const p2 = second.patch
          patch = { ...patch, logo_url: patch.logo_url ?? p2.logo_url, cover_image_url: patch.cover_image_url ?? p2.cover_image_url }
          if (!patch.logo_url) delete patch.logo_url
          if (!patch.cover_image_url) delete patch.cover_image_url
          fetched = fetched || second.fetched
          if (p2.logo_url || p2.cover_image_url) { skip('careers_page_used'); reason = undefined }
        }
        if (fetched) report.fetched++
        if (reason) skip(reason)
        if (patch.logo_url) {
          report.logoFilled++
          if (!opts.dryRun) {
            const h = await selfHostLogo(http, store, c.id, patch.logo_url)
            if (h.stored) { patch.logo_url = h.url; report.logoSelfHosted = (report.logoSelfHosted ?? 0) + 1 }
            else if (h.reason !== 'no_store') skip(`logo_kept_external_${h.reason.split(':')[0]}`)
          }
        }
        if (patch.cover_image_url) {
          report.coverFilled++
          if (!opts.dryRun) {
            const h = await selfHostCover(http, store, c.id, patch.cover_image_url)
            if (h.stored) { patch.cover_image_url = h.url; report.coverSelfHosted = (report.coverSelfHosted ?? 0) + 1 }
          }
        }
        if (patch.social_links) report.socialsFilled++
        if (patch.description) report.descriptionFilled++
        if (patch.website) report.websiteFilled++
        const keys = Object.keys(patch)
        log(`${c.name}: ${reason ?? (keys.length ? keys.join(', ') : 'nothing new')}`)
        if (!opts.dryRun && (fetched || keys.length)) await writePatch(db, c.id, patch, fetched)
      } catch (err) {
        if (report.errors.length < 20) report.errors.push(`${c.name}: ${err instanceof Error ? err.message : String(err)}`)
      }
    }
  }
  await Promise.all(Array.from({ length: Math.max(1, opts.concurrency ?? 6) }, worker))
  if (!opts.dryRun && store) {
    try { report.logosRehosted = await rehostLogos(db, http, store, opts.rehostLimit ?? 40, log) } catch (err) { report.errors.push(`rehost logos: ${err instanceof Error ? err.message : String(err)}`) }
  }
  if (!opts.dryRun) {
    try { report.jobImagesFilled = await fillJobImagesFromResorts(db) } catch (err) { report.errors.push(`job images: ${err instanceof Error ? err.message : String(err)}`) }
    try { report.totals = await enrichmentTotals(db) } catch (err) { report.errors.push(`totals: ${err instanceof Error ? err.message : String(err)}`) }
  }
  report.durationMs = Date.now() - start
  log(`done: ${report.attempted}/${report.candidates} read, logo +${report.logoFilled} (${report.logoSelfHosted ?? 0} self-hosted, ${report.logosRehosted ?? 0} rehosted), cover +${report.coverFilled}, socials +${report.socialsFilled}, description +${report.descriptionFilled}, job images +${report.jobImagesFilled} (${report.durationMs} ms)`)
  return report
}

export function enrichMarkdown(r: EnrichReport): string {
  const t = r.totals
  return [
    '## Company enrichment',
    `Read ${r.attempted} of ${r.candidates} candidate companies (${r.fetched} homepages fetched) in ${Math.round(r.durationMs / 1000)} s.`,
    `Filled: logo ${r.logoFilled} (${r.logoSelfHosted ?? 0} copied to our storage; ${r.logosRehosted ?? 0} hotlinked logos rehosted), cover ${r.coverFilled} (${r.coverSelfHosted ?? 0} copied to our storage), socials ${r.socialsFilled}, description ${r.descriptionFilled}, website ${r.websiteFilled}; job images from resort photos ${r.jobImagesFilled}.`,
    `Skipped: ${Object.entries(r.skipped).map(([k, v]) => `${k} ${v}`).join(', ') || 'none'}.`,
    t ? `Now: ${t.withLogo}/${t.companies} companies with a logo, ${t.withCover} with a cover, ${t.withSocials} with socials; ${t.activeJobsWithImage}/${t.activeJobs} active jobs with an image.` : '',
    r.errors.length ? `Errors: ${r.errors.slice(0, 5).join('; ')}` : '',
    '',
  ].join('\n')
}
