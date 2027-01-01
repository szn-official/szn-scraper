// Hashtags and labels for social posts: ONE editable config file (George, 31 Dec 2026).
//
// Every post gets 8-15 tags, picked deterministically (hashtagsFor):
//   place tags (each featured place, plus PLACE_TAGS extras)  ->  country / region
//   ->  job category  ->  perk  ->  season  ->  core brand tags.
// Edit the tables below to change what goes out; tests in test/social-text.test.ts
// check the mapping. Tags are lowercase, letters and digits only.

import { seasonAt } from './photos.js'

/** Always on (brand + generic). */
export const CORE_TAGS = ['#szn', '#seasonaljobs', '#workabroad']

/** By the season the post is about (seasonAt: north winter Nov-Apr, south winter May-Oct). */
export const SEASON_TAGS: Record<'winter' | 'summer', string[]> = {
  winter: ['#winterseason', '#skiseasonjobs', '#skiseason', '#seasonaire', '#skijobs'],
  summer: ['#summerseason', '#summerjobs', '#seasonaire', '#travelwork'],
}

/** Country -> tags (lowercase country name as key). Countries not listed get #<name>. */
export const COUNTRY_TAGS: Record<string, string[]> = {
  'united states': ['#usa'], usa: ['#usa'], canada: ['#canada'],
  france: ['#france'], switzerland: ['#switzerland'], austria: ['#austria'], italy: ['#italy'], germany: ['#germany'],
  japan: ['#japan'], 'south korea': ['#korea'],
  'new zealand': ['#newzealand', '#nz'], australia: ['#australia'],
  'united kingdom': ['#uk'], norway: ['#norway'], sweden: ['#sweden'], finland: ['#finland'], andorra: ['#andorra'], spain: ['#spain'],
  greece: ['#greece'], croatia: ['#croatia'], chile: ['#chile'], argentina: ['#argentina'],
}

/**
 * Regions a "region drop" groups places by ("New chef jobs across the Alps",
 * "Japan this winter"). `snowOnly`: only snow-world jobs count (Italy's beach
 * clubs are not the Alps). Countries outside every region group by country.
 */
export type SocialRegion = { key: string; label: string; countries: string[]; snowOnly: boolean; tags: string[]; filter: { country: string[] } }
export const SOCIAL_REGIONS: SocialRegion[] = [
  { key: 'alps', label: 'the Alps', countries: ['france', 'switzerland', 'austria', 'italy', 'germany', 'slovenia', 'liechtenstein'], snowOnly: true, tags: ['#alps', '#skialps'], filter: { country: ['France', 'Switzerland', 'Austria', 'Italy', 'Germany', 'Slovenia', 'Liechtenstein'] } },
  { key: 'japan', label: 'Japan', countries: ['japan'], snowOnly: false, tags: ['#japan', '#japow'], filter: { country: ['Japan'] } },
  { key: 'north-america', label: 'North America', countries: ['united states', 'usa', 'canada'], snowOnly: true, tags: ['#skiusa', '#skicanada'], filter: { country: ['United States', 'Canada'] } },
  { key: 'scandinavia', label: 'Scandinavia', countries: ['norway', 'sweden', 'finland'], snowOnly: false, tags: ['#scandinavia', '#lapland'], filter: { country: ['Norway', 'Sweden', 'Finland'] } },
  { key: 'australia-nz', label: 'Australia and New Zealand', countries: ['australia', 'new zealand'], snowOnly: false, tags: ['#australia', '#newzealand'], filter: { country: ['Australia', 'New Zealand'] } },
]

/** Extra tags for well-known places (key: lowercase place name as the jobs feed spells it). */
export const PLACE_TAGS: Record<string, string[]> = {
  niseko: ['#niseko', '#hokkaido'], hakuba: ['#hakuba'], rusutsu: ['#rusutsu', '#hokkaido'],
  whistler: ['#whistler', '#whistlerblackcomb'], banff: ['#banff'], 'lake louise': ['#lakelouise', '#banff'],
  'jackson hole': ['#jacksonhole', '#tetons'], vail: ['#vail', '#colorado'], 'beaver creek': ['#beavercreek', '#colorado'],
  breckenridge: ['#breckenridge', '#colorado'], aspen: ['#aspen', '#colorado'], 'park city': ['#parkcity', '#utah'],
  'val thorens': ['#valthorens', '#3vallees'], courchevel: ['#courchevel', '#3vallees'], meribel: ['#meribel', '#3vallees'],
  'les menuires': ['#lesmenuires', '#3vallees'], "val d'isere": ['#valdisere'], "val d'isère": ['#valdisere'], tignes: ['#tignes'],
  chamonix: ['#chamonix'], morzine: ['#morzine', '#portesdusoleil'], verbier: ['#verbier'], zermatt: ['#zermatt'],
  'st anton': ['#stanton', '#arlberg'], lech: ['#lech', '#arlberg'], ischgl: ['#ischgl'], 'sölden': ['#solden'], solden: ['#solden'],
  queenstown: ['#queenstown'], wanaka: ['#wanaka'],
}

/** Job category (job_category.name) -> tags. */
export const CATEGORY_TAGS: Record<string, string[]> = {
  'Chef / Kitchen': ['#chefjobs', '#kitchenjobs'],
  'Hospitality & F&B': ['#hospitalityjobs'],
  'Guest Services': ['#guestservices', '#hoteljobs'],
  'Maintenance & Facilities': ['#maintenancejobs'],
  Retail: ['#retailjobs'],
  Housekeeping: ['#housekeepingjobs', '#hoteljobs'],
  'Mountain Operations': ['#mountainjobs'],
  'Deck & Crew': ['#yachtcrew', '#deckhand'],
  'Transport / Driver': ['#driverjobs'],
  'Ski Instructor': ['#skiinstructor'],
  'Snowboard Instructor': ['#snowboardinstructor'],
  'Lift Operator': ['#liftops', '#liftoperator'],
  'Bar Staff': ['#barjobs', '#bartender'],
  'Events & Entertainment': ['#eventjobs'],
  Management: ['#hospitalitymanagement'],
  'Farm & Harvest': ['#farmwork', '#harvestjobs'],
  'Spa & Wellness': ['#spajobs'],
  Administration: ['#officejobs'],
  Childcare: ['#childcarejobs', '#nannyjobs'],
  'Watersports & Diving': ['#watersports', '#divejobs'],
  'Ski Patrol': ['#skipatrol'],
  'Tours & Guiding': ['#tourguide'],
  'Chalet & Hosting': ['#chaletjobs', '#chalethost'],
  Marketing: ['#marketingjobs'],
  'IT & Tech': ['#techjobs'],
}

/** How a category reads in a headline ("Kitchen roles with housing", "Lift ops jobs"). Not listed: the category name. */
export const CATEGORY_LABELS: Record<string, string> = {
  'Chef / Kitchen': 'Kitchen', 'Hospitality & F&B': 'Hospitality', 'Maintenance & Facilities': 'Maintenance',
  'Mountain Operations': 'Mountain ops', 'Deck & Crew': 'Yacht crew', 'Transport / Driver': 'Driver', 'Lift Operator': 'Lift ops',
  'Bar Staff': 'Bar', 'Events & Entertainment': 'Events', 'Spa & Wellness': 'Spa', 'Watersports & Diving': 'Watersports',
  'Tours & Guiding': 'Guiding', 'Chalet & Hosting': 'Chalet',
}

/** Perks a "perk drop" can be about: job_post.perks key, headline label, /jobs?perk= value, tags. */
export type SocialPerk = { key: 'housing' | 'lift_pass' | 'meals'; label: string; filter: string; tags: string[] }
export const SOCIAL_PERKS: SocialPerk[] = [
  { key: 'housing', label: 'housing included', filter: 'accommodation', tags: ['#staffhousing', '#jobswithaccommodation'] },
  { key: 'lift_pass', label: 'a ski pass included', filter: 'lift_pass', tags: ['#skipass', '#seasonpass'] },
  { key: 'meals', label: 'staff meals included', filter: 'meals', tags: ['#staffmeals'] },
]

const MAX_TAGS = 15

const slug = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '')

/** Hashtag from a place name: "Val d'Isère" -> "#valdisere". */
export function placeTag(name: string): string {
  const t = slug(name)
  return t ? `#${t}` : ''
}

export function countryTags(country: string | null | undefined): string[] {
  const k = (country ?? '').trim().toLowerCase()
  if (!k) return []
  return COUNTRY_TAGS[k] ?? [placeTag(k)]
}

/** The social region a job belongs to (null: group it by its country). */
export function regionOf(country: string | null | undefined, world: string | null | undefined): SocialRegion | null {
  const k = (country ?? '').trim().toLowerCase()
  return SOCIAL_REGIONS.find(r => r.countries.includes(k) && (!r.snowOnly || (world ?? 'snow') === 'snow')) ?? null
}

export function categoryLabel(category: string): string {
  return CATEGORY_LABELS[category] ?? category
}

export type HashtagInput = {
  places?: (string | null | undefined)[]
  countries?: (string | null | undefined)[]
  regions?: SocialRegion[]
  categories?: (string | null | undefined)[]
  perks?: SocialPerk['key'][]
  season: 'winter' | 'summer'
}

/**
 * 8-15 tags, most specific first: places (two at most, with their extras),
 * regions, countries (three at most), categories (two at most), perks, then
 * season and core tags fill up to 15. Never repeats a tag.
 */
export function hashtagsFor(h: HashtagInput): string[] {
  const out: string[] = []
  const add = (t: string | undefined) => { if (t && /^#[a-z0-9]+$/.test(t) && !out.includes(t)) out.push(t) }
  for (const p of [...new Set(h.places?.filter((x): x is string => !!x) ?? [])].slice(0, 2)) {
    add(placeTag(p))
    for (const t of PLACE_TAGS[p.trim().toLowerCase()] ?? []) add(t)
  }
  for (const r of h.regions ?? []) for (const t of r.tags) add(t)
  for (const c of [...new Set(h.countries?.filter((x): x is string => !!x) ?? [])].slice(0, 3)) for (const t of countryTags(c)) add(t)
  for (const c of [...new Set(h.categories?.filter((x): x is string => !!x) ?? [])].slice(0, 2)) for (const t of CATEGORY_TAGS[c] ?? []) add(t)
  for (const k of h.perks ?? []) for (const t of SOCIAL_PERKS.find(p => p.key === k)?.tags ?? []) add(t)
  for (const t of CORE_TAGS) add(t)
  for (const t of SEASON_TAGS[h.season]) add(t)
  return out.slice(0, MAX_TAGS)
}

/** The season a date at a place is in, for SEASON_TAGS. */
export function seasonFor(when: string, country: string | null | undefined): 'winter' | 'summer' {
  return seasonAt(when, country) === 'winter' ? 'winter' : 'summer'
}
