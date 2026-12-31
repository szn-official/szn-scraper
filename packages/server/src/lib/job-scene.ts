// What a job's photo should show (29 Dec 2026).
//
// Every job gets one SCENE: the kind of place and work a photo of it should
// show (a ski school, a superyacht, a flotilla, a beach resort, an orchard…).
// The scene picks the job's default photo, and decides whether the
// employer's cover or the resort's photo may stand in for it: a multi-sector
// employer (Neilson, TUI, Mark Warner, Hill Robinson…) has one cover, usually
// from one side of its business, and a ski photo must never sit on a
// sailing or beach role.
//
// Signals, strongest first:
//   1. the title          ("Flotilla Skipper", "Chief Stewardess 45m M/Y")
//   2. the description    (keyword weights over the first few thousand chars)
//   3. the place          (a ski resort we know; Alaska; the Maldives…)
//   4. the employer       (EMPLOYER_SCENES: what it hires for by default)
//   5. the job's world    (job_post.world, set by the scraper's classifier)
// Then the role inside that context picks the scene (a chef in a chalet gets
// the kitchen, a chef on a 40 m yacht gets the yacht).
//
// Pure and deterministic, no I/O. Run at scrape/backfill time and stored in
// job_post.photo (00040) with PHOTO_PICK_VERSION; the web app only falls back
// to classifyScene() on the title when the stored pick is missing or stale.

import type { SeasonKind, World } from './worlds.js'

export const SCENES = [
  'snow-school', // ski / snowboard instructors, ski school, kids on snow
  'snow-ops', // lifts, patrol, grooming, mountain ops, snow maintenance
  'snow-chalet', // chalet hosts, hotel and bar work in a ski resort
  'snow-village', // anything else in a ski resort
  'yacht', // superyacht crew: deck, interior, engineering, galley
  'sailing', // flotillas, charter bases, skippers, sailing schools, marinas
  'watersports', // windsurf, kite, waterski, paddle, dinghy instructors
  'dive', // dive instructors and centres
  'beach', // beach clubs and resorts: hotel, F&B, kids, reception, spa
  'cruise', // cruise and expedition ships
  'sport', // tennis, golf, fitness, yoga, bike guides at resorts
  'summer-mountain', // summer in the mountains: parks, lodges, lakes, trails
  'wilderness', // Alaska and Yukon: lodges, rail, motorcoach, Denali
  'orchard', // fruit picking, packhouses
  'vineyard', // vintage, cellar, winery
  'cattle', // stations, stock work
  'wildfire', // wildland fire crews: fire services, helitack, lookouts, airtanker bases
  'hostel', // hostels and campsites
  'tour', // tour leaders, reps, excursions
  'kitchen', // chefs and kitchen porters where the setting adds nothing
  'villa', // private estates, villas, luxury hotel interiors (not snow)
] as const
export type Scene = (typeof SCENES)[number]

/** The broad family a scene belongs to: what a cover or a place photo must match. */
export type SceneFamily = 'snow' | 'sea' | 'summer' | 'land' | 'road' | 'any'

export const SCENE_FAMILY: Record<Scene, SceneFamily> = {
  'snow-school': 'snow',
  'snow-ops': 'snow',
  'snow-chalet': 'snow',
  'snow-village': 'snow',
  yacht: 'sea',
  sailing: 'sea',
  watersports: 'sea',
  dive: 'sea',
  beach: 'sea',
  cruise: 'sea',
  sport: 'any',
  'summer-mountain': 'summer',
  wilderness: 'summer',
  orchard: 'land',
  vineyard: 'land',
  cattle: 'land',
  wildfire: 'land',
  hostel: 'road',
  tour: 'road',
  kitchen: 'any',
  villa: 'any',
}

/** The setting a job is in, before its role is looked at. */
type Context = 'snow' | 'yacht' | 'cruise' | 'sailing' | 'beach' | 'summer' | 'wilderness' | 'orchard' | 'vineyard' | 'cattle' | 'wildfire' | 'hostel' | 'tour' | 'villa'

const CONTEXT_FAMILY: Record<Context, SceneFamily> = {
  snow: 'snow', yacht: 'sea', cruise: 'sea', sailing: 'sea', beach: 'sea', summer: 'summer', wilderness: 'summer',
  orchard: 'land', vineyard: 'land', cattle: 'land', wildfire: 'land', hostel: 'road', tour: 'road', villa: 'any',
}

/** " chef de partie yacht " (accents stripped, punctuation as spaces, padded). */
export function foldText(s: string | null | undefined): string {
  return (
    ' ' +
    (s ?? '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/&amp;/g, ' ')
      .replace(/[^a-z0-9]+/g, ' ')
      .trim() +
    ' '
  )
}

// ---------------------------------------------------------------------------
// Context from text
// ---------------------------------------------------------------------------

/**
 * Title words that name the setting outright. Order matters: the first match
 * wins, so the narrow ones (a dive centre, a flotilla, a yacht) come before
 * the broad ones (beach, ski).
 */
const TITLE_CONTEXT: [RegExp, Context][] = [
  // Wildland fire crews (30 Dec 2026): before everything, a "Helitack Crew Member" is not a heli-ski job.
  [/ (wildland|wildfire|wildfires|forest fire|fire ?rangers?|fire ?fighters?|fire crew|helitac?k|rapattack|parattack|initial attack|hotshots?|smoke ?jumpers?|fire lookout|lookout observer|detection aide|air ?tanker|airtanker base|pompiers? forestiers?|aeropointeur) /, 'wildfire'],
  [/ (private estate|estate manager|villa manager|household|private residence|butler) /, 'villa'],
  [/ (m y|s y|my|sy|mega ?yacht|super ?yacht|yacht|yachts|deck ?hands?|bosun|stew|stews|stewardess|steward|chief officer|first mate|second mate|2nd officer|3rd officer|oow|eto|avit|sole engineer|chief engineer|tender driver|private charter|charter yacht|\d+ ?m private|\d+ ?m charter|\d+ ?m\+?|rotational) /, 'yacht'],
  [/ (cruise|cruises|ship|ships|shipboard|onboard|passenger ship|expedition ship|expedition team|expedition guide|vessel|riverboat) /, 'cruise'],
  [/ (flotilla|bareboat|skipper|skippers|catamaran|gulet|sailing|sail|marina|base technician|base manager|base host|cruising instructor|yacht ?master|dock) /, 'sailing'],
  [/ (denali|alaska|alaskan|yukon|fairbanks|skagway|juneau|ketchikan|anchorage|talkeetna|motorcoach|coach driver|rail|railroad|dome car) /, 'wilderness'],
  [/ (vineyard|vintage|winery|wine|cellar|cellarhand|grapes?|viticulture|vinarchy) /, 'vineyard'],
  [/ (cattle|station hands?|stockman|stockmen|stock ?person|jackaroo|jillaroo|livestock|feedlot|mustering|ringer|pastoral) /, 'cattle'],
  [/ (orchard|apple|apples|kiwifruit|kiwi|fruit|picker|pickers|picking|packhouse|pack ?house|packer|packers|harvest|berry|berries|blueberr\w*|thinning|pruning|farm ?hand|farm ?worker|tractor) /, 'orchard'],
  [/ (hostel|hostels|yha|campsite|camp ?site|campground|holiday park|glamping) /, 'hostel'],
  [/ (beach|beach club|beachfront|lifeguard|pool attendant|adakoy|messini|vounaki|levante|ravenala|watersports?|water sports?|kitesurf\w*|windsurf\w*|wakeboard\w*|waterski\w*|paddle ?board\w*|sup|kayak\w*|dinghy|dinghies|dive|diving|divemaster|scuba|snorkel\w*|padi|tauch\w*|marine biologist|surf|surfing) /, 'beach'],
  [/ (ski|skis|skiing|snowboard\w*|snowsports?|snow ?sport|chalet|chalets|lift|lifts|liftie|chairlift|gondola|ropeway|piste|ski patrol|patroller|groomer|grooming|snowcat|snowmak\w*|snow maker|dameur|moniteur|skilehrer|heli ?ski\w*|apres|winter season|winter 26|winter 2026|ski season) /, 'snow'],
  [/ (hiking|hike|trail|trails|national park|mountain bike|mtb|bike park|summer camp|lake|lakes|lodge) /, 'summer'],
  [/ (tour leader|tour guide|tour manager|tour director|trip leader|trip coordinator|excursion\w*|holiday rep|resort rep|hotel representative|rep|reps|guide|guides|guiding) /, 'tour'],
]

/** Description words and their weight for each setting (summed; the strongest setting wins). */
const DESC_WEIGHTS: Partial<Record<Context, [RegExp, number][]>> = {
  yacht: [[/ (superyacht|super yacht|motor yacht|m y|yacht crew|on board the yacht|aboard|stcw|eng1|deckhand|stewardess|tender) /g, 3], [/ (yacht|yachts|crew) /g, 1]],
  cruise: [[/ (cruise ship|cruise line|passenger ship|expedition ship|shipboard|ship s|onboard the ship|at sea) /g, 3], [/ (cruise|ship|vessel|guests on board) /g, 1]],
  sailing: [[/ (flotilla|bareboat|skipper|catamaran|sailing holidays?|charter base|marina|rya|day skipper) /g, 3], [/ (sailing|sail|boats?) /g, 1]],
  beach: [[/ (beach club|beach resort|beachfront|watersports|water sports|lifeguard|swimming pool|all inclusive|island|kids club|mini club) /g, 3], [/ (beach|sea|sun|summer 2027|summer season|greece|croatia|turkey|maldives|mauritius|caribbean|mediterranean) /g, 1]],
  snow: [[/ (ski resort|ski school|ski season|winter season|ski pass|lift pass|chalet|chalets|snowboard|piste|slopes|apres ski|ski in ski out) /g, 3], [/ (ski|skiing|snow|winter|mountain resort|alps|alpine) /g, 1]],
  summer: [[/ (national park|summer season|hiking|mountain biking|bike park|lake|lodge|trails?) /g, 2], [/ (summer|mountains?|outdoor|outdoors) /g, 1]],
  wilderness: [[/ (alaska|denali|yukon|fairbanks|skagway|juneau|ketchikan|talkeetna|anchorage|glacier bay) /g, 3]],
  vineyard: [[/ (vineyard|vintage|winery|wine|cellar|grape|grapes|viticulture) /g, 2]],
  orchard: [[/ (orchard|fruit|apples?|kiwifruit|pick|picking|packhouse|pack house|harvest|berries) /g, 2]],
  cattle: [[/ (cattle|station|stock|livestock|mustering|feedlot|horse|horses) /g, 2]],
  hostel: [[/ (hostel|hostels|campsite|holiday park|dorm|dorms) /g, 2]],
  wildfire: [[/ (wildfire|wildfires|wildland|fire season|fire crew|firefighting|wfpat|initial attack|helitack|fire line|fireline) /g, 2]],
  tour: [[/ (tour leader|tour guide|excursions?|holiday reps?|transfers|guests on tour) /g, 2]],
  villa: [[/ (private estate|villa|household|principal|residence) /g, 2]],
}

const DESC_LIMIT = 6000

/** Settings a description may choose for a job of each world. */
const DESC_ALLOWED: Record<World, Context[]> = {
  snow: ['snow'],
  sea: ['yacht', 'cruise', 'sailing', 'beach', 'villa'],
  mountain_summer: ['summer', 'wilderness', 'cruise'],
  land: ['orchard', 'vineyard', 'cattle', 'wildfire'],
  on_the_road: ['tour', 'hostel', 'beach', 'summer', 'wilderness', 'snow'],
}

function count(text: string, re: RegExp): number {
  re.lastIndex = 0
  let n = 0
  while (re.exec(text)) {
    n++
    re.lastIndex-- // keep the shared trailing space for the next match
  }
  return n
}

/** The setting a description is mostly about, when it is clear (score ≥ 4 and ahead of the next by half). */
function descriptionContext(description: string): Context | null {
  const text = foldText(description.slice(0, DESC_LIMIT))
  let best: Context | null = null
  let bestScore = 0
  let second = 0
  for (const [ctx, rules] of Object.entries(DESC_WEIGHTS) as [Context, [RegExp, number][]][]) {
    let score = 0
    for (const [re, w] of rules) score += count(text, re) * w
    if (score > bestScore) {
      second = bestScore
      bestScore = score
      best = ctx
    } else if (score > second) second = score
  }
  return bestScore >= 4 && bestScore >= second * 1.5 ? best : null
}

/** Places that set the scene on their own (the job's place, resort or country). */
const PLACE_CONTEXT: [RegExp, Context][] = [
  [/ (alaska|yukon|denali|fairbanks|skagway|juneau|ketchikan|anchorage|talkeetna) /, 'wilderness'],
  [/ (maldives|mauritius|seychelles|caribbean|greek|bvi|british virgin islands|bahamas|greece|croatia|cyprus|malta|turkey|egypt|cape verde|thailand|bali|fiji|tahiti|ibiza|mallorca|majorca|menorca|sardinia|sicily|corfu|crete|kos|rhodes|lefkada|zakynthos) /, 'beach'],
]

// ---------------------------------------------------------------------------
// Employers: what each hires for when a role doesn't say
// ---------------------------------------------------------------------------

/**
 * Employers whose roles all sit in one setting unless the title says
 * otherwise. Keyed by folded name (substring). Multi-sector employers are
 * the point: Neilson and Mark Warner run beach clubs and ski chalets, TUI
 * runs clubs and reps, Hill Robinson places yacht crew and estate staff.
 */
export const EMPLOYER_CONTEXT: [RegExp, Context][] = [
  [/ (hill robinson|wilsonhalligan|wilson halligan|bluewater|ypi crew|viking recruitment) /, 'yacht'],
  [/ ritz carlton yacht collection /, 'cruise'],
  // Ferries and small expedition ships (Australia, 30 Dec 2026): a deckhand there is not superyacht crew.
  [/ (sealink|kelsian|spirit of tasmania|coral expeditions) /, 'cruise'],
  [/ (holland america|princess cruises|alaska tour) /, 'wilderness'],
  [/ (sunsail|the moorings|moorings|travelopia|nautilus yachting|dream yacht) /, 'sailing'],
  [/ (neilson|mark warner|peligoni|pulse hotels|tui|robinson|club med|sandals|ikos) /, 'beach'],
  [/ (yha|hostelling|generator hostels) /, 'hostel'],
  [/ (vinarchy|treasury wine|pernod|accolade wines) /, 'vineyard'],
  [/ (mr apple|costa group|seeka|t g global|mulgowie|zespri) /, 'orchard'],
  [/ (aaco|australian agricultural|stanbroke|consolidated pastoral) /, 'cattle'],
  // Provincial and state fire services hire nothing but fire season work.
  [/ (alberta wildfire|bc wildfire|manitoba wildfire|sopfeu|fireranger|wildfire service|forest fire management|cal fire) /, 'wildfire'],
]

function employerContext(companyName: string | null | undefined): Context | null {
  const name = foldText(companyName)
  for (const [re, ctx] of EMPLOYER_CONTEXT) if (re.test(name)) return ctx
  return null
}

const WORLD_CONTEXT: Record<World, Context> = {
  snow: 'snow',
  sea: 'beach',
  mountain_summer: 'summer',
  land: 'orchard',
  on_the_road: 'tour',
}

// ---------------------------------------------------------------------------
// Role inside a setting
// ---------------------------------------------------------------------------

const R = {
  kitchen: / (chef|chefs|cook|cooks|commis|sous|cdp|chef de partie|kitchen|kp|porter|pastry|baker|plongeur|dishwasher|lantzas|mageiras|plonge|cuisinier|koch) /,
  dive: / (dive|diving|divemaster|scuba|padi|tauch\w*|snorkel\w*|marine biologist) /,
  watersports: / (watersports?|water sports?|wassersport\w*|kitesurf\w*|kite|windsurf\w*|wing ?foil\w*|wakeboard\w*|waterski\w*|water ski\w*|paddle ?board\w*|sup|kayak\w*|dinghy|dinghies|sailing instructor|surf|surfing|power boat|safety boat|boat driver|rib driver|waterfront) /,
  sport: / (tennis\w*|tennist\w*|padel|racket|golf|golfer|fitness|personal trainer|pt|yoga|pilates|gym|bike guide|cycling guide|mountain bike|mtb|swim instructor|swimming instructor|swim teacher|swim coach|clubtraining\w*|club training|trainingsmanager) /,
  snowSchool: / (ski instructor|ski teacher|snowboard\w*|snowsports? instructor|ski school|ski pro|moniteur|skilehrer|instructor|instructors|coach|coaches|kids ski|ski and ride school|ski ride school|children s ski) /,
  snowOps: / (lift|lifts|liftie|chairlift|gondola|ropeway|patrol|patroller|groomer|grooming|snowcat|snowmak\w*|snow maker|dameur|mountain operations?|mountain ops|terrain park|avalanche|piste|slope|snow safety|vehicle maintenance|mechanic|electrician|technician|maintenance|facilities|operator|operations) /,
  hospitality: / (chalet|host|hostess|housekeep\w*|housekeeper|room attendant|cleaner|reception\w*|front desk|front office|concierge|guest services?|guest relations|night porter|bar|barista|bartender|server|waiter|waitress|waiting|restaurant|f b|food and beverage|hotel|nanny|childcare|creche|kids club|spa|therap\w*|massage) /,
}

function snowScene(t: string, season: SeasonKind | null | undefined): Scene {
  // A ski resort's summer job (bike park, golf, lake) is a summer job.
  if (season === 'summer_north' || season === 'summer_south') return R.sport.test(t) ? 'sport' : 'summer-mountain'
  if (R.kitchen.test(t)) return 'kitchen'
  // Children on snow are the ski school's picture (kids' club, nursery, nanny).
  if (R.snowSchool.test(t) || / (child care|childcare|children s|kids|nanny|nannies|creche|nursery) /.test(t)) return 'snow-school'
  if (R.hospitality.test(t)) return 'snow-chalet'
  if (R.snowOps.test(t)) return 'snow-ops'
  return 'snow-village'
}

function seaScene(ctx: Context, t: string): Scene {
  if (R.dive.test(t)) return 'dive'
  if (ctx === 'yacht') return 'yacht' // galley, interior, deck: the yacht is the picture
  if (ctx === 'cruise') return 'cruise'
  if (R.watersports.test(t) && !/ (yacht ?master|cruising instructor) /.test(t)) return 'watersports'
  if (ctx === 'sailing') return 'sailing'
  if (R.sport.test(t)) return 'sport'
  if (R.kitchen.test(t)) return 'kitchen'
  return 'beach'
}

function sceneFor(ctx: Context, t: string, season: SeasonKind | null | undefined): Scene {
  switch (ctx) {
    case 'snow':
      return snowScene(t, season)
    case 'yacht':
    case 'cruise':
    case 'sailing':
    case 'beach':
      return seaScene(ctx, t)
    case 'summer':
      if (R.sport.test(t)) return 'sport'
      return R.kitchen.test(t) ? 'kitchen' : 'summer-mountain'
    case 'wilderness':
      return 'wilderness'
    case 'orchard':
    case 'vineyard':
    case 'cattle':
    case 'wildfire':
      return ctx
    case 'hostel':
      return 'hostel'
    case 'tour':
      if (R.dive.test(t)) return 'dive'
      if (R.watersports.test(t)) return 'watersports'
      if (R.sport.test(t)) return 'sport'
      if (R.kitchen.test(t)) return 'kitchen'
      // TUI / Robinson club roles are at beach resorts; reps and guides tour.
      // Tour drivers (Intrepid) and festival crews (Stoke Travel) are on the road too.
      return / (rep|reps|representative|guide|guides|guiding|leader|excursion\w*|tour|trip|coordinator|driver|drivers|festival\w*) /.test(t) ? 'tour' : 'beach'
    case 'villa':
      return R.kitchen.test(t) ? 'kitchen' : 'villa'
  }
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

export type SceneInput = {
  title?: string | null
  /** Plain or HTML description; only the first few thousand characters are read. */
  description?: string | null
  /** The job's place: location name, resort, country (any of them, joined). */
  place?: string | null
  companyName?: string | null
  world?: World | null
  season?: SeasonKind | null
  /** sznapp.job_category id (helps when the title is bare, e.g. "Instructor"). */
  categoryId?: string | null
}

export type SceneResult = {
  scene: Scene
  family: SceneFamily
  by: 'title' | 'description' | 'place' | 'employer' | 'world'
  /** The title the scene was read from (the description's first line when the title was bare). */
  title: string
}

const CATEGORY_HINT: Record<string, string> = {
  'ski-instructor': ' ski instructor ',
  'snowboard-instructor': ' snowboard instructor ',
  'lift-operator': ' lift ',
  'ski-patrol': ' patrol ',
  'mountain-operations': ' mountain operations ',
  'chalet-hosting': ' chalet host ',
  'deck-crew': ' deckhand ',
  watersports: ' watersports ',
  'chef---kitchen': ' chef ',
  'bar-staff': ' bar ',
  housekeeping: ' housekeeping ',
  'guest-services': ' guest services ',
  'hospitality---f-b': ' restaurant ',
  childcare: ' childcare ',
  'spa-wellness': ' spa ',
  'farm-harvest': ' harvest ',
  'wildland-firefighting': ' wildfire ',
}

/** The scene a job's photo should show (see the file header for the order of signals). */
/** Titles that say nothing (a scraper took the page heading): read the description's first line instead. */
const BARE_TITLE = /^\s*(job details?|job|vacancy|vacancies|position|role|apply now|careers?)\s*$/i

export function classifyScene(job: SceneInput): SceneResult {
  const rawTitle = job.title && BARE_TITLE.test(job.title) && job.description ? job.description.replace(/<[^>]+>/g, ' ').trim().split(/\n/)[0].slice(0, 140) : job.title
  const title = foldText(rawTitle)
  // The category only helps the role step, never the setting: scraped
  // categories mislabel (a tennis coach filed under ski instructor).
  const role = title + (job.categoryId && CATEGORY_HINT[job.categoryId] && title.trim().split(' ').length <= 2 ? CATEGORY_HINT[job.categoryId] : ' ')
  const world = job.world ?? 'snow'

  let ctx: Context | null = null
  let by: SceneResult['by'] = 'world'
  for (const [re, c] of TITLE_CONTEXT) {
    if (re.test(title)) {
      ctx = c
      by = 'title'
      break
    }
  }
  // "Yacht master instructor" and "Rotational deckhand" are sailing/yacht; a
  // bare "16m" in a snow job is a length, not a boat: the boat words need a
  // sea world or a sea employer to count.
  if (ctx === 'yacht' && world !== 'sea' && !/ (yacht|yachts|m y|s y|stew\w*|deck ?hands?|bosun) /.test(title)) ctx = null
  // "lake"/"lodge"/"trail" and the rep words are weak: a ski resort's lodge is snow.
  if ((ctx === 'summer' || ctx === 'tour') && world === 'snow' && job.season !== 'summer_north' && job.season !== 'summer_south') ctx = null

  // Title words that only mean something in their own world: a wine waiter
  // at a ski hotel is not a vineyard job, a ski resort lifeguard is not a
  // beach job, a "rail" in a terrain park is not the Alaska Railroad, a villa
  // butler is not a ski butler.
  if ((ctx === 'vineyard' || ctx === 'orchard' || ctx === 'cattle') && world !== 'land' && !employerContext(job.companyName)) ctx = null
  // "Fire Safety Officer" at a ski hotel is not a fire crew: the fire words need the land world or a fire service.
  if (ctx === 'wildfire' && world !== 'land' && employerContext(job.companyName) !== 'wildfire') ctx = null
  if ((ctx === 'beach' || ctx === 'villa') && world === 'snow') ctx = null
  if (ctx === 'wilderness' && world === 'snow' && !/ (alaska|alaskan|yukon|denali) /.test(title)) ctx = null
  // A lift in the summer world is a bike park's lift.
  const summerJob = world === 'mountain_summer' || job.season === 'summer_north' || (job.season === 'summer_south' && world === 'snow')
  if (ctx === 'snow' && summerJob && !/ (ski|skis|skiing|snow\w*|chalet|chalets|winter) /.test(title)) ctx = 'summer'

  if (!ctx && job.description) {
    const d = descriptionContext(job.description)
    // The description can move a job only within settings its world allows:
    // a ski resort's listing mentions lodges, stock rooms and lakes.
    if (d && DESC_ALLOWED[(job.season === 'summer_north' || job.season === 'summer_south') && world === 'snow' ? 'mountain_summer' : world].includes(d)) {
      ctx = d
      by = 'description'
    }
  }
  const emp = employerContext(job.companyName)
  // An employer that only works in one setting beats a vague description
  // (Hill Robinson's estates still say "estate" in the title), and Alaska's
  // tour operator beats the generic "driver guide" / "lodge" title words.
  if (emp && (by !== 'title' || (emp === 'wilderness' && ctx !== 'cruise') || ctx === 'summer' || (emp === 'cruise' && ctx === 'yacht'))) {
    ctx = emp
    by = 'employer'
  }
  if (!ctx) {
    // Place names, in the title ("Bar Staff – Croatia Summer 2027") or the job's place.
    const place = title + foldText(job.place)
    for (const [re, c] of PLACE_CONTEXT) {
      if (re.test(place)) {
        ctx = c
        by = 'place'
        break
      }
    }
  }
  if (!ctx) {
    ctx = WORLD_CONTEXT[world] ?? 'snow'
    by = 'world'
  }
  const scene = sceneFor(ctx, role, job.season)
  return { scene, family: SCENE_FAMILY[scene] === 'any' ? CONTEXT_FAMILY[ctx] : SCENE_FAMILY[scene], by, title: rawTitle ?? '' }
}

/** True when a photo of `photoFamily` (an employer cover, a resort photo) can stand for a job of `jobFamily`. */
export function familyFits(photoFamily: SceneFamily | null | undefined, jobFamily: SceneFamily): boolean {
  if (!photoFamily) return false
  return photoFamily === 'any' || jobFamily === 'any' || photoFamily === jobFamily
}
