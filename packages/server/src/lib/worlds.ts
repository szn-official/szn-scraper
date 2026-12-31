// Worlds and season kinds (job_post.world / job_post.season, migration 00033).
//
// SZN started as a ski-season board; from Dec 2026 it covers season work
// anywhere. Every job has one WORLD (what kind of season it is) and one
// SEASON KIND (when it runs), plus the months it runs (season_start /
// season_end, 1-12). Pure, shared by the scraper, the SQL filters and the web
// app so labels and rules always agree.
//
// Jobs stored before 00033 (and employer-posted jobs) may have NULLs: they
// read as snow, and as the winter of their hemisphere (worldOf / seasonKindOf).

export const WORLDS = ['snow', 'mountain_summer', 'sea', 'land', 'on_the_road'] as const
export type World = (typeof WORLDS)[number]

export const SEASON_KINDS = ['winter_north', 'summer_north', 'winter_south', 'summer_south', 'year_round'] as const
export type SeasonKind = (typeof SEASON_KINDS)[number]

export function isWorld(v: unknown): v is World {
  return typeof v === 'string' && (WORLDS as readonly string[]).includes(v)
}

export function isSeasonKind(v: unknown): v is SeasonKind {
  return typeof v === 'string' && (SEASON_KINDS as readonly string[]).includes(v)
}

/** URL form of a world (?world=mountain-summer); DB values use underscores. */
export function worldSlug(w: World): string {
  return w.replace(/_/g, '-')
}

/** ?world= value (either form) -> World, or null. */
export function parseWorld(v: string | null | undefined): World | null {
  const w = (v ?? '').trim().toLowerCase().replace(/-/g, '_')
  return isWorld(w) ? w : null
}

export const WORLD_LABELS: Record<World, string> = {
  snow: 'Snow',
  mountain_summer: 'Mountain summer',
  sea: 'Sea',
  land: 'Land',
  on_the_road: 'On the road',
}

/** One line on what each world holds (landing pages, meta descriptions). */
export const WORLD_BLURBS: Record<World, string> = {
  snow: 'Ski resorts, chalets, ski schools and lifts.',
  mountain_summer: 'National parks, mountain lodges, bike parks and summer resorts.',
  sea: 'Yachts, cruise ships, flotillas, beach clubs and dive centres.',
  land: 'Farms, vineyards, harvests, cattle stations and wildfire crews.',
  on_the_road: 'Holiday reps, tour leaders, hostels and campsites.',
}

/** Default months a season kind runs (1-12, inclusive; may wrap the year). */
export const SEASON_MONTHS: Record<SeasonKind, [number, number] | null> = {
  winter_north: [12, 4],
  summer_north: [5, 9],
  winter_south: [6, 10],
  summer_south: [10, 4],
  year_round: null,
}

const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** "Apr–Oct" (or "Year-round", or null when unknown). */
export function monthsLabel(start: number | null | undefined, end: number | null | undefined, kind?: SeasonKind | null): string | null {
  if (kind === 'year_round') return 'Year-round'
  if (!start || !end || start < 1 || start > 12 || end < 1 || end > 12) return null
  if (start === end) return MONTH_SHORT[start - 1]
  return `${MONTH_SHORT[start - 1]}–${MONTH_SHORT[end - 1]}`
}

/** Effective world of a stored job (NULL = snow, the board's original world). */
export function worldOf(world: string | null | undefined): World {
  return isWorld(world) ? world : 'snow'
}

/**
 * Role categories that belong to one world (job_category ids). Every other
 * category (chef, guest services, housekeeping...) is hired for in every
 * world. The /jobs Role filter groups roles this way: the roles of one world
 * under its name, the rest under "In every world".
 */
export const CATEGORY_WORLD: Readonly<Record<string, World>> = {
  'ski-instructor': 'snow',
  'snowboard-instructor': 'snow',
  'lift-operator': 'snow',
  'ski-patrol': 'snow',
  'mountain-operations': 'snow',
  'chalet-hosting': 'snow',
  'deck-crew': 'sea',
  watersports: 'sea',
  'farm-harvest': 'land',
  'tours-guiding': 'on_the_road',
  'wildland-firefighting': 'land',
}
