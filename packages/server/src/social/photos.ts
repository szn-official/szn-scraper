// Season-aware photos for social slides (George, 30 Dec 2026: "include images
// of where and have them be season aware as well, ppl like pictures"; then
// 20:31: "make the images good, these are key"). Pure, no I/O:
// scripts/social-review.ts builds the catalogue from the site's own photo sets
// and planPosts() asks this module which photo each slide shows.
//
// Place-truthful only: a slide about a place shows a photo OF that place (or,
// at worst, of the same linked ski area / valley, see NEARBY), in the season
// the slide is for. Never SZN's generic job-type photos, never a job posting's
// own photo (its place can't be checked automatically; a reviewer can still
// put one on a slide with `social-review.ts photo` after looking at it), never
// another place in the same country. When nothing true exists the slide keeps
// its plain layout and is flagged for review. Photos come from the site's
// place photo sets (/images/places, /images/resorts/v2, credits on /credits);
// seasons from photo-seasons.ts (tagged by eye) or a --winter / --summer slug
// suffix; no image analysis, no LLM.
//
// Which season a slide wants:
//   snow roles want winter; mountain-summer, sea, land and road roles want
//   summer (snow-free). Anything else follows the job's season kind, else the
//   season at the place on the posting date (southern hemisphere: winter is
//   May-October; tropics: always summer).
// Which photo it gets, never the same photo on two slides in a row and one
// photo at most MAX_USES times in a carousel:
//   1. a photo of the place in that season (exact before 'any'), different
//      photos of the place before repeats
//   2. no photo of the place in that season: a photo of a NEARBY place (same
//      linked ski area or valley) in that season, flagged ('region')
//   3. nothing: no photo (the slide's plain layout), flagged ('none') so the
//      review can add one with `social-review.ts photo`.

import { isSouthernCountry } from '../lib/seasons.js'
import { resortKey } from '../lib/facets.js'
import { PHOTO_SEASONS, PHOTO_SKIP } from './photo-seasons.js'
import type { PhotoMeta, PhotoSeason, PhotoSource, Slide } from './types.js'

export type WantSeason = 'winter' | 'summer'

export type PlacePhoto = {
  /** places/<slug> or v2/<slug> */
  id: string
  /** Site path the renderer reads (/images/places/<slug>-1600.avif). */
  src: string
  /** The place slug the photo is of (the part before any --season suffix). */
  place: string
  season: PhotoSeason
  country: string | null
}

export type PhotoCatalogue = {
  /** Photos of each place, keyed by resortKey(place name). */
  byPlace: Map<string, PlacePhoto[]>
  /** Every place photo (NEARBY fallback). */
  all: PlacePhoto[]
  /** SZN's default job photos: slug -> site path (/images/jobs/<slug>-1080.avif). Never picked automatically; `photo <id> <slide> jobs/<slug>` only. */
  stock: Record<string, string>
  /** Photo slug of each place name the posts can be about, keyed by resortKey(name) (NEARBY lookup for places with no photo). */
  slugs?: Map<string, string>
}

/**
 * Places close enough that a photo of one is honest on a slide about the
 * other: one village/municipality, one linked ski area or one valley. Keyed by
 * photo slug; a place borrows photos only from the slugs listed for it (only
 * in the exact season, flagged as 'region'). Deliberately small: not "same
 * country", not "same state" (a Vermont hill is not Jackson Hole).
 */
const NEARBY_GROUPS: string[][] = [
  ['lech', 'zurs'], // Zürs is part of Lech am Arlberg
  ['fiss', 'serfaus'], // Serfaus-Fiss-Ladis, one ski area
  ['selva', 'ortisei'], // Val Gardena
  ['jackson-hole', 'moran'], // the Jackson Hole valley under the Tetons
  ['val-disere', 'tignes'], // Espace Killy
  ['les-arcs', 'bourg-saint-maurice'], // Les Arcs funicular from Bourg
  ['les-menuires', 'val-thorens', 'saint-martin'], // Belleville valley (Saint-Martin-de-Belleville)
  ['morzine', 'avoriaz'], // Morzine-Avoriaz
  ['heavenly', 'lake-tahoe'], // Heavenly sits on the lake
]
/** One-way: the lake is in the picture from these resorts, not the other way round. */
const NEARBY_ONE_WAY: Record<string, string[]> = { 'palisades-tahoe': ['lake-tahoe'] }

export const NEARBY: Record<string, string[]> = (() => {
  const m: Record<string, string[]> = {}
  for (const g of NEARBY_GROUPS) for (const a of g) m[a] = [...new Set([...(m[a] ?? []), ...g.filter(b => b !== a)])]
  for (const [a, bs] of Object.entries(NEARBY_ONE_WAY)) m[a] = [...new Set([...(m[a] ?? []), ...bs])]
  return m
})()

/** A photo shows two or three times in a carousel at most; slides past that keep their plain layout. */
export const MAX_USES = 3

// ------------------------------------------------------------------ seasons

/** Southern-hemisphere countries beyond the board's ski list (lib/seasons.ts). */
const MORE_SOUTH = new Set(['uruguay', 'paraguay', 'bolivia', 'peru', 'brazil', 'namibia', 'botswana', 'madagascar', 'mozambique', 'zimbabwe', 'zambia', 'swaziland', 'eswatini'])

/** Countries with no winter to speak of: always summer photos. */
const TROPICAL = new Set([
  'maldives', 'mauritius', 'seychelles', 'thailand', 'indonesia', 'malaysia', 'philippines', 'vietnam', 'cambodia', 'sri lanka', 'singapore',
  'fiji', 'french polynesia', 'samoa', 'tonga', 'vanuatu', 'cook islands', 'bahamas', 'barbados', 'jamaica', 'antigua and barbuda', 'saint lucia',
  'st lucia', 'grenada', 'trinidad and tobago', 'dominican republic', 'cuba', 'puerto rico', 'turks and caicos islands', 'british virgin islands',
  'us virgin islands', 'cayman islands', 'aruba', 'curacao', 'belize', 'costa rica', 'panama', 'honduras', 'guatemala', 'nicaragua', 'el salvador',
  'kenya', 'tanzania', 'zanzibar', 'cape verde', 'cabo verde', 'senegal', 'ghana', 'egypt', 'united arab emirates', 'qatar', 'oman',
])

const norm = (c: string | null | undefined) => (c ?? '').trim().toLowerCase()

export function isTropical(country: string | null | undefined): boolean {
  return TROPICAL.has(norm(country))
}

export function hemisphereOf(country: string | null | undefined): 'north' | 'south' {
  return isSouthernCountry(country) || MORE_SOUTH.has(norm(country)) ? 'south' : 'north'
}

/** The season at a place on a date: north winter Nov-Apr, south winter May-Oct, tropics always summer. */
export function seasonAt(date: Date | string, country: string | null | undefined): WantSeason {
  if (isTropical(country)) return 'summer'
  const m = new Date(typeof date === 'string' ? `${date.slice(0, 10)}T12:00:00Z` : date).getUTCMonth() + 1
  const northWinter = m >= 11 || m <= 4
  return hemisphereOf(country) === 'south' ? (northWinter ? 'summer' : 'winter') : northWinter ? 'winter' : 'summer'
}

export type SeasonJob = { world: string | null; season?: string | null; country: string | null; startDate?: string | null }

/** The season a role's photo should show (see the top of this file). */
export function wantedSeason(job: SeasonJob, now: Date): WantSeason {
  switch (job.world) {
    case 'snow': return 'winter'
    case 'mountain_summer': case 'sea': case 'land': case 'on_the_road': return 'summer'
  }
  if (job.season === 'winter_north' || job.season === 'winter_south') return isTropical(job.country) ? 'summer' : 'winter'
  if (job.season === 'summer_north') return 'summer'
  if (job.startDate && new Date(job.startDate).getTime() > now.getTime()) return seasonAt(job.startDate, job.country)
  return seasonAt(now, job.country)
}

/** A photo season that suits the wanted one: 2 exact, 1 'any', 0 no. */
export function seasonFit(photo: PhotoSeason | 'unknown', want: WantSeason): 0 | 1 | 2 {
  if (photo === want) return 2
  return photo === 'any' ? 1 : 0
}

/** The season one of SZN's default job photos (/images/jobs/<slug>) shows. */
export function stockSeason(slug: string): PhotoSeason {
  if (slug.startsWith('snow-')) return 'winter'
  if (/^(kitchen-|villa-(lounge|suite|dusk)|road-hostel-lounge|sea-cruise-(glacier|harbour|port-dawn|ship-sea)|sea-expedition-)/.test(slug)) return 'any'
  if (/^(summer-|sea-|land-|road-|sport-|villa-)/.test(slug)) return 'summer'
  return 'any'
}

// ------------------------------------------------------------------ catalogue

/** "val-thorens--summer-2" -> { place: "val-thorens", season: "summer" } */
export function parseSeasonSlug(slug: string): { place: string; season: PhotoSeason | null } {
  const m = /^(.+?)--(winter|summer|any)(?:-\d+)?$/.exec(slug)
  return m ? { place: m[1], season: m[2] as PhotoSeason } : { place: slug, season: null }
}

export type PhotoSetEntry = { set: 'places' | 'v2'; slug: string; src: string }

/**
 * Builds the catalogue from the site's photo sets. `places` are the names the
 * posts can be about (job places, location rows) with the photo slug each one
 * maps to on the site (lib/resorts/photos.ts resortSlug + aliases).
 * Photos with no season (no PHOTO_SEASONS line, no suffix) are left out and
 * returned as `untagged`; photos on PHOTO_SKIP are left out as `skipped`.
 */
export function buildCatalogue(
  entries: PhotoSetEntry[],
  places: { name: string; slug: string }[],
  stock: Record<string, string>,
  seasons: Record<string, [PhotoSeason, string]> = PHOTO_SEASONS,
  skip: Record<string, string> = PHOTO_SKIP,
): PhotoCatalogue & { untagged: string[]; skipped: string[] } {
  const all: PlacePhoto[] = []
  const untagged: string[] = []
  const skipped: string[] = []
  for (const e of entries) {
    const id = `${e.set}/${e.slug}`
    if (skip[id]) { skipped.push(id); continue }
    const parsed = parseSeasonSlug(e.slug)
    const tag = seasons[id]
    const base = seasons[`places/${parsed.place}`] ?? seasons[`v2/${parsed.place}`]
    const season = tag?.[0] ?? parsed.season
    if (!season) { untagged.push(id); continue }
    all.push({ id, src: e.src, place: parsed.place, season, country: tag?.[1] ?? base?.[1] ?? null })
  }
  all.sort((a, b) => a.id.localeCompare(b.id))
  const bySlug = new Map<string, PlacePhoto[]>()
  for (const p of all) bySlug.set(p.place, [...(bySlug.get(p.place) ?? []), p])
  const byPlace = new Map<string, PlacePhoto[]>()
  const slugs = new Map<string, string>()
  for (const pl of places) {
    const hit = bySlug.get(pl.slug)
    if (hit && !byPlace.has(resortKey(pl.name))) byPlace.set(resortKey(pl.name), hit)
    if (!slugs.has(resortKey(pl.name))) slugs.set(resortKey(pl.name), pl.slug)
  }
  return { byPlace, all, stock, slugs, untagged, skipped }
}

/**
 * Seasons covered per place slug (`social-review.ts photos`): places with a
 * winter photo, a summer photo, both, and places whose only photos are 'any'
 * (fit either season, never an exact match). Lists name the places missing a
 * season, the ones to add a --summer or --winter photo for.
 */
export function seasonCoverage(cat: Pick<PhotoCatalogue, 'all'>): { places: number; winter: number; summer: number; both: number; anyOnly: string[]; winterOnly: string[]; summerOnly: string[] } {
  const by = new Map<string, Set<PhotoSeason>>()
  for (const p of cat.all) by.set(p.place, new Set([...(by.get(p.place) ?? []), p.season]))
  const places = [...by.keys()].sort()
  const w = (k: string) => by.get(k)!.has('winter')
  const su = (k: string) => by.get(k)!.has('summer')
  return {
    places: places.length,
    winter: places.filter(w).length,
    summer: places.filter(su).length,
    both: places.filter(k => w(k) && su(k)).length,
    anyOnly: places.filter(k => !w(k) && !su(k)),
    winterOnly: places.filter(k => w(k) && !su(k)),
    summerOnly: places.filter(k => su(k) && !w(k)),
  }
}

// ------------------------------------------------------------------ picking

/** What one slide needs a photo of. */
export type PhotoRequest = {
  /** The place's name (null: no place, e.g. a role with no town). */
  place: string | null
  country: string | null
  want: WantSeason
  world: string | null
}

type Candidate = { src: string; meta: PhotoMeta }

/** The photo slug of a place name: from the catalogue, its own photos, else a plain slug of the name. */
function slugOf(cat: PhotoCatalogue, place: string): string {
  const k = resortKey(place)
  return cat.slugs?.get(k) ?? cat.byPlace.get(k)?.[0]?.place
    ?? place.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
}

/** Every acceptable photo for a request, best first, tiered: the place itself, then a NEARBY place. Nothing else. */
function candidates(cat: PhotoCatalogue, r: PhotoRequest): Candidate[][] {
  if (!r.place) return []
  const own = cat.byPlace.get(resortKey(r.place)) ?? []
  const fit = (ps: PlacePhoto[]) => ps.filter(p => seasonFit(p.season, r.want) > 0)
    .sort((a, b) => seasonFit(b.season, r.want) - seasonFit(a.season, r.want) || a.id.localeCompare(b.id))
  const fitting = fit(own)
  const base = { want: r.want, place: r.place, fallback: fitting.length === 0 }
  const placeTier: Candidate[] = fitting.map(p => ({ src: p.src, meta: { ...base, source: 'place' as PhotoSource, id: p.id, season: p.season } }))
  if (placeTier.length) return [placeTier]
  const near = new Set(NEARBY[slugOf(cat, r.place)] ?? [])
  const regionTier: Candidate[] = fit(cat.all.filter(p => near.has(p.place)))
    .map(p => ({ src: p.src, meta: { ...base, source: 'region' as PhotoSource, id: p.id, season: p.season } }))
  return [regionTier]
}

/**
 * Picks one photo per request, in slide order. Never the photo of the slide
 * before, never one photo more than MAX_USES times. Otherwise the cheapest
 * candidate wins: its tier's rank plus a cost for each time the photo is
 * already in the post, so a place's photos take turns. A slide with nothing
 * left gets no photo; when its place has no true photo for the season at all
 * it carries photoMeta { source: 'none', fallback: true } so the review flags
 * it. Ties go to the earlier candidate (deterministic).
 */
export function pickPhotos(cat: PhotoCatalogue, requests: ({ req: PhotoRequest; role: boolean } | null)[]): (Candidate | null)[] {
  const used = new Map<string, number>()
  let prev: string | null = null
  return requests.map(x => {
    if (!x) { prev = null; return null }
    let pick: Candidate | null = null
    let best = Infinity
    const tiers = candidates(cat, x.req)
    tiers.forEach((tier, rank) => {
      for (const c of tier) {
        if (c.src === prev || (used.get(c.src) ?? 0) >= MAX_USES) continue
        const cost = rank * 3 + 1.5 * (used.get(c.src) ?? 0)
        if (cost < best) { best = cost; pick = c }
      }
    })
    const chosen = pick as Candidate | null
    if (chosen) used.set(chosen.src, (used.get(chosen.src) ?? 0) + 1)
    prev = chosen?.src ?? null
    if (!chosen && x.req.place && !tiers.some(t => t.length)) {
      return { src: '', meta: { source: 'none', id: null, season: undefined, want: x.req.want, place: x.req.place, fallback: true } }
    }
    return chosen
  })
}

/** The most common value (ties: the first seen). */
function majority<T>(xs: T[]): T | null {
  const c = new Map<T, number>()
  for (const x of xs) c.set(x, (c.get(x) ?? 0) + 1)
  let best: T | null = null
  for (const [k, n] of c) if (best === null || n > c.get(best)!) best = k
  return best
}

export type PhotoJobInfo = SeasonJob & { resort: string | null; image?: string | null; scenePhoto?: string | null }

/**
 * Gives every slide of a post its photo: cover, facts, countdown and closing
 * slide show the post's place in the post's season (most of its roles'
 * seasons, else the season there on `seasonDate`); each role slide shows its
 * own job's place in that job's season. Covers that show a logo (employer
 * spotlight) and guide tips keep no photo.
 */
export function assignPhotos(
  slides: Slide[],
  opts: { catalogue: PhotoCatalogue; jobs: Map<string, PhotoJobInfo>; now: Date; place: string | null; country: string | null; seasonDate?: string | null },
): Slide[] {
  const { catalogue, jobs, now } = opts
  const roleJobs = slides.flatMap(s => (s.type === 'role' && jobs.get(s.jobId) ? [jobs.get(s.jobId)!] : []))
  const postWant: WantSeason = opts.seasonDate
    ? seasonAt(opts.seasonDate, opts.country)
    : majority(roleJobs.map(j => wantedSeason(j, now))) ?? seasonAt(now, opts.country)
  const postWorld = majority(roleJobs.map(j => j.world)) ?? null
  const reqs = slides.map(s => {
    if (s.type === 'role') {
      const j = jobs.get(s.jobId)
      if (!j) return null
      return { role: true, req: { place: j.resort, country: j.country, want: wantedSeason(j, now), world: j.world } }
    }
    if (!opts.place) return null
    if (s.type === 'cover' && s.logo !== undefined && !s.photo) return null
    if (s.type === 'cover' || s.type === 'facts' || s.type === 'countdown' || s.type === 'cta') {
      return { role: false, req: { place: opts.place, country: opts.country, want: postWant, world: postWorld } }
    }
    return null
  })
  const picks = pickPhotos(catalogue, reqs)
  return slides.map((s, i) => {
    const p = picks[i]
    if (!reqs[i]) return s
    return { ...s, photo: p?.src || null, photoMeta: p?.meta ?? null } as Slide
  })
}

// ------------------------------------------------------------------ review

const photoOf = (s: Slide) => ('photo' in s ? s.photo ?? null : null)
const metaOf = (s: Slide) => ('photoMeta' in s ? s.photoMeta ?? null : null)

/** One line per slide photo, for `list` / `show`. */
export function photoSummary(slides: Slide[]): string[] {
  return slides.flatMap((s, i) => {
    const m = metaOf(s)
    const p = photoOf(s)
    if (!p) return m?.source === 'none' ? [`slide ${i + 1}: no photo (no true ${m.want} photo of ${m.place})`] : []
    const what = m ? `${m.source}${m.id && m.id !== p ? ` ${m.id}` : ''}${m.season ? ` (${m.season})` : ''}` : p
    return [`slide ${i + 1}: ${what}${m?.want ? `, wants ${m.want}` : ''}${m?.source === 'job' ? ', job photo: season not checked' : ''}`]
  })
}

/** Photo problems the reviewer should fix: fallbacks and the same photo on two slides in a row. */
export function photoWarnings(slides: Slide[]): string[] {
  const out: string[] = []
  slides.forEach((s, i) => {
    const m = metaOf(s)
    if (m?.fallback && photoOf(s)) out.push(`slide ${i + 1}: no ${m.want} photo of ${m.place}; showing ${m.source} ${m.id ?? ''} (nearby)`.trim() + ' — swap with `photo <id> ' + (i + 1) + ' <asset|url>` if a better one exists')
    if (m?.source === 'none' && !photoOf(s)) out.push(`slide ${i + 1}: no ${m.want} photo of ${m.place}; plain layout — add a true photo of ${m.place} to the site (docs/social.md, Photos) or set one with \`photo <id> ${i + 1} <asset|url>\``)
    if (i > 0 && photoOf(s) && photoOf(s) === photoOf(slides[i - 1])) out.push(`slides ${i} and ${i + 1} show the same photo`)
  })
  return out
}
