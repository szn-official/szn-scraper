// Season-based "When" for the job board (?when=winter-2026), hemisphere-aware.
//
// Pure functions, shared by the server (SQL conditions) and the web app (the
// search sheet's options and labels) so both always agree.
//
// Keys:
//   winter-YYYY  Northern winter YYYY/YY+1: roles starting Aug YYYY – Apr YYYY+1
//   summer-YYYY  Northern summer YYYY:      roles starting May – Sep YYYY
//   south-YYYY   Southern winter YYYY:      roles starting Apr – Oct YYYY
//                (Australia, New Zealand, South America, southern Africa)
//   south-summer-YYYY  Southern summer YYYY/YY+1: roles starting Aug YYYY – Apr YYYY+1
//                (islands, holiday parks, harvests and vintage down south; 30 Dec 2026)
//
// Northern seasons only cover jobs outside the southern hemisphere (jobs with
// no country count as northern: the board is overwhelmingly northern). The
// southern winter only covers southern-hemisphere jobs.
//
// Most scraped roles have no start date (~90%). They are "start now / this
// season" roles, so they belong to the hemisphere's CURRENT season only:
//   northern: summer while it's May–Jul, otherwise the winter in progress or
//             coming up (Aug–Apr);
//   southern: the next southern winter (this year until October), and for
//             southern summer jobs the summer in progress or coming up.
// "Next winter" and other future seasons only show dated roles.

export type SeasonKind = 'winter' | 'summer' | 'south' | 'south-summer'
export type Hemisphere = 'north' | 'south'

export type SeasonWindow = {
  key: string
  kind: SeasonKind
  /** First year of the season (2026 for winter 2026/27). */
  year: number
  hemisphere: Hemisphere
  /** Inclusive start, "YYYY-MM-DD". */
  from: string
  /** Exclusive end, "YYYY-MM-DD". */
  to: string
  /** Jobs without a start date count for this season. */
  includeUndated: boolean
}

/** Countries whose ski season is June–October. */
export const SOUTHERN_COUNTRIES = [
  'Australia',
  'New Zealand',
  'Chile',
  'Argentina',
  'South Africa',
  'Lesotho',
] as const

const SOUTHERN = new Set<string>(SOUTHERN_COUNTRIES.map((c) => c.toLowerCase()))

export function isSouthernCountry(country: string | null | undefined): boolean {
  return !!country && SOUTHERN.has(country.trim().toLowerCase())
}

const KEY_RE = /^(winter|summer|south-summer|south)-(20\d\d)$/

/** Jobs that run all year (job_post.season = year_round: yacht crew, ship rotations). */
export const YEAR_ROUND_KEY = 'year-round'

export function isSeasonKey(s: unknown): s is string {
  return typeof s === 'string' && (KEY_RE.test(s) || s === YEAR_ROUND_KEY)
}

/**
 * The board key a job's season kind means right now: winter_north -> the
 * winter in progress or next up, summer_north -> the next northern summer,
 * winter_south -> the next southern winter, summer_south -> the southern
 * summer in progress or next up, year_round -> 'year-round'.
 * Undated jobs belong to these (seasonKeySql in publicQueries.ts).
 */
export function currentKeyOfKind(kind: string | null | undefined, now: Date = new Date()): string | null {
  switch (kind) {
    case 'winter_north': return `winter-${currentWinterYear(now)}`
    case 'summer_north': return `summer-${currentSummerYear(now)}`
    case 'winter_south': return `south-${currentSouthYear(now)}`
    case 'summer_south': return `south-summer-${currentSouthSummerYear(now)}`
    case 'year_round': return YEAR_ROUND_KEY
    default: return null
  }
}

/**
 * ?season= in any accepted form: a board key (summer-2027, year-round) or a
 * season kind (summer_north / summer-north, meaning the current one).
 */
export function parseSeasonParam(v: string | null | undefined, now: Date = new Date()): string | null {
  const t = (v ?? '').trim().toLowerCase()
  if (!t) return null
  if (isSeasonKey(t)) return t
  if (t === 'year_round') return YEAR_ROUND_KEY
  return currentKeyOfKind((t as string).replace(/-/g, '_'), now)
}

export function parseSeasonKey(key: string | null | undefined): { kind: SeasonKind; year: number } | null {
  const m = KEY_RE.exec(key ?? '')
  if (!m) return null
  return { kind: m[1] as SeasonKind, year: Number(m[2]) }
}

const pad = (n: number) => String(n).padStart(2, '0')
const ymd = (y: number, m: number) => `${y}-${pad(m)}-01`

/** 1-based month and year of `now` in UTC (the board is global; a day either way doesn't matter). */
function ym(now: Date): { y: number; m: number } {
  return { y: now.getUTCFullYear(), m: now.getUTCMonth() + 1 }
}

/** First year of the northern winter that's in progress or next up. */
export function currentWinterYear(now: Date): number {
  const { y, m } = ym(now)
  // Jan–Apr: the winter that started last year. May–Dec: the one starting this year.
  return m <= 4 ? y - 1 : y
}

/** Year of the next northern summer (this one until it ends in September). */
export function currentSummerYear(now: Date): number {
  const { y, m } = ym(now)
  return m <= 9 ? y : y + 1
}

/** Year of the next southern winter (this one until it ends in October). */
export function currentSouthYear(now: Date): number {
  const { y, m } = ym(now)
  return m <= 10 ? y : y + 1
}

/** First year of the southern summer in progress or next up (Oct YYYY – Apr YYYY+1). */
export function currentSouthSummerYear(now: Date): number {
  const { y, m } = ym(now)
  return m <= 4 ? y - 1 : y
}

/** Which northern season undated jobs belong to right now. */
function northernUndatedKey(now: Date): string {
  const { m } = ym(now)
  return m >= 5 && m <= 7 ? `summer-${currentSummerYear(now)}` : `winter-${currentWinterYear(now)}`
}

/** The date window and rules for a season key, or null for a bad key. */
export function seasonWindow(key: string | null | undefined, now: Date = new Date()): SeasonWindow | null {
  if (key === YEAR_ROUND_KEY) return null
  const p = parseSeasonKey(key)
  if (!p) return null
  const { kind, year } = p
  const k = `${kind}-${year}`
  if (kind === 'winter') {
    return { key: k, kind, year, hemisphere: 'north', from: ymd(year, 8), to: ymd(year + 1, 5), includeUndated: k === northernUndatedKey(now) }
  }
  if (kind === 'summer') {
    return { key: k, kind, year, hemisphere: 'north', from: ymd(year, 5), to: ymd(year, 10), includeUndated: k === northernUndatedKey(now) }
  }
  if (kind === 'south-summer') {
    return { key: k, kind, year, hemisphere: 'south', from: ymd(year, 8), to: ymd(year + 1, 5), includeUndated: year === currentSouthSummerYear(now) }
  }
  return { key: k, kind, year, hemisphere: 'south', from: ymd(year, 4), to: ymd(year, 11), includeUndated: year === currentSouthYear(now) }
}

/** Old ?start=YYYY-MM links ("starting by that month") -> the season that month falls in. */
export function seasonFromMonth(month: string | null | undefined): string | null {
  const m = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(month ?? '')
  if (!m) return null
  const y = Number(m[1])
  const mo = Number(m[2])
  if (mo >= 8) return `winter-${y}`
  if (mo <= 4) return `winter-${y - 1}`
  return `summer-${y}`
}

/** The board key of one job (mirrors seasonKeySql in routers/jobPost/publicQueries.ts). */
export function jobSeasonKey(
  job: { season?: string | null; startDate?: string | Date | null; country?: string | null },
  now: Date = new Date()
): string {
  const kind = job.season || (isSouthernCountry(job.country) ? 'winter_south' : 'winter_north')
  if (kind === 'year_round') return YEAR_ROUND_KEY
  const d = job.startDate ? new Date(job.startDate) : null
  const valid = d && !Number.isNaN(d.getTime())
  if (kind === 'summer_north') return `summer-${valid ? d!.getUTCFullYear() : currentSummerYear(now)}`
  if (kind === 'winter_south') return `south-${valid ? d!.getUTCFullYear() : currentSouthYear(now)}`
  if (kind === 'summer_south') return `south-summer-${valid ? d!.getUTCFullYear() - (d!.getUTCMonth() < 6 ? 1 : 0) : currentSouthSummerYear(now)}`
  return `winter-${valid ? d!.getUTCFullYear() - (d!.getUTCMonth() < 6 ? 1 : 0) : currentWinterYear(now)}`
}

/** Does a job fall in the season? (Mirrors the SQL.) */
export function jobInSeason(
  job: { season?: string | null; startDate?: string | Date | null; country?: string | null },
  key: string,
  now: Date = new Date()
): boolean {
  if (!isSeasonKey(key)) return true
  return jobSeasonKey(job, now) === key
}

export type SeasonOption = {
  key: string
  /** "This winter (2026/27)" */
  label: string
  /** Short form for the pill: "Winter 26/27". */
  short: string
  /** "Dec–Apr · Alps, Rockies, Japan" */
  hint: string
  hemisphere: Hemisphere
}

const yy = (y: number) => pad(y % 100)

export function seasonLabel(key: string | null | undefined, now: Date = new Date()): { label: string; short: string; hint: string } | null {
  if (key === YEAR_ROUND_KEY) return { label: 'Year-round', short: 'Year-round', hint: 'Yachts, ships and roles that run all year' }
  const p = parseSeasonKey(key)
  if (!p) return null
  const { kind, year } = p
  if (kind === 'winter') {
    const cur = currentWinterYear(now)
    const span = `${year}/${yy(year + 1)}`
    const label = year === cur ? `This winter (${span})` : year === cur + 1 ? `Next winter (${span})` : `Winter ${span}`
    return { label, short: `Winter ${yy(year)}/${yy(year + 1)}`, hint: 'Dec–Apr · Alps, Rockies, Japan' }
  }
  if (kind === 'summer') {
    return { label: `Summer ${year}`, short: `Summer ${year}`, hint: 'Apr–Oct · Mountains, sea and road' }
  }
  if (kind === 'south-summer') {
    const span = `${year}/${yy(year + 1)}`
    return { label: `Southern summer ${span}`, short: `Southern summer ${yy(year)}/${yy(year + 1)}`, hint: 'Oct–Apr · Australian islands, holiday parks, farms and vineyards' }
  }
  return { label: `Southern winter ${year}`, short: `Southern winter ${year}`, hint: 'Jun–Oct · Australia, New Zealand, South America' }
}

/**
 * The /jobs Season filter's chips: the seasons being hired for (this
 * winter, the next summer, the next southern winter, the southern summer),
 * next winter, and year-round. Labels are short ("This winter", "Summer 2027").
 */
export function seasonFilterOptions(now: Date = new Date()): SeasonOption[] {
  const w = currentWinterYear(now)
  const keys = [`winter-${w}`, `summer-${currentSummerYear(now)}`, `south-${currentSouthYear(now)}`, `south-summer-${currentSouthSummerYear(now)}`, `winter-${w + 1}`, YEAR_ROUND_KEY]
  return keys.map((key) => {
    const l = seasonLabel(key, now)!
    const short = key === `winter-${w}` ? 'This winter' : key === `winter-${w + 1}` ? `Winter ${yy(w + 1)}/${yy(w + 2)}` : l.short
    return { key, label: l.label, short, hint: l.hint, hemisphere: (key.startsWith('south') ? 'south' : 'north') as Hemisphere }
  })
}

/**
 * The When options for today: this winter, next winter, the next southern
 * winter, the next summer and the southern summer. With a southern-hemisphere place picked, the
 * southern winter comes first.
 */
export function seasonOptions(now: Date = new Date(), prefer: Hemisphere = 'north'): SeasonOption[] {
  const w = currentWinterYear(now)
  const keys = [`winter-${w}`, `winter-${w + 1}`, `south-${currentSouthYear(now)}`, `summer-${currentSummerYear(now)}`, `south-summer-${currentSouthSummerYear(now)}`]
  const opts = keys.map((key) => {
    const l = seasonLabel(key, now)!
    return { key, ...l, hemisphere: (key.startsWith('south') ? 'south' : 'north') as Hemisphere }
  })
  if (prefer === 'south') opts.sort((a, b) => (a.hemisphere === 'south' ? -1 : 0) - (b.hemisphere === 'south' ? -1 : 0))
  return opts
}
