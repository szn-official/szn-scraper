/**
 * Photo backfill (29 Dec 2026): fill job_post.photo (scene + default photo,
 * lib/job-scene.ts and lib/job-photos.ts) for jobs that have none, or one
 * from older rules (PHOTO_PICK_VERSION), or one their title/text no longer
 * reads as. Runs in the scraper after each run (so a version bump reaches
 * every job) and on demand (--photos-only); never on a page request.
 *
 * Writes only the photo column: updated_at is left alone (derived column in
 * job_post_update_timestamp(), 00040). Idempotent: a re-run writes only rows
 * whose pick changed. Undo: the snapshot (opts.snapshot: one JSON line per
 * row written, with the photo it replaced; restore each with
 * `UPDATE sznapp.job_post SET photo = <json> WHERE id = <id>`), or
 * `UPDATE sznapp.job_post SET photo = NULL` (the web app then picks from the
 * title on each request, as before).
 */
import { appendFileSync, writeFileSync } from 'node:fs'
import type { PrismaClient } from '@szn/database'
import { buildPhotoPick, storedPhotoPick, type StoredPhotoPick } from '../lib/job-photos.js'
import { isSeasonKind, isWorld } from '../lib/worlds.js'

export interface PhotoReport {
  scanned: number
  written: number
  /** Scenes of the rows scanned. */
  scenes: Record<string, number>
  /** Where each scene was read from (title, description, place, employer, world). */
  by: Record<string, number>
}

const BATCH = 300

interface Row {
  id: string
  title: string
  description: string | null
  world: string | null
  season: string | null
  category_id: string | null
  place: string | null
  company_name: string | null
  photo: unknown
}

function same(a: StoredPhotoPick | null, b: StoredPhotoPick): boolean {
  return !!a && a.scene === b.scene && a.slug === b.slug && a.family === b.family && a.by === b.by
}

export async function backfillPhotos(
  db: PrismaClient,
  opts: { limit?: number; dryRun?: boolean; log?: (m: string) => void; /** JSONL file: each written row's previous photo. */ snapshot?: string } = {},
): Promise<PhotoReport> {
  const limit = opts.limit ?? 8000
  const rows = await db.$queryRaw<Row[]>`
    SELECT j.id, j.title, left(j.description, 6000) AS description, j.world, j.season, j.category_id, j.photo,
           concat_ws(', ', l.name, nullif(btrim(j.meta #>> '{scraper,resort}'), ''), coalesce(l.country, nullif(btrim(j.meta #>> '{scraper,country}'), ''))) AS place,
           c.name AS company_name
    FROM sznapp.job_post j
    LEFT JOIN sznapp.company_profile c ON c.id = j.company_id
    LEFT JOIN sznapp.location l ON l.id = j.location_id
    WHERE j.status <> 'draft'
    ORDER BY (j.status = 'active') DESC, j.created_at DESC
    LIMIT ${limit}`
  const report: PhotoReport = { scanned: rows.length, written: 0, scenes: {}, by: {} }
  const changed: { id: string; p: StoredPhotoPick; old: unknown }[] = []
  for (const r of rows) {
    const p = buildPhotoPick({
      id: r.id,
      title: r.title,
      description: r.description,
      place: r.place,
      companyName: r.company_name,
      world: isWorld(r.world) ? r.world : null,
      season: isSeasonKind(r.season) ? r.season : null,
      categoryId: r.category_id,
    })
    report.scenes[p.scene] = (report.scenes[p.scene] ?? 0) + 1
    report.by[p.by] = (report.by[p.by] ?? 0) + 1
    if (!same(storedPhotoPick(r.photo), p)) changed.push({ id: r.id, p, old: r.photo ?? null })
  }
  for (let i = 0; i < changed.length; i += BATCH) {
    const chunk = changed.slice(i, i + BATCH)
    if (opts.snapshot && !opts.dryRun) {
      if (i === 0) writeFileSync(opts.snapshot, `${JSON.stringify({ snapshot: 'job_post.photo before backfill', at: new Date().toISOString() })}\n`)
      appendFileSync(opts.snapshot, chunk.map(c => JSON.stringify({ id: c.id, photo: c.old })).join('\n') + '\n')
    }
    if (opts.dryRun) {
      report.written += chunk.length
    } else {
      report.written += await db.$executeRaw`
        UPDATE sznapp.job_post AS j SET photo = x.p
        FROM jsonb_to_recordset(${JSON.stringify(chunk.map(c => ({ id: c.id, p: c.p })))}::jsonb) AS x(id text, p jsonb)
        WHERE j.id = x.id`
    }
  }
  opts.log?.(`[photos] scanned ${report.scanned}, ${opts.dryRun ? 'would write' : 'wrote'} ${report.written}`)
  return report
}

export function photosMarkdown(r: PhotoReport, dryRun = false): string {
  const rows = Object.entries(r.scenes).sort((a, b) => b[1] - a[1]).map(([s, n]) => `| ${s} | ${n} |`)
  return [
    '## Job photos (scene + default photo)',
    `Scanned ${r.scanned} job(s); ${dryRun ? 'would write' : 'wrote'} ${r.written}. Read from: ${Object.entries(r.by).map(([k, n]) => `${k} ${n}`).join(', ')}.`,
    '',
    '| Scene | Jobs |',
    '|---|---:|',
    ...rows,
    '',
    'Undo: `UPDATE sznapp.job_post SET photo = NULL;` (derived column; the web app picks from the title on each request).',
    '',
  ].join('\n')
}
