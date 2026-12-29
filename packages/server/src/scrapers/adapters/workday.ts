import type { AdapterContext, RawPosting } from '../types.js'
import { HttpError } from '../lib/http.js'
import { parsePostedDate, parseRelativePosted } from '../lib/posted.js'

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

export async function fetchWorkdaySites(sites: WorkdaySite[], ctx: AdapterContext): Promise<RawPosting[]> {
  const out: RawPosting[] = []
  let detailsLeft = ctx.detailBudget
  let detailBlocked = false
  const throttled = new Set<string>()
  const errors: string[] = []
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
  if (errors.length) {
    if (!out.length) throw new Error(errors.join('; '))
    ctx.log(`partial: ${errors.join('; ')}`)
  }
  return out
}
