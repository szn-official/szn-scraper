import type { CategoryKey, SourceScope } from './lib/classify.js'
import type { PoliteHttp } from './lib/http.js'
import type { SeasonKind, World } from '../lib/worlds.js'

/** Raw posting as an adapter reads it from an ATS/feed, before normalising. */
export interface RawPosting {
  /** The ATS's own id for the posting (stable across runs). */
  externalId: string
  title: string
  /** Public job page URL (dedupe key together with source id). */
  url: string
  /** Where to apply, if different from `url`. */
  applyUrl?: string
  /** HTML or text. May be empty when only the listing was fetched. */
  descriptionHtml?: string
  /** Free-text location as the source gives it, e.g. "Beaver Creek, CO, US". */
  locationText?: string
  city?: string
  /**
   * The town the job page itself names (a "Location:" field), shown as the
   * job's place when it has no resort (Seeka: "Gisborne"). Set only by
   * adapters that read such a field (pages: `locationLabel`).
   */
  place?: string
  region?: string
  country?: string
  department?: string
  employmentType?: string
  /** Hiring brand when a source covers several (e.g. a resort within a group). */
  companyName?: string
  /**
   * That brand's own homepage when the source names it (a board ad's work
   * e-mail domain, JSON-LD hiringOrganization url/sameAs). Filled into an
   * empty company website so the enricher can find its logo and cover.
   */
  companyWebsite?: string
  /** When the employer posted it (their own date, not when we saw it). */
  postedAt?: Date
  /** The adapter looked for a posted date on this run (job page or detail read), found or not. */
  postedChecked?: boolean
  startDate?: Date
  endDate?: Date
  /** The employer's own closing date for the posting (JSON-LD validThrough). */
  validThrough?: Date
  salaryText?: string
  /** An image the source gives for this posting (a photo, not a logo). */
  imageUrl?: string
  /**
   * The job page was not read again (still fresh, 304 Not Modified, or the
   * same content as last time): the stored job stands as it is. Only `url`
   * is meaningful on such a posting.
   */
  unchanged?: boolean
  /** Validators of the job page this posting was read from (generic page reader). */
  pageCache?: PageCache
}

/** What the page reader remembers about a job page (job_post.meta.page_cache). */
export interface PageCache {
  etag?: string
  lastModified?: string
  /** md5 of the posting text read from the page. */
  hash?: string
  /** When the page was last requested (ISO). */
  at: string
  /** Page reader version (PAGE_READER_VERSION); an older one re-reads the page once. */
  v?: number
}

/** Normalised job ready for the job_post table. */
export interface ScrapedJob {
  sourceId: string
  /** Stored in job_post.source_site. */
  sourceSite: string
  externalId: string
  /** Canonical public job URL, stored in job_post.external_url. */
  externalUrl: string
  applyUrl: string
  title: string
  description: string
  companyName: string
  companyWebsite?: string
  type: string
  locationText?: string
  resort?: string
  /** The town the posting names when no known resort does (lib/town); stored as meta.scraper.place. */
  town?: string
  /** The town the page's own Location field names (RawPosting.place), no resort; wins over `town` for meta.scraper.place. */
  place?: string
  country?: string
  category: CategoryKey
  categoryLabel: string
  seasonLabel?: string
  /** job_post.world / season / season_start / season_end (00033, classifyWorldSeason). */
  world?: World
  season?: SeasonKind
  seasonStart?: number | null
  seasonEnd?: number | null
  startDate?: Date
  endDate?: Date
  /** The employer's own closing date (job_post.application_deadline), only when it is a sane future date. */
  applicationDeadline?: Date
  /** Hotlinked posting image (job_post.image_url), when the source gives one. */
  imageUrl?: string
  /**
   * The employer's own company profile (an employer account's, user_id set)
   * that this source's jobs belong to; ensureCompany() is skipped for it.
   */
  companyId?: string
  /** The title exactly as the source gave it (job_post.title_raw); `title` is the cleaned display title. */
  rawTitle?: string
  /** When the employer posted it (job_post.source_posted_at), after sanePostedAt(). */
  sourcePostedAt?: Date
  /** The adapter looked for a posted date on this run (see RawPosting.postedChecked). */
  postedChecked?: boolean
  pageCache?: PageCache
}

export interface AdapterContext {
  http: PoliteHttp
  /**
   * Return true when the posting is already known (so adapters can skip an
   * expensive per-job detail request on re-runs).
   */
  isKnown: (url: string) => boolean
  /** Max detail requests this run, to stay under rate limits. */
  detailBudget: number
  /**
   * Whether a listing-only posting could pass the quality gate. Adapters skip
   * the per-job detail request for postings that can't (a hotel group's city
   * jobs), so the detail budget goes to ski-season roles. Optional.
   */
  relevant?: (raw: RawPosting) => boolean
  /**
   * What we hold for a job page the generic page reader may fetch: whether
   * the stored job is complete and what the page looked like last time.
   * Optional (dry runs and tests have none).
   */
  pageCache?: (url: string) => { complete: boolean; cache?: PageCache } | undefined
  /**
   * The adapter listed every posting under this URL prefix (e.g. one Workday
   * site). When a run is partial, expiry still runs for jobs under fully
   * listed prefixes, so one throttled site doesn't keep a whole source's
   * closed jobs live for weeks. Optional.
   */
  listedScope?: (urlPrefix: string) => void
  /**
   * The adapter reports every prefix it listed in full (listedScope), so on a
   * partial run only jobs under those prefixes were looked at: misses are
   * counted there alone, and none at all when no prefix was listed. Optional.
   */
  scopedListing?: () => void
  /**
   * Whether a posting still needs the employer's posted date: new to us, or
   * stored without one and never looked for. Adapters whose listing carries
   * no date spend a detail/page request (within detailBudget) on these.
   * Optional: without it (unit tests) adapters request nothing extra for dates.
   */
  needsPostedAt?: (url: string) => boolean
  /**
   * URLs of this source's live stored jobs that are still listing-only stubs
   * (no full description), no-description ones first, then oldest first.
   * Adapters with a second way to a job's text (Alterra's careers site) fill
   * them even when the listing that would name them failed. Optional.
   */
  heldStubs?: () => string[]
  /**
   * URLs of all this source's live stored jobs. An adapter with a complete
   * second listing (Alterra's careers site) marks the ones still listed
   * there as found (unchanged) when its main listing failed. Optional.
   */
  heldLive?: () => string[]
  log: (msg: string) => void
}

/** Contract every source fulfils. */
export interface ScraperPlugin {
  readonly id: string
  readonly displayName: string
  readonly sourceUrl: string
  /** ATS/feed type, for the admin UI and reports. */
  readonly kind: string
  readonly scope: SourceScope
  /** job_post.source_site value; also scopes expiry. */
  readonly sourceSite: string
  readonly defaultCompany: string
  readonly companyWebsite?: string
  readonly excludeLocation?: RegExp
  /** Resort to tag when a posting's own location names none (single-resort employers). */
  readonly defaultResort?: string
  /** Country to tag when neither the posting nor a resort gives one. */
  readonly defaultCountry?: string
  /** The posting's title names its resort more reliably than its location (a group's office address). */
  readonly preferTitleResort?: boolean
  /** The source's world (default snow) and, beyond snow, its usual season and months. */
  readonly world?: World
  readonly season?: SeasonKind
  readonly seasonMonths?: [number, number]
  /**
   * Keep only postings whose title names a role we know (categorise() is not
   * 'other'): for generic careers-page readers, where a link or heading on the
   * page may be "Our benefits" rather than a job.
   */
  readonly requireRole?: boolean
  /**
   * Expire every held job when a fully read source lists none (a small
   * employer's careers page whose roles are all gone). Default: a source that
   * finds nothing keeps its jobs (a broken feed must not empty the board).
   */
  readonly expireWhenEmpty?: boolean
  /**
   * Attach every job to this existing company profile (an employer account's
   * own profile) instead of finding or creating a scraper-owned one. The
   * profile itself is never written. Jobs the employer posted on SZN under it
   * win: a scraped job with the same title or link is skipped.
   */
  readonly companyProfileId?: string
  /** Keep only postings whose department matches (one brand's team in a group feed). */
  readonly departmentPattern?: RegExp
  /** Skip postings whose department matches (a group's car-rental or office teams). */
  readonly excludeDepartment?: RegExp
  /** Keep only postings whose title matches (a transport group's marine roles). */
  readonly titlePattern?: RegExp
  /** Skip postings whose title matches (a recruiting-event post). */
  readonly excludeTitle?: RegExp
  /** Keep only postings whose location matches (a hotel group's resort hotels). */
  readonly locationPattern?: RegExp
  fetchPostings(ctx: AdapterContext): Promise<RawPosting[]>
}

export interface ScrapeRunResult {
  scraperId: string
  scraperName: string
  status: 'success' | 'partial' | 'error'
  jobsFound: number
  /** Postings that passed the season quality gate. */
  jobsRelevant: number
  jobsCreated: number
  jobsUpdated: number
  jobsUnchanged: number
  jobsArchived: number
  jobsReactivated: number
  /** Job pages the generic page reader did not request at all (read within PAGE_REFETCH_DAYS). */
  pagesSkipped?: number
  /** Job pages requested but unchanged (304 Not Modified, or the same text). */
  pagesUnchanged?: number
  skipped: Record<string, number>
  errors: string[]
  durationMs: number
}

export interface ScrapeReport {
  triggeredBy: string
  dryRun: boolean
  startedAt: string
  completedAt: string
  results: ScrapeRunResult[]
}

export interface ScraperInfo {
  id: string
  displayName: string
  sourceUrl: string
  kind: string
}
