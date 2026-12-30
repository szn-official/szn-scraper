import { createHash, randomUUID } from 'node:crypto'
import type { PrismaClient, Prisma } from '@szn/database'
import type { PageCache, ScrapedJob } from './types.js'
import { canonicalUrl } from './lib/text.js'
import { categoryDbId, categoryDbNames, categoryIsAuto } from './lib/classify.js'
import { fold } from './lib/geo.js'
import { extractPerks } from './lib/perks.js'
import { buildStoredDescription } from '../lib/description-format.js'
import { buildPhotoPick, storedPhotoPick } from '../lib/job-photos.js'
import { detectLanguage } from '../lib/language.js'
import { isSeasonKind, isWorld } from '../lib/worlds.js'
import { cleanCompanyName, inferIndustry, isJobBoardWebsite } from './lib/company-clean.js'
import { postedAtChange } from './lib/posted.js'
import { stubBio, type BioHint } from './lib/company-bio.js'

/**
 * Scraper persistence. Scraper-created companies are marked by an email at
 * this domain (company_profile has no flag column, and adding one would
 * break the deployed Prisma client until the migration lands), so they are
 * never confused with an employer's own, hand-made profile.
 */
export const SCRAPER_EMAIL_DOMAIN = 'scraper.szn.app'

type Meta = Record<string, unknown>

export interface ExistingJob {
  id: string
  external_url: string | null
  title: string
  title_raw: string | null
  /** length() and md5() of the stored description: the text itself is never
   * downloaded (it is most of the egress a run would cost). */
  desc_len: number
  desc_md5: string
  status: string
  hidden: boolean
  meta: Prisma.JsonValue
  application_url: string | null
  category_id: string | null
  location_id: string | null
  start_date: Date | null
  end_date: Date | null
  type: string | null
  image_url: string | null
  world: string | null
  season: string | null
  season_start: number | null
  season_end: number | null
  /** The employer's own posted date (00039); created_at stays the day we first saw the job. */
  source_posted_at: Date | null
  photo: Prisma.JsonValue
  /** Language the ad is written in (00043); NULL until worked out. */
  language: string | null
  application_deadline: Date | null
}

/**
 * A job title folded for "same role" checks: accents, case, punctuation and
 * gender tags ("(m/w/d)", "(h/f)") dropped. "Chalet Host (m/f/d)" == "chalet host".
 */
export function foldTitle(title: string): string {
  return fold(title.replace(/\((?:[mwfdhx]\s*[/|,]\s*){1,3}[mwfdhx]\)|\b[mwfdhx]\/[mwfdhx](?:\/[mwfdhx])?\b/gi, ' '))
    .replace(/[^a-z0-9]+/g, ' ').trim()
}

export function companySlug(name: string) {
  return fold(name).replace(/ /g, '-').slice(0, 80) || 'company'
}

/** Same digest as Postgres md5(text) (hex over UTF-8). */
export function md5(text: string): string {
  return createHash('md5').update(text, 'utf8').digest('hex')
}

/**
 * meta.scraper.place for a job at no resort: the page's own Location field
 * (RawPosting.place, e.g. Seeka "Gisborne") wins over the town lib/town
 * inferred from the posting; a job at a resort has none.
 */
export function placeOf(job: Pick<ScrapedJob, 'resort' | 'place' | 'town'>): string | null {
  return job.resort ? null : (job.place ?? job.town ?? null)
}

/** Rows written per INSERT; updates run this many at a time. */
const CREATE_BATCH = 100
const UPDATE_CONCURRENCY = 8

type Outcome = 'created' | 'updated' | 'unchanged' | 'reactivated'
export interface FlushResult { failed: Partial<Record<Outcome, number>>; errors: string[] }

function asMeta(v: Prisma.JsonValue): Meta {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Meta) : {}
}

/** The page reader's validators for a stored job (meta.page_cache). */
export function pageCacheOf(row: Pick<ExistingJob, 'meta'>): PageCache | undefined {
  const pc = asMeta(row.meta).page_cache
  if (!pc || typeof pc !== 'object' || Array.isArray(pc)) return undefined
  const o = pc as Record<string, unknown>
  if (typeof o.at !== 'string') return undefined
  const str = (v: unknown) => (typeof v === 'string' && v ? v : undefined)
  return { at: o.at, etag: str(o.etag), lastModified: str(o.lastModified), hash: str(o.hash) }
}

/** Lookups loaded once per run. */
export class ScraperStore {
  private companies = new Map<string, string>()
  private categories = new Map<string, string>() // folded name -> id
  private categoryIds = new Set<string>()
  private locations = new Map<string, string>() // folded name -> id

  constructor(private readonly db: PrismaClient) {}

  async init() {
    const [cats, locs] = await Promise.all([
      this.db.job_category.findMany({ select: { id: true, name: true } }),
      this.db.location.findMany({ select: { id: true, name: true } }),
    ])
    for (const c of cats) {
      this.categoryIds.add(c.id)
      if (!this.categories.has(fold(c.name))) this.categories.set(fold(c.name), c.id)
    }
    for (const l of locs) if (!this.locations.has(fold(l.name))) this.locations.set(fold(l.name), l.id)
  }

  categoryId(job: Pick<ScrapedJob, 'category' | 'categoryLabel'>): string | null {
    const id = categoryDbId(job.category)
    if (id && this.categoryIds.has(id)) return id
    for (const n of [job.categoryLabel, ...categoryDbNames(job.category)]) {
      const id = this.categories.get(fold(n))
      if (id) return id
    }
    return null
  }

  locationId(job: ScrapedJob): string | null {
    if (!job.resort) return null
    return this.locations.get(fold(job.resort)) ?? null
  }

  async loadExisting(sourceSite: string): Promise<Map<string, ExistingJob>> {
    const rows = await this.db.$queryRaw<ExistingJob[]>`
      SELECT id, external_url, title, title_raw, length(description)::int AS desc_len, md5(description) AS desc_md5,
             status, hidden, meta, application_url, category_id, location_id, start_date, end_date, type, image_url,
             world, season, season_start, season_end, source_posted_at, photo, language, application_deadline
      FROM sznapp.job_post
      WHERE source = 'external' AND source_site = ${sourceSite}
      ORDER BY created_at ASC`
    const map = new Map<string, ExistingJob>()
    for (const r of rows) {
      if (!r.external_url) continue
      const key = canonicalUrl(r.external_url)
      if (!map.has(key)) map.set(key, r) // keep the oldest if duplicates exist
    }
    return map
  }

  /**
   * Live jobs the employer posted on SZN themselves under this company profile
   * (source is not 'external'): folded titles and links, so a scraped copy of
   * the same role is skipped (the employer's own post wins).
   */
  async employerPosted(companyId: string): Promise<{ titles: Set<string>; urls: Set<string> }> {
    const rows = await this.db.$queryRaw<{ title: string; application_url: string | null; external_url: string | null }[]>`
      SELECT title, application_url, external_url FROM sznapp.job_post
      WHERE company_id = ${companyId} AND source IS DISTINCT FROM 'external' AND status = 'active'`
    const titles = new Set(rows.map(r => foldTitle(r.title)).filter(Boolean))
    const urls = new Set(rows.flatMap(r => [r.application_url, r.external_url]).filter((u): u is string => !!u).map(canonicalUrl))
    return { titles, urls }
  }

  /** Find or create the scraper-owned company profile for a brand. */
  async ensureCompany(rawName: string, rawWebsite?: string, bioHint?: BioHint): Promise<string> {
    // Same rules as the stored-data clean-up: no "(Via …)" suffix or casing
    // artefacts, never a job board or ATS as the employer's website.
    const name = cleanCompanyName(rawName)
    const website = rawWebsite && !isJobBoardWebsite(rawWebsite) ? rawWebsite : undefined
    const slug = companySlug(name)
    const cached = this.companies.get(slug)
    if (cached) return cached
    const email = `${slug}@${SCRAPER_EMAIL_DOMAIN}`
    const existing = await this.db.company_profile.findFirst({ where: { email }, select: { id: true } })
      // An unclaimed profile of the same name (imported earlier, e.g. from the
      // employers sheet) gets the jobs instead of a duplicate company. Claimed
      // profiles (user_id set) are never touched.
      ?? await this.db.company_profile.findFirst({
        where: { name: { equals: name.trim(), mode: 'insensitive' }, user_id: null, archived_at: null },
        orderBy: { created_at: 'asc' },
        select: { id: true },
      })
    // A scraper-owned profile with no website takes the one this posting names
    // (a board ad's employer site), so the enricher can read its logo and
    // cover next run (enriched_at cleared). Never replaces a website, never
    // touches a profile someone owns. Once per company per run (slug cache).
    if (existing && website) {
      await this.db.company_profile.updateMany({
        where: { id: existing.id, user_id: null, OR: [{ website: null }, { website: '' }] },
        data: { website, enriched_at: null },
      })
    }
    const id = existing?.id ?? (await this.db.company_profile.create({
      data: {
        name,
        // Placeholder until a curated bio lands (data/company-bios.json); fits the job's world.
        description: stubBio(name, bioHint),
        email,
        phone: '',
        website: website ?? null,
        industry: inferIndustry(name),
        user_id: null,
      },
      select: { id: true },
    })).id
    this.companies.set(slug, id)
    return id
  }

  private pendingCreates: { title: string; data: Prisma.job_postCreateManyInput }[] = []
  private pendingTouches = new Map<string, PageCache>()

  /**
   * Remember a job page's validators without touching the job itself:
   * meta.page_cache only, updated_at left alone (so the admin review queue
   * doesn't see a change). Sent in one statement by flush().
   */
  touchPageCache(id: string, cache: PageCache) {
    this.pendingTouches.set(id, cache)
  }
  private pendingUpdates: { title: string; kind: Outcome; run: () => Promise<unknown> }[] = []
  private pendingPlaces = new Map<string, { resort: string | null; country: string | null; place?: string | null }>()
  private pendingPosted = new Map<string, { at: Date | null; checked: boolean }>()

  /**
   * The employer's posted date for a stored job: source_posted_at only (and
   * meta.posted_checked when we looked and found none), updated_at left alone
   * (derived, 00039). Never moves the date forward (postedAtChange).
   */
  private queuePosted(job: ScrapedJob, existing: ExistingJob) {
    const at = postedAtChange(existing.source_posted_at, job.sourcePostedAt) ?? null
    const checked = !!job.postedChecked && !existing.source_posted_at && !job.sourcePostedAt && !asMeta(existing.meta).posted_checked
    if (at || checked) this.pendingPosted.set(existing.id, { at, checked })
  }

  /**
   * Decide what a scraped job needs. Writes are queued and sent in batches by
   * flush(): one INSERT per 100 new jobs, updates 8 at a time.
   */
  async upsert(job: ScrapedJob, existing: ExistingJob | undefined): Promise<Outcome> {
    const categoryId = this.categoryId(job)
    const locationId = this.locationId(job)
    const scraperMeta = {
      source: job.sourceId,
      externalId: job.externalId,
      resort: job.resort ?? null,
      // The town when no resort names the place: the page's own Location field
      // (pages adapter, Seeka: Gisborne) wins over the town lib/town inferred.
      place: placeOf(job),
      country: job.country ?? null,
      category: job.category,
      // The category the scraper itself stands behind (see categoryIsAuto)
      categoryId: categoryId as string | null,
      season: job.seasonLabel ?? null,
      // The employer's closing date we last stored (so an admin's own date is never replaced).
      deadline: job.applicationDeadline ? job.applicationDeadline.toISOString() : null,
    }

    if (existing) {
      this.queuePosted(job, existing)
      const meta = asMeta(existing.meta)
      const data: Prisma.job_postUpdateInput = {}
      if (existing.title !== job.title) data.title = job.title
      if (job.rawTitle && existing.title_raw !== job.rawTitle) data.title_raw = job.rawTitle
      // Don't overwrite a full description with a listing-only stub
      if (existing.desc_md5 !== md5(job.description) && (job.description.length > 200 || existing.desc_len <= 200)) {
        data.description = job.description
      }
      if (existing.application_url !== job.applyUrl) data.application_url = job.applyUrl
      // Fill gaps only; never override an admin's edit. A category the
      // scraper set itself follows the classifier (categoryIsAuto).
      const prevScraper = asMeta(meta.scraper as Prisma.JsonValue)
      const auto = categoryIsAuto(existing.category_id, prevScraper)
      if (auto && categoryId && categoryId !== existing.category_id) data.job_category = { connect: { id: categoryId } }
      // Unplaceable title: the stored category stays (and stays ours if it was).
      // Admin's choice: remember what we last set, so it is never taken for ours.
      scraperMeta.categoryId = auto
        ? (categoryId ?? existing.category_id)
        : (typeof prevScraper.categoryId === 'string' ? prevScraper.categoryId : null)
      if (!existing.location_id && locationId) data.location = { connect: { id: locationId } }
      if (!existing.start_date && job.startDate) data.start_date = job.startDate
      if (!existing.end_date && job.endDate) data.end_date = job.endDate
      // The employer's own closing date: set when we hold none, or follow the
      // employer when the stored one is the date we wrote last time.
      if (job.applicationDeadline) {
        const held = existing.application_deadline ? new Date(existing.application_deadline).toISOString() : null
        const ours = typeof prevScraper.deadline === 'string' ? prevScraper.deadline : null
        if (!held || (held === ours && held !== job.applicationDeadline.toISOString())) data.application_deadline = job.applicationDeadline
      }
      if (!existing.type) data.type = job.type
      if (!existing.image_url && job.imageUrl) data.image_url = job.imageUrl
      // World and season follow the classifier (derived columns: the trigger
      // keeps updated_at when only these change, 00033).
      const ws = this.worldSeasonChange(job, existing)
      if (ws) Object.assign(data, ws)
      // The photo's scene follows the title, text, place and world (derived, 00040).
      const photo = this.photoChange(job, existing)
      if (photo) Object.assign(data, photo)
      // The ad's language (derived, 00043): worked out once for a row that has
      // none; re-read below whenever the description is replaced.
      const lang = existing.language ? null : { language: jobLanguage(job.title, job.description, buildStoredDescription(job.description, job.title, job.sourceSite)) }
      if (lang) Object.assign(data, lang)
      const derived = { ...ws, ...photo, ...lang }
      // Perks follow the text: re-read them whenever the description is replaced.
      // Rows whose text didn't change are covered by backfillPerks().
      if (data.description !== undefined) {
        data.perks = { ...extractPerks({ title: job.title, description: job.description }), at: new Date().toISOString() } as Prisma.InputJsonValue
        // Structured HTML for the job page, built here rather than on a page request.
        const clean = buildStoredDescription(job.description, job.title, job.sourceSite)
        data.description_clean = clean as unknown as Prisma.InputJsonValue
        data.language = jobLanguage(job.title, job.description, clean)
      }

      let result: 'updated' | 'unchanged' | 'reactivated' = Object.keys(data).length ? 'updated' : 'unchanged'
      // Back on the source after we archived it: reactivate (only if *we* archived it)
      if (existing.status === 'archived' && meta.scraper_archived === true) {
        data.status = 'active'
        result = 'reactivated'
      }
      // A resort the tables learned since this row was stored (e.g. Vail's
      // smaller mountains, which showed as just "United States"), or the town
      // / country of a row with no resort (lib/town, 29 Dec 2026): fill the
      // gap in meta.scraper only, updated_at untouched (no review churn).
      const placeGap = !prevScraper.resort && (
        Boolean(job.resort)
        || (Boolean(placeOf(job)) && prevScraper.place !== placeOf(job))
        || (Boolean(job.country) && prevScraper.country !== job.country)
      )
      const fillPlace = () => {
        if (placeGap) this.pendingPlaces.set(existing.id, { resort: job.resort ?? null, country: job.country ?? null, place: placeOf(job) })
      }
      if (result === 'updated' && (ws || photo || lang) && Object.keys(data).every(k => k in derived)) {
        // Only the classification moved: write it without touching updated_at.
        const id = existing.id
        this.pendingUpdates.push({ title: job.title, kind: 'unchanged', run: () => this.db.job_post.update({ where: { id }, data: derived as Prisma.job_postUpdateInput, select: { id: true } }) })
        if (job.pageCache) this.touchPageCache(existing.id, job.pageCache)
        fillPlace()
        return 'unchanged'
      }
      if (result === 'unchanged') {
        if (job.pageCache) this.touchPageCache(existing.id, job.pageCache)
        fillPlace()
        return result
      }
      // Found and open again: drop the closed / missing notes of an earlier run.
      const keep = Object.fromEntries(Object.entries(meta).filter(([k]) => !RUN_NOTES.has(k)))
      data.meta = { ...keep, scraped: true, scraper: scraperMeta, scraper_archived: false, ...(job.pageCache ? { page_cache: job.pageCache } : {}) } as unknown as Prisma.InputJsonValue
      data.updated_at = new Date()
      const id = existing.id
      this.pendingUpdates.push({ title: job.title, kind: result, run: () => this.db.job_post.update({ where: { id }, data, select: { id: true } }) })
      return result
    }

    // An employer account's own profile (companyProfileId sources): attach, never create or edit.
    const companyId = job.companyId ?? await this.ensureCompany(job.companyName, job.companyWebsite, { world: job.world, resort: job.resort, country: job.country })
    const id = randomUUID() // known up front: the default photo is varied by job id
    const clean = buildStoredDescription(job.description, job.title, job.sourceSite)
    this.pendingCreates.push({
      title: job.title,
      data: {
        id,
        title: job.title,
        title_raw: job.rawTitle ?? null,
        description: job.description,
        company_id: companyId,
        source: 'external',
        external_url: job.externalUrl,
        source_site: job.sourceSite,
        application_url: job.applyUrl,
        status: 'active',
        hidden: false,
        application_methods: [],
        type: job.type,
        category_id: categoryId,
        location_id: locationId,
        start_date: job.startDate ?? null,
        end_date: job.endDate ?? null,
        application_deadline: job.applicationDeadline ?? null,
        image_url: job.imageUrl ?? null,
        world: job.world ?? null,
        season: job.season ?? null,
        season_start: job.seasonStart ?? null,
        season_end: job.seasonEnd ?? null,
        source_posted_at: job.sourcePostedAt ?? null,
        perks: { ...extractPerks({ title: job.title, description: job.description }), at: new Date().toISOString() } as Prisma.InputJsonValue,
        description_clean: clean as unknown as Prisma.InputJsonValue,
        language: jobLanguage(job.title, job.description, clean),
        photo: buildPhotoPick(photoInput(id, job)) as unknown as Prisma.InputJsonValue,
        meta: { filled: false, urgent: false, featured: false, scraped: true, scraper: scraperMeta, ...(job.pageCache ? { page_cache: job.pageCache } : {}), ...(job.postedChecked && !job.sourcePostedAt ? { posted_checked: new Date().toISOString() } : {}) } as unknown as Prisma.InputJsonValue,
      },
    })
    return 'created'
  }

  /** The photo column to write when the stored pick is missing, stale or no longer what the job reads as. */
  private photoChange(job: ScrapedJob, row: ExistingJob): { photo: Prisma.InputJsonValue } | null {
    const next = buildPhotoPick(photoInput(row.id, job, row))
    const cur = storedPhotoPick(row.photo)
    if (cur && cur.scene === next.scene && cur.slug === next.slug && cur.family === next.family && cur.by === next.by) return null
    return { photo: next as unknown as Prisma.InputJsonValue }
  }

  /** The world/season columns to write when the classifier disagrees with the stored row. */
  private worldSeasonChange(job: ScrapedJob, row: ExistingJob): { world: string | null; season: string | null; season_start: number | null; season_end: number | null } | null {
    if (!job.world || !job.season) return null
    const next = { world: job.world, season: job.season, season_start: job.seasonStart ?? null, season_end: job.seasonEnd ?? null }
    if (row.world === next.world && row.season === next.season && row.season_start === next.season_start && row.season_end === next.season_end) return null
    return next
  }

  /** Send queued writes. Returns how many of each outcome failed, and why. */
  async flush(): Promise<FlushResult> {
    const out: FlushResult = { failed: {}, errors: [] }
    const fail = (kind: Outcome, title: string, err: unknown) => {
      out.failed[kind] = (out.failed[kind] ?? 0) + 1
      if (out.errors.length < 50) out.errors.push(`"${title}": ${err instanceof Error ? err.message : String(err)}`)
    }
    const creates = this.pendingCreates.splice(0)
    for (let i = 0; i < creates.length; i += CREATE_BATCH) {
      const chunk = creates.slice(i, i + CREATE_BATCH)
      try {
        await this.db.job_post.createMany({ data: chunk.map(c => c.data) })
      } catch {
        // One bad row fails the whole INSERT: retry the chunk row by row.
        for (const c of chunk) {
          try { await this.db.job_post.create({ data: c.data as Prisma.job_postUncheckedCreateInput, select: { id: true } }) } catch (err) { fail('created', c.title, err) }
        }
      }
    }
    if (this.pendingTouches.size) {
      const ids = [...this.pendingTouches.keys()]
      const caches = ids.map(id => JSON.stringify(this.pendingTouches.get(id)))
      this.pendingTouches.clear()
      try {
        await this.db.$executeRaw`
          UPDATE sznapp.job_post j
          SET meta = coalesce(j.meta, '{}'::jsonb) || jsonb_build_object('page_cache', v.c::jsonb)
          FROM unnest(${ids}::text[], ${caches}::text[]) AS v(id, c)
          WHERE j.id = v.id`
      } catch (err) {
        out.errors.push(`page cache: ${err instanceof Error ? err.message : String(err)}`)
      }
    }
    if (this.pendingPlaces.size) {
      const ids = [...this.pendingPlaces.keys()]
      const resorts = ids.map(id => this.pendingPlaces.get(id)!.resort)
      const countries = ids.map(id => this.pendingPlaces.get(id)!.country)
      const places = ids.map(id => this.pendingPlaces.get(id)!.place ?? null)
      this.pendingPlaces.clear()
      try {
        // NULLs are stripped so they never blank a stored value.
        await this.db.$executeRaw`
          UPDATE sznapp.job_post j
          SET meta = jsonb_set(coalesce(j.meta, '{}'::jsonb), '{scraper}',
                coalesce(j.meta->'scraper', '{}'::jsonb) || jsonb_strip_nulls(jsonb_build_object('resort', v.r, 'country', v.c, 'place', v.p)))
          FROM unnest(${ids}::text[], ${resorts}::text[], ${countries}::text[], ${places}::text[]) AS v(id, r, c, p)
          WHERE j.id = v.id AND coalesce(j.meta->'scraper'->>'resort', '') = ''`
      } catch (err) {
        out.errors.push(`resort tags: ${err instanceof Error ? err.message : String(err)}`)
      }
    }
    const updates = this.pendingUpdates.splice(0)
    for (let i = 0; i < updates.length; i += UPDATE_CONCURRENCY) {
      const chunk = updates.slice(i, i + UPDATE_CONCURRENCY)
      const res = await Promise.allSettled(chunk.map(u => u.run()))
      res.forEach((r, k) => { if (r.status === 'rejected') fail(chunk[k].kind, chunk[k].title, r.reason) })
    }
    // After the content updates, whose meta write would drop posted_checked.
    if (this.pendingPosted.size) {
      const ids = [...this.pendingPosted.keys()]
      const ats = ids.map(id => this.pendingPosted.get(id)!.at?.toISOString() ?? '')
      const checked = ids.map(id => this.pendingPosted.get(id)!.checked)
      this.pendingPosted.clear()
      try {
        // Derived columns only (00039 trigger): updated_at stays as it is.
        await this.db.$executeRaw`
          UPDATE sznapp.job_post j
          SET source_posted_at = CASE
                WHEN v.t IS NOT NULL AND (j.source_posted_at IS NULL OR v.t < j.source_posted_at - interval '36 hours')
                THEN v.t ELSE j.source_posted_at END,
              meta = CASE WHEN v.c THEN coalesce(j.meta, '{}'::jsonb) || jsonb_build_object('posted_checked', now()::text) ELSE j.meta END
          FROM (SELECT id, nullif(a, '')::timestamptz AT TIME ZONE 'UTC' AS t, c
                FROM unnest(${ids}::text[], ${ats}::text[], ${checked}::boolean[]) AS u(id, a, c)) AS v
          WHERE j.id = v.id`
      } catch (err) {
        out.errors.push(`posted dates: ${err instanceof Error ? err.message : String(err)}`)
      }
    }
    return out
  }

  /**
   * Retention: scraped (third-party) jobs archived for 30+ days keep their row,
   * title, company and source link, but drop the long description.
   */
  async pruneArchivedDescriptions(): Promise<number> {
    return this.db.$executeRaw`
      UPDATE sznapp.job_post
      SET description = 'This listing has closed. Original posting: ' || coalesce(external_url, ''),
          requirements = NULL, additional_info = NULL, benefit_details = NULL
      WHERE source = 'external' AND status = 'archived'
        AND length(description) > 200
        AND coalesce((meta->>'scraper_archived_at')::timestamptz, updated_at) < now() - interval '30 days'`
  }

  /**
   * Archive (never delete) active jobs from this source that have left the
   * source. Merges into meta so featured/urgent flags survive.
   */
  async archiveMissing(existing: Map<string, ExistingJob>, seen: Set<string>): Promise<number> {
    const ids: string[] = []
    for (const [url, row] of existing) if (!seen.has(url) && row.status === 'active') ids.push(row.id)
    if (!ids.length) return 0
    const at = new Date().toISOString()
    // One UPDATE; merges into meta so featured/urgent flags survive.
    return this.db.$executeRaw`
      UPDATE sznapp.job_post
      SET status = 'archived', updated_at = now(),
          meta = coalesce(meta, '{}'::jsonb) || jsonb_build_object('scraper_archived', true, 'scraper_archived_at', ${at}::text)
      WHERE id = ANY(${ids}) AND status = 'active'`
  }

  /** Title + description of stored jobs (current-season check for pages the reader didn't re-read). */
  async jobTexts(ids: string[]): Promise<Map<string, string>> {
    const out = new Map<string, string>()
    if (!ids.length) return out
    const rows = await this.db.$queryRaw<{ id: string; title: string | null; description: string | null }[]>`
      SELECT id, title, description FROM sznapp.job_post WHERE id = ANY(${ids})`
    for (const r of rows) out.set(r.id, `${r.title ?? ''}\n${r.description ?? ''}`)
    return out
  }

  /**
   * Archive held jobs the source still shows but says are not open (fully
   * recruited, applications closed, season over). scraper_archived lets a
   * later run bring one back if the employer reopens it; the reason is kept
   * in meta.scraper_closed.
   */
  async archiveClosed(closed: Map<string, { reason: string; evidence?: string }>): Promise<number> {
    if (!closed.size) return 0
    const at = new Date().toISOString()
    let n = 0
    for (const [id, c] of closed) {
      const note = JSON.stringify({ reason: c.reason, evidence: c.evidence?.slice(0, 300) ?? null, at })
      n += await this.db.$executeRaw`
        UPDATE sznapp.job_post
        SET status = 'archived', updated_at = now(),
            meta = coalesce(meta, '{}'::jsonb) || jsonb_build_object('scraper_archived', true, 'scraper_archived_at', ${at}::text, 'scraper_closed', ${note}::jsonb)
        WHERE id = ${id} AND status = 'active'`
    }
    return n
  }

  /**
   * Jobs a run didn't find but couldn't expire (the source was only partly
   * read, or found far fewer than we hold) get a miss; at MISSES_TO_ARCHIVE
   * consecutive misses they are archived like any job gone from its source
   * (scraper_archived, so they come back if they reappear). Jobs found this
   * run lose their misses. Returns how many were archived.
   */
  async noteMissing(existing: Map<string, ExistingJob>, seen: Set<string>): Promise<number> {
    const missing: string[] = []
    const found: string[] = []
    for (const [url, row] of existing) {
      if (row.status !== 'active') continue
      if (seen.has(url)) {
        if (metaOf(row).scraper_misses !== undefined) found.push(row.id)
      } else missing.push(row.id)
    }
    if (found.length) {
      await this.db.$executeRaw`
        UPDATE sznapp.job_post SET meta = meta - 'scraper_misses'
        WHERE id = ANY(${found}) AND meta ? 'scraper_misses'`
    }
    if (!missing.length) return 0
    const at = new Date().toISOString()
    await this.db.$executeRaw`
      UPDATE sznapp.job_post
      SET meta = coalesce(meta, '{}'::jsonb) || jsonb_build_object('scraper_misses', coalesce((meta->>'scraper_misses')::int, 0) + 1)
      WHERE id = ANY(${missing}) AND status = 'active'`
    return this.db.$executeRaw`
      UPDATE sznapp.job_post
      SET status = 'archived', updated_at = now(),
          meta = coalesce(meta, '{}'::jsonb) || jsonb_build_object('scraper_archived', true, 'scraper_archived_at', ${at}::text, 'scraper_missing', true)
      WHERE id = ANY(${missing}) AND status = 'active' AND (meta->>'scraper_misses')::int >= ${MISSES_TO_ARCHIVE}`
  }
}

/** Notes an earlier run left on a job it couldn't find or found closed; dropped once it is open again. */
const RUN_NOTES = new Set(['scraper_closed', 'scraper_missing', 'scraper_misses'])

/** Consecutive runs a job may be missing from a partly read source before it is archived. */
export const MISSES_TO_ARCHIVE = 2

function metaOf(row: Pick<ExistingJob, 'meta'>): Record<string, unknown> {
  return row.meta && typeof row.meta === 'object' && !Array.isArray(row.meta) ? row.meta as Record<string, unknown> : {}
}

/**
 * The language a scraped ad is written in (lib/language.ts): read from the
 * cleaned HTML the job page shows when there is one, else the raw text.
 */
export function jobLanguage(title: string, description: string, clean?: { html?: string } | null): string {
  return detectLanguage(title, clean?.html || description)
}

/** What the photo scene reads from a scraped job (world/season as the classifier just set them). */
function photoInput(id: string, job: ScrapedJob, row?: Pick<ExistingJob, 'world' | 'season'>) {
  return {
    id,
    title: job.title,
    description: job.description,
    place: [job.resort, job.locationText, job.country].filter(Boolean).join(', '),
    companyName: job.companyName,
    world: (job.world ?? (isWorld(row?.world) ? row.world : null)) ?? null,
    season: (job.season ?? (isSeasonKind(row?.season) ? row.season : null)) ?? null,
    categoryId: categoryDbId(job.category) ?? null,
  }
}
