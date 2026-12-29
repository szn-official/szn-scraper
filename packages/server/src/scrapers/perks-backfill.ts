/**
 * Perks backfill: fill job_post.perks for active jobs that have none yet,
 * were read with older rules (PERKS_VERSION), or are employer-posted and
 * changed since they were read. Runs in the scraper (GitHub Actions) after
 * each run and on demand (--perks-only); never on a page request.
 *
 * Writes only the perks column, and keeps updated_at: job_post has a BEFORE
 * UPDATE trigger (update_job_post_timestamp) that stamps updated_at on every
 * write, so each batch runs in a transaction with
 * `SET LOCAL session_replication_role = replica`, which skips that trigger
 * for this statement only. A perks refresh then never looks like an edit
 * (admin review queue, sitemap lastmod).
 *
 * Employer-posted jobs (source <> 'external'): their own benefit picks
 * (job_benefit) and visa answer feed the rules, and a perk already stored for
 * them is never taken away by a re-read (union), so nothing an employer set
 * is overwritten. --perks-dry reads and reports without writing;
 * --perks-scraped limits the run to scraped rows.
 */
import type { PrismaClient } from '@szn/database'
import { BOOL_PERKS, extractPerks, PERKS_VERSION, type JobPerks, type PerkKey } from './lib/perks.js'

const KEYS: PerkKey[] = [...BOOL_PERKS, 'pay']

export interface PerksReport {
  scanned: number
  written: number
  /** Rows whose perks (any key) differ from what was stored. */
  changed: number
  dryRun: boolean
  /** Among the scanned rows: how many had each perk before and after this read. */
  scannedBefore: Record<PerkKey | 'any', number>
  scannedAfter: Record<PerkKey | 'any', number>
  /** Every row whose perks changed: what was stored and what the rules give (the backup for an undo). */
  changes: { id: string; before: Record<string, unknown> | null; after: JobPerks }[]
  /** Live runs: every row written and the perks it held before (undo restores these). */
  backup: { id: string; perks: Record<string, unknown> | null }[]
  /** Active jobs with each perk after the run (whole table; before the run when dry). */
  coverage: { active: number } & Record<PerkKey | 'any', number>
}

const BATCH = 200

interface Row {
  id: string
  title: string
  description: string
  benefit_details: string | null
  additional_info: string | null
  visa_sponsorship_available: boolean | null
  source: string
  perks: Record<string, unknown> | null
  benefits: string[] | null
}

const zero = () => Object.fromEntries([...KEYS, 'any'].map(k => [k, 0])) as Record<PerkKey | 'any', number>

function tally(t: Record<PerkKey | 'any', number>, p: Record<string, unknown> | null) {
  let any = false
  for (const k of KEYS) {
    const on = k === 'pay' ? typeof p?.pay === 'string' && p.pay.trim() !== '' : p?.[k] === true
    if (on) { t[k]++; any = true }
  }
  if (any) t.any++
}

/** The perks to store for a row: fresh rules, plus (employer rows only) every perk already stored. */
export function perksForRow(r: Pick<Row, 'title' | 'description' | 'benefit_details' | 'additional_info' | 'visa_sponsorship_available' | 'source' | 'perks' | 'benefits'>, at: string): JobPerks {
  const employer = r.source !== 'external'
  const fresh: JobPerks = {
    ...extractPerks({
      title: r.title,
      description: r.description,
      extra: [r.benefit_details, r.additional_info],
      benefits: employer ? r.benefits ?? [] : [],
      // Only an employer's own form answer counts; scraped rows default to false.
      visaSponsorship: employer ? r.visa_sponsorship_available : null,
    }),
    at,
  }
  if (employer && r.perks && typeof r.perks === 'object') {
    for (const k of BOOL_PERKS) if (r.perks[k] === true) fresh[k] = true
    if (!fresh.pay && typeof r.perks.pay === 'string' && r.perks.pay.trim()) fresh.pay = r.perks.pay
  }
  return fresh
}

/**
 * One batch: perks only, with the updated_at trigger skipped for this
 * transaction (see the file comment). If the role may not set
 * session_replication_role, fall back to a plain update and say so.
 */
export async function writePerks(db: PrismaClient, chunk: { id: string; perks: JobPerks }[], log?: (m: string) => void): Promise<number> {
  const json = JSON.stringify(chunk)
  try {
    return await db.$transaction(async (tx) => {
      await tx.$executeRawUnsafe('SET LOCAL session_replication_role = replica')
      return tx.$executeRaw`
        UPDATE sznapp.job_post AS j SET perks = x.perks
        FROM jsonb_to_recordset(${json}::jsonb) AS x(id text, perks jsonb)
        WHERE j.id = x.id`
    })
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    if (!/session_replication_role|permission denied/i.test(msg)) throw err
    log?.(`[perks] cannot skip the updated_at trigger (${msg.slice(0, 120)}); writing perks with it`)
    return db.$executeRaw`
      UPDATE sznapp.job_post AS j SET perks = x.perks
      FROM jsonb_to_recordset(${json}::jsonb) AS x(id text, perks jsonb)
      WHERE j.id = x.id`
  }
}

function same(a: Record<string, unknown> | null, b: JobPerks): boolean {
  return KEYS.every(k => (a?.[k] ?? undefined) === ((b as Record<string, unknown>)[k] ?? undefined))
}

export async function backfillPerks(
  db: PrismaClient,
  opts: { limit?: number; all?: boolean; dryRun?: boolean; scrapedOnly?: boolean; log?: (m: string) => void } = {},
): Promise<PerksReport> {
  const limit = opts.limit ?? 5000
  const dry = opts.dryRun === true
  const rows = await db.$queryRaw<Row[]>`
    SELECT j.id, j.title, j.description, j.benefit_details, j.additional_info, j.visa_sponsorship_available, j.source, j.perks,
           CASE WHEN j.source <> 'external'
                THEN (SELECT array_agg(b.benefit_text) FROM sznapp.job_benefit b WHERE b.job_post_id = j.id) END AS benefits
    FROM sznapp.job_post j
    WHERE j.status = 'active'
      AND (${opts.scrapedOnly !== true} OR j.source = 'external')
      AND (${opts.all === true}
        OR j.perks IS NULL
        OR coalesce((j.perks->>'v')::int, 0) < ${PERKS_VERSION}
        OR (j.source <> 'external' AND j.updated_at > coalesce((j.perks->>'at')::timestamptz, 'epoch'::timestamptz)))
    ORDER BY j.created_at DESC
    LIMIT ${limit}`
  const at = new Date().toISOString()
  const scannedBefore = zero()
  const scannedAfter = zero()
  let written = 0
  let changed = 0
  const changes: PerksReport['changes'] = []
  const backup: PerksReport['backup'] = []
  for (let i = 0; i < rows.length; i += BATCH) {
    const chunk = rows.slice(i, i + BATCH).map(r => {
      const perks = perksForRow(r, at)
      tally(scannedBefore, r.perks)
      tally(scannedAfter, perks as Record<string, unknown>)
      if (!same(r.perks, perks)) { changed++; changes.push({ id: r.id, before: r.perks, after: perks }) }
      return { id: r.id, perks }
    })
    if (dry) continue
    for (const r of rows.slice(i, i + BATCH)) backup.push({ id: r.id, perks: r.perks })
    written += await writePerks(db, chunk, opts.log)
  }
  const sel = KEYS.map(k => k === 'pay'
    ? `count(*) FILTER (WHERE nullif(btrim(perks->>'pay'), '') IS NOT NULL) AS "pay"`
    : `count(*) FILTER (WHERE (perks->>'${k}') = 'true') AS "${k}"`).join(', ')
  const [c] = await db.$queryRawUnsafe<Record<string, bigint>[]>(
    `SELECT count(*) AS active,
            count(*) FILTER (WHERE perks ?| array[${KEYS.map(k => `'${k}'`).join(',')}]) AS any,
            ${sel}
     FROM sznapp.job_post WHERE status = 'active' AND hidden = false`)
  const coverage = { active: Number(c?.active ?? 0), any: Number(c?.any ?? 0) } as PerksReport['coverage']
  for (const k of KEYS) coverage[k] = Number(c?.[k] ?? 0)
  const report: PerksReport = { scanned: rows.length, written, changed, dryRun: dry, scannedBefore, scannedAfter, changes, backup, coverage }
  opts.log?.(`[perks] ${dry ? 'DRY RUN: ' : ''}read ${report.scanned}, changed ${report.changed}, wrote ${report.written}; active ${coverage.active}, with any perk ${coverage.any}`)
  return report
}

const LABEL: Record<PerkKey | 'any', string> = {
  any: 'Any', pay: 'Pay', accommodation: 'Accommodation', lift_pass: 'Lift pass', meals: 'Meals', visa: 'Visa help',
  ski_lessons: 'Ski lessons', gear: 'Gear discount', discounts: 'Staff discounts', transport: 'Transport to work',
  travel: 'Travel to resort', bonus: 'Bonus', insurance: 'Insurance', retirement: 'Retirement plan',
  paid_leave: 'Paid leave', childcare: 'Childcare', uniform: 'Uniform', tips: 'Tips',
}

export function perksMarkdown(r: PerksReport): string {
  const c = r.coverage
  const pct = (n: number, of: number) => (of ? `${Math.round((n / of) * 100)}%` : '–')
  const rows = (['any', ...KEYS] as (PerkKey | 'any')[]).map(k =>
    `| ${LABEL[k]} | ${r.scannedBefore[k]} | ${r.scannedAfter[k]} | ${c[k]} | ${pct(c[k], c.active)} |`)
  return [
    `## Perks${r.dryRun ? ' (dry run, nothing written)' : ''}`,
    `Read ${r.scanned} job(s) with rules v${PERKS_VERSION}; ${r.changed} changed; wrote ${r.written}.`,
    '',
    `| Perk | Read: before | Read: after | Active jobs${r.dryRun ? ' (now)' : ''} | Share |`,
    '|---|---:|---:|---:|---:|',
    ...rows,
    `| (active total) | | | ${c.active} | |`,
    '',
  ].join('\n')
}
