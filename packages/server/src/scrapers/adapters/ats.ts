/**
 * Adapters for more public ATS job feeds used by European seasonal employers:
 * Personio XML, Recruitee offers API, Workable widget API, Breezy JSON and
 * the Manatal open career-page API. Each is the feed the employer's own
 * careers page reads; one request per company (plus Workable details).
 */
import type { AdapterContext, RawPosting } from '../types.js'
import { xmlItems, xmlText } from '../lib/text.js'
import { websiteFromEmails } from '../lib/company-clean.js'

// ── Personio: https://{sub}.jobs.personio.{de|com}/xml ─────────────────────

export function parsePersonioXml(xml: string, sub: string, tld: string, company: string): RawPosting[] {
  return xmlItems(xml, 'position').map(p => {
    const id = xmlText(p, 'id') ?? ''
    const descs = xmlItems(p, 'jobDescription').map(d => {
      const name = xmlText(d, 'name') ?? ''
      const value = xmlText(d, 'value') ?? ''
      return value ? `<h3>${name}</h3>${value}` : ''
    }).join('')
    const office = xmlText(p, 'office')
    const created = xmlText(p, 'createdAt')
    const schedule = xmlText(p, 'schedule')
    const type = xmlText(p, 'employmentType')
    return {
      externalId: id,
      title: xmlText(p, 'name') ?? '',
      url: `https://${sub}.jobs.personio.${tld}/job/${id}`,
      descriptionHtml: descs,
      locationText: [office, xmlText(p, 'subcompany')].filter(Boolean).join(', ') || undefined,
      city: office,
      department: xmlText(p, 'department'),
      // "temporary" (befristet) is the Personio word for a seasonal contract
      employmentType: [type === 'temporary' ? 'Temporary' : type, schedule].filter(Boolean).join(', ') || undefined,
      companyName: company,
      postedAt: created ? new Date(created) : undefined,
    }
  }).filter(p => p.externalId && p.title)
}

export async function fetchPersonio(sub: string, tld: string, company: string, ctx: AdapterContext) {
  return parsePersonioXml(await ctx.http.text(`https://${sub}.jobs.personio.${tld}/xml?language=en`), sub, tld, company)
}

// ── Recruitee: https://{sub}.recruitee.com/api/offers/ ────────────────────

export interface RecruiteeResponse {
  offers: Array<{
    id: number
    slug?: string
    title: string
    careers_url?: string
    careers_apply_url?: string
    description?: string
    requirements?: string
    location?: string
    city?: string
    country?: string
    country_code?: string
    department?: string
    employment_type_code?: string
    published_at?: string
    status?: string
  }>
}

export function parseRecruitee(res: RecruiteeResponse, sub: string, company: string): RawPosting[] {
  return res.offers.filter(o => !o.status || o.status === 'published').map(o => ({
    externalId: String(o.id),
    title: o.title,
    url: o.careers_url ?? `https://${sub}.recruitee.com/o/${o.slug ?? o.id}`,
    applyUrl: o.careers_apply_url,
    descriptionHtml: [o.description, o.requirements].filter(Boolean).join('\n'),
    locationText: o.location || [o.city, o.country].filter(Boolean).join(', ') || undefined,
    city: o.city,
    country: o.country_code?.toUpperCase() ?? o.country,
    department: o.department,
    employmentType: o.employment_type_code?.replace(/_/g, ' '),
    companyName: company,
    postedAt: o.published_at ? new Date(o.published_at) : undefined,
  }))
}

export async function fetchRecruitee(sub: string, company: string, ctx: AdapterContext) {
  return parseRecruitee(await ctx.http.json<RecruiteeResponse>(`https://${sub}.recruitee.com/api/offers/`), sub, company)
}

// ── Workable: apply.workable.com/api/v1/widget/accounts/{account} ─────────

export interface WorkableWidget {
  jobs: Array<{
    shortcode: string
    title: string
    url?: string
    application_url?: string
    shortlink?: string
    city?: string
    state?: string
    country?: string
    department?: string
    employment_type?: string
    published_on?: string
    created_at?: string
    description?: string
  }>
}

export function parseWorkable(res: WorkableWidget, account: string, company: string): RawPosting[] {
  return res.jobs.map(j => ({
    externalId: j.shortcode,
    title: j.title,
    url: `https://apply.workable.com/${account}/j/${j.shortcode}/`,
    descriptionHtml: j.description,
    locationText: [j.city, j.state, j.country].filter(Boolean).join(', ') || undefined,
    city: j.city,
    country: j.country,
    department: j.department,
    employmentType: j.employment_type,
    companyName: company,
    postedAt: j.published_on ? new Date(j.published_on) : undefined,
  }))
}

export async function fetchWorkable(account: string, company: string, ctx: AdapterContext) {
  // ?details=true includes descriptions in the same single request
  return parseWorkable(await ctx.http.json<WorkableWidget>(`https://apply.workable.com/api/v1/widget/accounts/${account}?details=true`), account, company)
}

// ── Breezy HR: https://{sub}.breezy.hr/json ────────────────────────────────

export type BreezyList = Array<{
  id: string
  friendly_id?: string
  name: string
  url: string
  published_date?: string
  type?: { name?: string }
  location?: { city?: string; name?: string; country?: { id?: string; name?: string } }
  department?: string | null
  salary?: string
}>

export function parseBreezy(list: BreezyList, company: string): RawPosting[] {
  return list.map(p => ({
    externalId: p.id,
    title: p.name,
    url: p.url,
    locationText: p.location?.name,
    city: p.location?.city,
    country: p.location?.country?.id ?? p.location?.country?.name,
    department: p.department ?? undefined,
    employmentType: p.type?.name,
    companyName: company,
    salaryText: p.salary || undefined,
    postedAt: p.published_date ? new Date(p.published_date.replace(/\s*\(.*\)$/, '').replace(/^\w{3} /, '')) : undefined,
  }))
}

export async function fetchBreezy(sub: string, company: string, ctx: AdapterContext) {
  const list = parseBreezy(await ctx.http.json<BreezyList>(`https://${sub}.breezy.hr/json`), company)
  // The list has no description; the posting page is server-rendered.
  let budget = ctx.detailBudget
  for (const p of list) {
    if (budget <= 0 || ctx.isKnown(p.url) || !(ctx.relevant?.(p) ?? true)) continue
    budget--
    try {
      const html = await ctx.http.text(p.url)
      const m = html.match(/<div class="description"[^>]*>([\s\S]*?)<\/div>\s*<\/div>/i)
      if (m) p.descriptionHtml = m[1]
    } catch { /* listing is enough */ }
  }
  return list
}

// ── Manatal: api.manatal.com/open/v3/career-page/{slug}/jobs/ ─────────────

export interface ManatalResponse {
  next: string | null
  results: Array<{
    id: number
    hash: string
    position_name: string
    description?: string
    country?: string
    state?: string
    city?: string
    location_display?: string
    contract_details?: string
  }>
}

export function parseManatal(res: ManatalResponse, slug: string, company: string): RawPosting[] {
  return res.results.map(j => ({
    externalId: String(j.id),
    title: j.position_name,
    url: `https://www.careers-page.com/${slug}/job/${j.hash}`,
    descriptionHtml: j.description,
    locationText: j.location_display || [j.city, j.state, j.country].filter(Boolean).join(', ') || undefined,
    city: j.city || undefined,
    country: j.country || undefined,
    employmentType: j.contract_details,
    companyName: company,
  }))
}

export async function fetchManatal(slug: string, company: string, ctx: AdapterContext) {
  const out: RawPosting[] = []
  let url: string | null = `https://api.manatal.com/open/v3/career-page/${slug}/jobs/?page_size=100`
  for (let i = 0; url && i < 5; i++) {
    const res: ManatalResponse = await ctx.http.json<ManatalResponse>(url)
    out.push(...parseManatal(res, slug, company))
    url = res.next
  }
  return out
}

// ── ADP Workforce Now career center (public JSON the careers page reads) ───
// https://workforcenow.adp.com/mascsr/default/careercenter/public/events/staffing/v1/job-requisitions?cid={cid}
// One list request; each new posting's description is one more request.

const ADP_BASE = 'https://workforcenow.adp.com/mascsr/default'

export interface AdpRequisition {
  itemID: string
  requisitionTitle?: string
  requisitionDescription?: string
  postDate?: string
  workLevelCode?: { shortName?: string }
  payGradeRange?: { minimumRate?: { amountValue?: number; currencyCode?: string }; maximumRate?: { amountValue?: number; currencyCode?: string } }
  requisitionLocations?: Array<{
    nameCode?: { shortName?: string }
    address?: { cityName?: string; countrySubdivisionLevel1?: { codeValue?: string; shortName?: string }; country?: { codeValue?: string } }
  }>
  customFieldGroup?: { codeFields?: Array<{ nameCode?: { codeValue?: string }; shortName?: string }> }
}

export function adpJobUrl(cid: string, itemId: string, ccId = '19000101_000001'): string {
  return `${ADP_BASE}/mdf/recruitment/recruitment.html?cid=${cid}&ccId=${ccId}&jobId=${encodeURIComponent(itemId)}&lang=en_US`
}

export function parseAdp(res: { jobRequisitions?: AdpRequisition[] }, cid: string, company: string, ccId?: string): RawPosting[] {
  return (res.jobRequisitions ?? []).map(r => {
    const loc = r.requisitionLocations?.find(l => l.address?.cityName) ?? r.requisitionLocations?.[0]
    const city = loc?.address?.cityName || undefined
    const region = loc?.address?.countrySubdivisionLevel1?.codeValue || undefined
    const country = loc?.address?.country?.codeValue || undefined
    const min = r.payGradeRange?.minimumRate
    const max = r.payGradeRange?.maximumRate
    const period = r.customFieldGroup?.codeFields?.find(f => f.nameCode?.codeValue === 'SalaryType')?.shortName
    const amount = (n?: number) => (n == null ? '' : Number.isInteger(n) ? String(n) : n.toFixed(2))
    const pay = min?.amountValue
      ? `${min.currencyCode === 'USD' ? '$' : `${min.currencyCode ?? ''} `}${amount(min.amountValue)}${max?.amountValue && max.amountValue !== min.amountValue ? `–${amount(max.amountValue)}` : ''}${period === 'Hourly' ? '/hr' : period === 'Annually' ? '/yr' : ''}`
      : undefined
    const posted = r.postDate ? new Date(r.postDate) : undefined
    return {
      externalId: r.itemID,
      title: (r.requisitionTitle ?? '').trim(),
      url: adpJobUrl(cid, r.itemID, ccId),
      descriptionHtml: r.requisitionDescription,
      locationText: [loc?.nameCode?.shortName, city, region].filter(Boolean).join(', ') || undefined,
      city,
      region,
      country,
      employmentType: r.workLevelCode?.shortName,
      companyName: company,
      salaryText: pay,
      postedAt: posted && !Number.isNaN(posted.getTime()) ? posted : undefined,
    }
  }).filter(p => p.externalId && p.title)
}

export async function fetchAdp(cid: string, company: string, ctx: AdapterContext, ccId = '19000101_000001', lang = 'en_US') {
  // Canadian career centres list nothing under en_US (Lake Louise: 0 vs 16 under en_CA, 30 Dec 2026).
  const q = `cid=${cid}&ccId=${ccId}&lang=${lang}&locale=${lang}`
  const api = `${ADP_BASE}/careercenter/public/events/staffing/v1/job-requisitions`
  const list = parseAdp(await ctx.http.json(`${api}?${q}&$top=100`), cid, company, ccId)
  // The list carries no description; read it for new, relevant postings only.
  let budget = ctx.detailBudget
  for (const p of list) {
    if (budget <= 0 || ctx.isKnown(p.url) || !(ctx.relevant?.(p) ?? true)) continue
    budget--
    try {
      const d = await ctx.http.json<AdpRequisition>(`${api}/${encodeURIComponent(p.externalId)}?${q}`)
      if (d.requisitionDescription) p.descriptionHtml = d.requisitionDescription
    } catch { /* listing is enough */ }
  }
  return list
}

// ── Greenhouse job board API: boards-api.greenhouse.io/v1/boards/{board}/jobs ──
// Public, documented API (one request per board with ?content=true).

export interface GreenhouseResponse {
  jobs: Array<{
    id: number
    title: string
    absolute_url: string
    location?: { name?: string }
    /** HTML, entity-escaped. */
    content?: string
    first_published?: string
    updated_at?: string
    departments?: Array<{ name?: string }>
  }>
}

export function parseGreenhouse(res: GreenhouseResponse, company: string): RawPosting[] {
  return (res.jobs ?? []).map(j => ({
    externalId: String(j.id),
    title: j.title.trim(),
    url: j.absolute_url,
    descriptionHtml: j.content,
    locationText: j.location?.name,
    department: j.departments?.[0]?.name,
    companyName: company,
    postedAt: j.first_published ? new Date(j.first_published) : undefined,
  }))
}

/** Several boards (Mr Apple has two public ones): postings with the same title in the same place are one job. */
export async function fetchGreenhouse(boards: string[], company: string, ctx: AdapterContext) {
  const out: RawPosting[] = []
  const seen = new Set<string>()
  for (const b of boards) {
    const res = await ctx.http.json<GreenhouseResponse>(`https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(b)}/jobs?content=true`)
    for (const p of parseGreenhouse(res, company)) {
      const key = `${p.title.toLowerCase()}|${(p.locationText ?? '').toLowerCase()}`
      if (seen.has(key)) continue
      seen.add(key)
      out.push(p)
    }
  }
  return out
}

// ── CVManager (Swiss hotel ATS): api.cvmanager.ch GetPublicVacanciesByCompany ──
// The same POST the employer's careers-page widget makes (zermattjobs.ch loads
// dev.marseco.ch/snippet/cvmanager/<group>/cv_script.js, which calls it with
// the group's companyId). One request lists every branch's vacancies; each
// vacancy names its branch (the hotel or restaurant that hires).

export interface CvManagerVacancy {
  IdVacancy: number
  IsInitiative?: boolean | null
  BranchName?: string | null
  BranchCity?: string | null
  BranchZip?: string | null
  Region?: string | null
  EmploymentType?: string | null
  DateFrom?: string | null
  DateTo?: string | null
  StartDate?: string | null
  EndDate?: string | null
  JobadUrl?: string | null
  WorkloadFrom?: string | null
  WorkloadTo?: string | null
  VacancyMultilanguage?: Array<{
    LanguageCode?: string
    Title?: string | null
    JobDescriptionTitle?: string | null
    JobDescription?: string | null
    OfferTitle?: string | null
    Offer?: string | null
    SearchedProfileTitle?: string | null
    SearchedProfile?: string | null
    AdditionalJobDescriptionTitle?: string | null
    AdditionalJobDescription?: string | null
  }>
}

/** CVManager contract types that are season or short-term work. */
export const CVMANAGER_SEASONAL = new Set(['ZeitvertragSaison', 'Zeitvertrag/Saison', 'Temporär', 'Nebenerwerb'])
const CVMANAGER_TYPE_EN: Record<string, string> = {
  ZeitvertragSaison: 'Seasonal contract', 'Zeitvertrag/Saison': 'Seasonal contract', 'Temporär': 'Temporary',
  Nebenerwerb: 'Part-time', Festanstellung: 'Permanent', Praktikum: 'Internship', Lehrstelle: 'Apprenticeship', Freelance: 'Freelance',
}

/** "/Date(1797811200000)/" -> Date */
export function cvManagerDate(v?: string | null): Date | undefined {
  const m = /\/Date\((-?\d+)/.exec(v ?? '')
  return m ? new Date(Number(m[1])) : undefined
}

/** "Zermatt Hospitality Group AG - Retail" -> "Zermatt Hospitality Group" (legal form and unit dropped). */
export function cvManagerBranch(name?: string | null): string | undefined {
  const n = (name ?? '').replace(/\s+-\s+.*$/, '').replace(/\s+(AG|GmbH|SA|Sàrl|S\.A\.)$/i, '').trim()
  return n || undefined
}

export function parseCvManager(list: CvManagerVacancy[], company: string, opts: { seasonalOnly?: boolean } = {}): RawPosting[] {
  return list.filter(v => !v.IsInitiative && v.JobadUrl && (!opts.seasonalOnly || CVMANAGER_SEASONAL.has(v.EmploymentType ?? ''))).map(v => {
    const langs = v.VacancyMultilanguage ?? []
    const t = langs.find(l => l.LanguageCode === 'en' && l.Title) ?? langs.find(l => l.Title) ?? {}
    const block = (title?: string | null, body?: string | null) => (body ? `${title ? `<h3>${title}</h3>` : ''}${body}` : '')
    const workload = v.WorkloadFrom ? (v.WorkloadFrom === v.WorkloadTo || !v.WorkloadTo ? v.WorkloadFrom : `${v.WorkloadFrom}-${v.WorkloadTo}`) : ''
    return {
      externalId: String(v.IdVacancy),
      title: (t.Title ?? '').trim(),
      url: `https://cvmanager.ch${v.JobadUrl}`,
      applyUrl: `https://cvmanager.ch/applicants/applyforvacancyview/${v.IdVacancy}`,
      descriptionHtml: [
        block(t.JobDescriptionTitle, t.JobDescription), block(t.OfferTitle, t.Offer),
        block(t.SearchedProfileTitle, t.SearchedProfile), block(t.AdditionalJobDescriptionTitle, t.AdditionalJobDescription),
      ].join('\n'),
      locationText: [v.BranchCity || v.Region, 'Switzerland'].filter(Boolean).join(', '),
      city: v.BranchCity || v.Region || undefined,
      country: 'CH',
      employmentType: [CVMANAGER_TYPE_EN[v.EmploymentType ?? ''] ?? v.EmploymentType, workload].filter(Boolean).join(', ') || undefined,
      companyName: cvManagerBranch(v.BranchName) ?? company,
      postedAt: cvManagerDate(v.DateFrom),
      endDate: cvManagerDate(v.EndDate),
      validThrough: cvManagerDate(v.DateTo),
    }
  }).filter(p => p.title)
}

export async function fetchCvManager(companyId: string, company: string, ctx: AdapterContext, opts: { seasonalOnly?: boolean } = {}) {
  const list = await ctx.http.json<CvManagerVacancy[]>('https://api.cvmanager.ch/CareerPageDTO/GetPublicVacanciesByCompany/', {
    method: 'POST', body: JSON.stringify({ companyId }),
  })
  return parseCvManager(Array.isArray(list) ? list : [], company, opts)
}

// ── Les Belleville "Espace saisonniers" board (emploi.lesbelleville.fr) ──
// The valley's tourist-office board for Les Menuires, Val Thorens and Saint-
// Martin-de-Belleville. The listing is one server-rendered table (each card a
// data-annonceid); a card's full ad comes from the POST show_annonce.php the
// page's own "Voir l'annonce" button makes. Each ad names its employer
// (emploi_lieu), station, season, contract, dates and housing.

export interface BellevilleAd {
  emploi_titre?: string | null
  emploi_lieu?: string | null
  emploi_station?: string | null
  emploi_saison?: string | null
  emploi_contrat?: string | null
  emploi_logement?: string | null
  emploi_date_publi?: string | null
  emploi_date_debut?: string | null
  emploi_date_fin?: string | null
  emploi_heures_hebdo?: string | null
  emploi_anglais?: string | null
  emploi_autre_langue?: string | null
  emploi_ski?: string | null
  emploi_comment?: string | null
  emploi_remuneration?: string | null
  emploi_valid?: string | null
  emploi_disabled?: string | null
  categ_nom?: string | null
  /** The employer's contact e-mail(s); their domain is the employer's own site when it isn't free-mail. */
  emploi_mail?: string | null
  emploi_contact?: string | null
}

export const BELLEVILLE_LIST = 'https://emploi.lesbelleville.fr/travailleurs-saisonniers/offres-d-emploi.html'

/** Ad ids on the listing page, in page order. */
export function bellevilleIds(html: string): string[] {
  return [...new Set([...html.matchAll(/data-annonceid="(\d+)"/g)].map(m => m[1]))]
}

const ymd = (v?: string | null) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) && !v.startsWith('0000') ? new Date(`${v}T00:00:00Z`) : undefined)
const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
/** "réceptionniste " / "EMPLOIS HOTEL DES BRUYERES" -> trimmed; all-caps titles are sentence-cased. */
export function bellevilleTitle(t: string): string {
  const s = t.replace(/\s+/g, ' ').trim()
  const letters = s.replace(/[^A-Za-zÀ-ÿ]/g, '')
  const caps = letters.length > 3 && letters === letters.toUpperCase()
  const out = caps ? s.toLowerCase().replace(/\b(h\.?\s?f|f\.?\s?h)\b/g, m => m.toUpperCase()) : s
  return out.charAt(0).toUpperCase() + out.slice(1)
}

/** One ad -> posting, or undefined when it is disabled, permanent or already over. */
export function parseBellevilleAd(id: string, ad: BellevilleAd, now = new Date()): RawPosting | undefined {
  if (!ad || ad.emploi_valid === '0' || ad.emploi_disabled === '1') return undefined
  const title = bellevilleTitle(ad.emploi_titre ?? '')
  if (!title) return undefined
  const contract = (ad.emploi_contrat ?? '').trim()
  // Year-round CDI jobs in the valley are not season work
  if (/^cdi$/i.test(contract)) return undefined
  const end = ymd(ad.emploi_date_fin)
  if (end && end.getTime() < now.getTime() - 86_400_000) return undefined
  const station = (ad.emploi_station ?? '').trim()
  const facts: Array<[string, string | undefined]> = [
    ['Season', ad.emploi_saison ?? undefined],
    ['Contract', contract || undefined],
    ['Dates', ad.emploi_date_debut && ad.emploi_date_fin ? `${ad.emploi_date_debut} to ${ad.emploi_date_fin}` : undefined],
    ['Hours per week', ad.emploi_heures_hebdo || undefined],
    ['Staff housing', ad.emploi_logement === '1' ? 'Yes' : ad.emploi_logement === '0' ? 'No' : undefined],
    ['English', ad.emploi_anglais || undefined],
    ['Other languages', ad.emploi_autre_langue || undefined],
    ['Skiing', ad.emploi_ski || undefined],
    ['Pay', ad.emploi_remuneration || undefined],
  ]
  const list = facts.filter(([, v]) => v && v.trim()).map(([k, v]) => `<li><strong>${k}:</strong> ${escapeHtml(v!.trim())}</li>`).join('')
  return {
    externalId: `belleville-${id}`,
    title,
    url: `${BELLEVILLE_LIST}?annonce=${id}`,
    applyUrl: BELLEVILLE_LIST,
    descriptionHtml: `${ad.emploi_comment ?? ''}\n<ul>${list}</ul>`,
    locationText: [station, 'France'].filter(Boolean).join(', '),
    city: station || undefined,
    country: 'FR',
    department: ad.categ_nom ?? undefined,
    employmentType: [ad.emploi_saison ? `Seasonal (${ad.emploi_saison})` : undefined, contract || undefined].filter(Boolean).join(', ') || undefined,
    companyName: (ad.emploi_lieu ?? '').replace(/\s+/g, ' ').trim() || undefined,
    companyWebsite: websiteFromEmails(`${ad.emploi_mail ?? ''} ${ad.emploi_contact ?? ''}`, ['lesbelleville.fr']),
    postedAt: ymd(ad.emploi_date_publi),
    postedChecked: true,
    startDate: ymd(ad.emploi_date_debut),
    endDate: end,
  }
}

export async function fetchBelleville(company: string, ctx: AdapterContext): Promise<RawPosting[]> {
  const html = await ctx.http.text(BELLEVILLE_LIST)
  const ids = bellevilleIds(html)
  const out: RawPosting[] = []
  for (const id of ids.slice(0, 250)) {
    try {
      const ad = await ctx.http.json<BellevilleAd>('https://emploi.lesbelleville.fr/show_annonce.php', {
        method: 'POST', body: `id=${id}`, headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      })
      const p = parseBellevilleAd(id, ad)
      if (p) out.push({ ...p, companyName: p.companyName ?? company })
    } catch (err) {
      ctx.log(`partial: belleville ad ${id}: ${err instanceof Error ? err.message : String(err)}`)
    }
  }
  return out
}

// ── Oracle Taleo Business Edition: the careers site's own RSS servlet ───────

/**
 * Taleo Business Edition (tbe.taleo.net) careers sites publish every open
 * requisition as RSS 2.0 with the full HTML advert and structured location
 * fields (taleo:locationCity / locationState / locationCountry), e.g.
 * Hamilton Island: https://phh.tbe.taleo.net/phh04/ats/servlet/Rss?org=HAMILTONISLAND&cws=42
 * One request per company. Job links are the site's public requisition pages.
 */
export function taleoTbeRssUrl(host: string, path: string, org: string, cws: number | string): string {
  return `https://${host}/${path}/ats/servlet/Rss?org=${encodeURIComponent(org)}&cws=${cws}&WebPage=SRCHR_V2&WebVersion=0&_rss_version=2`
}

export function parseTaleoTbeRss(xml: string, company: string): RawPosting[] {
  return xmlItems(xml).map(item => {
    const link = xmlText(item, 'link') ?? ''
    const id = xmlText(item, 'taleo:reqId') ?? link.match(/rid=(\d+)/)?.[1] ?? link
    const city = xmlText(item, 'taleo:locationCity')
    const state = xmlText(item, 'taleo:locationState')
    const country = xmlText(item, 'taleo:locationCountry')
    const pub = xmlText(item, 'pubDate')
    const posted = pub ? new Date(pub) : undefined
    return {
      externalId: id,
      title: xmlText(item, 'title') ?? '',
      url: link,
      descriptionHtml: xmlText(item, 'taleo:html-description') ?? xmlText(item, 'description'),
      locationText: [city, state, country].filter(Boolean).join(', ') || xmlText(item, 'taleo:location'),
      city,
      region: state,
      country,
      department: xmlText(item, 'taleo:department'),
      companyName: company,
      postedAt: posted && !Number.isNaN(posted.getTime()) ? posted : undefined,
    }
  }).filter(p => p.title && p.url)
}

export async function fetchTaleoTbe(host: string, path: string, org: string, cws: number | string, company: string, ctx: AdapterContext) {
  return parseTaleoTbeRss(await ctx.http.text(taleoTbeRssUrl(host, path, org, cws)), company)
}

// ── Dayforce Jobs (jobs.dayforcehcm.com): Ceridian's public job boards ─────
// Many Canadian resorts and hotel groups (Banff Sunshine, Revelstoke,
// Marmot Basin, Banff Lodging Co, Valcartier). robots.txt sets no rules. The
// board's own search API needs the site's CSRF token and its cookie (GET
// /api/auth/csrf, as the board page does); job pages are server-rendered
// with the full posting in __NEXT_DATA__.

export const DAYFORCE_HOST = 'https://jobs.dayforcehcm.com'

export interface DayforcePosting {
  jobPostingId: number
  jobTitle?: string
  jobDescription?: string
  postingStartTimestampUTC?: string | null
  postingExpiryTimestampUTC?: string | null
  postingLocations?: Array<{ formattedAddress?: string; cityName?: string; stateCode?: string; isoCountryCode?: string }>
}

export function dayforceJobUrl(ns: string, board: string, culture: string, id: number | string): string {
  return `${DAYFORCE_HOST}/${culture}/${ns}/${board}/jobs/${id}`
}

/** "Wed 2026-12-30 7:00 AM GMT (UTC+00:00)" -> 2026-12-30 (the board's own date). */
export function parseDayforceDate(v: string | null | undefined): Date | undefined {
  const m = v?.match(/(\d{4})-(\d{2})-(\d{2})/)
  if (!m) return undefined
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])))
  return Number.isNaN(d.getTime()) ? undefined : d
}

/** Listing text (plain, newline-separated) as simple HTML paragraphs. */
function textToHtml(t: string): string {
  return t.split(/\n+/).map(l => l.replace(/&nbsp;/g, ' ').trim()).filter(Boolean).map(l => `<p>${escapeHtml(l)}</p>`).join('')
}

export function mapDayforce(ns: string, board: string, culture: string, company: string, p: DayforcePosting): RawPosting {
  const loc = p.postingLocations?.[0]
  return {
    externalId: String(p.jobPostingId),
    title: (p.jobTitle ?? '').replace(/\s+/g, ' ').trim(),
    url: dayforceJobUrl(ns, board, culture, p.jobPostingId),
    descriptionHtml: p.jobDescription ? textToHtml(p.jobDescription) : undefined,
    locationText: loc?.formattedAddress || [loc?.cityName, loc?.stateCode, loc?.isoCountryCode].filter(Boolean).join(', ') || undefined,
    city: loc?.cityName || undefined,
    region: loc?.stateCode || undefined,
    country: loc?.isoCountryCode || undefined,
    companyName: company,
    postedAt: parseDayforceDate(p.postingStartTimestampUTC),
    postedChecked: true,
    validThrough: parseDayforceDate(p.postingExpiryTimestampUTC),
  }
}

/** The posting's own HTML (header + description + footer) from a job page's __NEXT_DATA__. */
export function dayforceDetailHtml(page: string): string | undefined {
  const m = page.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/)
  if (!m) return undefined
  try {
    const d = JSON.parse(m[1]) as { props?: { pageProps?: { jobData?: { jobPostingContent?: Record<string, string | null> } } } }
    const c = d.props?.pageProps?.jobData?.jobPostingContent
    if (!c) return undefined
    const html = [c.jobDescriptionHeader, c.jobDescription, c.jobDescriptionFooter].filter(Boolean).join('\n')
    return html.trim() ? html : undefined
  } catch { return undefined }
}

export async function fetchDayforce(ns: string, boards: string[], culture: string, company: string, ctx: AdapterContext) {
  const out: RawPosting[] = []
  const seen = new Set<string>()
  const csrf = await ctx.http.jsonWithCookies<{ csrfToken?: string }>(`${DAYFORCE_HOST}/api/auth/csrf`)
  const token = csrf.data.csrfToken ?? ''
  let budget = ctx.detailBudget
  for (const board of boards) {
    let start = 0
    let max = Infinity
    const list: RawPosting[] = []
    while (start < max && start < 500) {
      const res = await ctx.http.json<{ jobPostings?: DayforcePosting[]; maxCount?: number }>(`${DAYFORCE_HOST}/api/geo/${ns}/jobposting/search`, {
        method: 'POST',
        body: JSON.stringify({ clientNamespace: ns, jobBoardCode: board, cultureCode: culture, distanceUnit: 0, paginationStart: start }),
        headers: { 'X-CSRF-TOKEN': token, ...(csrf.cookies ? { Cookie: csrf.cookies } : {}) },
      })
      const rows = res.jobPostings ?? []
      max = res.maxCount ?? 0
      if (!rows.length) break
      start += rows.length
      // One posting can sit on several boards of a namespace (Sunshine's summer and main boards).
      for (const p of rows) if (!seen.has(String(p.jobPostingId))) { seen.add(String(p.jobPostingId)); list.push(mapDayforce(ns, board, culture, company, p)) }
    }
    ctx.listedScope?.(`${DAYFORCE_HOST}/${culture}/${ns}/${board}/`)
    for (const raw of list) {
      // A job we hold in full (read from its page before) stands as stored: the
      // listing's plain text would otherwise replace the page's HTML every run.
      if (ctx.isKnown(raw.url)) { out.push({ ...raw, unchanged: true }); continue }
      if (budget > 0 && (ctx.relevant?.(raw) ?? true)) {
        budget--
        try {
          const html = dayforceDetailHtml(await ctx.http.text(raw.url))
          if (html) raw.descriptionHtml = html
        } catch { /* the listing's text is enough */ }
      }
      out.push(raw)
    }
  }
  return out
}

// ── ClearCompany career sites (apply.clearcompany.com/{slug}) ─────────────
// The career-site widget reads one public JSON list with full descriptions:
// careers-api.clearcompany.com/v1/{siteId} (robots.txt only disallows /internal/).

export interface ClearCompanyList {
  results?: Array<{ id: string; positionTitle?: string; description?: string; location?: string; departmentName?: string }>
}

export function parseClearCompany(res: ClearCompanyList, slug: string, company: string): RawPosting[] {
  return (res.results ?? []).map(r => ({
    externalId: r.id,
    title: (r.positionTitle ?? '').replace(/\s+/g, ' ').trim(),
    url: `https://apply.clearcompany.com/${slug}?jobId=${r.id}`,
    descriptionHtml: r.description,
    locationText: r.location?.replace(/\s+/g, ' ').trim() || undefined,
    department: r.departmentName,
    companyName: company,
  })).filter(p => p.externalId && p.title)
}

export async function fetchClearCompany(siteId: string, slug: string, company: string, ctx: AdapterContext) {
  return parseClearCompany(await ctx.http.json<ClearCompanyList>(`https://careers-api.clearcompany.com/v1/${siteId}`), slug, company)
}
