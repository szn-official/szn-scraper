// Automated social posts (Instagram, Facebook Page, TikTok), 30 Dec 2026.
//
// The jobs feed is the content engine: new roles, resorts and employers
// become posts rendered from branded templates. Every post waits in
// sznapp.social_post (migration 00045) until a reviewer (Hark, Mon/Wed/Fri
// after the scraper run, or a person) approves it with scripts/social-review.ts.
// No LLM runs in code: captions are templates the reviewer edits.
// See docs/social.md.

export const SOCIAL_KINDS = ['job_drop', 'region_drop', 'category_drop', 'perk_drop', 'resort_spotlight', 'employer_spotlight', 'countdown', 'tip'] as const
export type SocialKind = (typeof SOCIAL_KINDS)[number]

export const SOCIAL_PLATFORMS = ['instagram', 'facebook', 'tiktok'] as const
export type SocialPlatform = (typeof SOCIAL_PLATFORMS)[number]

/**
 * Where new posts go by default. TikTok is postponed (George, 30 Dec 2026):
 * its publisher is built and tested but stays off until SOCIAL_TIKTOK_ENABLED=1.
 */
export const DEFAULT_PLATFORMS: SocialPlatform[] = ['instagram', 'facebook']

export const SOCIAL_STATUSES = ['pending', 'approved', 'scheduled', 'publishing', 'published', 'rejected', 'failed'] as const
export type SocialStatus = (typeof SOCIAL_STATUSES)[number]

/** Instagram and Facebook: 4:5 portrait. TikTok photo posts: 9:16 (TikTok's limit is 1080p). */
export const SLIDE_FORMATS = {
  portrait: { width: 1080, height: 1350 },
  story: { width: 1080, height: 1920 },
} as const
export type SlideFormat = keyof typeof SLIDE_FORMATS

/** Which rendered set each platform posts. */
export const PLATFORM_FORMAT: Record<SocialPlatform, SlideFormat> = {
  instagram: 'portrait',
  facebook: 'portrait',
  tiktok: 'story',
}

/** Longest blurb a role slide takes (two lines on 4:5, three on 9:16). The generator aims for 90-120 characters. */
export const BLURB_LIMIT = 130

/** Instagram carousels take 2-10 items; we stay at 8 so a post reads in one sitting. */
export const MAX_SLIDES = 8

/**
 * A job is featured at most once per kind in this many days (the generator
 * checks it, and migration 00045's trigger refuses an insert that breaks it).
 */
export const JOB_DEDUPE_DAYS = 30

/** How long a resort / employer / guide rests between spotlights of the same kind. */
export const SUBJECT_REST_DAYS: Record<SocialKind, number> = {
  job_drop: 7, // the same resort's drop at most once a week
  region_drop: 7,
  category_drop: 7,
  perk_drop: 7,
  resort_spotlight: 60,
  employer_spotlight: 90,
  countdown: 14,
  tip: 90,
}

/** What a slide's photo shows (packages/server/src/social/photos.ts). */
export type PhotoSeason = 'winter' | 'summer' | 'any'

/**
 * Where a slide's photo came from: 'place' a photo of the slide's place in the
 * right season; 'region' a photo of a NEARBY place (same linked ski area or
 * valley, photos.ts) when the place has none for that season; 'none' no true
 * photo exists, the slide keeps its plain layout (flagged); 'manual' set by the
 * reviewer (`social-review.ts photo`). 'job' (a posting's own photo), 'scene'
 * and 'neutral' (SZN's generic job photos) are no longer picked automatically
 * (30 Dec 2026: they showed the Alps on Niseko slides); kept so older drafts
 * still validate.
 */
export type PhotoSource = 'place' | 'job' | 'scene' | 'region' | 'neutral' | 'manual' | 'none'

export type PhotoMeta = {
  source: PhotoSource
  /** Catalogue id (places/val-thorens, v2/niseko, jobs/snow-chairlift) or the URL. */
  id?: string | null
  /** What the photo shows ('unknown' for job photos). */
  season?: PhotoSeason | 'unknown'
  /** The season the slide wanted. */
  want?: 'winter' | 'summer' | null
  /** The place the slide is about. */
  place?: string | null
  /** True when the place has no photo for the wanted season: review should swap it if it can. */
  fallback?: boolean
}

export type CoverSlide = {
  type: 'cover'
  /** Small line above the title ("New this week"). */
  eyebrow: string
  title: string
  subtitle?: string | null
  /** Site-relative photo path (/images/places/x-960.webp) or https URL. */
  photo?: string | null
  photoMeta?: PhotoMeta | null
  logo?: string | null
}

export type RoleSlide = {
  type: 'role'
  jobId: string
  /** The title as the slide shows it: cleaned for display (text.ts cleanTitle), so it fits one line where it can. */
  title: string
  /** The job's own title, when cleaning changed it (for the reviewer). */
  titleRaw?: string | null
  employer: string
  logo?: string | null
  place?: string | null
  country?: string | null
  /** As the posting gives it ("€1,800/month", "$20–23/hr"); never invented. */
  pay?: string | null
  housing?: boolean
  /**
   * The perk chips at the bottom-left, in order (text.ts perkChips: pay,
   * housing, ski pass, meals, then the rest; at most 4, the renderer drops the
   * last ones that don't fit one row). Missing (older drafts): pay + housing.
   */
  perks?: string[]
  /** "Jan 2027", from the job's start date when it is ahead (not shown on the slide). */
  start?: string | null
  category?: string | null
  /** Photo of the job's place (top of the slide). */
  photo?: string | null
  photoMeta?: PhotoMeta | null
  /**
   * One or two lines about the job under the employer line (~90-120
   * characters): what the role involves, no perks (the chips show those). From
   * the job's own description (text.ts jobBlurb), no LLM, strict checks
   * (blurbIssues). Empty or missing: no blurb on the slide.
   */
  blurb?: string | null
}

export type FactsSlide = { type: 'facts'; title: string; items: { label: string; value: string }[]; photo?: string | null; photoMeta?: PhotoMeta | null }

export type TipSlide = { type: 'tip'; n: number; q: string; a: string }

export type CountdownSlide = { type: 'countdown'; days: number; title: string; subtitle?: string | null; photo?: string | null; photoMeta?: PhotoMeta | null }

export type CtaSlide = {
  type: 'cta'
  title: string
  subtitle?: string | null
  /** What the slide prints ("sznofficial.com/jobs"). The real link, with UTM tags, goes in the caption / bio. */
  urlLabel: string
  photo?: string | null
  photoMeta?: PhotoMeta | null
}

export type Slide = CoverSlide | RoleSlide | FactsSlide | TipSlide | CountdownSlide | CtaSlide

/** What the generator proposes; becomes one sznapp.social_post row. */
export type PostDraft = {
  kind: SocialKind
  platforms: SocialPlatform[]
  /** Unique per post: re-running the generator the same week adds nothing. */
  dedupeKey: string
  subject: Record<string, string | number | null>
  /** job:<id>, resort:<key>, employer:<id>, guide:<slug>: what the post features (dedupe). */
  featureKeys: string[]
  slides: Slide[]
  caption: string
  captions: Partial<Record<'facebook' | 'tiktok' | 'tiktok_title', string>>
  /** The page the post sends people to, before UTM tags. */
  linkUrl: string
  /** When the generator suggests it goes out (the reviewer can change it). */
  suggestedAt: string
}

/** One platform's outcome, stored in social_post.results[platform]. */
export type PlatformResult = {
  ok: boolean
  dryRun?: boolean
  /** Instagram media id / Facebook post id / TikTok publish id. */
  id?: string | null
  url?: string | null
  error?: string | null
  /** Something to know on success (a TikTok draft waiting in the inbox). */
  note?: string | null
  at: string
  /** Calls made (dry run: the calls it would make), without tokens. */
  calls?: string[]
}
