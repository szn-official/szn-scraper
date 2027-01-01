import type { PrismaClient } from '@szn/database'
import type { ScrapeReport, ScrapeRunResult, ScrapedJob, ScraperPlugin } from './types.js'
import { getAllScrapers, getScraperById } from './registry.js'
import { MISSES_TO_ARCHIVE, ScraperStore, foldTitle, pageCacheOf, type ExistingJob } from './db.js'
import { hasFullDescription, normalizePosting, outsideSourceScope } from './normalize.js'
import { PoliteHttp } from './lib/http.js'
import { canonicalUrl } from './lib/text.js'
import { isSeasonJob } from './lib/classify.js'
import { ageExemptSource, namesCurrentSeason, staleJob, strictAgeSource, type StaleVerdict } from './lib/stale.js'

export { listScraperInfo, getAllScrapers } from './registry.js'
export type { ScrapeReport, ScrapeRunResult, ScraperInfo, ScrapedJob } from './types.js'

export interface RunOptions {
  /** Fetch and normalise only; no DB reads or writes. */
  dryRun?: boolean
  /** Cap on per-source detail requests (new postings only); default: each source's own budget. */
  detailBudget?: number
  /** Delay between requests to the same host. */
  minDelayMs?: number
  log?: (msg: string) => void
  /** Called with each accepted job (dry-run sampling, tests). */
  onJob?: (job: ScrapedJob) => void
}

/**
 * If a source suddenly returns far fewer jobs than we hold, it's more likely
 * broken than empty; don't archive in that case.
 */
const MIN_RATIO_TO_ARCHIVE = 0.5

export async function runScrapers(
  db: PrismaClient | null,
  ids: string[] | 'all',
  triggeredBy: string,
  opts: RunOptions = {},
): Promise<ScrapeReport> {
  const startedAt = new Date()
  const plugins = ids === 'all' ? getAllScrapers() : ids.map(id => getScraperById(id) ?? unknownPlugin(id))
  const store = !opts.dryRun && db ? new ScraperStore(db) : null
  if (store) await store.init()
  const http = new PoliteHttp(opts.minDelayMs ?? 1500)
  const results: ScrapeRunResult[] = []
  for (const p of plugins) {
    results.push(await runOne(p, store, http, opts))
  }
  if (store) {
    try {
      const n = await store.pruneArchivedDescriptions()
      opts.log?.(`[retention] trimmed ${n} scraped job(s) archived 30+ days`)
    } catch (err) {
      opts.log?.(`[retention] skipped: ${err instanceof Error ? err.message : String(err)}`)
    }
  }
  return {
    triggeredBy,
    dryRun: !store,
    startedAt: startedAt.toISOString(),
    completedAt: new Date().toISOString(),
    results,
  }
}

/** Back-compat for the admin router. */
export async function runAllScrapers(db: PrismaClient, triggeredBy: string): Promise<ScrapeReport> {
  return runScrapers(db, 'all', triggeredBy)
}

/** Back-compat for the admin router. */
export async function runSingleScraper(db: PrismaClient, scraperId: string): Promise<ScrapeRunResult> {
  const report = await runScrapers(db, [scraperId], 'admin')
  return report.results[0]
}

function emptyResult(p: Pick<ScraperPlugin, 'id' | 'displayName'>): ScrapeRunResult {
  return {
    scraperId: p.id, scraperName: p.displayName, status: 'success',
    jobsFound: 0, jobsRelevant: 0, jobsCreated: 0, jobsUpdated: 0, jobsUnchanged: 0, jobsArchived: 0, jobsReactivated: 0,
    skipped: {}, errors: [], durationMs: 0,
  }
}

function unknownPlugin(id: string): ScraperPlugin {
  return {
    id, displayName: id, sourceUrl: '', kind: 'unknown', scope: 'mixed', sourceSite: id, defaultCompany: id,
    fetchPostings: () => Promise.reject(new Error(`Unknown scraper: ${id}`)),
  }
}

/** One source end to end (exported for tests; runScrapers is the entry point). */
export async function runOne(p: ScraperPlugin, store: ScraperStore | null, http: PoliteHttp, opts: RunOptions): Promise<ScrapeRunResult> {
  const start = Date.now()
  const r = emptyResult(p)
  const log = (m: string) => opts.log?.(`[${p.id}] ${m}`)
  let partial = false
  let scopedListing = false
  const listedScopes: string[] = []
  try {
    const existing: Map<string, ExistingJob> = store ? await store.loadExisting(p.sourceSite) : new Map()
    // An employer account's own profile: what they posted on SZN themselves wins.
    const own = store && p.companyProfileId ? await store.employerPosted(p.companyProfileId) : null
    const raws = await p.fetchPostings({
      http,
      // Known postings skip the per-job detail request, unless we only hold a
      // listing-only stub or an over-long pre-cap description (hasFullDescription).
      isKnown: url => hasFullDescription(existing.get(canonicalUrl(url))?.desc_len),
      pageCache: url => {
        const row = existing.get(canonicalUrl(url))
        if (!row) return undefined
        return { complete: row.status === 'active' && hasFullDescription(row.desc_len), cache: pageCacheOf(row) }
      },
      detailBudget: opts.detailBudget ?? -1,
      // New, or stored without the employer's posted date and never looked for.
      needsPostedAt: url => {
        const row = existing.get(canonicalUrl(url))
        if (!row) return true
        const meta = row.meta && typeof row.meta === 'object' && !Array.isArray(row.meta) ? row.meta as Record<string, unknown> : {}
        return !row.source_posted_at && !meta.posted_checked
      },
      heldStubs: () => [...existing.values()]
        .filter(r => r.status === 'active' && !r.hidden && r.external_url && !hasFullDescription(r.desc_len))
        // loadExisting is oldest first; a stable sort keeps that within each group
        .sort((a, b) => Number(a.desc_len > 0) - Number(b.desc_len > 0))
        .map(r => r.external_url as string),
      heldLive: () => [...existing.values()]
        .filter(r => r.status === 'active' && r.external_url)
        .map(r => r.external_url as string),
      listedScope: prefix => { listedScopes.push(prefix) },
      scopedListing: () => { scopedListing = true },
      relevant: raw => !(p.excludeLocation && raw.locationText && p.excludeLocation.test(raw.locationText))
        && !outsideSourceScope(p, raw, true)
        && isSeasonJob({ title: raw.title, locationText: [raw.locationText, raw.city].filter(Boolean).join(', '), department: raw.department, employmentType: raw.employmentType, scope: p.scope, world: p.world }).relevant,
      log: m => {
        if (m.startsWith('partial')) partial = true
        r.errors.push(m)
        log(m)
      },
    })
    r.jobsFound = raws.length
    const seen = new Set<string>()
    const closed = new Map<string, { reason: string; evidence?: string }>()
    const staleUnchanged = new Map<string, StaleVerdict>()
    for (const raw of raws) {
      if (raw.unchanged) {
        // The page reader didn't need the page again: the stored job stands.
        const url = canonicalUrl(raw.url)
        const row = existing.get(url)
        if (!row || seen.has(url)) continue
        seen.add(url)
        r.jobsRelevant++
        r.jobsUnchanged++
        if (raw.pageCache) r.pagesUnchanged = (r.pagesUnchanged ?? 0) + 1
        else r.pagesSkipped = (r.pagesSkipped ?? 0) + 1
        if (store && raw.pageCache) store.touchPageCache(row.id, raw.pageCache)
        // Same page as last time: its ad may still have grown too old.
        if (row.status === 'active' && row.source_posted_at && !ageExemptSource(p.id)) {
          const stale = staleJob({
            postedAt: new Date(row.source_posted_at), held: true, strict: strictAgeSource(p.id),
            openUntil: row.application_deadline ? new Date(row.application_deadline) : null,
          })
          if (stale) staleUnchanged.set(row.id, stale)
        }
        continue
      }
      const n = normalizePosting(p, raw)
      if (!n.ok) {
        r.skipped[n.reason] = (r.skipped[n.reason] ?? 0) + 1
        // Still on the employer's site but full / closed / over: archive our copy
        // now, whatever the expiry guards below decide.
        const held = n.closed ? existing.get(canonicalUrl(raw.url)) : undefined
        if (held?.status === 'active') closed.set(held.id, { reason: n.reason, evidence: n.evidence })
        continue
      }
      if (seen.has(n.job.externalUrl)) {
        r.skipped.duplicate = (r.skipped.duplicate ?? 0) + 1
        continue
      }
      // Last season's advert still up on the source (boards keep ads for a
      // year+): not taken in once ~4 months old; a held copy is archived at
      // ~9 months (~4 on multi-employer boards). lib/stale.ts.
      const heldRow = existing.get(n.job.externalUrl)
      const stale = ageExemptSource(p.id) ? null : staleJob({
        postedAt: n.job.sourcePostedAt ?? (heldRow?.source_posted_at ? new Date(heldRow.source_posted_at) : null),
        held: heldRow?.status === 'active',
        strict: strictAgeSource(p.id),
        text: `${n.job.title}\n${n.job.description}`,
        openUntil: n.job.applicationDeadline ?? null,
      })
      if (stale) {
        r.skipped[stale.reason] = (r.skipped[stale.reason] ?? 0) + 1
        if (heldRow?.status === 'active') {
          // Found on the source (counts for the expiry ratio), archived as too old.
          seen.add(n.job.externalUrl)
          closed.set(heldRow.id, { reason: stale.reason, evidence: `ad posted ${stale.ageDays} days ago (limit ${stale.limitDays})` })
        }
        continue
      }
      // Not added to `seen`: a scraped copy we already hold expires below.
      if (own && (own.titles.has(foldTitle(n.job.title)) || own.urls.has(n.job.externalUrl))) {
        r.skipped['employer posted it'] = (r.skipped['employer posted it'] ?? 0) + 1
        continue
      }
      seen.add(n.job.externalUrl)
      r.jobsRelevant++
      opts.onJob?.(n.job)
      if (!store) continue
      try {
        const res = await store.upsert(n.job, existing.get(n.job.externalUrl))
        if (res === 'created') r.jobsCreated++
        else if (res === 'updated') r.jobsUpdated++
        else if (res === 'reactivated') r.jobsReactivated++
        else r.jobsUnchanged++
      } catch (err) {
        r.errors.push(`"${n.job.title}": ${err instanceof Error ? err.message : String(err)}`)
      }
    }
    if (store) {
      const f = await store.flush()
      r.jobsCreated -= f.failed.created ?? 0
      r.jobsUpdated -= f.failed.updated ?? 0
      r.jobsReactivated -= f.failed.reactivated ?? 0
      r.errors.push(...f.errors)
      if (staleUnchanged.size) {
        // Unread pages: check the stored ad text for a current-season mention first.
        const texts = await store.jobTexts([...staleUnchanged.keys()])
        for (const [id, v] of staleUnchanged) {
          if (namesCurrentSeason(texts.get(id) ?? '')) continue
          r.skipped[v.reason] = (r.skipped[v.reason] ?? 0) + 1
          closed.set(id, { reason: v.reason, evidence: `ad posted ${v.ageDays} days ago (limit ${v.limitDays})` })
        }
      }
      const closedN = await store.archiveClosed(closed)
      if (closedN) log(`not open any more (full / closed / season over / ad too old): archived ${closedN}`)
      const activeHeld = [...existing.values()].filter(e => e.status === 'active').length
      // Expire only under the prefixes that were listed in full this run.
      const inScope = (url: string) => listedScopes.some(pre => url.startsWith(pre))
      const scoped = new Map([...existing].filter(([url]) => inScope(url)))
      if (partial && listedScopes.length) {
        const held = [...scoped.values()].filter(e => e.status === 'active').length
        const seenIn = [...seen].filter(inScope).length
        if (held > 10 && seenIn < held * MIN_RATIO_TO_ARCHIVE) log(`skipping expiry: ${seenIn} found vs ${held} held on fully listed sites`)
        else {
          r.jobsArchived = await store.archiveMissing(scoped, seen)
          log(`expiry limited to ${listedScopes.length} fully listed site(s)`)
        }
      }
      else if (partial) log('skipping expiry: source only partly fetched')
      else if (seen.size === 0 && p.expireWhenEmpty && r.errors.length === 0) {
        // A small employer's careers page read in full with no open roles left.
        r.jobsArchived = await store.archiveMissing(existing, seen)
        if (r.jobsArchived) log(`careers page lists no roles: expired ${r.jobsArchived}`)
      }
      else if (seen.size === 0) log('skipping expiry: no relevant postings found')
      else if (activeHeld > 10 && seen.size < activeHeld * MIN_RATIO_TO_ARCHIVE) log(`skipping expiry: ${seen.size} found vs ${activeHeld} held`)
      else r.jobsArchived = await store.archiveMissing(existing, seen)
      // Held jobs this run didn't find and couldn't expire: archived once
      // missing MISSES_TO_ARCHIVE runs in a row. Not when the source returned
      // nothing at all with errors (an outage, not a closed job).
      if (!(seen.size === 0 && r.errors.length > 0)) {
        // A partly listed source that lists by prefix (Workday sites) only
        // counts misses under the prefixes it listed in full, none when it
        // listed none: a site whose listing failed wasn't looked at (1 Jan
        // 2027: 191 Alterra jobs archived as "missing" after two runs where
        // Workday 429'd 18 of 19 sites).
        const byScope = partial && (listedScopes.length > 0 || scopedListing)
        const gone = await store.noteMissing(byScope ? scoped : existing, seen)
        if (gone) log(`missing ${MISSES_TO_ARCHIVE} runs in a row: archived ${gone}`)
        r.jobsArchived += gone
      }
      r.jobsArchived += closedN
    }
    r.status = r.errors.length ? 'partial' : 'success'
  } catch (err) {
    r.status = 'error'
    r.errors.push(err instanceof Error ? err.message : String(err))
  }
  r.durationMs = Date.now() - start
  log(`${r.status}: found ${r.jobsFound}, relevant ${r.jobsRelevant}, new ${r.jobsCreated}, updated ${r.jobsUpdated}, archived ${r.jobsArchived} (${r.durationMs} ms)`)
  return r
}
