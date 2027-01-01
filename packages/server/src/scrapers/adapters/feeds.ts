/**
 * Adapters for public job feeds/APIs that need one or two requests per
 * company: Teamtailor RSS, SmartRecruiters Posting API, Pinpoint JSON,
 * BambooHR careers JSON, and the Vail Resorts (SAP SuccessFactors) job feed.
 */
import type { AdapterContext, RawPosting } from '../types.js'
import { xmlItems, xmlText } from '../lib/text.js'
import { parsePostedDate, probePostedDates } from '../lib/posted.js'

// ── Teamtailor: https://{host}/jobs.rss ────────────────────────────────────

export function parseTeamtailorRss(xml: string, company: string): RawPosting[] {
  return xmlItems(xml).map(item => {
    const loc = xmlItems(item, 'tt:location')[0] ?? ''
    const city = xmlText(loc, 'tt:city')
    const country = xmlText(loc, 'tt:country')
    const locName = xmlText(loc, 'tt:name')
    const link = xmlText(item, 'link') ?? ''
    const pub = xmlText(item, 'pubDate')
    return {
      externalId: xmlText(item, 'guid') ?? link,
      title: xmlText(item, 'title') ?? '',
      url: link,
      descriptionHtml: xmlText(item, 'description'),
      locationText: [locName, city, country].filter(Boolean).join(', ') || undefined,
      city,
      country,
      department: xmlText(item, 'tt:department'),
      companyName: company,
      postedAt: pub ? new Date(pub) : undefined,
    }
  }).filter(p => p.title && p.url)
}

export async function fetchTeamtailor(host: string, company: string, ctx: AdapterContext) {
  return parseTeamtailorRss(await ctx.http.text(`https://${host}/jobs.rss`), company)
}

// ── SmartRecruiters Posting API (public, documented) ──────────────────────

export interface SmartRecruitersList {
  totalFound: number
  content: Array<{
    id: string
    name: string
    ref?: string
    company?: { identifier?: string; name?: string }
    releasedDate?: string
    location?: { city?: string; region?: string; country?: string; fullLocation?: string }
    department?: { label?: string }
    typeOfEmployment?: { label?: string }
  }>
}

interface SmartRecruitersDetail {
  jobAd?: { sections?: Record<string, { title?: string; text?: string }> }
}

export function mapSmartRecruiters(companyId: string, company: string, p: SmartRecruitersList['content'][number]): RawPosting {
  return {
    externalId: p.id,
    title: p.name,
    url: `https://jobs.smartrecruiters.com/${companyId}/${p.id}`,
    locationText: p.location?.fullLocation ?? [p.location?.city, p.location?.region, p.location?.country].filter(Boolean).join(', '),
    city: p.location?.city,
    region: p.location?.region,
    country: p.location?.country?.toUpperCase(),
    department: p.department?.label,
    employmentType: p.typeOfEmployment?.label,
    companyName: company,
    postedAt: p.releasedDate ? new Date(p.releasedDate) : undefined,
  }
}

export async function fetchSmartRecruiters(companyId: string, company: string, ctx: AdapterContext, query?: string) {
  const out: RawPosting[] = []
  let offset = 0
  let total = Infinity
  let budget = ctx.detailBudget
  let detailFailed = 0
  let firstDetailError: string | undefined
  while (offset < total && offset < 2000) {
    const res = await ctx.http.json<SmartRecruitersList>(
      `https://api.smartrecruiters.com/v1/companies/${companyId}/postings?limit=100&offset=${offset}${query ? `&${query}` : ''}`,
      { skipRobots: true },
    )
    total = res.totalFound
    if (!res.content.length) break
    for (const p of res.content) {
      const raw = mapSmartRecruiters(companyId, company, p)
      if (budget > 0 && !ctx.isKnown(raw.url) && (ctx.relevant?.(raw) ?? true)) {
        budget--
        try {
          const d = await ctx.http.json<SmartRecruitersDetail>(
            `https://api.smartrecruiters.com/v1/companies/${companyId}/postings/${p.id}`, { skipRobots: true },
          )
          const s = d.jobAd?.sections ?? {}
          raw.descriptionHtml = ['companyDescription', 'jobDescription', 'qualifications', 'additionalInformation']
            .map(k => (s[k]?.text ? `<h3>${s[k]?.title ?? ''}</h3>${s[k]?.text}` : ''))
            .join('')
        } catch (err) {
          // Listing data is enough for this run; the stub gets its detail on a later one.
          detailFailed++
          firstDetailError ??= err instanceof Error ? err.message : String(err)
        }
      }
      out.push(raw)
    }
    offset += 100
  }
  if (detailFailed) ctx.log(`detail requests failed: ${detailFailed} (first: ${firstDetailError})`)
  return out
}

// ── Pinpoint: https://{sub}.pinpointhq.com/postings.json ──────────────────

export interface PinpointResponse {
  data: Array<{
    id: string
    title: string
    url: string
    description?: string
    key_responsibilities?: string
    skills_knowledge_expertise?: string
    benefits?: string
    employment_type_text?: string
    compensation?: string
    compensation_visible?: boolean
    deadline_at?: string
    location?: { city?: string; name?: string; province?: string }
    job?: { department?: { name?: string } }
  }>
}

export function parsePinpoint(res: PinpointResponse, company: string): RawPosting[] {
  return res.data.map(p => ({
    externalId: String(p.id),
    title: p.title.trim(),
    url: p.url,
    descriptionHtml: [p.description, p.key_responsibilities, p.skills_knowledge_expertise, p.benefits].filter(Boolean).join('\n'),
    locationText: [p.location?.city, p.location?.province, p.location?.name].filter(Boolean).join(', '),
    city: p.location?.city,
    department: p.job?.department?.name,
    employmentType: p.employment_type_text,
    companyName: company,
    salaryText: p.compensation_visible ? p.compensation : undefined,
    validThrough: pinpointDate(p.deadline_at),
  }))
}

/** Pinpoint's deadline_at, e.g. "Thu 2026-12-31 10:59 PM GMT (UTC+00:00)". */
export function pinpointDate(s: string | undefined): Date | undefined {
  const m = s?.match(/(\d{4})-(\d{2})-(\d{2})(?:\s+(\d{1,2}):(\d{2})\s*(AM|PM)?)?/i)
  if (!m) return undefined
  let h = Number(m[4] ?? 23)
  const min = Number(m[5] ?? 59)
  if (m[6]) h = (h % 12) + (/pm/i.test(m[6]) ? 12 : 0)
  const off = s!.match(/UTC([+-])(\d{2}):(\d{2})/)
  const offMin = off ? (off[1] === '-' ? -1 : 1) * (Number(off[2]) * 60 + Number(off[3])) : 0
  const t = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), h, min) - offMin * 60_000
  return Number.isNaN(t) ? undefined : new Date(t)
}

/**
 * Pinpoint answers {anything}.pinpointhq.com/postings.json with DEMO postings
 * when the subdomain isn't a real tenant (research, 27 Dec 2026): "Head of
 * DEI – Belfast", "Marketing Manager – Paris", "Customer Service Rep – New
 * York". A board carrying any of them is demo data, not a real employer.
 */
export const PINPOINT_DEMO_TITLES = [/^head of dei\b/i, /^marketing manager\b.*\bparis\b/i, /^customer service rep(resentative)?\b.*\bnew york\b/i]

export function isPinpointDemo(res: PinpointResponse): boolean {
  return res.data.some(p => {
    const t = `${p.title} ${p.location?.city ?? ''} ${p.location?.name ?? ''}`.replace(/[–—-]/g, ' ')
    return PINPOINT_DEMO_TITLES.some(re => re.test(t))
  })
}

/** `sub` is a pinpointhq.com subdomain, or a full host for a custom careers domain. */
export async function fetchPinpoint(sub: string, company: string, ctx: AdapterContext) {
  const host = sub.includes('.') ? sub : `${sub}.pinpointhq.com`
  const res = await ctx.http.json<PinpointResponse>(`https://${host}/postings.json`)
  if (isPinpointDemo(res)) {
    ctx.log(`pinpoint ${host}: demo postings (not a real tenant), skipped`)
    return []
  }
  // postings.json has no date; each posting page's JSON-LD has datePosted.
  const list = parsePinpoint(res, company)
  await probePostedDates(list, ctx)
  return list
}

// ── BambooHR: https://{sub}.bamboohr.com/careers/list ─────────────────────

export interface BambooList {
  result: Array<{
    id: string
    jobOpeningName: string
    departmentLabel?: string
    employmentStatusLabel?: string
    location?: { city?: string | null; state?: string | null }
    atsLocation?: { country?: string | null; city?: string | null }
  }>
}

interface BambooDetail { result?: { jobOpening?: { description?: string; datePosted?: string } } }

export function mapBamboo(sub: string, company: string, p: BambooList['result'][number]): RawPosting {
  return {
    externalId: String(p.id),
    title: p.jobOpeningName,
    url: `https://${sub}.bamboohr.com/careers/${p.id}`,
    locationText: [p.location?.city, p.location?.state, p.atsLocation?.country].filter(Boolean).join(', '),
    city: p.location?.city ?? undefined,
    department: p.departmentLabel,
    employmentType: p.employmentStatusLabel,
    companyName: company,
  }
}

export async function fetchBamboo(sub: string, company: string, ctx: AdapterContext) {
  const list = await ctx.http.json<BambooList>(`https://${sub}.bamboohr.com/careers/list`)
  const out: RawPosting[] = []
  let budget = ctx.detailBudget
  let detailFailed = 0
  let firstDetailError: string | undefined
  for (const p of list.result) {
    const raw = mapBamboo(sub, company, p)
    // The list has no date: the detail (also read for stored jobs still missing one) has datePosted.
    const want = !ctx.isKnown(raw.url) || (ctx.needsPostedAt?.(raw.url) ?? false)
    if (budget > 0 && want && (ctx.relevant?.(raw) ?? true)) {
      budget--
      try {
        const d = await ctx.http.json<BambooDetail>(`https://${sub}.bamboohr.com/careers/${p.id}/detail`)
        raw.descriptionHtml = d.result?.jobOpening?.description
        raw.postedAt = parsePostedDate(d.result?.jobOpening?.datePosted)
        raw.postedChecked = true
      } catch (err) {
        // The listing is enough for this run; the stub gets its detail on a later one.
        detailFailed++
        firstDetailError ??= err instanceof Error ? err.message : String(err)
      }
    }
    out.push(raw)
  }
  if (detailFailed) ctx.log(`detail requests failed: ${detailFailed} (first: ${firstDetailError})`)
  return out
}

// ── SAP SuccessFactors career-site feed (Vail Resorts publishes its full
//    job list, with descriptions, at /sitemap.xml as Google-Base RSS) ─────

export function parseSuccessFactorsFeed(xml: string, company: string): RawPosting[] {
  return xmlItems(xml).map(item => {
    const rawTitle = xmlText(item, 'title') ?? ''
    const loc = xmlText(item, 'g:location')
    // Titles are "Lift Operator (Beaver Creek, CO, US)"
    const title = loc && rawTitle.endsWith(`(${loc})`) ? rawTitle.slice(0, -(loc.length + 2)).trim() : rawTitle
    const link = xmlText(item, 'link') ?? ''
    return {
      externalId: xmlText(item, 'g:id') ?? xmlText(item, 'guid') ?? link,
      title,
      url: link,
      descriptionHtml: xmlText(item, 'description'),
      locationText: loc,
      department: xmlText(item, 'g:job_function'),
      companyName: company,
    }
  }).filter(p => p.title && p.url)
}

export async function fetchSuccessFactorsFeed(feedUrl: string, company: string, ctx: AdapterContext) {
  // The feed has no date; each job page has schema.org datePosted (microdata).
  const list = parseSuccessFactorsFeed(await ctx.http.text(feedUrl), company)
  await probePostedDates(list, ctx)
  return list
}
