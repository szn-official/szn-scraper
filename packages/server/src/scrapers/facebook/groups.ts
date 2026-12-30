/**
 * Public Facebook groups the scraper reads for job offers (30 Dec 2026).
 *
 * To add a group: append { url, name } below (the group must be PUBLIC; a
 * private group returns nothing). Each extra group costs about $0.0012 per
 * post read (Apify actor FB_ACTOR), so keep the list short: the whole run is
 * capped by FB_RUN_MAX_USD and the month by FB_MONTH_CAP_USD (run.ts).
 * `perRun` caps how many of a group's newest posts one run reads.
 */
export interface FacebookGroup {
  url: string
  /** Our label; the group's own title from Facebook is stored with each post. */
  name: string
  perRun?: number
}

export const FACEBOOK_GROUPS: FacebookGroup[] = [
  { url: 'https://www.facebook.com/groups/skiseasonjobs', name: 'Winter 2026/27 Ski Season Jobs' },
  { url: 'https://www.facebook.com/groups/seasonaljobsabroad', name: 'Seasonal Jobs' },
  { url: 'https://www.facebook.com/groups/1865405783694011', name: 'Saisonniers de Val Thorens' },
  { url: 'https://www.facebook.com/groups/813144602037093', name: "Whistler's Job Board" },
  { url: 'https://www.facebook.com/groups/404292596702960', name: 'Ski resort jobs' },
  { url: 'https://www.facebook.com/groups/Jobs.Skiads', name: 'Ski Season Jobs 26/27 - French & Swiss Alps (seasonbible.com)' },
  { url: 'https://www.facebook.com/groups/icelandjobs', name: 'Iceland jobs' },
  { url: 'https://www.facebook.com/groups/121465947882283', name: 'Les saisonniers des Ménuires / Val Thorens' },
  { url: 'https://www.facebook.com/groups/3valleys', name: 'Ski jobs in 3 valleys (Méribel, Courchevel, Val Thorens)' },
  { url: 'https://www.facebook.com/groups/seasonalalps', name: 'Seasonal Alps (Austria, South Tyrol, Switzerland)' },
]

/** Apify actor: public groups, no login, ~$1.20 per 1,000 posts, no start or filter fee (Dec 2026). */
export const FB_ACTOR = 'alfalfa~facebook-groups-scraper'
/** Newest posts read per group per run, unless the group sets perRun. */
export const FB_PER_GROUP = 25
/** Hard cap Apify enforces on one run (maxTotalChargeUsd). */
export const FB_RUN_MAX_USD = 0.25
/** No run starts once the Apify month has used this much (Free plan: $5/month). */
export const FB_MONTH_CAP_USD = 4
/** A published Facebook job comes down this many days after its post (or at its own deadline/start). */
export const FB_JOB_DAYS = 21
