/**
 * Description backfill: fill job_post.description_clean (structured HTML +
 * facts, lib/description-format.ts) for jobs that have none yet, were built
 * with older rules (DESCRIPTION_FORMAT_VERSION) or whose description changed
 * since (hash mismatch, e.g. an employer edit). Runs in the scraper (GitHub
 * Actions) after each run and on demand (--descriptions-only); never on a page
 * request.
 *
 * Writes only the description_clean column: updated_at is left alone so a
 * refresh never sends a job back to the admin review queue (the trigger
 * treats it as derived). job_post.description is never touched. Idempotent:
 * a re-run writes only rows still stale. The column is derived data; undo is
 * the snapshot (opts.snapshot: one JSON line per row written, with the
 * description_clean it replaced; restore each with
 * `UPDATE sznapp.job_post SET description_clean = <json> WHERE id = <id>`),
 * or `UPDATE sznapp.job_post SET description_clean = NULL` (the page then
 * formats on the fly, as before the backfill).
 */
import { appendFileSync, writeFileSync } from 'node:fs'
import type { PrismaClient } from '@szn/database'
import { buildStoredDescription, DESCRIPTION_FORMAT_VERSION, fnv1a } from '../lib/description-format.js'

export interface DescriptionReport {
  scanned: number
  stale: number
  written: number
  /** Of the rows written: how many came out with lists / headings / definition rows / any structure. */
  structure: { lists: number; headings: number; defs: number; any: number }
  facts: { season: number; starts: number; pay: number; hours: number; contract: number }
  /** Ids written in this run (for the report artifact). */
  ids: string[]
}

const BATCH = 200

interface Row {
  id: string
  title: string
  source_site: string | null
  description: string | null
  v: number | null
  h: string | null
  old: unknown
}

export async function backfillDescriptions(
  db: PrismaClient,
  opts: { limit?: number; all?: boolean; dryRun?: boolean; log?: (m: string) => void; /** JSONL file: each written row's previous description_clean. */ snapshot?: string } = {},
): Promise<DescriptionReport> {
  const limit = opts.limit ?? 6000
  // Every job a visitor can open (active, filled/closed/archived pages stay reachable); not drafts.
  const rows = await db.$queryRaw<Row[]>`
    SELECT id, title, source_site, description,
           (description_clean->>'v')::int AS v, description_clean->>'h' AS h, description_clean AS old
    FROM sznapp.job_post
    WHERE status <> 'draft'
    ORDER BY (status = 'active') DESC, created_at DESC
    LIMIT ${limit}`
  const stale = rows.filter(r => opts.all === true || r.v !== DESCRIPTION_FORMAT_VERSION || r.h !== fnv1a(r.description ?? ''))
  const report: DescriptionReport = {
    scanned: rows.length,
    stale: stale.length,
    written: 0,
    structure: { lists: 0, headings: 0, defs: 0, any: 0 },
    facts: { season: 0, starts: 0, pay: 0, hours: 0, contract: 0 },
    ids: [],
  }
  for (let i = 0; i < stale.length; i += BATCH) {
    const chunk = stale.slice(i, i + BATCH).map(r => {
      const d = buildStoredDescription(r.description, r.title, r.source_site)
      const s = d.stats
      if (s.lists) report.structure.lists++
      if (s.headings) report.structure.headings++
      if (s.defs) report.structure.defs++
      if (s.lists || s.headings || s.defs) report.structure.any++
      for (const k of Object.keys(report.facts) as (keyof DescriptionReport['facts'])[]) if (d.facts[k]) report.facts[k]++
      return { id: r.id, d }
    })
    if (opts.snapshot && !opts.dryRun) {
      if (i === 0) writeFileSync(opts.snapshot, `${JSON.stringify({ snapshot: 'job_post.description_clean before backfill', at: new Date().toISOString() })}\n`)
      appendFileSync(opts.snapshot, stale.slice(i, i + BATCH).map(r => JSON.stringify({ id: r.id, description_clean: r.old })).join('\n') + '\n')
    }
    if (opts.dryRun) {
      report.written += chunk.length
    } else {
      report.written += await db.$executeRaw`
        UPDATE sznapp.job_post AS j SET description_clean = x.d
        FROM jsonb_to_recordset(${JSON.stringify(chunk)}::jsonb) AS x(id text, d jsonb)
        WHERE j.id = x.id`
    }
    report.ids.push(...chunk.map(c => c.id))
  }
  opts.log?.(`[descriptions] scanned ${report.scanned}, stale ${report.stale}, ${opts.dryRun ? 'would write' : 'wrote'} ${report.written}; structured ${report.structure.any}`)
  return report
}

export function descriptionsMarkdown(r: DescriptionReport, dryRun = false): string {
  const n = r.written || 1
  const pct = (x: number) => `${Math.round((x / n) * 100)}%`
  return [
    '## Job descriptions (structured HTML)',
    `Scanned ${r.scanned} job(s); ${r.stale} new or stale; ${dryRun ? 'would write' : 'wrote'} ${r.written}.`,
    '',
    '| Of the rows written | Jobs | Share |',
    '|---|---:|---:|',
    `| Any structure | ${r.structure.any} | ${pct(r.structure.any)} |`,
    `| Lists | ${r.structure.lists} | ${pct(r.structure.lists)} |`,
    `| Headings | ${r.structure.headings} | ${pct(r.structure.headings)} |`,
    `| Definition rows | ${r.structure.defs} | ${pct(r.structure.defs)} |`,
    `| Season dates read | ${r.facts.season} | ${pct(r.facts.season)} |`,
    `| Start read | ${r.facts.starts} | ${pct(r.facts.starts)} |`,
    `| Pay read | ${r.facts.pay} | ${pct(r.facts.pay)} |`,
    `| Hours read | ${r.facts.hours} | ${pct(r.facts.hours)} |`,
    '',
    'Undo: `UPDATE sznapp.job_post SET description_clean = NULL;` (derived column; pages fall back to formatting on the fly).',
    '',
  ].join('\n')
}
