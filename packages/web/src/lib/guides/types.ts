/**
 * A guide (/guides/<slug>): long-form help for seasonaires, written by us.
 * Content lives in lib/guides/content/*.ts as plain data, so a guide is a
 * static page (no DB, no CPU at request time beyond the cached render).
 */

export type GuideFaq = { q: string; a: string };

/** An official or primary source we checked, shown at the foot of the guide. */
export type GuideSource = { label: string; url: string };

export type GuideCategory = "Start here" | "Visas" | "Jobs" | "Money" | "Season life";

export type Guide = {
  slug: string;
  /** The H1. */
  title: string;
  /** <title> (the layout adds " | SZN"); keep it under ~60 characters with the suffix. */
  metaTitle: string;
  /** Meta description, 120-160 characters. */
  description: string;
  /** One or two sentences under the H1. */
  dek: string;
  category: GuideCategory;
  /** ISO dates (YYYY-MM-DD). */
  published: string;
  updated: string;
  /** Who wrote it, when it is a person's own story. Defaults to the SZN team. */
  author?: string;
  /**
   * Body in a small markdown subset (lib/guides/body.ts): "## " and "### "
   * headings, paragraphs, "- " and "1. " lists, "> " callouts, pipe tables,
   * **bold** and [links](/path or https://…).
   */
  body: string;
  faq: GuideFaq[];
  sources: GuideSource[];
  /** Other guides to read next (slugs). */
  related: string[];
  /** Live job pages this guide feeds (shown as "Find the work" links). */
  jobLinks: { label: string; path: string }[];
};
