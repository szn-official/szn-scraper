// Regions the way people think about a season: shared by the server (the
// seeker's "Where" preference, the board's ?region= list filter in
// routers/jobPost/publicQueries.ts), the facet maths (lib/facets.ts) and the
// web app's Filters (packages/web/src/lib/jobs/regions.ts re-exports these),
// so a region's count and its results always agree.
//
// Two lists:
//   BOARD_REGIONS  the /jobs "Where" filter: every part of the world SZN now
//                  has season work in (Dec 2026: snow, sea, land, road), plus
//                  "At sea" (crew roles with no fixed country).
//   REGIONS        the seeker's coarse "Where are you thinking?" picks (setup,
//                  waitlist, preferences), unchanged since the snow-only board.
// 'southern' (Southern hemisphere) stays a valid id: old links and saved
// seeker picks carry it; on the board it means every southern-hemisphere country.
import { SOUTHERN_COUNTRIES, isSouthernCountry } from './seasons.js'

export type RegionId =
  | 'europe'
  | 'north-america'
  | 'asia'
  | 'southern'
  | 'oceania'
  | 'south-america'
  | 'africa'
  | 'caribbean'
  | 'at-sea'

/** The seeker's coarse regions (setup sheet, waitlist, preferences). */
export const REGIONS: { id: RegionId; label: string }[] = [
  { id: 'north-america', label: 'North America' },
  { id: 'europe', label: 'Europe' },
  { id: 'asia', label: 'Japan & Asia' },
  { id: 'southern', label: 'Southern hemisphere' },
]

/** The board's Where regions, in chip order (a chip shows only with jobs). */
export const BOARD_REGIONS: { id: RegionId; label: string }[] = [
  { id: 'north-america', label: 'North America' },
  { id: 'europe', label: 'Europe' },
  { id: 'at-sea', label: 'At sea' },
  { id: 'asia', label: 'Japan & Asia' },
  { id: 'oceania', label: 'Australia & NZ' },
  { id: 'south-america', label: 'South America' },
  { id: 'caribbean', label: 'Caribbean' },
  { id: 'africa', label: 'Africa' },
]

/** Every region id a URL or a saved pick may carry, in board order ('southern' last). */
export const REGION_IDS: RegionId[] = [...BOARD_REGIONS.map((r) => r.id), 'southern']

const NORTH_AMERICA = ['united states', 'canada', 'usa', 'mexico']
const ASIA = [
  'japan', 'south korea', 'korea', 'china', 'india', 'kazakhstan', 'georgia', 'turkey', 'iran', 'lebanon',
  'maldives', 'thailand', 'indonesia', 'malaysia', 'philippines', 'vietnam', 'sri lanka', 'cambodia', 'nepal',
  'united arab emirates', 'uae', 'oman', 'jordan', 'israel', 'qatar',
]
const OCEANIA = ['australia', 'new zealand', 'fiji', 'french polynesia', 'cook islands', 'samoa', 'vanuatu', 'tonga']
const SOUTH_AMERICA = ['chile', 'argentina', 'peru', 'brazil', 'colombia', 'ecuador', 'bolivia', 'uruguay', 'paraguay']
const CARIBBEAN = [
  'bahamas', 'british virgin islands', 'us virgin islands', 'antigua and barbuda', 'antigua', 'st lucia', 'saint lucia',
  'barbados', 'jamaica', 'turks and caicos', 'turks and caicos islands', 'cayman islands', 'grenada', 'st vincent and the grenadines',
  'saint vincent and the grenadines', 'st martin', 'sint maarten', 'st maarten', 'dominican republic', 'puerto rico', 'aruba',
  'curacao', 'bermuda', 'belize', 'costa rica', 'panama', 'guadeloupe', 'martinique', 'anguilla', 'st kitts and nevis',
]
const AFRICA = [
  'south africa', 'lesotho', 'morocco', 'egypt', 'tunisia', 'kenya', 'tanzania', 'mauritius', 'seychelles', 'namibia',
  'botswana', 'cape verde', 'cabo verde', 'zambia', 'zimbabwe', 'mozambique', 'madagascar', 'uganda', 'rwanda',
]

/**
 * Countries (lower case) of every board region named by country, for SQL and
 * the facet maths. Europe is "any other named country" (the long tail of the
 * board is European); 'at-sea' is a job with no country in the sea world.
 */
export const REGION_COUNTRIES: Record<Exclude<RegionId, 'europe' | 'at-sea'>, readonly string[]> = {
  'north-america': NORTH_AMERICA,
  asia: ASIA,
  oceania: OCEANIA,
  'south-america': SOUTH_AMERICA,
  caribbean: CARIBBEAN,
  africa: AFRICA,
  southern: SOUTHERN_COUNTRIES.map((c) => c.toLowerCase()),
}

/** Countries a board region chip covers (not 'southern', which overlaps them). */
export const BOARD_REGION_COUNTRIES: Record<string, readonly string[]> = {
  'north-america': NORTH_AMERICA,
  asia: ASIA,
  oceania: OCEANIA,
  'south-america': SOUTH_AMERICA,
  caribbean: CARIBBEAN,
  africa: AFRICA,
}

const BOARD_OF = new Map<string, RegionId>()
for (const [id, list] of Object.entries(BOARD_REGION_COUNTRIES)) for (const c of list) BOARD_OF.set(c, id as RegionId)
const NA_SET = new Set(NORTH_AMERICA)
const ASIA_SET = new Set(ASIA)

/**
 * A country's coarse region (seeker picks): anything not listed elsewhere is
 * Europe, the board's long tail.
 */
export function regionOf(country: string | null | undefined): RegionId {
  const c = (country ?? '').trim().toLowerCase()
  if (!c) return 'europe'
  if (isSouthernCountry(c)) return 'southern'
  if (NA_SET.has(c)) return 'north-america'
  if (ASIA_SET.has(c)) return 'asia'
  return 'europe'
}

/**
 * A job's board region: its country's region (any named country not listed
 * elsewhere is Europe), "At sea" for a sea-world job with no country, null for
 * any other job without a country (counted under "Anywhere" only).
 */
export function regionOfCountry(country: string | null | undefined, world?: string | null): RegionId | null {
  const c = (country ?? '').trim().toLowerCase()
  if (!c) return world === 'sea' ? 'at-sea' : null
  return BOARD_OF.get(c) ?? 'europe'
}

/** Is a job (country + world) in region `id`? ('southern' = any southern-hemisphere country.) */
export function inRegion(id: string, country: string | null | undefined, world?: string | null): boolean {
  if (id === 'southern') return isSouthernCountry(country)
  return regionOfCountry(country, world) === id
}

/** Does picking `country` narrow region `id`? (Australia narrows Australia & NZ and Southern hemisphere.) */
export function countryInRegion(id: string, country: string | null | undefined): boolean {
  if (!(country ?? '').trim()) return false
  return inRegion(id, country)
}

export function isRegionId(v: unknown): v is RegionId {
  return typeof v === 'string' && (REGION_IDS as string[]).includes(v)
}

export function regionLabel(id: RegionId): string {
  return BOARD_REGIONS.find((r) => r.id === id)?.label ?? REGIONS.find((r) => r.id === id)?.label ?? id
}

export type WherePicks = { regions?: readonly string[]; country: readonly string[]; resorts: readonly string[] }

/**
 * Where is ONE filter: regions, countries and resorts are places, and a job
 * matches when it is in any of them. The Filters never keep a place together
 * with a narrower one inside it (picking France inside Europe replaces
 * Europe). Old links could carry a country AND a resort in it
 * (?country=France&resort=Courchevel, which used to mean "Courchevel"):
 * keep the narrowest, so they still mean what they meant.
 *
 * `resortCountry` maps a resort name to its country (from the facet cube).
 */
export function normalizeWhere<T extends WherePicks>(p: T, resortCountry: (resort: string) => string | null | undefined): T {
  const resortCountries = new Set(p.resorts.map((r) => (resortCountry(r) ?? '').trim()).filter(Boolean))
  const country = p.country.filter((c) => !resortCountries.has(c.trim()))
  const places = [...country, ...resortCountries]
  const regions = (p.regions ?? []).filter((r) => !places.some((c) => countryInRegion(r, c)))
  return { ...p, country, regions } as T
}
