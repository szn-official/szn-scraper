// Photos for jobs and employers (27 Dec 2026).
//
// A job card or job page shows, in order: the job's own photo (when the
// source gave a real one), the employer's photo and the place's photo when
// they show the same kind of setting as the job (lib/job-scene: no ski cover
// on a sailing role), then one of SZN's default photos for the job's scene
// (a yacht for deckhands, a tennis court for a tennis coach, a chairlift for
// lift operators). The scene and default photo are worked out at scrape time
// and stored in job_post.photo (00040); the web app reads them.
// Pure and cheap (string tests and table lookups), shared by the scraper, the
// enricher and the web app.
//
// The default photos are static files in packages/web/public/images/jobs
// (credits on /credits, data in job-photos.generated.ts).

import { JOB_PHOTOS } from './job-photos.generated.js'
import { SCENES, SCENE_FAMILY, classifyScene, foldText, type Scene, type SceneFamily, type SceneInput, type SceneResult } from './job-scene.js'
import type { World } from './worlds.js'

export { classifyScene, familyFits, SCENES, SCENE_FAMILY } from './job-scene.js'
export type { Scene, SceneFamily, SceneResult } from './job-scene.js'

export { JOB_PHOTOS }
export type { JobPhotoEntry } from './job-photos.generated.js'

// ---------------------------------------------------------------------------
// Junk images
// ---------------------------------------------------------------------------

/**
 * Remote images that are not photos of the job or the employer, recognised by
 * their URL: ATS career-site screenshots ("Welcome to our career site"),
 * logos and icons served as the page's share image, "no image" stand-ins and
 * text cards. Checked by the scraper (job images), the enricher (covers) and
 * the web app (everything it shows as a photo).
 */
const JUNK_PATTERNS: RegExp[] = [
  /^https?:\/\/screenshots\.teamtailor-cdn\.com\//i, // Teamtailor's auto-generated career-site share card
  /\/job\/brandlogo\//i, // CurrentJobs / CareerCentre brand logos (HTML, not images)
  /logo/i, // logo files used as og:image (WAS_Logo_Stacked2.jpg, markwarner-logo.png, R&C_Logo.svg)
  /favicon|apple-touch-icon|android-chrome|\/icons?\//i,
  /no-image|placeholder|default-open-graph|default[-_]og|share_image|siteshare|-seo\.(jpe?g|png|webp)/i,
  /\.(svg|ico|gif)(\?|$)/i,
]

/**
 * Exact images (host + path, no query) seen on the board that are not photos
 * but carry no tell-tale in the URL: a logo on a plain background, a promo
 * card, a letterboxed sign. Reviewed by eye on 27 Dec 2026 (work/v5/images).
 */
const JUNK_EXACT = new Set<string>([
  'res.cloudinary.com/pinpointhq/image/upload/f_auto,q_auto/v1/uploads/production/hu2pak2bw3f26v3zr9zl.jpg', // Ritz-Carlton Yacht Collection logo as its share image
  'hakubahotelgroup.bamboohr.com/jobs/share_image/33',
  'www.vip-chalets.com/images/default-open-graph-image.png',
  'www.branas.se/app/themes/branasgruppen-core/assets/images/some/branas.png',
  'images.nicolaus.it', // Valtur promo card (prefix)
  'www.coppercolorado.com/_bluedrop/images/sites/default/files/2024-10', // banner triptych (prefix)
  'www.tanndalen.com//media/t3mcbrkf/tanndalen_skylt.jpg',
  'manningpark.com/wp-content/uploads/2026/04/General-OG-2.png',
  'skisaariselka.com/wp-content/uploads/2025/12/cropped-saariselka-ski-sport-resort-some.png',
  'sc.softy.pro/common/data/c', // Softy job pages share the employer's logo (prefix)
  'ski-butlers-craft-production.s3.us-east-1.amazonaws.com/assets/images/_1200x630_crop_center-center_82_none/skibutlers-seo.jpg',
  'lamaisonpinturault.com/wp-content/uploads/2026/08/la-maison-pinturault.jpg', // logo on a white photo (29 Dec)
])

function hostPath(url: string): string {
  try {
    const u = new URL(url)
    return (u.host + u.pathname).replace(/\/+$/, '')
  } catch {
    return ''
  }
}

/** True when a remote image is not a usable photo (see JUNK_PATTERNS / JUNK_EXACT). */
export function isJunkPhotoUrl(url: string | null | undefined): boolean {
  const u = (url ?? '').trim()
  if (!u) return true
  if (!/^https?:\/\//i.test(u)) return !u.startsWith('/images/')
  const hp = hostPath(u)
  if (!hp) return true
  // Patterns read the address without its query ("?ni=/images/no-image.png" is a CDN's fallback, not the image).
  if (JUNK_PATTERNS.some((re) => re.test('https://' + hp))) return true
  if (JUNK_EXACT.has(hp)) return true
  for (const prefix of JUNK_EXACT) if (hp.startsWith(prefix + '/') || hp === prefix) return true
  return false
}

/** A job image_url that is really a place's photo (the enricher copies location hero images into jobs). */
export function isPlacePhotoUrl(url: string | null | undefined): boolean {
  return !!url && /\/storage\/v1\/object\/public\/profile-images\/locations\/[^/]+\/hero-image\//.test(url)
}

// ---------------------------------------------------------------------------
// Default photos by scene (29 Dec 2026)
// ---------------------------------------------------------------------------
//
// lib/job-scene decides what a job's photo should show (a scene); each scene
// has 4-8 photos and a job takes one of them by a hash of its id, so a grid of
// one employer's roles doesn't repeat one picture. A few title words narrow
// the scene to the exact activity (a tennis coach gets the tennis court).

/** Bump when the scene rules or the photo tables change: stored picks with another version are recomputed. */
export const PHOTO_PICK_VERSION = 2 // 2: Mediterranean beach photos unless the job is somewhere tropical; tennis* titles (29 Dec 2026)
// NORTH_PHOTOS (31 Dec 2026) kept version 2 on purpose: a bump would void every stored pick until the next run; the scraper's
// photo pass rewrites any pick whose slug changed anyway, and only cold-water beach jobs change.

export const SCENE_PHOTOS: Record<Scene, string[]> = {
  'snow-school': ['snow-ski-instructor', 'snow-ski-school', 'snow-snowboard', 'snow-snowboard-lesson', 'snow-snowboard-park'],
  'snow-ops': ['snow-chairlift', 'snow-groomer', 'snow-patrol', 'snow-chairlift-village', 'snow-patrol-hut', 'snow-piste-sign'],
  'snow-chalet': ['snow-chalet-bar', 'snow-fireplace', 'snow-apres-bar', 'snow-chalets-piste', 'snow-village-chalets'],
  'snow-village': ['snow-village-peaks', 'snow-valley-resort', 'snow-village-chalets', 'snow-resort-slopes', 'snow-chairlift-village', 'snow-village-slope'],
  yacht: ['sea-motor-yacht', 'sea-superyacht-bow', 'sea-yacht-aft-deck', 'sea-superyacht-anchor', 'sea-superyacht-quay'],
  sailing: ['sea-sailing-bay', 'sea-sailing-turquoise', 'sea-sailing-sunset', 'sea-gulet', 'sea-sailing-cove', 'sea-sailing-dusk', 'sea-marina-yachts'],
  watersports: ['sea-windsurf-school', 'sea-waterski', 'sea-dinghies-beach', 'sea-kayak', 'sea-waterski-spray'],
  dive: ['sea-dive-reef', 'sea-dive-turtle', 'sea-dive-fish', 'sea-dive-coral'],
  // Mediterranean beach clubs (Greece, Croatia, Turkey): most beach jobs on the board. Tropical resorts: TROPICAL_PHOTOS.
  beach: ['sea-med-loungers', 'sea-beach-aerial', 'sea-med-parasols', 'sea-beach-parasol', 'sea-med-bay', 'sea-med-pebble', 'sea-med-lagoon', 'sea-med-beach-club'],
  cruise: ['sea-cruise-ship-sea', 'sea-cruise-glacier', 'sea-cruise-port-dawn', 'sea-expedition-bow', 'sea-cruise-pool-deck', 'sea-expedition-ice', 'sea-cruise-harbour'],
  sport: ['sport-tennis-sea', 'sport-golf-palms', 'sport-yoga-lake', 'sport-mtb-meadow', 'sport-yoga-lawn', 'sport-mtb-forest'],
  'summer-mountain': ['summer-hikers-meadow', 'summer-alpine-pasture', 'summer-lake-boat', 'summer-alpine-trail', 'summer-hikers-cliffs', 'summer-park-road'],
  wilderness: ['summer-denali', 'summer-train-bridge', 'summer-denali-lodge', 'summer-dome-car', 'summer-train-valley', 'sea-cruise-glacier'],
  orchard: ['land-orchard-rows', 'land-apple-bin', 'land-picker-bag', 'land-apple-hands', 'land-orchard-crates', 'land-kiwifruit', 'land-kiwi-canopy'],
  vineyard: ['land-grape-harvest', 'land-vine-rows', 'land-vineyard-terraces', 'land-vine-picker', 'land-grape-crates', 'land-vineyard-sunset'],
  cattle: ['land-muster-dawn', 'land-muster-dust', 'land-cattle-yards', 'land-cattle-paddock'],
  wildfire: ['wildfire-crew-ridge', 'wildfire-drip-torch', 'wildfire-crew-quebec', 'wildfire-crew-line'],
  hostel: ['road-hostel-highlands', 'road-camp-lake', 'road-hostel-lounge', 'road-tent-lake', 'road-tent-peaks', 'road-campsite-meadow'],
  tour: ['road-tour-group', 'road-canyon-trail', 'road-walking-tour', 'road-tour-boat', 'road-tour-stones', 'summer-hikers-cliffs'],
  kitchen: ['kitchen-open', 'kitchen-line', 'kitchen-chefs', 'kitchen-pass', 'kitchen-prep', 'kitchen-brigade'],
  villa: ['villa-lounge', 'villa-dusk', 'sea-infinity-pool', 'villa-suite', 'villa-garden-pool'],
}

/**
 * Where a beach or pool job is: a tropical resort (palms, lagoon pools) or the
 * Mediterranean (the default: Neilson, Mark Warner, Peligoni, TUI and Robinson
 * clubs are mostly in Greece, Croatia, Turkey, Spain and Italy).
 */
export type BeachRegion = 'med' | 'tropical' | 'north'

const TROPICAL = / (maldives|mauritius|seychelles|caribbean|bahamas|barbados|jamaica|antigua|st lucia|saint lucia|grenada|tobago|bvi|british virgin islands|virgin islands|turks and caicos|dominican republic|punta cana|cuba|mexico|cancun|riviera maya|tulum|costa rica|belize|thailand|phuket|koh samui|ko samui|krabi|bali|lombok|indonesia|malaysia|langkawi|philippines|vietnam|sri lanka|zanzibar|kenya|tanzania|fiji|tahiti|bora bora|polynesia|hawaii|maui|okinawa|cape verde|cabo verde|ravenala|tropical|tropics|australia|queensland|whitsundays?|hamilton island|great barrier reef|new south wales) /g
const MEDITERRANEAN = / (greece|greek|crete|corfu|kos|rhodes|lefkada|zakynthos|kefalonia|halkidiki|messini|messinia|buca|vounaki|peloponnese|croatia|dalmatia|dubrovnik|hvar|turkey|turkish|bodrum|adakoy|marmaris|fethiye|antalya|aegean|cyprus|malta|spain|mallorca|majorca|menorca|ibiza|sardinia|sicily|italy|portugal|algarve|mediterranean|med|montenegro|albania|cote d azur) /g

function count(re: RegExp, t: string): number {
  return (t.match(re) ?? []).length
}

/**
 * Cold-water coasts and lakes: a BC fly-in lodge (Sonora Resort) or a Quebec water park's lifeguard (Les Sommets) is
 * not a Mediterranean beach. Read from the title and place only (31 Dec 2026).
 */
const NORTH = / (canada|canadian|british columbia|bc|alberta|quebec|ontario|manitoba|saskatchewan|nova scotia|new brunswick|newfoundland|yukon|laurentians?|laurentides|alaska|alaskan|washington|oregon|pacific northwest|puget sound|norway|iceland|scotland|finland|sweden) /

/** North when the title or place names only a cold-water place; tropical when it names a tropical place, or the description does more than it names a Mediterranean one. */
export function beachRegion(job: Pick<SceneInput, 'title' | 'place' | 'description'>): BeachRegion {
  // "MED 1 / MED 2" is an Australian marine engine certificate, not the Mediterranean.
  const head = foldText(`${job.title ?? ''} ${job.place ?? ''}`).replace(/ med (?=\d)/g, ' ')
  if (NORTH.test(head) && !count(TROPICAL, head) && !count(MEDITERRANEAN, head)) return 'north'
  const ht = count(TROPICAL, head), hm = count(MEDITERRANEAN, head)
  if (ht || hm) return ht > hm ? 'tropical' : 'med'
  const d = foldText((job.description ?? '').replace(/<[^>]+>/g, ' ').slice(0, 4000)).replace(/ med (?=\d)/g, ' ')
  return count(TROPICAL, d) > count(MEDITERRANEAN, d) ? 'tropical' : 'med'
}

/** Beach and pool photos for a tropical resort. */
export const TROPICAL_PHOTOS: string[] = ['sea-pool-tropical', 'sea-pool-palms', 'sea-infinity-pool', 'road-resort-palms', 'sea-beach-hotel', 'sea-resort-pool']

/** Beach and pool jobs on a cold-water coast or lake (BC's Desolation Sound and Coast Mountains, Maligne Lake, Nicomen Lake). */
export const NORTH_PHOTOS: string[] = ['sea-bc-island', 'sea-bc-grace-harbour', 'sea-bc-coast-range', 'summer-lake-boat', 'road-camp-lake']

/** Ships and ferries in warm water (Australia, the Caribbean): no glaciers or Antarctic ice (30 Dec 2026). */
export const WARM_CRUISE_PHOTOS: string[] = ['sea-cruise-ship-sea', 'sea-cruise-pool-deck', 'sea-cruise-harbour', 'sea-marina-yachts']

/** Title words that narrow a scene to the exact activity: [scene, pattern, photos]. */
const NARROW: [Scene, RegExp, string[]][] = [
  ['sport', / (tennis\w*|tennist\w*|padel|racket) /, ['sport-tennis-sea']],
  ['sport', / (golf|golfer) /, ['sport-golf-palms']],
  ['sport', / (yoga|pilates|fitness|personal trainer|pt|gym|clubtraining\w*|club training|trainingsmanager) /, ['sport-yoga-lake', 'sport-yoga-lawn']],
  ['sport', / (bike|cycling|mtb) /, ['sport-mtb-meadow', 'sport-mtb-forest']],
  ['sport', / (swim\w*) /, ['sea-resort-pool', 'sea-med-loungers']], // tropical: TROPICAL_PHOTOS pools
  ['watersports', / (kayak\w*|paddle ?board\w*|sup) /, ['sea-kayak', 'sea-windsurf-school']],
  ['watersports', / (waterski\w*|water ski\w*|wakeboard\w*|power boat|safety boat|boat driver|rib driver) /, ['sea-waterski', 'sea-waterski-spray']],
  ['watersports', / (windsurf\w*|wing ?foil\w*|kite\w*|dinghy|dinghies|sailing instructor|surf\w*) /, ['sea-windsurf-school', 'sea-dinghies-beach']],
  ['yacht', / (stew|stews|stewardess|steward|interior|housekeep\w*|laundry|laundress|spa|massage|chef|cook) /, ['sea-yacht-aft-deck', 'sea-motor-yacht', 'sea-superyacht-anchor']],
  ['yacht', / (deck ?hands?|bosun|deck crew|officer|mate|captain|tender) /, ['sea-superyacht-bow', 'sea-motor-yacht', 'sea-superyacht-anchor', 'sea-superyacht-quay']],
  ['sailing', / (flotilla|skipper|skippers|gulet) /, ['sea-sailing-bay', 'sea-sailing-turquoise', 'sea-gulet', 'sea-sailing-cove']],
  ['sailing', / (marina|base|dock|technician|engineer|mechanic|electrician|commissioning|cleaner) /, ['sea-marina-yachts', 'sea-sailing-bay']],
  ['cruise', / (expedition|zodiac|naturalist) /, ['sea-expedition-bow', 'sea-expedition-ice']],
  ['snow-school', / (snowboard\w*) /, ['snow-snowboard', 'snow-snowboard-lesson', 'snow-snowboard-park']],
  ['snow-school', / (ski instructor|ski teacher|moniteur|skilehrer) /, ['snow-ski-instructor', 'snow-ski-school']],
  ['snow-ops', / (lift|lifts|liftie|chairlift|gondola|ropeway) /, ['snow-chairlift', 'snow-chairlift-village']],
  ['snow-ops', / (groomer|grooming|snowcat|snowmak\w*|snow maker|dameur) /, ['snow-groomer']],
  ['snow-ops', / (patrol|patroller|avalanche|snow safety|first aid) /, ['snow-patrol', 'snow-patrol-hut']],
  ['snow-chalet', / (bar|bartender|barista|apres) /, ['snow-apres-bar', 'snow-chalet-bar']],
  ['orchard', / (kiwi\w*) /, ['land-kiwifruit', 'land-kiwi-canopy']],
  ['wilderness', / (rail|railroad|train|dome car) /, ['summer-train-bridge', 'summer-dome-car', 'summer-train-valley']],
  ['wilderness', / (lodge|hotel|front desk|housekeep\w*|room attendant) /, ['summer-denali-lodge', 'summer-denali']],
  ['hostel', / (camp\w*|holiday park|glamping) /, ['road-tent-lake', 'road-camp-lake', 'road-campsite-meadow', 'road-tent-peaks']],
  ['hostel', / (hostel\w*|yha) /, ['road-hostel-highlands', 'road-hostel-lounge']],
]

/** FNV-1a: a stable small hash so the same job always gets the same photo. */
function hash(s: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return h >>> 0
}

/** The photos a job of this scene and title can get, most fitting first (only ones we have files for). */
export function scenePhotos(scene: Scene, title?: string | null, region: BeachRegion = 'med'): string[] {
  const t = foldText(title)
  const swim = scene === 'sport' && / (swim\w*) /.test(t)
  if (region === 'tropical' && (scene === 'beach' || swim)) {
    const pools = TROPICAL_PHOTOS.filter((p) => JOB_PHOTOS[p])
    return swim ? pools.filter((p) => /pool/.test(p)) : pools
  }
  if (region === 'tropical' && scene === 'cruise') return WARM_CRUISE_PHOTOS.filter((p) => JOB_PHOTOS[p])
  if (region === 'north' && scene === 'beach') return NORTH_PHOTOS.filter((p) => JOB_PHOTOS[p])
  for (const [s, re, photos] of NARROW) if (s === scene && re.test(t)) return photos.filter((p) => JOB_PHOTOS[p])
  return (SCENE_PHOTOS[scene] ?? SCENE_PHOTOS['snow-village']).filter((p) => JOB_PHOTOS[p])
}

/** What job_post.photo holds (00040). */
export type StoredPhotoPick = { v: number; scene: Scene; family: SceneFamily; slug: string; by: SceneResult['by'] }

export type PhotoJob = SceneInput & { id: string }

/** The scene and default photo for a job: computed at scrape/backfill time and stored in job_post.photo. */
export function buildPhotoPick(job: PhotoJob): StoredPhotoPick {
  const { scene, family, by, title } = classifyScene(job)
  const region = scene === 'beach' || scene === 'sport' || scene === 'cruise' ? beachRegion(job) : 'med'
  const bucket = scenePhotos(scene, title, region)
  const slug = bucket.length ? bucket[hash(job.id) % bucket.length] : 'snow-village-peaks'
  return { v: PHOTO_PICK_VERSION, scene, family, slug, by }
}

/** A stored pick, when it is current and names a photo we have; else null (recompute). */
export function storedPhotoPick(raw: unknown): StoredPhotoPick | null {
  if (!raw || typeof raw !== 'object') return null
  const p = raw as Partial<StoredPhotoPick>
  if (p.v !== PHOTO_PICK_VERSION || typeof p.slug !== 'string' || !JOB_PHOTOS[p.slug] || typeof p.scene !== 'string' || !(SCENES as readonly string[]).includes(p.scene)) return null
  return { v: p.v, scene: p.scene as Scene, family: (p.family ?? SCENE_FAMILY[p.scene as Scene]) as SceneFamily, slug: p.slug, by: (p.by ?? 'world') as SceneResult['by'] }
}

/** The default photo slug for a job (title-only when nothing is stored: cheap enough for a request). */
export function defaultPhotoSlug(job: PhotoJob & { photo?: unknown }): string {
  return (storedPhotoPick(job.photo) ?? buildPhotoPick({ ...job, description: null })).slug
}

/** The photos a job of this kind can get (compat with the 27 Dec API: world + role + title). */
export function defaultPhotoBucket(job: Omit<PhotoJob, 'id'>): string[] {
  return scenePhotos(classifyScene(job).scene, job.title, beachRegion(job))
}

// ---------------------------------------------------------------------------
// Employer covers by scene family
// ---------------------------------------------------------------------------

/**
 * What the employer covers on the board show, reviewed by eye on 29 Dec 2026
 * (work/v7/images/covers/sheet.jpg). A cover stands in for a job's photo only
 * when its family fits the job's (a Vail ski cover never sits on a summer
 * role, Mark Warner's windsurf never on a ski chalet). Keyed by host + path
 * prefix. Covers not listed here count as fitting their employer's usual
 * world (the scraper's world for the job), as before.
 */
export const COVER_FAMILY: [string, SceneFamily][] = [
  ['1.cdn.markwarner.co.uk/dynamic-images/11000-11999/11970/', 'sea'],
  ['www.mrapple.com/sites/default/files/', 'land'],
  ['www.stovepipedeathvalley.com/', 'summer'],
  ['lodgenspiseri.no/wp-content/uploads/2021/12/middag.jpg', 'any'],
  ['maison-bouvier.com/_astro/', 'any'],
  ['assets.nisade.com/accommodation/', 'any'],
]

/**
 * Covers we store ourselves after reviewing them by eye carry their family in
 * the file name: profile-images/companies/<id>/cover/<family>-<hash>.webp
 * (30 Dec 2026 banner pass). auto-<hash> (the enricher's unreviewed copies)
 * has no family.
 */
const STORED_COVER_FAMILY = /\/profile-images\/companies\/[^/]+\/cover\/(snow|sea|summer|land|road|any)-[0-9a-f]{8,}\.[a-z]+$/

/** The family of an employer cover, or null when it isn't one we have reviewed. */
export function coverFamily(url: string | null | undefined): SceneFamily | null {
  const hp = hostPath(url ?? '')
  if (!hp) return null
  const stored = hp.match(STORED_COVER_FAMILY)
  if (stored) return stored[1] as SceneFamily
  for (const [prefix, fam] of COVER_FAMILY) if (hp.startsWith(prefix)) return fam
  return null
}

/** World -> the family a cover is assumed to show when it isn't reviewed. */
export const WORLD_FAMILY: Record<World, SceneFamily> = {
  snow: 'snow',
  sea: 'sea',
  mountain_summer: 'summer',
  land: 'land',
  on_the_road: 'road',
}
