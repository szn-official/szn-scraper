/**
 * Place photography served as static assets (no image service on Workers
 * Free): /images/resorts/v2/<file>-<w>.avif for every width and .webp up to
 * 1000px, all 3:2, built by scripts/build-resort-photos.mjs (credits in
 * public/images/resorts/credits.txt). The places set (/images/places/,
 * PHOTO_SET=places) adds photos for every place and wins over a v2 photo with
 * the same slug. Pure: used by server pages, the home page and tests.
 */
import { RESORT_PHOTOS, type ResortPhotoEntry } from "./photos.generated";
import { PLACE_PHOTOS } from "./places.generated";

/** The photo set behind a slug: the places set first, then the resort (v2) set. */
function lookup(file: string): { entry: ResortPhotoEntry; dir: string } | null {
  const p = PLACE_PHOTOS[file];
  if (p) return { entry: p, dir: "/images/places" };
  const r = RESORT_PHOTOS[file];
  return r ? { entry: r, dir: "/images/resorts/v2" } : null;
}

const WEBP_MAX = 1000;

/** "Val d’Isère" -> "val-disere", "St. Moritz" -> "st-moritz", "Mont-Tremblant" -> "mont-tremblant" */
export function resortSlug(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[’'`.]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** Names the board uses that point at another resort's photo. */
const ALIASES: Record<string, string> = {
  "whistler-blackcomb": "whistler",
  "whistler-resort-municipality": "whistler",
  "les-mnuires": "les-menuires",
  "san-iascian-st-kassian-san-cassiano": "san-cassiano",
  "mammoth": "mammoth-mountain",
  "heavenly-mountain-resort": "heavenly",
  "breuil-cervinia": "cervinia",
  "st-anton-am-arlberg": "st-anton",
  "lech-zurs": "lech",
};

export type ResortPhoto = {
  file: string;
  /** Default src (WebP, ~960px): what an <img> without <picture> shows. */
  src: string;
  avifSrcSet: string;
  webpSrcSet: string;
  width: number;
  height: number;
  /** Placeholder gradient while it loads: top and bottom colours. */
  colors: [string, string];
  /** 16px blurred WebP (data URL) for the page hero. */
  lqip: string;
};

function build(file: string, e: ResortPhotoEntry, dir: string): ResortPhoto {
  const url = (w: number, ext: string) => `${dir}/${file}-${w}.${ext}`;
  const webpWidths = e.w.filter((w) => w <= WEBP_MAX);
  const largest = e.w[e.w.length - 1];
  const fallback = webpWidths[webpWidths.length - 1] ?? e.w[0];
  return {
    file,
    src: url(fallback, "webp"),
    avifSrcSet: e.w.map((w) => `${url(w, "avif")} ${w}w`).join(", "),
    webpSrcSet: webpWidths.map((w) => `${url(w, "webp")} ${w}w`).join(", "),
    width: largest,
    height: Math.round((largest * 2) / 3),
    colors: e.c,
    lqip: e.lqip,
  };
}

/** Local photo for a resort (by name or slug), or null when we have none. */
export function resortPhoto(nameOrSlug: string | null | undefined): ResortPhoto | null {
  if (!nameOrSlug) return null;
  const s = resortSlug(nameOrSlug);
  const file = lookup(s) ? s : ALIASES[s];
  const hit = file ? lookup(file) : null;
  return file && hit ? build(file, hit.entry, hit.dir) : null;
}

/**
 * The photo slug a place name maps to (aliases applied), whether or not a
 * photo exists for it: social slides look up every photo of a place by it,
 * including extra season photos (<slug>--summer, scripts/social-review.ts).
 */
export function photoSlug(nameOrSlug: string): string {
  const s = resortSlug(nameOrSlug);
  return lookup(s) ? s : (ALIASES[s] ?? s);
}

/** The photo set behind one of its URLs (/images/places|resorts/v2/<file>-<w>.webp|avif), or null. */
export function photoFromSrc(src: string | null | undefined): ResortPhoto | null {
  const m = src?.match(/^(\/images\/places|\/images\/resorts\/v2)\/([a-z0-9-]+)-\d+\.(?:webp|avif)$/);
  if (!m) return null;
  const entry = m[1] === "/images/places" ? PLACE_PHOTOS[m[2]] : RESORT_PHOTOS[m[2]];
  return entry ? build(m[2], entry, m[1]) : null;
}

/** Every resort file we have a photo for (tests, credits check). */
export function resortPhotoFiles(): string[] {
  return Array.from(new Set([...Object.keys(PLACE_PHOTOS), ...Object.keys(RESORT_PHOTOS)]));
}

/** Neutral placeholder colours for a resort without a photo, stable per name. */
const FALLBACKS: [string, string][] = [
  ["#5b6b7d", "#1f2a36"],
  ["#6c7a6a", "#1f2a24"],
  ["#7a6f86", "#24202e"],
  ["#5f7b86", "#1b2b31"],
  ["#7d7466", "#2a251f"],
];

export function fallbackColors(name: string): [string, string] {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return FALLBACKS[h % FALLBACKS.length];
}
