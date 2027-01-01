import { BOARD_REGIONS, inRegion, regionOfCountry } from "./regions.js";
import { WORLDS } from "./worlds.js";

// Filter options and counts for the job board, computed from a "facet cube".
//
// The server runs ONE grouped query over live jobs (GROUP BY category,
// country, resort) and sends the result as compact rows. From that cube the
// client can work out, for any combination of Role / Country / Resort picks:
//   - how many jobs each option would show (standard faceting: an option's
//     count applies every OTHER filter, not its own), and
//   - the total for the current picks ("Show N jobs"),
// without another request. Search and employer are applied server-side when
// the cube is built (jobPost.facets input), so counts stay exact for those too.
//
// Country and resort are the job's EFFECTIVE values: its location row when it
// has one, else the resort/country the scraper recorded in meta (most
// scraped North American jobs have no location row). The board's list query
// filters on the same expressions, so the counts here match the list.

export type FacetCategory = { id: string; name: string };
export type FacetResort = {
  name: string;
  country: string | null;
  /** /places/{slug} page when the resort has a location row. */
  slug: string | null;
  /** Location row id (lets old ?location=<id> links map to a resort). */
  locationId: string | null;
  heroImage: string | null;
};

/**
 * Perks counted in the cube, in bit order: a row's 5th column has bit i set
 * when its jobs state FACET_PERKS[i] (job_post.perks). The Filters sheet's
 * "Included" chips read their counts from it, so adding a perk here is all
 * the counting needs. Keep in step with the web's PERK_FILTERS.
 */
export const FACET_PERKS = [
  'accommodation', 'lift_pass', 'meals', 'pay', 'ski_lessons', 'gear', 'discounts',
  'transport', 'visa', 'bonus', 'insurance', 'paid_leave', 'retirement', 'tips',
] as const;
export type FacetPerk = (typeof FACET_PERKS)[number];

/**
 * [categoryIdx, countryIdx, resortIdx, count, perkMask?, worldIdx?, seasonIdx?, languageIdx?];
 * -1 = none. languageIdx (v5, 29 Dec 2026) indexes the cube's `languages`
 * (job_post.language codes, NULL read as 'en'). worldIdx indexes WORLDS (lib/worlds), seasonIdx the cube's
 * `seasons` (board season keys, lib/seasons). Cubes built before v4 have no
 * world/season columns (and were narrowed by them on the server).
 */
export type FacetRow =
  | [number, number, number, number]
  | [number, number, number, number, number]
  | [number, number, number, number, number, number, number]
  | [number, number, number, number, number, number, number, number];

export type FacetCube = {
  categories: FacetCategory[];
  countries: string[];
  resorts: FacetResort[];
  rows: FacetRow[];
  /** Bit order of the rows' perk masks (absent on cubes built before perks were counted). */
  perks?: readonly string[];
  /** World order of the rows' 6th column (WORLDS; absent before v4). */
  worlds?: readonly string[];
  /** Board season keys the rows' 7th column indexes (absent before v4). */
  seasons?: string[];
  /** Language codes the rows' 8th column indexes (absent before v5). */
  languages?: string[];
  total: number;
  /** Distinct employers behind those jobs (the home hero's "from N employers"). */
  employers?: number;
};

export const EMPTY_CUBE: FacetCube = { categories: [], countries: [], resorts: [], rows: [], total: 0, employers: 0 };

export type FacetSelection = {
  categoryIds: string[];
  country: string[];
  resorts: string[];
  /** Region ids (lib/regions). Where is one filter: regions, countries and resorts add up (OR). */
  regions?: string[];
  /** Worlds (lib/worlds), any of them. Counted from the cube's world column. */
  worlds?: string[];
  /** One board season key (lib/seasons), counted from the cube's season column. */
  season?: string;
  /** Languages the ad is written in (job_post.language codes), any of them. */
  languages?: string[];
};

export type FacetOption = {
  value: string;
  label: string;
  count: number;
  selected: boolean;
  country?: string | null;
  /** Categories: the world most of its jobs are in (for the picks), to group roles by. */
  world?: string;
};

export type FacetResult = {
  /** Jobs matching every pick (excluding search/employer, already in the cube). */
  total: number;
  categories: FacetOption[];
  countries: FacetOption[];
  resorts: FacetOption[];
  /** Board regions with jobs for the other picks (or picked), in BOARD_REGIONS order. */
  regions: FacetOption[];
  /** Worlds with jobs for the other picks (or picked), in WORLDS order (empty on a pre-v4 cube). */
  worlds: FacetOption[];
  /** Jobs per board season key for the other picks (empty on a pre-v4 cube). */
  seasons: Record<string, number>;
  /** Languages with jobs for the other picks (or picked), most jobs first (empty on a pre-v5 cube). */
  languages: FacetOption[];
};

/** Raw grouped row from SQL (before compacting). */
export type RawFacetRow = {
  category_id: string | null;
  category_name: string | null;
  country: string | null;
  resort: string | null;
  slug: string | null;
  location_id: string | null;
  hero_image: string | null;
  /** Perk mask (bits in FACET_PERKS order). */
  pm?: number | bigint | null;
  /** Effective world (coalesce(world, 'snow')). */
  world?: string | null;
  /** Board season key (seasonKeySql). */
  season_key?: string | null;
  /** Effective language (coalesce(language, 'en')). */
  language?: string | null;
  n: number | bigint;
};

/** Compact grouped SQL rows into a cube (dictionaries + index rows). */
export function buildCube(raw: RawFacetRow[]): FacetCube {
  const catIdx = new Map<string, number>();
  const ctyIdx = new Map<string, number>();
  const resIdx = new Map<string, number>();
  const seaIdx = new Map<string, number>();
  const lanIdx = new Map<string, number>();
  const cube: FacetCube = { categories: [], countries: [], resorts: [], rows: [], perks: FACET_PERKS, worlds: WORLDS, seasons: [], languages: [], total: 0 };
  // Merge rows that collapse to the same key (e.g. a resort name with and
  // without a location row).
  const merged = new Map<string, FacetRow>();

  for (const r of raw) {
    const n = Number(r.n) || 0;
    if (n <= 0) continue;
    let c = -1;
    if (r.category_id && r.category_name) {
      c = catIdx.get(r.category_id) ?? -1;
      if (c < 0) {
        c = cube.categories.push({ id: r.category_id, name: r.category_name }) - 1;
        catIdx.set(r.category_id, c);
      }
    }
    const countryName = clean(r.country);
    let k = -1;
    if (countryName) {
      k = ctyIdx.get(countryName) ?? -1;
      if (k < 0) {
        k = cube.countries.push(countryName) - 1;
        ctyIdx.set(countryName, k);
      }
    }
    const resortName = clean(r.resort);
    let s = -1;
    // A "resort" that is just the country name is no resort.
    if (resortName && resortName !== countryName) {
      const key = resortKey(resortName);
      s = resIdx.get(key) ?? -1;
      if (s < 0) {
        s = cube.resorts.push({ name: resortName, country: countryName, slug: null, locationId: null, heroImage: null }) - 1;
        resIdx.set(key, s);
      }
      const res = cube.resorts[s];
      if (!res.country && countryName) res.country = countryName;
      if (!res.slug && r.slug) res.slug = r.slug;
      if (!res.locationId && r.location_id) res.locationId = r.location_id;
      if (!res.heroImage && r.hero_image) res.heroImage = r.hero_image;
    }
    const pm = Number(r.pm ?? 0) || 0;
    const w = (WORLDS as readonly string[]).indexOf(r.world || "snow");
    let se = -1;
    const sk = clean(r.season_key);
    if (sk) {
      se = seaIdx.get(sk) ?? -1;
      if (se < 0) {
        se = cube.seasons!.push(sk) - 1;
        seaIdx.set(sk, se);
      }
    }
    const lk = clean(r.language) ?? "en";
    let la = lanIdx.get(lk) ?? -1;
    if (la < 0) {
      la = cube.languages!.push(lk) - 1;
      lanIdx.set(lk, la);
    }
    const key = `${c}|${k}|${s}|${pm}|${w}|${se}|${la}`;
    const prev = merged.get(key);
    if (prev) prev[3] += n;
    else merged.set(key, [c, k, s, n, pm, w, se, la]);
    cube.total += n;
  }
  cube.rows = Array.from(merged.values());
  return cube;
}

function clean(s: string | null | undefined): string | null {
  const t = (s ?? "").trim();
  return t ? t : null;
}

/** Case/space-insensitive resort identity. */
export function resortKey(name: string): string {
  // Accents and curly apostrophes folded (same as unaccent() in the SQL resort
  // filter, routers/jobPost/publicQueries.ts): "Val d'Isère" (scraper) and
  // "Val d'Isere" (old location row) are one resort, and either spelling in a
  // ?resort= link finds it.
  return name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[’‘]/g, "'")
    .replace(/ø/gi, "o")
    .replace(/æ/gi, "ae")
    .replace(/œ/gi, "oe")
    .replace(/ł/gi, "l")
    .replace(/đ/gi, "d")
    .replace(/ß/g, "ss")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}

/** Which optional columns a cube carries. */
function columns(cube: FacetCube): { world: boolean; season: boolean; language: boolean } {
  const len = cube.rows[0]?.length ?? 0;
  return { world: Boolean(cube.worlds) && len >= 7, season: Boolean(cube.seasons) && len >= 7, language: Boolean(cube.languages) && len >= 8 };
}

/**
 * The Where test for cube rows: regions, countries and resorts are one filter
 * (a job matches when it is in any picked place; no picks = anywhere).
 */
function placeMatcher(cube: FacetCube, sel: FacetSelection): (k: number, s: number, w: number) => boolean {
  const ctySel = new Set(sel.country);
  const resSel = new Set(sel.resorts.map(resortKey));
  const regSel = [...new Set(sel.regions ?? [])];
  if (ctySel.size + resSel.size + regSel.length === 0) return () => true;
  const worlds = cube.worlds ?? WORLDS;
  const ctyHit = cube.countries.map((c) => ctySel.has(c) || regSel.some((r) => inRegion(r, c)));
  const resHit = cube.resorts.map((r) => resSel.has(resortKey(r.name)));
  // A job with no country is in a region only "At sea" (sea world).
  const noCountryHit = worlds.map((w) => regSel.some((r) => inRegion(r, null, w)));
  return (k, s, w) => (k >= 0 ? ctyHit[k] : w >= 0 && noCountryHit[w]) || (s >= 0 && resHit[s]);
}

type RowTests = {
  cat: (c: number) => boolean;
  place: (k: number, s: number, w: number) => boolean;
  world: (w: number) => boolean;
  season: (se: number) => boolean;
  language: (la: number) => boolean;
};

function rowTests(cube: FacetCube, sel: FacetSelection): RowTests {
  const cols = columns(cube);
  const catSel = new Set(sel.categoryIds);
  const worlds = cube.worlds ?? WORLDS;
  const worldSel = new Set(sel.worlds ?? []);
  const seasonIdx = sel.season && cols.season ? cube.seasons!.indexOf(sel.season) : null;
  const langSel = new Set(sel.languages ?? []);
  return {
    cat: (c) => catSel.size === 0 || (c >= 0 && catSel.has(cube.categories[c].id)),
    place: placeMatcher(cube, sel),
    // A pre-v4 cube was already narrowed by world/season on the server.
    world: (w) => !cols.world || worldSel.size === 0 || (w >= 0 && worldSel.has(worlds[w])),
    season: (se) => seasonIdx === null || (se >= 0 && se === seasonIdx),
    // A pre-v5 cube has no language column: a language pick can't narrow it (the list still does).
    language: (la) => !cols.language || langSel.size === 0 || (la >= 0 && langSel.has(cube.languages![la])),
  };
}

/**
 * Options with counts for every filter, given the current picks. Standard
 * faceting: an option's count applies every OTHER filter. Where (regions,
 * countries, resorts) is one filter, so a place's count is its jobs for the
 * other picks, whatever other places are picked (they add up).
 * Options with 0 jobs are dropped unless picked (so a pick can always be undone).
 */
export function computeFacets(cube: FacetCube, sel: FacetSelection): FacetResult {
  const catSel = new Set(sel.categoryIds);
  const ctySel = new Set(sel.country);
  const resSel = new Set(sel.resorts.map(resortKey));
  const regSel = new Set(sel.regions ?? []);
  const worldSel = new Set(sel.worlds ?? []);
  const cols = columns(cube);
  const worlds = cube.worlds ?? WORLDS;
  const t = rowTests(cube, sel);
  const ctyRegion = cube.countries.map((c) => regionOfCountry(c));
  const seaRegion = worlds.map((w) => regionOfCountry(null, w));

  const catCount = new Array<number>(cube.categories.length).fill(0);
  // Jobs per (category, world), for grouping roles by world.
  const catWorld = cube.categories.map(() => new Array<number>(worlds.length).fill(0));
  const ctyCount = new Array<number>(cube.countries.length).fill(0);
  const resCount = new Array<number>(cube.resorts.length).fill(0);
  const worldCount = new Array<number>(worlds.length).fill(0);
  const seasonCount = new Array<number>(cube.seasons?.length ?? 0).fill(0);
  const langCount = new Array<number>(cube.languages?.length ?? 0).fill(0);
  const regCount = new Map<string, number>();
  let total = 0;

  for (const row of cube.rows) {
    const [c, k, s, n] = row;
    const w = cols.world ? (row[5] ?? -1) : -1;
    const se = cols.season ? (row[6] ?? -1) : -1;
    const la = cols.language ? (row[7] ?? -1) : -1;
    const a = t.cat(c), b = t.place(k, s, w), d = t.world(w), e = t.season(se), g = t.language(la);
    if (a && b && d && e && g) total += n;
    if (b && d && e && g && c >= 0) {
      catCount[c] += n;
      if (w >= 0) catWorld[c][w] += n;
    }
    if (a && d && e && g) {
      if (k >= 0) {
        ctyCount[k] += n;
        const r = ctyRegion[k];
        if (r) regCount.set(r, (regCount.get(r) ?? 0) + n);
      } else if (w >= 0 && seaRegion[w]) {
        regCount.set(seaRegion[w]!, (regCount.get(seaRegion[w]!) ?? 0) + n);
      }
      if (s >= 0) resCount[s] += n;
    }
    if (a && b && e && g && w >= 0) worldCount[w] += n;
    if (a && b && d && g && se >= 0) seasonCount[se] += n;
    if (a && b && d && e && la >= 0) langCount[la] += n;
  }

  const byCountThenName = (x: FacetOption, y: FacetOption) => y.count - x.count || x.label.localeCompare(y.label);
  const homeWorld = (i: number): string | undefined => {
    let best = -1;
    for (let w = 0; w < worlds.length; w++) if (catWorld[i][w] > 0 && (best < 0 || catWorld[i][w] > catWorld[i][best])) best = w;
    return best >= 0 ? worlds[best] : undefined;
  };

  const categories: FacetOption[] = cube.categories
    .map((cat, i) => ({ value: cat.id, label: cat.name, count: catCount[i], selected: catSel.has(cat.id), world: homeWorld(i) }))
    .filter((o) => o.count > 0 || o.selected)
    .sort((x, y) => x.label.localeCompare(y.label));
  // Picked values the cube doesn't know (stale link) still show, with 0.
  for (const id of catSel) if (!categories.some((o) => o.value === id)) categories.push({ value: id, label: id, count: 0, selected: true });

  const countries = cube.countries
    .map((name, i) => ({ value: name, label: name, count: ctyCount[i], selected: ctySel.has(name) }))
    .filter((o) => o.count > 0 || o.selected)
    .sort(byCountThenName);
  for (const v of ctySel) if (!countries.some((o) => o.value === v)) countries.push({ value: v, label: v, count: 0, selected: true });

  const resorts = cube.resorts
    .map((r, i) => ({ value: r.name, label: r.name, count: resCount[i], selected: resSel.has(resortKey(r.name)), country: r.country }))
    .filter((o) => o.count > 0 || o.selected)
    .sort(byCountThenName);
  for (const v of sel.resorts) if (!resorts.some((o) => resortKey(o.value) === resortKey(v))) resorts.push({ value: v, label: v, count: 0, selected: true, country: null });

  // 'southern' (old links): counted as the southern-hemisphere countries.
  if (regSel.has("southern")) {
    let n = 0;
    cube.countries.forEach((c, i) => { if (inRegion("southern", c)) n += ctyCount[i]; });
    regCount.set("southern", n);
  }
  const regionList = regSel.has("southern") ? [...BOARD_REGIONS, { id: "southern" as const, label: "Southern hemisphere" }] : BOARD_REGIONS;
  const regions = regionList.map((r) => ({ value: r.id, label: r.label, count: regCount.get(r.id) ?? 0, selected: regSel.has(r.id) })).filter(
    (o) => o.count > 0 || o.selected
  );

  const worldOpts: FacetOption[] = cols.world
    ? worlds.map((w, i) => ({ value: w, label: w, count: worldCount[i], selected: worldSel.has(w) })).filter((o) => o.count > 0 || o.selected)
    : [];
  const seasons: Record<string, number> = {};
  (cube.seasons ?? []).forEach((key, i) => { if (seasonCount[i] > 0) seasons[key] = seasonCount[i]; });

  const langSel = new Set(sel.languages ?? []);
  const languages: FacetOption[] = cols.language
    ? cube.languages!.map((l, i) => ({ value: l, label: l, count: langCount[i], selected: langSel.has(l) })).filter((o) => o.count > 0 || o.selected).sort(byCountThenName)
    : [];
  for (const v of langSel) if (!languages.some((o) => o.value === v)) languages.push({ value: v, label: v, count: 0, selected: true });

  return { total, categories, countries, resorts, regions, worlds: worldOpts, seasons, languages };
}

/**
 * Jobs per perk for the current picks: how many jobs the board would show
 * with that perk added (the cube is already narrowed by the perks picked, so
 * a picked perk shows the current total). Null when the cube carries no perk masks.
 */
export function perkCounts(cube: FacetCube, sel: FacetSelection): Record<string, number> | null {
  const names = cube.perks;
  if (!names?.length || !cube.rows.length || cube.rows[0].length < 5) return null;
  const cols = columns(cube);
  const t = rowTests(cube, sel);
  const counts = new Array<number>(names.length).fill(0);
  for (const row of cube.rows) {
    const [c, k, s, n] = row;
    const w = cols.world ? (row[5] ?? -1) : -1;
    const se = cols.season ? (row[6] ?? -1) : -1;
    const la = cols.language ? (row[7] ?? -1) : -1;
    if (!t.cat(c) || !t.place(k, s, w) || !t.world(w) || !t.season(se) || !t.language(la)) continue;
    const pm = row[4] ?? 0;
    if (!pm) continue;
    for (let i = 0; i < names.length; i++) if (pm & (1 << i)) counts[i] += n;
  }
  return Object.fromEntries(names.map((name, i) => [name, counts[i]]));
}

/** Map legacy ?location=<id> values to resort names using the cube. */
export function resortsForLocationIds(cube: FacetCube, ids: string[]): { resorts: string[]; unknown: string[] } {
  const resorts: string[] = [];
  const unknown: string[] = [];
  for (const id of ids) {
    const r = cube.resorts.find((x) => x.locationId === id);
    if (r) resorts.push(r.name);
    else unknown.push(id);
  }
  return { resorts, unknown };
}

/** Jobs per resort (all live jobs), for resort cards. */
export function resortTotals(cube: FacetCube): Map<string, number> {
  const out = new Map<string, number>();
  for (const [, , s, n] of cube.rows) {
    if (s < 0) continue;
    const k = resortKey(cube.resorts[s].name);
    out.set(k, (out.get(k) ?? 0) + n);
  }
  return out;
}
