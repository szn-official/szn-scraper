/**
 * Scraper CLI — runs outside the Worker (GitHub Actions / a laptop).
 *
 *   tsx --import ./scripts/register-wasm.mjs src/scrapers/cli.ts [--dry-run] [--source id,id] [--summary file.md] [--json file.json] [--sample N] [--detail-budget N]
 *
 * --detail-budget N caps per-job detail requests per source.
 * After a live run, companies missing a logo/cover/socials are enriched from
 * their homepages (enrich.ts); --no-enrich skips that, --enrich-only runs just
 * that (backfill), --enrich-limit N caps how many companies are read.
 * After a live run, active jobs without perks (or read with older rules) get
 * them (perks-backfill.ts); --no-perks skips that, --perks-only runs just that,
 * --perks-all re-reads every active job, --perks-dry reports without writing,
 * --perks-scraped limits the backfill to scraped rows.
 * After a live run, jobs whose description has no structured HTML yet (or
 * stale HTML) get it (description-clean-backfill.ts); --no-descriptions skips
 * that, --descriptions-only runs just that, --descriptions-all rebuilds every
 * job, --descriptions-dry reads and reports without writing,
 * --descriptions-snapshot file.jsonl first saves each row's current
 * description_clean (undo: scripts in the file's header line).
 * `npm run descriptions:audit` reports what still reads badly, by source.
 * After a live run, jobs whose photo scene is missing or stale get one
 * (photo-backfill.ts); --no-photos skips that, --photos-only runs just that,
 * --photos-dry reports without writing, --photos-snapshot file.jsonl saves
 * each row's current photo first (undo).
 * Facebook groups (facebook/run.ts, needs APIFY_TOKEN): after the employer
 * sources, new posts of the groups in facebook/groups.ts are stored as
 * pending candidates for review (scripts/fb-review.mjs); --no-facebook
 * skips that, --facebook-only (or --source facebook-groups) runs just that.
 * --dry-run fetches and normalises only: no database connection at all.
 * Exit code 1 when every selected source errored.
 */
import { appendFileSync, writeFileSync } from 'node:fs'
import type { PrismaClient } from '@szn/database'
import { runScrapers, getAllScrapers } from './index.js'
import { enrichCompanies, enrichMarkdown, type EnrichReport } from './enrich.js'
import { backfillPerks, perksMarkdown, type PerksReport } from './perks-backfill.js'
import { backfillDescriptions, descriptionsMarkdown, type DescriptionReport } from './description-clean-backfill.js'
import { backfillPhotos, photosMarkdown, type PhotoReport } from './photo-backfill.js'
import type { ScrapeReport, ScrapedJob } from './types.js'
import { FB_SOURCE_ID, runFacebookGroups, type FacebookReport } from './facebook/run.js'

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`)
  return i >= 0 ? process.argv[i + 1] : undefined
}
const has = (name: string) => process.argv.includes(`--${name}`)

export function reportMarkdown(report: ScrapeReport): string {
  const rows = report.results.map(r =>
    `| ${r.scraperName} | ${r.status} | ${r.jobsFound} | ${r.jobsRelevant} | ${r.jobsCreated} | ${r.jobsUpdated} | ${r.jobsReactivated} | ${r.jobsArchived} | ${r.errors.length ? r.errors.slice(0, 2).join('; ').replace(/\|/g, '/').slice(0, 200) : ''} |`)
  const t = report.results.reduce(
    (a, r) => ({ f: a.f + r.jobsFound, rel: a.rel + r.jobsRelevant, c: a.c + r.jobsCreated, u: a.u + r.jobsUpdated, re: a.re + r.jobsReactivated, ar: a.ar + r.jobsArchived }),
    { f: 0, rel: 0, c: 0, u: 0, re: 0, ar: 0 },
  )
  return [
    `## SZN scraper run ${report.dryRun ? '(dry run, no DB writes)' : ''}`,
    `Started ${report.startedAt}, finished ${report.completedAt}. Triggered by ${report.triggeredBy}.`,
    '',
    '| Source | Status | Found | Kept | New | Updated | Reactivated | Expired | Errors |',
    '|---|---|---:|---:|---:|---:|---:|---:|---|',
    ...rows,
    `| **Total** | | **${t.f}** | **${t.rel}** | **${t.c}** | **${t.u}** | **${t.re}** | **${t.ar}** | |`,
    '',
  ].join('\n')
}

async function saveRun(db: PrismaClient, report: ScrapeReport) {
  const schema = (() => {
    try { return new URL(process.env.DATABASE_URL ?? '').searchParams.get('schema') ?? 'sznapp' } catch { return 'sznapp' }
  })()
  if (!/^[a-z_][a-z0-9_]*$/.test(schema)) return
  for (const r of report.results) {
    try {
      await db.$executeRawUnsafe(
        `INSERT INTO "${schema}".scraper_run (source_id, source_name, status, started_at, finished_at, jobs_found, jobs_relevant, jobs_created, jobs_updated, jobs_archived, jobs_reactivated, errors, triggered_by)
         VALUES ($1,$2,$3,$4::timestamptz,$5::timestamptz,$6,$7,$8,$9,$10,$11,$12::jsonb,$13)`,
        r.scraperId, r.scraperName, r.status, report.startedAt, report.completedAt,
        r.jobsFound, r.jobsRelevant, r.jobsCreated, r.jobsUpdated, r.jobsArchived, r.jobsReactivated,
        JSON.stringify({ errors: r.errors.slice(0, 20), skipped: r.skipped }), report.triggeredBy,
      )
    } catch (err) {
      console.warn(`could not record scraper_run (${err instanceof Error ? err.message : err}); continuing`)
      return
    }
  }
}

/** Markdown summary of the Facebook groups step. */
export function facebookMarkdown(r: FacebookReport): string {
  const dropped = Object.entries(r.dropped).map(([k, v]) => `${k} ${v}`).join(', ') || 'none'
  return [
    '## Facebook groups',
    `${r.status}${r.note ? ` (${r.note})` : ''}. Read ${r.read} posts since ${r.since ?? '-'}; stored ${r.stored} pending for review, ${r.duplicates} cross-posts, ${r.known} already held; dropped: ${dropped}. Expired ${r.expired} published job(s); closed ${r.closed ?? 0} as filled (re-read ${r.rechecked ?? 0} published post(s))${r.closedJobs?.length ? `: ${r.closedJobs.map(c => `${c.job_id} "${c.phrase}" (${c.source})`).join('; ')}` : ''}.`,
    `Apify run ${r.apifyRunId ?? '-'}, cost $${(r.costUsd ?? 0).toFixed(3)}, month so far $${(r.monthUsedUsd ?? 0).toFixed(2)} before this run.${r.errors.length ? ` Errors: ${r.errors.slice(0, 3).join('; ')}` : ''}`,
    '',
  ].join('\n')
}

async function saveFacebookRun(db: PrismaClient, r: FacebookReport, startedAt: string, triggeredBy: string) {
  if (r.status === 'skipped' && !r.expired && !r.closed) return
  try {
    await db.$executeRaw`
      INSERT INTO sznapp.scraper_run (source_id, source_name, status, started_at, finished_at, jobs_found, jobs_relevant, jobs_created, jobs_updated, jobs_archived, jobs_reactivated, errors, triggered_by)
      VALUES (${FB_SOURCE_ID}, 'Facebook groups (review queue)', ${r.status === 'skipped' ? 'success' : r.status}, ${startedAt}::timestamptz, now(), ${r.read}, ${r.stored}, 0, 0, ${r.expired + (r.closed ?? 0)}, 0,
              ${JSON.stringify({ errors: r.errors.slice(0, 20), skipped: r.dropped, apify_run: r.apifyRunId ?? null, cost_usd: r.costUsd ?? null, month_used_usd: r.monthUsedUsd ?? null, since: r.since ?? null, duplicates: r.duplicates, expired: r.expired, closed_filled: r.closedJobs ?? [], rechecked: r.rechecked ?? 0, note: r.note ?? null })}::jsonb, ${triggeredBy})`
  } catch (err) {
    console.warn(`could not record facebook scraper_run (${err instanceof Error ? err.message : err})`)
  }
}

async function main() {
  const dryRun = has('dry-run')
  const allIds = arg('source')?.split(',').map(s => s.trim()).filter(Boolean)
  // facebook-groups is not an employer source: it runs after them (or alone).
  const facebookAsked = !!allIds?.includes(FB_SOURCE_ID)
  const ids = allIds?.filter(id => id !== FB_SOURCE_ID)
  const facebookOnly = has('facebook-only') || (facebookAsked && !ids?.length)
  const runFacebook = !has('no-facebook') && (facebookOnly || facebookAsked || !allIds?.length)
  const sampleN = Number(arg('sample') ?? 0)
  const samples: ScrapedJob[] = []
  const valid = new Set(getAllScrapers().map(s => s.id))
  for (const id of ids ?? []) if (!valid.has(id)) throw new Error(`Unknown source "${id}". Known: ${[...valid].join(', ')}`)

  let db: PrismaClient | null = null
  if (!dryRun) {
    const mod = await import('@szn/database')
    db = mod.db
  }
  const enrichOnly = has('enrich-only')
  const runEnrich = async (): Promise<EnrichReport | null> => {
    if (!db || has('no-enrich')) return null
    const limit = arg('enrich-limit') !== undefined ? Number(arg('enrich-limit')) : undefined
    const r = await enrichCompanies(db, { log: m => console.log(m), limit })
    const md = enrichMarkdown(r)
    console.log(`\n${md}`)
    const summary = arg('summary') ?? process.env.GITHUB_STEP_SUMMARY
    if (summary) appendFileSync(summary, md)
    return r
  }
  const runPerks = async (): Promise<PerksReport | null> => {
    if (!db || has('no-perks')) return null
    const r = await backfillPerks(db, { log: m => console.log(m), all: has('perks-all'), dryRun: has('perks-dry'), scrapedOnly: has('perks-scraped') })
    const md = perksMarkdown(r)
    console.log(`\n${md}`)
    const summary = arg('summary') ?? process.env.GITHUB_STEP_SUMMARY
    if (summary) appendFileSync(summary, md)
    return r
  }
  const runDescriptions = async (): Promise<DescriptionReport | null> => {
    if (!db || has('no-descriptions')) return null
    const dry = has('descriptions-dry')
    const r = await backfillDescriptions(db, { log: m => console.log(m), all: has('descriptions-all'), dryRun: dry, snapshot: arg('descriptions-snapshot') })
    const md = descriptionsMarkdown(r, dry)
    console.log(`\n${md}`)
    const summary = arg('summary') ?? process.env.GITHUB_STEP_SUMMARY
    if (summary) appendFileSync(summary, md)
    return r
  }
  const runPhotos = async (): Promise<PhotoReport | null> => {
    if (!db || has('no-photos')) return null
    const dry = has('photos-dry')
    const r = await backfillPhotos(db, { log: m => console.log(m), dryRun: dry, snapshot: arg('photos-snapshot') })
    const md = photosMarkdown(r, dry)
    console.log(`\n${md}`)
    const summary = arg('summary') ?? process.env.GITHUB_STEP_SUMMARY
    if (summary) appendFileSync(summary, md)
    return r
  }
  if (has('photos-only')) {
    if (!db) throw new Error('--photos-only needs a database (not --dry-run)')
    const r = await runPhotos()
    const jsonOut = arg('json')
    if (jsonOut && r) writeFileSync(jsonOut, JSON.stringify({ photos: r }, null, 2))
    await db.$disconnect()
    return
  }
  if (has('descriptions-only')) {
    if (!db) throw new Error('--descriptions-only needs a database (not --dry-run)')
    const r = await runDescriptions()
    const jsonOut = arg('json')
    if (jsonOut && r) writeFileSync(jsonOut, JSON.stringify({ descriptions: r }, null, 2))
    await db.$disconnect()
    return
  }
  if (has('perks-only')) {
    if (!db) throw new Error('--perks-only needs a database (not --dry-run)')
    const r = await runPerks()
    const jsonOut = arg('json')
    if (jsonOut && r) writeFileSync(jsonOut, JSON.stringify({ perks: r }, null, 2))
    await db.$disconnect()
    return
  }
  const triggeredBy = process.env.GITHUB_ACTIONS ? `github-actions:${process.env.GITHUB_EVENT_NAME ?? 'run'}` : 'cli'
  const facebookStep = async (): Promise<FacebookReport | null> => {
    if (!runFacebook) return null
    const startedAt = new Date().toISOString()
    const r = await runFacebookGroups(db, { token: process.env.APIFY_TOKEN || undefined, log: m => console.log(m), dryRun })
    const md = facebookMarkdown(r)
    console.log(`\n${md}`)
    const summary = arg('summary') ?? process.env.GITHUB_STEP_SUMMARY
    if (summary) appendFileSync(summary, md)
    if (db) await saveFacebookRun(db, r, startedAt, triggeredBy)
    return r
  }
  if (facebookOnly) {
    const r = await facebookStep()
    const jsonOut = arg('json')
    if (jsonOut) writeFileSync(jsonOut, JSON.stringify({ facebook: r }, null, 2))
    if (db) await db.$disconnect()
    if (r?.status === 'error') process.exit(1)
    return
  }
  if (enrichOnly) {
    if (!db) throw new Error('--enrich-only needs a database (not --dry-run)')
    const r = await runEnrich()
    const jsonOut = arg('json')
    if (jsonOut && r) writeFileSync(jsonOut, JSON.stringify({ enrichment: r }, null, 2))
    await db.$disconnect()
    return
  }
  const report = await runScrapers(db, ids?.length ? ids : 'all', triggeredBy, {
    dryRun,
    detailBudget: arg('detail-budget') !== undefined ? Number(arg('detail-budget')) : undefined,
    log: m => console.log(m),
    onJob: j => { if (samples.length < sampleN || sampleN < 0) samples.push(j) },
  })

  const md = reportMarkdown(report)
  console.log(`\n${md}`)
  const summary = arg('summary') ?? process.env.GITHUB_STEP_SUMMARY
  if (summary) appendFileSync(summary, md)
  let facebook: FacebookReport | null = null
  try { facebook = await facebookStep() } catch (err) { console.warn(`facebook groups skipped: ${err instanceof Error ? err.message : err}`) }
  let perks: PerksReport | null = null
  if (db) {
    try { perks = await runPerks() } catch (err) { console.warn(`perks skipped: ${err instanceof Error ? err.message : err}`) }
  }
  let descriptions: DescriptionReport | null = null
  if (db) {
    try { descriptions = await runDescriptions() } catch (err) { console.warn(`descriptions skipped: ${err instanceof Error ? err.message : err}`) }
  }
  let photos: PhotoReport | null = null
  if (db) {
    try { photos = await runPhotos() } catch (err) { console.warn(`photos skipped: ${err instanceof Error ? err.message : err}`) }
  }
  let enrichment: EnrichReport | null = null
  if (db) {
    try { enrichment = await runEnrich() } catch (err) { console.warn(`enrichment skipped: ${err instanceof Error ? err.message : err}`) }
  }
  const jsonOut = arg('json')
  if (jsonOut) writeFileSync(jsonOut, JSON.stringify({ report, facebook, samples, perks, descriptions, photos, enrichment }, null, 2))

  if (db) {
    await saveRun(db, report)
    await db.$disconnect()
  }
  const allFailed = report.results.length > 0 && report.results.every(r => r.status === 'error')
  if (allFailed) {
    console.error('Every source failed.')
    process.exit(1)
  }
}

main().catch(err => {
  console.error(err)
  process.exit(1)
})
