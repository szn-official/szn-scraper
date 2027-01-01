/**
 * Generic adapter for employers whose careers pages are plain websites
 * (small chalet companies, lift operators, hotels) rather than an ATS feed.
 *
 *   listing page(s) or sitemap ──► job links (matched by `linkPattern`)
 *                                 ──► each job page: schema.org JobPosting
 *                                     JSON-LD if present, else <h1>/og:title
 *                                     + the main text of the page
 *
 * Listing pages that embed JobPosting JSON-LD themselves (one block per job)
 * are read directly with no per-job requests. `detail: 'none'` uses the link
 * text as the title and makes no per-job requests at all (for job pages we
 * may not crawl, e.g. an ATS whose robots.txt disallows bots).
 */
import { createHash } from 'node:crypto'
import type { AdapterContext, PageCache, RawPosting } from '../types.js'
import { decodeEntities, htmlToText } from '../lib/text.js'
import { parsePostedDate, postedFromHtml } from '../lib/posted.js'
import { categorise } from '../lib/classify.js'
import { stripHeadingWords } from '../lib/clean.js'
import { NOT_A_HOMEPAGE, hostOf, websiteFromEmails } from '../lib/company-clean.js'

/**
 * A job page we read within this many days, whose job we hold in full, is not
 * requested again: the listing (fetched every run) still proves the job is
 * open, and employers rarely edit a posting's text. After that the page is
 * asked for conditionally (ETag / Last-Modified), so an unchanged page costs a
 * 304 and no download, and a page whose text hashes the same changes nothing.
 */
export const PAGE_REFETCH_DAYS = 3

/**
 * Bumped when the reader takes different text from the same page, so every
 * stored page is read once more in full (no skip, no If-None-Match).
 * 2 (27 Dec 2026): flattened JSON-LD descriptions read from the page body.
 * 3 (29 Dec 2026): generic link text / headings ("Job Details") are never a
 *   title (fixed 28 Dec); re-read so pages stored before it (Mark Warner's 23
 *   "Job Details" jobs, never re-read since: fresh cache / 304) get their h1.
 */
export const PAGE_READER_VERSION = 4

/**
 * A JSON-LD description with its markup stripped and no separators left
 * ("…passports welcome!As a Chalet…KEY RESPONSIBILITIES AND TASKSSet up…",
 * Tribepad): no tags, no line breaks, and sentences glued together.
 */
export function isFlattenedDescription(d: string | undefined): boolean {
  if (!d || d.length < 300 || /<[a-z][^>]*>|\n/i.test(d)) return false
  return (d.match(/[a-z0-9.!?:)][A-Z][a-z]/g)?.length ?? 0) >= 3
}

/**
 * The job text of a page whose JSON-LD description is flattened: the page's
 * own description box (Tribepad #job_main, or a *job-description* /
 * *job_description* / *jobdescription* element) to the end of <main>.
 */
export function pageDescriptionHtml(html: string): string | undefined {
  const start = html.search(/<(div|section|article)\b[^>]*(id=["']job_main["']|class=["'][^"']*\bjob[-_]?description\b)/i)
  if (start < 0) return undefined
  const rest = html.slice(start)
  const end = rest.search(/<\/main>|<aside\b|<footer\b/i)
  const body = trimPageChrome((end > 0 ? rest.slice(0, end) : rest)
    .replace(/<(script|style|noscript|svg|nav|header|footer|form|iframe)\b[\s\S]*?<\/\1>/gi, ''))
  return htmlToText(body).trim().length >= 200 ? body : undefined
}

/**
 * A job page's labelled info boxes ("info-box" accordions: a header button
 * naming the section, a body with its text), as <h3> + body per non-empty box.
 * Undefined unless they add up to a real advert.
 */
export function pageInfoBoxesHtml(html: string): string | undefined {
  const parts: string[] = []
  const re = /<div\b[^>]*class="[^"]*\binfo-box\b[^"]*"[^>]*>[\s\S]*?\baria-label="([^"]+)"[\s\S]*?<div\b[^>]*class="[^"]*\binfo-box__body\b[^"]*"[^>]*>([\s\S]*?)<\/div>/gi
  for (const m of html.matchAll(re)) {
    const body = m[2].replace(/<(script|style|form|iframe)\b[\s\S]*?<\/\1>/gi, '').trim()
    if (htmlToText(body).trim()) parts.push(`<h3>${m[1].trim()}</h3>${body}`)
  }
  const out = parts.join('')
  return htmlToText(out).trim().length >= 80 ? out : undefined
}

/** md5 of what we take from a job page (title + text), to spot an unchanged page. */
export function postingHash(raw: Pick<RawPosting, 'title' | 'descriptionHtml' | 'locationText'>): string {
  return createHash('md5').update(`${raw.title}\n${raw.locationText ?? ''}\n${htmlToText(raw.descriptionHtml)}`, 'utf8').digest('hex')
}

/** Whether a cached page is recent enough to skip (see PAGE_REFETCH_DAYS). */
export function pageIsFresh(cache: PageCache | undefined, now = Date.now()): boolean {
  if (!cache?.at || (cache.v ?? 1) < PAGE_READER_VERSION) return false
  const at = Date.parse(cache.at)
  return Number.isFinite(at) && now - at < PAGE_REFETCH_DAYS * 86_400_000
}

export interface PagesConfig {
  /** Listing pages or sitemap.xml URLs. */
  listUrls: string[]
  /** Regex (case-insensitive) a job link's absolute URL must match. */
  linkPattern: string
  /** Regex a job link's URL must NOT match (e.g. "apply" or summer pages). */
  excludePattern?: string
  /**
   * Regex (case-insensitive) a job link's text must match to be read: a group
   * board whose URLs carry no title (Kelsian's Expr3ss board: only the marine
   * roles among its bus-depot jobs). Links with no text are skipped.
   */
  linkTextPattern?: string
  /** How to read each job: JSON-LD/HTML from its page (default), or the link text only. */
  detail?: 'page' | 'none'
  /** Max job pages read per run (default 60). */
  maxJobs?: number
  /** Location text when the page gives none (e.g. the resort the company runs in). */
  locationText?: string
  /** Minimum length of a link's text to count as a job title (default 4). */
  minTitle?: number
  /** Base for relative job links when it differs from the listing page (embedded widgets). */
  linkBase?: string
  /**
   * Title from the listing's link text (default), the job page's <h1> (link
   * texts carry extra metadata), or `context`: the caption or heading right
   * after the link and the text up to the next job link as the description
   * (role cards whose only link is an image or "apply here"; with detail 'none').
   */
  titleFrom?: 'link' | 'page' | 'context'
  /**
   * Use the listing's link text as the location when the job page gives none
   * (boards whose link cards show company + place, e.g. Softy: "Domaine
   * Skiable Les Arcs · AGENT … · Arc 1800 · CDD").
   */
  locationFromLink?: boolean
  /**
   * Read the place from the job page's own "Location:" field (ReadyTech
   * pages: "Location:" / "Gisborne" in the job's footer). The last one on the
   * page wins: the body can also say "Location: Gisborne | Seeka Limited".
   */
  locationLabel?: boolean
  /**
   * Regex (case-insensitive) a job page's HTML must match: a group board
   * shared by several brands (Travelopia: each job page's header links to its
   * own brand, "brand/Yachts" for Sunsail, The Moorings and Leopard).
   */
  includeText?: string
  /**
   * A careers page of our employer directory (data/eu-employers.json) read
   * without a hand-written link pattern: job links are links on the same site
   * below the careers page (or with a job-ish path segment), and, when the
   * page has none, role headings on the page itself (see `sections`). Used
   * with the source's requireRole, so only titles that name a role count.
   */
  auto?: boolean
  /**
   * Read roles from the listing page's own headings (h2-h4, or a link whose
   * text is generic like "apply here", titled by the heading before it): one
   * posting per role heading, with the text under it. Only when the page
   * names the current or next season (2026/27, 2027...) and the heading is
   * not marked filled. For employers who list roles on one page with no
   * page per job.
   */
  sections?: boolean
  /**
   * Regex (case-insensitive) on a plain job page's HTML where the job text
   * ends: a widget the page keeps after the job inside the same container
   * (Spirit of Tasmania's sailing-schedule booking box, Contiki's vacancy
   * links and footer). Cut only when 200+ characters of text are left.
   */
  descriptionEnd?: string
  /**
   * A destination's shared job board (a tourist office listing jobs for many
   * local employers, e.g. Paznaun-Ischgl, Lech Zürs): each job's employer is
   * its JSON-LD hiringOrganization, not the board. Give such a source no
   * `website`, or every employer would get the board's.
   */
  companyFromPage?: boolean
  /**
   * A job page with no title of its own (an untranslated English page whose
   * <h1> is empty and whose <title> is just the site name, e.g. Owl's Head's
   * "/en/emplois/plongeur/"): read the page at this rewrite of its URL
   * instead ([from, to], e.g. the French original). Without it such a page is
   * skipped rather than listed under the company's name.
   */
  untitledFallback?: [string, string]
}

interface JsonLdJob {
  '@type'?: string | string[]
  title?: string
  name?: string
  description?: string
  url?: string
  identifier?: { value?: string | number } | string
  datePosted?: string
  validThrough?: string
  employmentType?: string | string[]
  hiringOrganization?: { name?: string; url?: string; sameAs?: string | string[] }
  jobLocation?: JsonLdPlace | JsonLdPlace[]
  baseSalary?: { currency?: string; value?: { minValue?: number; maxValue?: number; value?: number; unitText?: string } | number }
  image?: string | { url?: string }
}
interface JsonLdPlace { address?: string | { addressLocality?: string; addressRegion?: string; addressCountry?: string | { name?: string } } }

/** All schema.org JobPosting objects in a page's JSON-LD blocks. */
export function extractJobPostings(html: string): JsonLdJob[] {
  const out: JsonLdJob[] = []
  for (const m of html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    let data: unknown
    try { data = JSON.parse(m[1].trim()) } catch {
      try { data = JSON.parse(m[1].trim().replace(/[\u0000-\u001f]+/g, ' ')) } catch { continue }
    }
    const visit = (v: unknown) => {
      if (!v || typeof v !== 'object') return
      if (Array.isArray(v)) { v.forEach(visit); return }
      const o = v as Record<string, unknown>
      const t = o['@type']
      if (t === 'JobPosting' || (Array.isArray(t) && t.includes('JobPosting'))) out.push(o as JsonLdJob)
      if (o['@graph']) visit(o['@graph'])
      if (o.mainEntity) visit(o.mainEntity)
      if (o.itemListElement) visit(o.itemListElement)
      if (o.item) visit(o.item)
    }
    visit(data)
  }
  return out
}

function placeText(p: JsonLdJob['jobLocation']): { text?: string; city?: string; country?: string } {
  const first = Array.isArray(p) ? p[0] : p
  const a = first?.address
  if (!a) return {}
  if (typeof a === 'string') return { text: a }
  const country = typeof a.addressCountry === 'string' ? a.addressCountry : a.addressCountry?.name
  return { text: [a.addressLocality, a.addressRegion, country].filter(Boolean).join(', ') || undefined, city: a.addressLocality, country }
}

function salaryText(s: JsonLdJob['baseSalary']): string | undefined {
  if (!s || typeof s !== 'object') return undefined
  const v = s.value
  if (typeof v === 'number') return `${v} ${s.currency ?? ''}`.trim()
  if (!v) return undefined
  const amt = v.minValue && v.maxValue ? `${v.minValue}–${v.maxValue}` : String(v.value ?? v.minValue ?? v.maxValue ?? '')
  if (!amt) return undefined
  return `${amt} ${s.currency ?? ''}${v.unitText ? ` / ${v.unitText.toLowerCase()}` : ''}`.trim()
}

/** JSON-LD validThrough ("2027-03-31", "2027-03-31T23:59:00+01:00") as a Date. */
export function parseValidThrough(v: unknown): Date | undefined {
  if (typeof v !== 'string' || !v.trim()) return undefined
  const d = new Date(/^\d{4}-\d{2}-\d{2}$/.test(v.trim()) ? `${v.trim()}T23:59:59Z` : v.trim())
  return Number.isNaN(d.getTime()) ? undefined : d
}

export function jobFromJsonLd(j: JsonLdJob, pageUrl: string, company: string, hiringOrg = false): RawPosting | null {
  const title = decodeEntities(String(j.title ?? j.name ?? '')).trim()
  if (!title) return null
  // Legal-form and star-rating tails dropped so one hotel is one company
  // ("Hotel Salnerhof GmbH" = "Hotel Salnerhof", "Schlosshotel Ischgl *****S").
  const employer = hiringOrg
    ? decodeEntities(String(j.hiringOrganization?.name ?? '')).replace(/\s+/g, ' ')
      .replace(/\s*\*{3,}\s*(?:S|Superior)?\s*$/i, '')
      .replace(/,?\s+(?:GmbH(?:\s*&\s*Co\.?\s*KG)?|mbH|KG|OG|e\.U\.)$/i, '').trim()
    : ''
  if (hiringOrg && !employer) return null
  const loc = placeText(j.jobLocation)
  const id = typeof j.identifier === 'object' ? j.identifier?.value : j.identifier
  const img = typeof j.image === 'string' ? j.image : j.image?.url
  return {
    ...(hiringOrg ? { companyWebsite: hiringOrgWebsite(j, pageUrl) } : {}),
    externalId: String(id ?? j.url ?? pageUrl),
    title,
    url: j.url && /^https?:\/\//.test(j.url) ? j.url : pageUrl,
    descriptionHtml: j.description,
    locationText: loc.text,
    city: loc.city,
    country: loc.country,
    employmentType: Array.isArray(j.employmentType) ? j.employmentType.join(', ') : j.employmentType,
    companyName: employer || company,
    postedAt: parsePostedDate(j.datePosted),
    validThrough: parseValidThrough(j.validThrough),
    salaryText: salaryText(j.baseSalary),
    imageUrl: img && /^https:\/\//.test(img) ? img : undefined,
  }
}

/**
 * A board job's employer homepage: the JSON-LD hiringOrganization url/sameAs
 * when it is off the board's own host, else the domain of a work e-mail in the
 * ad. Socials, job boards and the board itself never count.
 */
export function hiringOrgWebsite(j: Pick<JsonLdJob, 'hiringOrganization' | 'description'>, pageUrl: string): string | undefined {
  const board = hostOf(pageUrl) ?? ''
  const boardRoot = board.split('.').slice(-2).join('.')
  const urls = [j.hiringOrganization?.url, ...([] as unknown[]).concat(j.hiringOrganization?.sameAs ?? [])]
  for (const u of urls) {
    if (typeof u !== 'string' || !/^https?:\/\//i.test(u)) continue
    const h = hostOf(u)
    if (!h || NOT_A_HOMEPAGE.test(h) || h === board || h.endsWith(`.${boardRoot}`) || h === boardRoot) continue
    if (/(^|\.)(instagram|facebook|youtube|tiktok|twitter|x|linkedin|pinterest|wa\.me|whatsapp)\./i.test(`${h}.`)) continue
    return `https://${new URL(u).hostname.toLowerCase()}`
  }
  return websiteFromEmails(decodeEntities(String(j.description ?? '')), [boardRoot])
}

/** Job links on a listing page: absolute URLs matching the pattern, with their link text. */
export function extractLinks(html: string, baseUrl: string, pattern: RegExp, exclude?: RegExp, minTitle = 4, linkBase?: string, opts: { itemTitles?: boolean } = {}): Array<{ url: string; text: string }> {
  const seen = new Map<string, string>()
  // RSS items keep their <title> as the link's text, so a feed can be filtered
  // by role before any job page is read (Manitoba's and Alberta's job feeds).
  if (opts.itemTitles) {
    for (const m of html.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)) {
      const link = m[1].match(/<link>\s*(?:<!\[CDATA\[)?\s*(https?:[^<\s\]]+)\s*(?:\]\]>)?\s*<\/link>/i)?.[1]
      const title = m[1].match(/<title>\s*(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?\s*<\/title>/i)?.[1]
      if (!link) continue
      const u = decodeEntities(link)
      if (pattern.test(u) && !(exclude && exclude.test(u)) && !seen.has(u)) seen.set(u, htmlToText(decodeEntities(title ?? '')).replace(/\s+/g, ' ').trim())
    }
  }
  // Job URLs in a widget's inline script data (url: '/jobs/123-…')
  for (const m of html.matchAll(/\burl\s*:\s*["']([^"'\s]+)["']/gi)) {
    let u: string
    try { u = new URL(m[1], linkBase ?? baseUrl).toString() } catch { continue }
    if (pattern.test(u) && !(exclude && exclude.test(u)) && !seen.has(u)) seen.set(u, '')
  }
  // <loc> entries (sitemaps) and RSS <link> entries (job feeds)
  for (const m of html.matchAll(/<(?:loc|link)>\s*(?:<!\[CDATA\[)?\s*(https?:[^<\s\]]+)\s*(?:\]\]>)?\s*<\/(?:loc|link)>/gi)) {
    const u = decodeEntities(m[1])
    if (pattern.test(u) && !(exclude && exclude.test(u)) && !seen.has(u)) seen.set(u, '')
  }
  for (const m of html.matchAll(/<a\b[^>]*?href=["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    let u: string
    try { u = new URL(decodeEntities(m[1]), linkBase ?? baseUrl).toString() } catch { continue }
    if (!/^https?:/.test(u) || !pattern.test(u) || (exclude && exclude.test(u))) continue
    let text = htmlToText(m[2]).replace(/\s+/g, ' ').trim()
    // A card link with no text of its own names its title by id (Expr3ss: aria-labelledby="job-card-title-663").
    const labelledBy = !text ? m[0].match(/^<a\b[^>]*\baria-labelledby=["']([\w:.-]+)["']/i)?.[1] : undefined
    if (labelledBy) {
      const label = html.match(new RegExp(`<([a-z0-9]+)\\b[^>]*\\bid=["']${labelledBy.replace(/[.:]/g, '\\$&')}["'][^>]*>([\\s\\S]*?)</\\1>`, 'i'))?.[2]
      if (label) text = htmlToText(label).replace(/\s+/g, ' ').trim()
    }
    const prev = seen.get(u)
    // keep the most descriptive anchor text for a URL ("Chalet Host" over "Apply")
    if (prev === undefined || (text.length >= minTitle && text.length > prev.length && text.length < 140)) seen.set(u, text)
  }
  return [...seen].map(([url, text]) => ({ url, text }))
}

/**
 * A job page that marks itself up with schema.org microdata instead of
 * JSON-LD (SAP SuccessFactors career sites: Intrepid's tour leaders):
 * itemprop title / description / datePosted / validThrough / jobLocation.
 */
export function jobFromMicrodata(html: string, pageUrl: string, company: string): RawPosting | null {
  if (!/itemtype=["']https?:\/\/schema\.org\/JobPosting["']/i.test(html)) return null
  const meta = (prop: string) => decodeEntities(html.match(new RegExp(`<meta[^>]+itemprop=["']${prop}["'][^>]*content=["']([^"']*)["']`, 'i'))?.[1] ?? '').trim()
  const titleM = html.match(/<[a-z0-9]+\b[^>]*itemprop=["']title["'][^>]*>([^<]{2,200})/i)
  const title = (meta('title') || decodeEntities(titleM?.[1] ?? '')).replace(/\s+/g, ' ').trim()
  if (!title) return null
  const start = html.search(/itemprop=["']description["']/i)
  let descriptionHtml: string | undefined
  if (start >= 0) {
    const from = html.indexOf('>', start) + 1
    const rest = html.slice(from, from + 40_000)
    const end = rest.search(/<footer\b|class=["'][^"']*(?:job-?footer|applylink|apply-?button|jobFooter)[^"']*["']|id=["'](?:applyOption|similar)/i)
    descriptionHtml = (end > 0 ? rest.slice(0, end) : rest).replace(/<(script|style|noscript|svg|nav|form|iframe)\b[\s\S]*?<\/\1>/gi, '')
  }
  const place = ['addressLocality', 'addressRegion', 'streetAddress', 'addressCountry'].map(meta).filter(Boolean)
  const placeText = [...new Set(place)].join(', ') || undefined
  return {
    externalId: pageUrl,
    title,
    url: pageUrl,
    descriptionHtml,
    locationText: placeText,
    companyName: company,
    postedAt: parsePostedDate(meta('datePosted')),
    postedChecked: true,
    validThrough: parseValidThrough(meta('validThrough')),
  }
}

/**
 * Site furniture that follows the job on a page without <main>/<article>
 * (we read from the <h1> to </body>): the <footer>, a cookie-consent banner
 * (Complianz on Stoke Travel, Expr3ss on SeaLink, Cookiebot, OneTrust), a
 * newsletter box. The text is cut at the first of them, as long as at least
 * 200 characters of text are left (a banner placed above the job is never a
 * reason to drop the job).
 */
const PAGE_CHROME_START = /<footer\b|<(?:div|section|aside|dialog|form)\b[^>]*\b(?:id|class)=["'][^"']*\b(?:cmplz|cookie|cookies|consent|onetrust|gdpr|cc-window|newsletter|mailchimp|mc4wp)[\w-]*[^"']*["']/i

export function trimPageChrome(html: string, end?: RegExp): string {
  let out = html
  for (const re of end ? [end, PAGE_CHROME_START] : [PAGE_CHROME_START]) {
    let from = 0
    // The first match that leaves a real job text before it.
    for (let guard = 0; guard < 20; guard++) {
      const m = re.exec(out.slice(from))
      if (!m) break
      const at = from + m.index
      if (htmlToText(out.slice(0, at)).trim().length >= 200) {
        // Never end inside a tag ("<a href=… data-item-text=\"Explore vacancies\"").
        out = out.slice(0, at).replace(/<[^>]*$/, '')
        break
      }
      from = at + Math.max(1, m[0].length)
    }
  }
  return out
}

/** Title + main text of a plain job page (no JSON-LD). */
export function jobFromHtml(html: string, pageUrl: string, company: string, fallbackTitle?: string, descriptionEnd?: RegExp): RawPosting | null {
  const og = html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i)?.[1]
  const h1 = html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i)?.[1]
  const titleTag = html.match(/<title>([\s\S]*?)<\/title>/i)?.[1]
  const clean = (s?: string) => (s ? htmlToText(s).replace(/\s+/g, ' ').trim() : '')
  // Prefer the link text from the listing, then the page's <h1>, then og:title/<title> minus the site name
  const anchor = clean(fallbackTitle)
  const generic = /^(apply|apply now|read more|find out more|more info|more|details|job details|view details|see details|view|view job|see more|learn more|en savoir plus|postuler|mehr|mehr erfahren|weiter|details anzeigen|jetzt bewerben|candidater)\b/i
  // A generic page heading ("Job Details" on Mark Warner) is not a title either.
  const candidates = [anchor, clean(h1), clean(og), clean(titleTag)]
  // A heading that only names a department ("Childcare Roles" on Ski Famille)
  // gives way to the page's own title ("Life as a Ski Nanny") when it has one.
  const usable = (t: string) => !!t && !generic.test(t)
  let pick = candidates.findIndex(t => usable(t) && !isDepartmentHeading(t))
  if (pick < 0) pick = candidates.findIndex(usable)
  let title = pick >= 0 ? candidates[pick] : ''
  // Drop a trailing site name ("Chef | Ski Co" -> "Chef"; "Ski Co Careers - Chef"
  // -> "Chef"). The page's own h1 keeps its dashes ("Kids Beach Instructors -
  // Dual Qualified - Summer 2027" on Mark Warner, whose links say "Job Details").
  const split = pick !== 1 && title.match(/^(.*?)\s+[|–—-]\s+([^|–—-]{2,60})$/)
  if (split) {
    const co = company.toLowerCase()
    title = (split[1].toLowerCase().includes(co) && !split[2].toLowerCase().includes(co) ? split[2] : split[1]).trim()
  }
  if (!title || title.length > 160) return null
  // The job's own content: <main>/<article>, else from the first <h1> on
  // (skips site banners and menus), else the whole body.
  const fromH1 = html.search(/<h1\b/i)
  const main = html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i)?.[1]
    ?? html.match(/<article\b[^>]*>([\s\S]*?)<\/article>/i)?.[1]
    ?? (fromH1 >= 0 ? html.slice(fromH1).replace(/<\/body>[\s\S]*$/i, '') : undefined)
    ?? html.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i)?.[1]
    ?? ''
  const body = trimPageChrome(main.replace(/<(script|style|noscript|svg|nav|header|footer|form|iframe)\b[\s\S]*?<\/\1>/gi, ''), descriptionEnd)
  const ogImage = html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["'](https:[^"']+)["']/i)?.[1]
  return {
    externalId: pageUrl,
    title,
    url: pageUrl,
    descriptionHtml: body,
    companyName: company,
    imageUrl: ogImage,
    postedAt: postedFromHtml(html, new Date()),
    postedChecked: true,
  }
}


// ── Careers pages without a hand-written pattern (employer directory) ──────

const JOBISH = '(?:jobs?|emplois?|offres?|offres-d-emploi|stellen|stellenangebote|vacanc[a-z]*|careers?|karriere|recrut[a-z]*|recruitment|positions?|postes?|work-for-us|join[a-z-]*|seasonal-jobs|ski-jobs|ski-season-jobs)'
const AUTO_EXCLUDE = /\.(?:pdf|jpe?g|png|gif|webp|docx?|xlsx?|zip)(?:$|\?)|\/(?:apply|login|signin|sign-in|register|account|cart|contact|faq|blog|news|feed|tag|category|author|wp-content|wp-json)(?:\/|$)|candidature-spontanee|spontan|initiativbewerbung|open-application|unsolicited|mailto:|tel:/i
const GENERIC_LINK = /^(?:apply|apply here|apply now|read more|find out more|more info|more|details|job details|view details|see details|view|view job|see more|learn more|en savoir plus|postuler|mehr|mehr erfahren|weiter|details anzeigen|jetzt bewerben|candidater|click here|here)?$/i

/** Link pattern for a careers page: same site, below the careers page or under a job-ish path segment. */
export function autoLinkPattern(listUrl: string): RegExp {
  const u = new URL(listUrl)
  const host = u.host.replace(/^www\./, '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  let dir = u.pathname.replace(/\/+$/, '')
  if (/\.[a-z]{2,5}$/i.test(dir)) dir = dir.replace(/\/[^/]*$/, '')
  const base = dir.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const below = base ? `${base}/[^?#]+` : '/[^?#]*'
  return new RegExp(`^https?://(?:www\\.)?${host}(?:${below}|/(?:[^?#]*/)?${JOBISH}/[^?#]+)$`, 'i')
}

/** Whether a link found by autoLinkPattern is worth reading: its text names a role, or is generic ("Details"). */
export function autoLinkWanted(url: string, text: string, listUrl: string): boolean {
  if (AUTO_EXCLUDE.test(url)) return false
  const clean = (x: string) => x.replace(/[#?].*$/, '').replace(/\/+$/, '')
  if (clean(url) === clean(listUrl)) return false
  const t = text.trim()
  if (t && t.length <= 120 && categorise(t) !== 'other') return true
  return GENERIC_LINK.test(t) && new RegExp(`/${JOBISH}/`, 'i').test(new URL(url).pathname + '/')
}

/** Titles that are a section of a site, not a job ("Events", "Wellness", "Offene Stellen", "Chalet Packages"). */
export const SECTION_TITLE = /^(?:(?:le |la |les |the |our |nos |unsere )?(?:events?|wellness|spa|shop|boutiques?|news(?: & events)?|news and events|recruitment|recrutement|careers?|carri[eè]res?|jobs?|job market|jobb[oö]rse|karriere|team|equipe|équipe|kitchen|cuisine|restaurant|bar|service|reception|rooms?|about(?: us)?|contact|packages?|chalet packages|offers?|offres?|vacancies|stellenangebote|offene stellen(?: [\p{L} ]+)?|work with us|work for us|join us|nous rejoindre|apply|faq|accommodation|staff accommodation))$/iu
/** A posting the employer marks filled ("Offre pourvue", "Position filled", "Stelle besetzt"). */
export const FILLED_POSTING = /\b(?:offre pourvue|poste pourvu|position filled|vacancy filled|role filled|stelle (?:ist )?besetzt|bereits besetzt|fully recruited)\b/i

/** The current or next season named on a page (so a page of last winter's roles is not read as open). */
export const SEASON_MARKER = /\b(?:20)?26\s*[/\-–]\s*(?:20)?27\b|\b(?:winter|hiver|wintersaison|saison|season|inverno|invierno)\s*(?:20)?26\b|\b2027\b|\bsommer(?:saison)?\s*2027\b/i
const FILLED = /\b(?:filled|fully recruited|recruited|pourvu|complet|besetzt|vergeben|closed|no longer available)\b|<(?:del|s|strike)\b|line-through/i

/** "Childcare Roles", "Kitchen Jobs": heading words around one department word, no role. */
export function isDepartmentHeading(title: string): boolean {
  const h = stripHeadingWords(title)
  return h.heading && !/\s/.test(h.title)
}

/** Site guides and other non-role headings that read like a role ("Insiders Ski Guide", "Beginners Guide to Les Gets"). */
const NOT_ROLE_HEADING = /\binsiders?\b|\bguide\s+to\b|\bbeginners?\s+guide\b|\bski\s+guide\s+to\b/i

const OVERVIEW_PHRASE = /\b(?:available roles|roles available|multiple roles|management roles|(?:the )?roles we offer|our roles include|positions available|vacancies available)\b/i

/**
 * A page that introduces several roles, not one vacancy: its heading is a
 * careers heading ("Ski Season Chef Jobs", "Winter Seasonal Jobs", "Jobs in
 * our Logistics Teams") and either names no role, or the page lists roles
 * ("Management roles:", "Role locations:" under each of several roles).
 * A heading that names one role ("Chalet Host Jobs") with a page about that
 * role stays a job.
 */
export function isRoleOverview(title: string, text: string): boolean {
  const h = stripHeadingWords(title)
  if (!h.heading) return false
  if (!h.title || categorise(h.title) === 'other') return true
  if (/\bjobs?\s+in\s+/i.test(title)) return true
  if (OVERVIEW_PHRASE.test(text)) return true
  return (text.match(/\brole locations?\s*:/gi) ?? []).length >= 2
}

/** Why a read page is not one open vacancy (several roles, or the employer says filled), else null. */
export function notOneVacancy(title: string, text: string): 'overview' | 'filled' | null {
  if (isRoleOverview(title, text)) return 'overview'
  if (FILLED_POSTING.test(text.slice(0, 1500))) return 'filled'
  return null
}

function slugOf(t: string): string {
  return t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80)
}

/**
 * Roles listed as headings on one careers page (h2-h4): one posting per
 * heading that names a role, with the text under it, at pageUrl?role=slug. Only
 * when the page names the current or next season, never a heading marked
 * filled or struck through.
 */
export function extractSections(html: string, pageUrl: string, company: string): RawPosting[] {
  const body = html.replace(/<(script|style|noscript|svg|nav|header|footer|form|iframe)\b[\s\S]*?<\/\1>/gi, '')
  if (!SEASON_MARKER.test(htmlToText(body))) return []
  const heads = [...body.matchAll(/<(h[1-5])\b[^>]*>([\s\S]*?)<\/\1>/gi)].map(m => ({ index: m.index ?? 0, end: (m.index ?? 0) + m[0].length, inner: m[2], level: Number(m[1][1]) }))
  const out: RawPosting[] = []
  const seen = new Set<string>()
  heads.forEach((h, i) => {
    if (h.level < 2) return
    const title = htmlToText(h.inner).replace(/\s+/g, ' ').trim()
    if (title.length < 3 || title.length > 70 || FILLED.test(h.inner) || FILLED.test(title)) return
    if (categorise(title) === 'other' || SECTION_TITLE.test(title) || NOT_ROLE_HEADING.test(title)) return
    const next = heads.slice(i + 1).find(x => x.level <= h.level) ?? heads[i + 1]
    const chunk = body.slice(h.end, next ? next.index : h.end + 6000)
    if (FILLED.test(htmlToText(chunk).slice(0, 160))) return
    const slug = slugOf(title)
    if (!slug || seen.has(slug)) return
    seen.add(slug)
    const base = pageUrl.replace(/#.*$/, '')
    const url = `${base}${base.includes('?') ? '&' : '?'}role=${slug}`
    out.push({ externalId: url, title, url, descriptionHtml: chunk.slice(0, 6000), companyName: company })
  })
  return out
}

/**
 * Role cards whose link is an image or "apply here" (Skiworld: image link,
 * <figcaption>Chalet Hosts</figcaption>, text, "apply here"): the first
 * caption or heading after the link's first appearance is the title, and the
 * text up to the next job link the description.
 */
export function linkContexts(html: string, urls: string[]): Map<string, { title: string; text: string }> {
  const firsts = urls
    .map(u => ({ u, i: firstIndexOfUrl(html, u) }))
    .filter(x => x.i >= 0)
    .sort((a, b) => a.i - b.i)
  const out = new Map<string, { title: string; text: string }>()
  firsts.forEach((x, k) => {
    const end = firsts[k + 1]?.i ?? x.i + 5000
    const seg = html.slice(x.i, Math.min(end, x.i + 8000))
    const cap = seg.match(/<(figcaption|h[2-5]|strong|b)\b[^>]*>([\s\S]*?)<\/\1>/i)
    const title = cap ? htmlToText(cap[2]).replace(/\s+/g, ' ').trim() : ''
    if (!title || title.length > 80) return
    const text = htmlToText(seg.replace(/^[^>]*>/, '')).replace(title, '').replace(/\bapply here\b/gi, '').trim()
    out.set(x.u, { title, text })
  })
  return out
}

function firstIndexOfUrl(html: string, url: string): number {
  const variants = [url, url.replace(/&/g, '&amp;')]
  try { const u = new URL(url); variants.push(u.pathname + u.search, (u.pathname + u.search).replace(/&/g, '&amp;')) } catch { /* keep */ }
  const hits = variants.map(v => html.indexOf(v)).filter(i => i >= 0)
  return hits.length ? Math.min(...hits) : -1
}

/** The value of the last "Location:" field on a job page (label and value on one line or two). */
export function labelledLocation(html: string): string | undefined {
  const text = htmlToText(html)
  let found: string | undefined
  for (const m of text.matchAll(/^[ \t]*Location:[ \t]*(?:\n[ \t]*)?([^\n]{2,80})$/gim)) {
    const v = m[1].split('|')[0].replace(/\s+/g, ' ').trim()
    if (v && !/:$/.test(v)) found = v
  }
  return found
}

/** A title that is empty or only the company's (site's) name: the page names no job. */
export function untitled(title: string | undefined, company: string): boolean {
  const norm = (t: string) => decodeEntities(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
  const t = norm(title ?? '')
  return !t || t === norm(company)
}

export async function fetchPages(cfg: PagesConfig, company: string, ctx: AdapterContext): Promise<RawPosting[]> {
  const pattern = cfg.auto && !cfg.linkPattern ? autoLinkPattern(cfg.listUrls[0]) : new RegExp(cfg.linkPattern, 'i')
  const exclude = cfg.excludePattern ? new RegExp(cfg.excludePattern, 'i') : undefined
  const out: RawPosting[] = []
  const links = new Map<string, string>()
  const contextText = new Map<string, string>()
  for (const listUrl of cfg.listUrls) {
    // Feeds too: some answer 406 to an HTML-only Accept (Government of Alberta's job feed).
    const page = await ctx.http.page(listUrl, { headers: { Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8' } })
    // A listing that embeds one JobPosting per job needs no per-job requests
    const embedded = extractJobPostings(page.text)
    if (embedded.length) {
      for (const j of embedded) {
        const raw = jobFromJsonLd(j, page.url, company, cfg.companyFromPage)
        if (!raw) continue
        // Postings without their own URL all point at the list page: give each a
        // stable per-job URL on it (the page opens on the same list).
        if (raw.url === page.url && embedded.length > 1) {
          const key = raw.title.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80)
          raw.url = `${page.url}${page.url.includes('?') ? '&' : '?'}job=${key}`
          raw.externalId = raw.url
        }
        if (!raw.locationText && cfg.locationText) raw.locationText = cfg.locationText
        out.push(raw)
      }
      continue
    }
    let found = extractLinks(page.text, page.url, pattern, exclude, cfg.minTitle, cfg.linkBase, { itemTitles: !!cfg.linkTextPattern })
    if (cfg.auto) found = found.filter(l => autoLinkWanted(l.url, l.text, page.url) && !FILLED_POSTING.test(l.text))
    if (cfg.titleFrom === 'context' && cfg.detail === 'none') {
      const ctxs = linkContexts(page.text, found.map(l => l.url))
      for (const l of found) {
        const c = ctxs.get(l.url)
        if (!c || links.has(l.url)) continue
        links.set(l.url, c.title)
        contextText.set(l.url, c.text)
      }
      continue
    }
    if (cfg.linkTextPattern) {
      const want = new RegExp(cfg.linkTextPattern, 'i')
      found = found.filter(l => want.test(l.text))
    }
    for (const l of found) if (!links.has(l.url)) links.set(l.url, l.text)
    // Roles listed on the page itself (no page per job)
    if ((cfg.sections || cfg.auto) && !found.length) {
      for (const raw of extractSections(page.text, page.url, company)) {
        if (!raw.locationText && cfg.locationText) raw.locationText = cfg.locationText
        out.push(raw)
      }
    }
  }
  const max = cfg.maxJobs ?? 60
  let n = 0
  for (const [url, text] of links) {
    if (n++ >= max) { ctx.log(`partial: more than ${max} job links; read the first ${max}`); break }
    if (cfg.detail === 'none') {
      if (notOneVacancy(text, contextText.get(url) ?? '')) continue
      if (text.length >= (cfg.minTitle ?? 4)) out.push({ externalId: url, title: text, url, companyName: company, locationText: cfg.locationText, descriptionHtml: contextText.get(url) })
      continue
    }
    const held = ctx.pageCache?.(url)
    // Read recently and held in full: the listing still shows it, nothing to fetch.
    if (held?.complete && pageIsFresh(held.cache)) {
      out.push({ externalId: url, title: text, url, unchanged: true })
      continue
    }
    try {
      // Validators only from a page read by this reader version (else a 304 keeps old text).
      const prev = held?.complete && (held.cache?.v ?? 1) >= PAGE_READER_VERSION ? held.cache : undefined
      const res = await ctx.http.pageIfChanged(url, prev ?? {})
      const at = new Date().toISOString()
      if (res.notModified) {
        out.push({ externalId: url, title: text, url, unchanged: true, pageCache: { ...prev, at } })
        continue
      }
      const page = res
      const ld = extractJobPostings(page.text)
      // Auto (directory) readers: a long or section-like link text ("Le Restaurant",
      // "Chef de Partie PositionChef de Partie in Vollzeit…") gives way to the page's own <h1>.
      const anchor = cfg.titleFrom === 'page' || (cfg.auto && (text.length > 60 || SECTION_TITLE.test(text.trim()))) ? undefined : text
      const raw = ld.length ? jobFromJsonLd(ld[0], url, company, cfg.companyFromPage) : cfg.companyFromPage ? null : (jobFromMicrodata(page.text, url, company) ?? jobFromHtml(page.text, url, company, anchor, cfg.descriptionEnd ? new RegExp(cfg.descriptionEnd, 'i') : undefined))
      if (!raw) continue
      if (untitled(raw.title, company)) {
        const alt = cfg.untitledFallback && url.includes(cfg.untitledFallback[0]) ? url.replace(cfg.untitledFallback[0], cfg.untitledFallback[1]) : undefined
        if (!alt) { ctx.log(`skipped: job page ${url} has no title of its own`); continue }
        const altPage = await ctx.http.page(alt)
        const altLd = extractJobPostings(altPage.text)
        const altRaw = altLd.length ? jobFromJsonLd(altLd[0], alt, company, cfg.companyFromPage) : (jobFromMicrodata(altPage.text, alt, company) ?? jobFromHtml(altPage.text, alt, company, undefined))
        if (!altRaw || untitled(altRaw.title, company)) { ctx.log(`skipped: job page ${url} has no title of its own`); continue }
        raw.title = altRaw.title
        raw.descriptionHtml = altRaw.descriptionHtml ?? raw.descriptionHtml
        raw.postedAt ??= altRaw.postedAt
      }
      if (cfg.auto) {
        raw.title = raw.title.replace(/\s+[|–—]\s+.*$/, '').trim() || raw.title
        if (FILLED_POSTING.test(raw.title) || FILLED_POSTING.test(htmlToText(raw.descriptionHtml).slice(0, 1500)) || SECTION_TITLE.test(raw.title)) continue
      }
      // A page that introduces several roles, or says the role is filled, is not
      // one open vacancy (VIP SKI role-family pages, Setsu's careers page, Dec 2026).
      if (!ld.length && notOneVacancy(raw.title, htmlToText(raw.descriptionHtml ?? ''))) continue
      raw.postedAt ??= postedFromHtml(page.text, new Date())
      raw.postedChecked = true
      if (ld.length && isFlattenedDescription(raw.descriptionHtml)) raw.descriptionHtml = pageDescriptionHtml(page.text) ?? raw.descriptionHtml
      // A one-line JSON-LD description whose page has the advert in labelled
      // boxes (Paznaun-Ischgl crew board: Responsibilities / Qualifications / Benefits).
      if (ld.length && htmlToText(raw.descriptionHtml).trim().length < 200) {
        const boxes = pageInfoBoxesHtml(page.text)
        if (boxes) raw.descriptionHtml = `<p>${htmlToText(raw.descriptionHtml).trim()}</p>${boxes}`
      }
      raw.url = url // the page we read is the canonical job URL
      if (cfg.includeText && !new RegExp(cfg.includeText, 'i').test(page.text)) continue
      if (!raw.locationText && cfg.locationFromLink && text) raw.locationText = text
      if (cfg.locationLabel) {
        const place = labelledLocation(page.text)
        if (place) {
          raw.place = place
          raw.locationText ??= place
        }
      }
      if (!raw.locationText && cfg.locationText) raw.locationText = cfg.locationText
      const hash = postingHash(raw)
      raw.pageCache = { etag: page.etag, lastModified: page.lastModified, hash, at, v: PAGE_READER_VERSION }
      if (prev?.hash && prev.hash === hash) {
        out.push({ externalId: url, title: raw.title, url, unchanged: true, pageCache: raw.pageCache })
        continue
      }
      out.push(raw)
    } catch (err) {
      // A job page we could not read must not expire its posting: mark the run partial
      ctx.log(`partial: job page ${url}: ${err instanceof Error ? err.message : String(err)}`)
    }
  }
  // Also roles read from the page's own headings (their URL is page?role=…)
  return exclude ? out.filter(r => !exclude.test(r.url)) : out
}
