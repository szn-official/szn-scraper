import type { AdapterContext, RawPosting } from '../types.js'
import { HttpError } from '../lib/http.js'
import { parsePostedDate, parseRelativePosted } from '../lib/posted.js'
import { htmlToText } from '../lib/text.js'

/**
 * Workday "CXS" JSON API, the same endpoints a Workday career site calls:
 *   POST https://{host}/wday/cxs/{tenant}/{site}/jobs        (search, 20/page)
 *   GET  https://{host}/wday/cxs/{tenant}/{site}{externalPath} (detail)
 * Workday rate-limits hard (Cloudflare 429 challenge), so: one host, >=1.5 s
 * between calls, detail only for postings we haven't stored yet, and a
 * per-run detail budget. Listing-only postings still get stored.
 *
 * Once a host has answered 429, later calls to it are tried once with no
 * retries: the challenge answers every retry with 429 too, each after up to
 * 60 s of Retry-After (Alterra took 375 s of a ~10 min daily run on 27 Dec,
 * mostly waiting). Each fully listed site is reported (ctx.listedScope) so
 * expiry can still run for it when another site of the source failed.
 */

export interface WorkdaySite {
  host: string // e.g. alterra.wd1.myworkdayjobs.com
  tenant: string // e.g. alterra
  site: string // e.g. MammothMountain
  /** Hiring brand shown on SZN, e.g. "Mammoth Mountain" */
  company: string
  /** Tenants covering several brands put the brand in the first bullet field. */
  brandFromBullet?: boolean
}

export interface WorkdayListResponse {
  total: number
  jobPostings?: Array<{
    title: string
    externalPath: string
    locationsText?: string
    postedOn?: string
    bulletFields?: string[]
  }>
}

export interface WorkdayDetailResponse {
  jobPostingInfo?: {
    id?: string
    title?: string
    jobDescription?: string
    location?: string
    additionalLocations?: string[]
    timeType?: string
    /** The POSTING's start date (when it went live, "Posted Today" = today), not the job's. */
    startDate?: string
    /** When the posting closes. */
    endDate?: string
    jobReqId?: string
    externalUrl?: string
    country?: { descriptor?: string }
  }
  hiringOrganization?: { name?: string }
}

const PAGE = 20

export function workdayJobUrl(s: WorkdaySite, externalPath: string) {
  return `https://${s.host}/en-US/${s.site}${externalPath}`
}

export function workdayExternalId(p: { externalPath: string; bulletFields?: string[] }) {
  const req = p.bulletFields?.find(b => /^JR\d+/i.test(b)) ?? p.externalPath.match(/_(JR\d+(?:-\d+)?)$/i)?.[1]
  return req ?? p.externalPath
}

export function mapWorkdayListing(s: WorkdaySite, p: NonNullable<WorkdayListResponse['jobPostings']>[number], now = new Date()): RawPosting {
  return {
    externalId: workdayExternalId(p),
    title: p.title,
    url: workdayJobUrl(s, p.externalPath),
    locationText: p.locationsText && !/^\d+ Locations?$/i.test(p.locationsText)
      ? p.locationsText
      : p.bulletFields?.find(b => b.includes(',')),
    companyName: brandOf(s, p.bulletFields) ?? s.company,
    // "Posted Today" / "Posted 3 Days Ago"; "Posted 30+ Days Ago" gives none (the detail has the date).
    postedAt: parseRelativePosted(p.postedOn, now),
  }
}

function brandOf(s: WorkdaySite, bullets?: string[]): string | undefined {
  if (!s.brandFromBullet || !bullets?.length) return undefined
  const b = bullets[0]?.trim()
  if (!b || /^JR\d+/i.test(b) || b.includes(',')) return undefined
  return b
}

export function applyWorkdayDetail(raw: RawPosting, d: WorkdayDetailResponse): RawPosting {
  const info = d.jobPostingInfo
  if (!info) return raw
  return {
    ...raw,
    title: info.title || raw.title,
    descriptionHtml: info.jobDescription || raw.descriptionHtml,
    locationText: info.location || raw.locationText,
    country: info.country?.descriptor || raw.country,
    employmentType: info.timeType || raw.employmentType,
    // jobPostingInfo.startDate is the day the posting went live (a posting
    // listed "Posted Today" has today's date), so it is the posted date, not
    // the job's start: until 29 Dec 2026 it was stored as start_date.
    postedAt: parsePostedDate(info.startDate) ?? raw.postedAt,
    postedChecked: true,
    endDate: info.endDate ? new Date(info.endDate) : raw.endDate,
  }
}

export async function fetchWorkdaySites(sites: WorkdaySite[], ctx: AdapterContext, opts: { careerSite?: CareerSite } = {}): Promise<RawPosting[]> {
  const out: RawPosting[] = []
  let detailsLeft = ctx.detailBudget
  let detailBlocked = false
  const throttled = new Set<string>()
  const listedSites = new Set<string>()
  const errors: string[] = []
  ctx.scopedListing?.()
  for (const s of sites) {
    const base = `https://${s.host}/wday/cxs/${s.tenant}/${s.site}`
    const listed: Array<{ raw: RawPosting; path: string }> = []
    const retries = throttled.has(s.host) ? 0 : undefined
    try {
      let offset = 0
      let total = Infinity
      while (offset < total && offset < 2000) {
        const res = await ctx.http.json<WorkdayListResponse>(`${base}/jobs`, {
          method: 'POST',
          body: JSON.stringify({ appliedFacets: {}, limit: PAGE, offset, searchText: '' }),
          retries,
        })
        // Workday only reports the real total on the first page
        if (offset === 0) total = res.total ?? 0
        const page = res.jobPostings ?? []
        if (!page.length) break
        for (const p of page) listed.push({ raw: mapWorkdayListing(s, p), path: p.externalPath })
        offset += PAGE
      }
    } catch (err) {
      if (err instanceof HttpError && err.status === 429) throttled.add(s.host)
      errors.push(`${s.site}: ${err instanceof Error ? err.message : String(err)}`)
      continue
    }
    ctx.listedScope?.(workdayJobUrl(s, '/'))
    listedSites.add(s.site.toLowerCase())
    for (const { raw, path } of listed) {
      let posting = raw
      // Detail for new postings, and for stored ones still missing the posted date
      // that the listing can't give ("Posted 30+ Days Ago").
      const wantDetail = !ctx.isKnown(raw.url) || (!raw.postedAt && (ctx.needsPostedAt?.(raw.url) ?? false))
      if (!detailBlocked && detailsLeft > 0 && wantDetail) {
        detailsLeft--
        try {
          posting = applyWorkdayDetail(raw, await ctx.http.json<WorkdayDetailResponse>(`${base}${path}`, { retries: throttled.has(s.host) ? 0 : 1 }))
        } catch (err) {
          if (err instanceof HttpError && err.status === 429) {
            detailBlocked = true
            throttled.add(s.host)
            ctx.log(`${s.host}: rate-limited on detail requests; storing listing data only for the rest of this run`)
          }
        }
      }
      out.push(posting)
    }
  }
  if (opts.careerSite) {
    try {
      await fillFromCareerSite(opts.careerSite, sites, out, ctx, listedSites)
    } catch (err) {
      ctx.log(`career site ${opts.careerSite.origin}: ${err instanceof Error ? err.message : String(err)}`)
    }
  }
  if (errors.length) {
    if (!out.length) throw new Error(errors.join('; '))
    ctx.log(`partial: ${errors.join('; ')}`)
  }
  return out
}

// ── The group's own careers site, for job text Workday won't give us ───────
//
// From GitHub's runners Workday answers 429 to most Alterra listing and detail
// calls (run 52750382681, 30 Dec 2026: 18 of 19 sites and every detail), so
// most Alterra jobs stayed listing-only stubs ("… See the full job description
// and apply on the employer's site"), 349 of 409 on 1 Jan 2027. Alterra's
// own careers site (jobs.alterramtnco.com, not behind Workday's limiter)
// lists every posting 20 to a page with its Workday link, and serves each
// job as one server-rendered page with the full advert. So after the Workday
// pass, each stub (a new posting read without its detail, or a stored stub)
// is matched to its careers-site page through the Workday link and its text
// taken from there, within a per-run page budget: no-description postings
// first, then stored stubs oldest first, so a few runs cover them all.

export interface CareerSite {
  /** e.g. https://jobs.alterramtnco.com */
  origin: string
  /** Max job pages read per run. */
  budget: number
  /** Max listing pages (20 postings each) read per run. */
  maxListPages?: number
}

export interface CareerListing {
  /** The careers site's own job id (the last part of its job page URL). */
  id: string
  reqId?: string
  title?: string
  address?: string
  department?: string
  /** The posting's Workday page. */
  workdayUrl: string
}

/** The last path part of a Workday job URL ("Ride-Operator--…_JR131631"), lower-cased: the same with or without the location part. */
export function workdayJobKey(url: string): string | undefined {
  try {
    const path = new URL(url).pathname
    if (!/\/job\//i.test(path)) return undefined
    const last = path.split('/').filter(Boolean).pop()
    return last ? decodeURIComponent(last).toLowerCase() : undefined
  } catch {
    return undefined
  }
}

/** The Workday site a job URL belongs to (/en-US/{site}/job/…), lower-cased. */
function workdaySiteOf(url: string): string | undefined {
  return url.match(/myworkdayjobs\.com\/(?:[a-z]{2}-[A-Z]{2}\/)?([^/]+)\/job\//)?.[1]?.toLowerCase()
}

const unescapeRsc = (s: string) => s.replace(/\\(["\\/])/g, '$1').replace(/\\u0026/g, '&')

/**
 * Postings on one careers-site listing page. The page embeds its search
 * results (Google Cloud Talent Solution "job" objects) in the Next.js
 * payload: job name …/jobs/{id}, requisitionId, title, addresses and the
 * Workday link in applicationInfo.uris.
 */
export function parseCareerListing(html: string): { total?: number; jobs: CareerListing[] } {
  const text = unescapeRsc(html)
  const total = Number(text.match(/"totalSize":(\d+)/)?.[1]) || undefined
  const jobs: CareerListing[] = []
  const starts = [...text.matchAll(/"job":\{"name":"projects\/[^"]*\/jobs\/(\d+)"/g)]
  for (let i = 0; i < starts.length; i++) {
    const m = starts[i]
    const chunk = text.slice(m.index!, starts[i + 1]?.index ?? m.index! + 20_000)
    const workdayUrl = chunk.match(/"applicationInfo":\{"uris":\["(https:\/\/[^"]*myworkdayjobs\.com[^"]*)"/)?.[1]
    if (!workdayUrl) continue
    jobs.push({
      id: m[1],
      workdayUrl,
      reqId: chunk.match(/"requisitionId":"([^"]+)"/)?.[1],
      title: chunk.match(/"title":"((?:[^"\\]|\\.)*)"/)?.[1],
      address: chunk.match(/"addresses":\["((?:[^"\\]|\\.)*)"/)?.[1],
      department: chunk.match(/"department":\{"stringValues":\["((?:[^"\\]|\\.)*)"/)?.[1],
    })
  }
  return { total, jobs }
}

/** Job page URLs in the careers site's jobs sitemap, by the careers site's job id (their last path part). */
export function parseCareerSitemap(xml: string): Map<string, string> {
  const out = new Map<string, string>()
  for (const m of xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)) {
    const loc = m[1].replace(/&amp;/g, '&')
    const id = loc.match(/\/(\d{6,})\/?$/)?.[1]
    if (id) out.set(id, loc)
  }
  return out
}

/** The advert on a careers-site job page: its "Job Description" section, without the heading. */
export function careerPageDescription(html: string): string | undefined {
  const start = html.search(/<section\b[^>]*class="[^"]*\bjobDescription\b[^"]*"[^>]*>/i)
  if (start < 0) return undefined
  const rest = html.slice(start)
  const end = rest.search(/<\/section>/i)
  let body = (end > 0 ? rest.slice(0, end) : rest).replace(/^<section\b[^>]*>/i, '')
  body = body.replace(/^\s*<h2\b[^>]*>[\s\S]*?<\/h2>/i, '').replace(/<(script|style|noscript|svg|form|iframe)\b[\s\S]*?<\/\1>/gi, '')
  // The page's own footer to the advert: "Req Id / Posted At" box and "View All Jobs" link.
  const foot = body.search(/<div\b[^>]*class="[^"]*\bjobReqDetails\b|<a\b[^>]*class="[^"]*\bjobBackLink\b/i)
  if (foot >= 0) body = body.slice(0, foot)
  return htmlToText(body).trim().length >= 50 ? body.trim() : undefined
}

/** The "Posted At" date in a careers-site job page's details box. */
export function careerPagePostedAt(html: string): Date | undefined {
  const m = html.match(/Posted At:\s*(?:<!--\s*-->)?\s*([A-Z][a-z]{2} [A-Z][a-z]{2} \d{1,2} \d{4})/)
  if (!m) return undefined
  const d = new Date(`${m[1]} 00:00:00 UTC`)
  return Number.isNaN(d.getTime()) ? undefined : d
}

export async function fillFromCareerSite(cs: CareerSite, sites: WorkdaySite[], out: RawPosting[], ctx: AdapterContext, listedSites: Set<string> = new Set()): Promise<void> {
  const listed = new Map<string, RawPosting>()
  for (const p of out) {
    const key = workdayJobKey(p.url)
    if (key && !p.unchanged) listed.set(key, p)
  }
  // New postings read without their detail first, then stored stubs (oldest first).
  const want: Array<{ key: string; url: string; raw?: RawPosting }> = []
  for (const [key, raw] of listed) {
    if (!htmlToText(raw.descriptionHtml).trim() && !ctx.isKnown(raw.url)) want.push({ key, url: raw.url, raw })
  }
  const queued = new Set(want.map(w => w.key))
  for (const url of ctx.heldStubs?.() ?? []) {
    const key = workdayJobKey(url)
    if (!key || queued.has(key)) continue
    // Its Workday site was listed in full without it: gone, not a stub to fill.
    const site = workdaySiteOf(url)
    if (!listed.has(key) && site && listedSites.has(site)) continue
    queued.add(key)
    want.push({ key, url, raw: listed.get(key) })
  }
  const allSitesListed = sites.every(site => listedSites.has(site.site.toLowerCase()))
  if (!want.length && allSitesListed) return

  // The careers site's listing: Workday link -> careers-site job id.
  const byKey = new Map<string, CareerListing>()
  const maxPages = cs.maxListPages ?? 40
  let pages = 1
  let total = 0
  let read = 0
  for (let page = 1; page <= pages && page <= maxPages; page++) {
    const res = parseCareerListing(await ctx.http.text(`${cs.origin}/jobs?page=${page}`))
    if (page === 1) {
      total = res.total ?? 0
      pages = Math.ceil((total || res.jobs.length) / 20)
    }
    if (!res.jobs.length) break
    read = page
    for (const j of res.jobs) {
      const key = workdayJobKey(j.workdayUrl)
      if (key && !byKey.has(key)) byKey.set(key, j)
    }
  }
  // Read to the end and (near enough) every posting parsed: a full listing of the group.
  const complete = total > 0 && read >= pages && byKey.size >= total * 0.95

  // Stored jobs on sites whose Workday listing failed this run but that the
  // careers site still lists: found (unchanged), so a throttled run neither
  // counts them missing nor expires them; with the careers listing complete,
  // every site counts as listed and jobs on neither listing expire.
  let stillListed = 0
  if (complete) {
    const inOut = new Set(out.map(p => workdayJobKey(p.url)).filter(Boolean))
    for (const url of ctx.heldLive?.() ?? []) {
      const key = workdayJobKey(url)
      const site = workdaySiteOf(url)
      if (!key || inOut.has(key) || !byKey.has(key) || (site && listedSites.has(site))) continue
      inOut.add(key)
      // A stub gets its text below when the budget allows; until then it stands as stored.
      if (!queued.has(key)) { out.push({ externalId: key, title: '', url, unchanged: true }); stillListed++ }
    }
    // Only sites the careers site carries at all: one it doesn't show isn't covered by it.
    const onCareerSite = new Set([...byKey.values()].map(j => workdaySiteOf(j.workdayUrl)).filter(Boolean))
    for (const site of sites) {
      const id = site.site.toLowerCase()
      if (!listedSites.has(id) && onCareerSite.has(id)) ctx.listedScope?.(workdayJobUrl(site, '/'))
    }
  }
  const report = (msg: string) => ctx.log(`career site: ${byKey.size} postings listed${complete ? '' : ` (incomplete: ${read}/${pages} pages, total ${total})`}` +
    (stillListed ? `; ${stillListed} stored jobs still listed there` : '') + msg)
  if (!want.length) { report(''); return }
  const pageUrl = parseCareerSitemap(await ctx.http.text(`${cs.origin}/sitemap-jobs.xml`))
  const siteCompany = new Map(sites.map(s => [s.site.toLowerCase(), s.company]))

  let budget = cs.budget
  let filled = 0
  let notListed = 0
  let failed = 0
  let firstError: string | undefined
  for (const w of want) {
    const j = byKey.get(w.key)
    const loc = j && pageUrl.get(j.id)
    if (!j || !loc) { notListed++; continue }
    if (budget <= 0) break
    budget--
    try {
      const html = await ctx.http.text(loc)
      const req = w.key.match(/_(jr\d+)(?:-\d+)?$/i)?.[1]
      // The page must be this posting's: it links to the same requisition on Workday.
      if (req && !html.toLowerCase().includes(`_${req}`)) { failed++; firstError ??= `${loc}: not ${req}`; continue }
      const desc = careerPageDescription(html)
      if (!desc) { failed++; firstError ??= `${loc}: no job description`; continue }
      const postedAt = careerPagePostedAt(html)
      if (w.raw) {
        w.raw.descriptionHtml = desc
        w.raw.postedAt ??= postedAt
      } else {
        const site = workdaySiteOf(w.url)
        out.push({
          externalId: w.key.match(/_(jr\d+(?:-\d+)?)$/i)?.[1]?.toUpperCase() ?? w.key,
          title: j.title ?? '',
          url: w.url,
          descriptionHtml: desc,
          locationText: j.address,
          department: j.department,
          companyName: (site && siteCompany.get(site)) || sites[0]?.company,
          postedAt,
        })
      }
      filled++
    } catch (err) {
      failed++
      firstError ??= err instanceof Error ? err.message : String(err)
      if (err instanceof HttpError && (err.status === 429 || err.status === 403)) break
    }
  }
  // Stubs on the careers site whose page wasn't read this run (budget): still found.
  if (complete) {
    const inOut = new Set(out.map(p => workdayJobKey(p.url)).filter(Boolean))
    for (const w of want) {
      if (w.raw || inOut.has(w.key) || !byKey.has(w.key)) continue
      const site = workdaySiteOf(w.url)
      if (site && listedSites.has(site)) continue
      out.push({ externalId: w.key, title: '', url: w.url, unchanged: true })
    }
  }
  report(`; job text for ${filled} of ${want.length} stubs` +
    (notListed ? `, ${notListed} not listed there` : '') +
    (failed ? `, ${failed} failed (first: ${firstError})` : '') +
    (want.length - filled - notListed - failed > 0 ? `, ${want.length - filled - notListed - failed} left for the next run` : ''))
}
