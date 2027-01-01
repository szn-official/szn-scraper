import type { Guide } from "./types";
import { bodyText, wordCount } from "./body";
import { guide as howTo } from "./content/how-to-do-a-ski-season";
import { guide as visas } from "./content/ski-season-visas-uk-passport-holders";
import { guide as noExperience } from "./content/ski-season-jobs-no-experience";
import { guide as chaletHost } from "./content/chalet-host-guide";
import { guide as instructor } from "./content/how-to-become-a-ski-instructor";
import { guide as resorts } from "./content/best-resorts-for-a-ski-season";
import { guide as costs } from "./content/ski-season-costs-and-wages";
import { guide as packing } from "./content/ski-season-packing-list";
import { guide as canada } from "./content/canada-working-holiday-visa-ski-season";
import { guide as japan } from "./content/japan-working-holiday-visa-ski-season";
import { guide as yes } from "./content/uk-eu-youth-experience-scheme";
import { guide as hidden } from "./content/hidden-side-of-ski-seasons";

export type { Guide } from "./types";

/** Every guide, in the order the index shows them (pillar first). */
export const GUIDES: Guide[] = [howTo, visas, noExperience, chaletHost, resorts, costs, canada, japan, instructor, packing, yes, hidden];

const BY_SLUG = new Map(GUIDES.map((g) => [g.slug, g]));

export function getGuide(slug: string): Guide | null {
  return BY_SLUG.get(slug) ?? null;
}

export function relatedGuides(g: Guide): Guide[] {
  return g.related.map((s) => BY_SLUG.get(s)).filter((x): x is Guide => !!x && x.slug !== g.slug);
}

export const GUIDE_CATEGORIES = ["Start here", "Visas", "Jobs", "Money", "Season life"] as const;

/** "30 December 2026" (UTC, so it never shifts a day). */
export function guideDate(iso: string): string {
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
}

/** Reading time in minutes (220 words a minute, at least 3). */
export function readMinutes(g: Guide): number {
  return Math.max(3, Math.round(wordCount(bodyText(g.body)) / 220));
}
