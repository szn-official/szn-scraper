import type { RawPosting, ScrapedJob, ScraperPlugin } from './types.js'
import { canonicalUrl, clip, htmlToText } from './lib/text.js'
import { categorise, categoryLabel, classifyWorldSeason, detectSeason, isSeasonJob } from './lib/classify.js'
import { findCountry, findResort } from './lib/geo.js'
import { townOf } from './lib/town.js'
import { isJunkPhotoUrl } from '../lib/job-photos.js'
import { sanePostedAt } from './lib/posted.js'
import { FILLED_POSTING, SECTION_TITLE } from './adapters/pages.js'
import { closedPosting } from './lib/closed.js'
import { cleanJobTitle, dedupeLocationText, isPartTime, isYearRound, stripLeadingNav } from './lib/clean.js'

export type NormalizeResult =
  | { ok: true; job: ScrapedJob; reason: string }
  /** closed: the employer still shows it but it isn't open (full, closed, ended); a held copy is archived. */
  | { ok: false; reason: string; closed?: boolean; evidence?: string }

// Free-tier headroom: scraped text is third-party data we only summarise;
// the full posting stays one click away on the employer's site.
export const MAX_DESCRIPTION = 8_000

const OPEN_APPLICATION_RE = /^[[(]?\s*((open|general|spontaneous|speculative|unsolicited) application\b|agency only application\b|(general |seasonal )?expressions? of interest\s*[-–:]?\s*((summer|winter|spring|fall|autumn)\s*)?(20\d\d(\s*\/\s*(20)?\d\d)?)?\s*$|(spontanans[öo]kan|initiativbewerbung|spontanbewerbung|candidature spontan[ée]e|candidatura spontanea|avoin hakemus|[åa]pen s[øo]knad)\b)/i
/**
 * Unpaid volunteer and work-exchange posts are not jobs (George, 30 Dec 2026:
 * paid roles only). Marmot Basin's "Volunteer Opportunity – Snow Host".
 */
/** Paid staff who run a volunteer programme ("Volunteer Coordinator"). */
const VOLUNTEER_STAFF_RE = /\b(coordinator|manager|supervisor|lead|administrator|director)\b/i
const VOLUNTEER_RE = /\b(volunteers?|volunteering|b[ée]n[ée]vole|b[ée]n[ée]volat|ehrenamt\w*|freiwillige\w*|work ?exchange|workaway|worldpackers|unpaid)\b/i
/** Multi-year apprenticeships (Lehre, Lehrstelle, apprendistato) are local training, not season work (29 Dec 2026). */
const APPRENTICESHIP_RE = /^(lehre|lehrling|lehrstelle|lehrberuf|ausbildung zum|ausbildung zur|apprenticeship|apprendistato|apprentissage)\b|\b(lehrling|lehrstelle|apprentice|apprenticeship)\b/i

/**
 * Whether a stored description is complete enough to skip the per-job detail
 * request. A listing-only stub (<= 300 chars) is fetched again to fill it in,
 * and so is one longer than the cap (stored before the cap existed), so it is
 * re-normalised and trimmed: without the detail the run only has a stub, which
 * never overwrites a full description.
 */
export function hasFullDescription(storedLength: number | null | undefined): boolean {
  const len = storedLength ?? 0
  return len > 300 && len <= MAX_DESCRIPTION
}

/**
 * Turn an adapter's raw posting into a job_post-shaped record, or reject it
 * (not a ski-season role, or missing essentials).
 */
/**
 * A group feed read for one brand or one kind of role (sources.ts
 * departmentPattern / excludeDepartment / titlePattern): why a posting falls
 * outside it, or undefined when it belongs to the source.
 */
export function outsideSourceScope(plugin: Partial<Pick<ScraperPlugin, 'departmentPattern' | 'excludeDepartment' | 'titlePattern' | 'excludeTitle' | 'locationPattern'>>, raw: Pick<RawPosting, 'title' | 'department'> & Partial<Pick<RawPosting, 'locationText' | 'city'>>, listing = false): string | undefined {
  const dept = raw.department ?? ''
  const where = [raw.locationText, raw.city].filter(Boolean).join(', ')
  if (plugin.locationPattern && where && !plugin.locationPattern.test(where)) return 'outside source locations'
  // On a listing (before the job page is read) a missing title or department is not yet known.
  if (listing && !raw.title?.trim() && !dept) return undefined
  if (plugin.departmentPattern && !(listing && !dept) && !plugin.departmentPattern.test(dept)) return 'other department'
  if (plugin.excludeDepartment && dept && plugin.excludeDepartment.test(dept)) return 'excluded department'
  if (plugin.excludeTitle && raw.title && plugin.excludeTitle.test(raw.title)) return 'excluded title'
  if (plugin.titlePattern && !(listing && !raw.title?.trim()) && !plugin.titlePattern.test(raw.title ?? '')) return 'outside source roles'
  return undefined
}

export function normalizePosting(plugin: Pick<ScraperPlugin, 'id' | 'scope' | 'sourceSite' | 'defaultCompany' | 'companyWebsite' | 'displayName' | 'excludeLocation'> & Partial<Pick<ScraperPlugin, 'defaultResort' | 'defaultCountry' | 'preferTitleResort' | 'world' | 'season' | 'seasonMonths' | 'requireRole' | 'companyProfileId' | 'departmentPattern' | 'excludeDepartment' | 'titlePattern' | 'excludeTitle' | 'locationPattern'>>, raw: RawPosting, now = new Date()): NormalizeResult {
  // `title` (the source's own, whitespace-normalised) drives the gate, season
  // and contract type; the stored display title is cleaned of that metadata.
  const title = raw.title?.replace(/\s+/g, ' ').trim()
  if (!title || !raw.url) return { ok: false, reason: 'missing title or url' }
  let url: string
  try {
    url = canonicalUrl(new URL(raw.url).toString())
  } catch {
    return { ok: false, reason: 'invalid url' }
  }
  if (url.length > 500) return { ok: false, reason: 'url too long' }

  // "Open application" placeholders are a way to apply, not a job
  if (OPEN_APPLICATION_RE.test(title)) return { ok: false, reason: 'open application' }
  if (APPRENTICESHIP_RE.test(title)) return { ok: false, reason: 'apprenticeship' }
  if (VOLUNTEER_RE.test(title) && !VOLUNTEER_STAFF_RE.test(title)) return { ok: false, reason: 'unpaid volunteer', closed: true }

  if (plugin.excludeLocation && raw.locationText && plugin.excludeLocation.test(raw.locationText)) {
    return { ok: false, reason: 'excluded location' }
  }
  const outside = outsideSourceScope(plugin, raw)
  if (outside) return { ok: false, reason: outside }
  const description = stripLeadingNav(htmlToText(raw.descriptionHtml), title)
  const gate = isSeasonJob({
    title,
    locationText: raw.locationText,
    department: raw.department,
    employmentType: raw.employmentType,
    description,
    scope: plugin.scope,
    world: plugin.world,
  })
  if (!gate.relevant) return { ok: false, reason: gate.reason }
  // Generic careers-page readers: a heading or link must name a role ("Chalet
  // Host", "Chef de partie"), not "Our benefits" or "Life in resort".
  if (plugin.requireRole && (categorise(title, raw.department) === 'other' || SECTION_TITLE.test(title))) return { ok: false, reason: 'no role in title' }
  if (plugin.requireRole && FILLED_POSTING.test(title)) return { ok: false, reason: 'filled', closed: true }
  // Full, closed, waitlist-only or a season that is over, on any source
  // (George 29 Dec 2026: never list jobs that are full or not actively hiring).
  const closed = closedPosting(title, description, now, { openUntil: saneDeadline(raw.validThrough, now) })
  if (closed.reason) return { ok: false, reason: `closed: ${closed.reason}`, closed: true, evidence: closed.evidence }

  const fromTitle = findResort(title)
  const resort = (plugin.preferTitleResort ? fromTitle : undefined)
    ?? findResort(raw.locationText) ?? findResort(raw.city) ?? fromTitle
    ?? (plugin.defaultResort ? findResort(plugin.defaultResort) : undefined)
  const country =
    resort?.country ??
    findCountry(raw.country, true) ??
    findCountry(raw.locationText, true) ??
    plugin.defaultCountry ??
    undefined

  const season = detectSeason(`${title}\n${raw.employmentType ?? ''}\n${description.slice(0, 4000)}`, now)
  const displayTitle = cleanJobTitle(title)

  // Seasonal unless the source says otherwise. A title that says year-round
  // or permanent wins over a winter mention in the description.
  const et = (raw.employmentType ?? '').toLowerCase()
  // Japanese postings say it in kanji: 正社員 (permanent staff), 通年 (all year).
  // Ski Japan's office roles (経理・総務) were typed seasonal by default (27 Dec 2026).
  const jaYearRound = season.season !== 'winter' && /正社員|通年雇用|通年勤務|無期雇用/.test(`${title}\n${raw.employmentType ?? ''}\n${description.slice(0, 4000)}`)
  const type =
    isYearRound(title) || isYearRound(et) || jaYearRound ? (isPartTime(title) || /part|パート|アルバイト/.test(et) ? 'part-time' : 'full-time')
      : /season|saison|temporary|fixed term|cdd|contract/.test(et) || season.season === 'winter' ? 'seasonal'
        : /part/.test(et) ? 'part-time'
          : /full/.test(et) ? 'full-time'
            : 'seasonal'

  const header = [
    raw.locationText ? `Location: ${dedupeLocationText(raw.locationText)}` : '',
    raw.salaryText ? `Pay: ${raw.salaryText}` : '',
    raw.employmentType ? `Contract: ${raw.employmentType}` : '',
  ].filter(Boolean).join('\n')
  const body = description || `${displayTitle} at ${raw.companyName ?? plugin.defaultCompany}. See the full job description and apply on the employer's site.`
  const fullText = header ? `${header}\n\n${body}` : body
  const more = `\n\nFull description on the employer's site: ${url}`
  const fullDescription = fullText.length <= MAX_DESCRIPTION
    ? fullText
    : `${clip(fullText, MAX_DESCRIPTION - more.length).replace(/\s+\S*…$/, '…')}${more}`

  const startDate = validDate(raw.startDate) ?? season.startDate
  const endDate = validDate(raw.endDate) ?? season.endDate
  const ws = classifyWorldSeason({
    title, description, employmentType: raw.employmentType, country,
    startDate: startDate && endDate && endDate < startDate ? undefined : startDate,
    endDate: startDate && endDate && endDate < startDate ? undefined : endDate,
    world: plugin.world, season: plugin.season, months: plugin.seasonMonths, now,
  })
  // The world can place a title nothing else does (a captain at sea, a
  // packhouse role on land): categorised once the world is known.
  const category = categorise(title, raw.department, ws.world)
  // A role whose stated end date has passed (an autumn pre-season job still
  // on the employer's site) is over: not stored, and archived if we hold it
  // (27 Dec 2026: 3 active jobs had ended in Oct/Nov).
  if (validDate(raw.endDate) && endDate && endDate.getTime() < now.getTime() - 86_400_000) return { ok: false, reason: 'ended', closed: true }

  return {
    ok: true,
    reason: gate.reason,
    job: {
      sourceId: plugin.id,
      sourceSite: plugin.sourceSite,
      externalId: raw.externalId || url,
      externalUrl: url,
      applyUrl: raw.applyUrl ? canonicalUrl(raw.applyUrl) : url,
      title: clip(displayTitle, 255),
      rawTitle: clip(title, 500),
      description: fullDescription,
      companyName: clip((raw.companyName || plugin.defaultCompany).trim(), 255),
      // The ad's own employer site (board ads) wins over the source's default company's.
      companyWebsite: raw.companyWebsite ?? plugin.companyWebsite,
      ...(plugin.companyProfileId ? { companyId: plugin.companyProfileId } : {}),
      type,
      locationText: raw.locationText,
      resort: resort?.name,
      // No known resort: the town the posting names (lib/town), the board's place for it.
      town: resort ? undefined : townOf(raw, country),
      // The town the page's own Location field names (pages adapter); wins over the inferred town.
      place: !resort && raw.place ? clip(raw.place, 80) : undefined,
      country,
      category,
      categoryLabel: categoryLabel(category),
      seasonLabel: season.label,
      world: ws.world,
      season: ws.season,
      seasonStart: ws.start,
      seasonEnd: ws.end,
      startDate: startDate && endDate && endDate < startDate ? undefined : startDate,
      endDate: startDate && endDate && endDate < startDate ? undefined : endDate,
      applicationDeadline: saneDeadline(raw.validThrough, now),
      // Never a logo, a career-site screenshot or a stand-in (lib/job-photos).
      imageUrl: raw.imageUrl && /^https:\/\//.test(raw.imageUrl) && !isJunkPhotoUrl(raw.imageUrl) ? raw.imageUrl : undefined,
      sourcePostedAt: sanePostedAt(raw.postedAt, now),
      postedChecked: raw.postedChecked,
      pageCache: raw.pageCache,
    },
  }
}

/**
 * The employer's own closing date, kept only when it is a real future date
 * within ~13 months (JSON-LD validThrough is sometimes years ahead or already
 * past on a posting the employer still lists).
 */
export function saneDeadline(d: Date | undefined, now = new Date()): Date | undefined {
  const v = validDate(d)
  if (!v) return undefined
  const t = v.getTime()
  return t > now.getTime() && t < now.getTime() + 400 * 86_400_000 ? v : undefined
}

function validDate(d?: Date): Date | undefined {
  return d && !Number.isNaN(d.getTime()) && d.getUTCFullYear() > 2000 ? d : undefined
}
