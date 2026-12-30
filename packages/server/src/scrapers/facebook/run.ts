/**
 * Facebook groups source (30 Dec 2026). Reads the newest posts of the public
 * groups in groups.ts through Apify, drops what is plainly not a job offer
 * (heuristic.ts) and stores the rest in sznapp.fb_post_candidate as
 * 'pending'. Nothing is published here: a reviewer (Hark's scheduled review
 * after each run, scripts/fb-review.mjs) publishes or rejects candidates.
 *
 * Every run also takes down published Facebook jobs whose time is up
 * (meta.facebook.expires_at: FB_JOB_DAYS after the post, or the post's own
 * deadline/start date, set by the reviewer), and, when it reads a published
 * post again, takes its job down early if the post now says it is filled
 * (filled.ts; closeFilledJobs below; `fb-review.ts reopen` undoes it).
 *
 * Spend: one Apify run per scraper run, capped by maxTotalChargeUsd
 * (FB_RUN_MAX_USD, Apify enforces it), and skipped entirely once the Apify
 * month has used FB_MONTH_CAP_USD (read from the API first). Only posts newer
 * than the last successful run (less a 12 h overlap) are read, and only the
 * fields we keep are downloaded (no author or reactions). Comments are read
 * only for posts that are already published jobs, only their text is used
 * (for the filled check) and none of it is stored.
 */
import { createHash } from 'node:crypto'
import type { PrismaClient } from '@szn/database'
import { FACEBOOK_GROUPS, FB_ACTOR, FB_MONTH_CAP_USD, FB_PER_GROUP, FB_RUN_MAX_USD } from './groups.js'
import { findFilled, type FilledMatch } from './filled.js'
import { canonicalPostUrl, foldPostText, preScore } from './heuristic.js'

export const FB_SOURCE_ID = 'facebook-groups'
export const FB_SOURCE_SITE = 'facebook_group'

export interface FacebookReport {
  status: 'success' | 'partial' | 'error' | 'skipped'
  note?: string
  apifyRunId?: string
  costUsd?: number
  monthUsedUsd?: number
  since?: string
  read: number
  stored: number
  duplicates: number
  known: number
  dropped: Record<string, number>
  expired: number
  /** Published Facebook jobs taken down because their re-read post says filled. */
  closed: number
  closedJobs?: { job_id: string; candidate_id: string; phrase: string; source: FilledMatch['source']; rule: string }[]
  /** Re-read posts of published jobs checked for a filled marker. */
  rechecked?: number
  errors: string[]
  durationMs: number
}

interface ApifyItem {
  url?: string
  time?: string
  text?: string
  groupTitle?: string
  facebookUrl?: string
  inputUrl?: string
  /** Only read for published posts (filled check); never stored. */
  topComments?: { text?: string | null }[] | null
}

const API = 'https://api.apify.com/v2'

async function apify<T>(token: string | undefined, path: string, init: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json', ...(init.headers as Record<string, string> | undefined) }
  // In GitHub Actions the token comes from APIFY_TOKEN; a sandbox proxy may inject it instead.
  if (token) headers.Authorization = `Bearer ${token}`
  const res = await fetch(`${API}${path}`, { ...init, headers })
  const body = await res.text()
  if (!res.ok) throw new Error(`Apify ${path.split('?')[0]}: HTTP ${res.status} ${body.slice(0, 200)}`)
  return JSON.parse(body) as T
}

/** md5 over the folded text: the same post cross-posted to several groups. */
export function postTextHash(text: string): string {
  return createHash('md5').update(foldPostText(text), 'utf8').digest('hex')
}

/** Archive published Facebook jobs whose time is up. Returns how many. */
export async function expireFacebookJobs(db: PrismaClient, now = new Date()): Promise<number> {
  const at = now.toISOString()
  return db.$executeRaw`
    UPDATE sznapp.job_post
    SET status = 'archived', updated_at = now(),
        meta = coalesce(meta, '{}'::jsonb) || jsonb_build_object('facebook_expired_at', ${at}::text)
    WHERE source = 'external' AND source_site = ${FB_SOURCE_SITE} AND status = 'active'
      AND (meta #>> '{facebook,expires_at}')::timestamptz < ${at}::timestamptz`
}

export async function runFacebookGroups(
  db: PrismaClient | null,
  opts: { token?: string; log?: (m: string) => void; dryRun?: boolean; now?: Date; allowNoToken?: boolean } = {},
): Promise<FacebookReport> {
  const start = Date.now()
  const now = opts.now ?? new Date()
  const log = (m: string) => opts.log?.(`[${FB_SOURCE_ID}] ${m}`)
  const r: FacebookReport = { status: 'success', read: 0, stored: 0, duplicates: 0, known: 0, dropped: {}, expired: 0, closed: 0, errors: [], durationMs: 0 }
  const done = (status?: FacebookReport['status'], note?: string) => {
    if (status) r.status = status
    if (note) { r.note = note; log(note) }
    r.durationMs = Date.now() - start
    log(`${r.status}: read ${r.read}, stored ${r.stored} pending, duplicates ${r.duplicates}, already held ${r.known}, dropped ${Object.values(r.dropped).reduce((a, b) => a + b, 0)}, expired ${r.expired}, closed as filled ${r.closed}${r.costUsd !== undefined ? `, cost $${r.costUsd.toFixed(3)}` : ''}`)
    return r
  }
  try {
    if (db && !opts.dryRun) {
      r.expired = await expireFacebookJobs(db, now)
      if (r.expired) log(`time up: archived ${r.expired} Facebook job(s)`)
    }
    if (!opts.token && !opts.allowNoToken) return done('skipped', 'APIFY_TOKEN not set: Facebook groups skipped')

    // Spend guard: the Apify month so far (Free plan $5/month; no card, so overspend fails anyway).
    const limits = await apify<{ data: { current: { monthlyUsageUsd: number }; limits: { maxMonthlyUsageUsd: number } } }>(opts.token, '/users/me/limits')
    r.monthUsedUsd = limits.data.current.monthlyUsageUsd
    const headroom = Math.min(FB_MONTH_CAP_USD, limits.data.limits.maxMonthlyUsageUsd ?? FB_MONTH_CAP_USD) - r.monthUsedUsd
    if (headroom < 0.05) return done('skipped', `Apify month already at $${r.monthUsedUsd.toFixed(2)} (cap $${FB_MONTH_CAP_USD}): run skipped`)
    const maxCharge = Math.min(FB_RUN_MAX_USD, Math.floor(headroom * 100) / 100)

    // Newest posts since the last successful run, less 12 h overlap; 4 days on the first run, never more than 7.
    let sinceMs = now.getTime() - 4 * 86_400_000
    if (db) {
      const last = await db.$queryRaw<{ at: Date | null }[]>`
        SELECT max(started_at) AS at FROM sznapp.scraper_run WHERE source_id = ${FB_SOURCE_ID} AND status IN ('success', 'partial') AND jobs_found > 0`
      if (last[0]?.at) sinceMs = new Date(last[0].at).getTime() - 12 * 3_600_000
    }
    sinceMs = Math.max(sinceMs, now.getTime() - 7 * 86_400_000)
    r.since = new Date(sinceMs).toISOString()

    const input = {
      startUrls: FACEBOOK_GROUPS.map(g => ({ url: g.url })),
      resultsLimit: Math.max(...FACEBOOK_GROUPS.map(g => g.perRun ?? FB_PER_GROUP)),
      viewOption: 'CHRONOLOGICAL',
      onlyPostsNewerThan: r.since,
    }
    log(`Apify ${FB_ACTOR}: ${FACEBOOK_GROUPS.length} groups, posts since ${r.since}, cap $${maxCharge} (month so far $${r.monthUsedUsd.toFixed(2)})`)
    const run = await apify<{ data: { id: string; status: string; defaultDatasetId: string } }>(opts.token,
      `/acts/${FB_ACTOR}/runs?maxTotalChargeUsd=${maxCharge}&timeout=900`, { method: 'POST', body: JSON.stringify(input) })
    r.apifyRunId = run.data.id
    let state = run.data
    const deadline = Date.now() + 16 * 60_000
    while (!['SUCCEEDED', 'FAILED', 'ABORTED', 'TIMED-OUT'].includes(state.status) && Date.now() < deadline) {
      state = (await apify<{ data: typeof state }>(opts.token, `/actor-runs/${run.data.id}?waitForFinish=60`)).data
    }
    const fin = (await apify<{ data: { status: string; usageTotalUsd?: number } }>(opts.token, `/actor-runs/${run.data.id}`)).data
    r.costUsd = fin.usageTotalUsd
    if (fin.status !== 'SUCCEEDED') r.errors.push(`Apify run ${run.data.id} ended ${fin.status}`)

    // Only the fields we keep: never the author, comments or reactions.
    const items = await apify<ApifyItem[]>(opts.token, `/datasets/${state.defaultDatasetId}/items?clean=1&fields=url,time,text,groupTitle,facebookUrl,inputUrl&limit=2000`)
    r.read = items.length
    const stored = await storeCandidates(db, items, r, { dryRun: opts.dryRun, runId: run.data.id, now })
    r.stored = stored
    // Posts we already published, read again: filled now? Their comments are fetched one by one, only for these.
    try {
      await closeFilledJobs(db, items, r, {
        dryRun: opts.dryRun, now, log,
        comments: async i => {
          const one = await apify<ApifyItem[]>(opts.token, `/datasets/${state.defaultDatasetId}/items?clean=1&offset=${i}&limit=1&fields=url,topComments`)
          if (canonicalPostUrl(one[0]?.url) !== canonicalPostUrl(items[i]?.url)) return []
          return (one[0]?.topComments ?? []).map(c => c?.text ?? '').filter(Boolean).slice(0, 30)
        },
      })
    } catch (err) {
      r.errors.push(`filled check: ${err instanceof Error ? err.message : String(err)}`)
    }
    return done(r.errors.length ? 'partial' : 'success')
  } catch (err) {
    r.errors.push(err instanceof Error ? err.message : String(err))
    return done('error')
  }
}

/** Score and store a batch of Apify items (exported for the backfill and tests). */
export async function storeCandidates(
  db: PrismaClient | null,
  items: ApifyItem[],
  r: Pick<FacebookReport, 'dropped' | 'duplicates' | 'known'>,
  opts: { dryRun?: boolean; runId?: string; now?: Date; maxAgeDays?: number } = {},
): Promise<number> {
  const now = opts.now ?? new Date()
  const maxAge = (opts.maxAgeDays ?? 21) * 86_400_000
  const drop = (why: string) => { r.dropped[why] = (r.dropped[why] ?? 0) + 1 }
  const rows: { url: string; group_url: string; group_name: string | null; posted_at: string | null; text: string; hash: string; score: number; signals: string[] }[] = []
  const seenUrl = new Set<string>()
  for (const it of items) {
    const url = canonicalPostUrl(it.url)
    if (!url) { drop('no post link'); continue }
    if (seenUrl.has(url)) continue
    seenUrl.add(url)
    const text = (it.text ?? '').replace(/\u0000/g, '').trim()
    const posted = it.time ? new Date(it.time) : null
    if (posted && !Number.isNaN(posted.getTime()) && now.getTime() - posted.getTime() > maxAge) { drop('older than 21 days'); continue }
    const p = preScore(text)
    if (p.drop) { drop(p.drop); continue }
    const group = canonicalGroupUrl(it.inputUrl ?? it.facebookUrl ?? url)
    rows.push({
      url, group_url: group, group_name: it.groupTitle?.slice(0, 200) ?? null,
      posted_at: posted && !Number.isNaN(posted.getTime()) ? posted.toISOString() : null,
      text: text.slice(0, 6000), hash: postTextHash(text), score: p.score, signals: p.signals,
    })
  }
  if (!db || opts.dryRun) return rows.length
  let stored = 0
  for (const row of rows) {
    // A cross-post of a post we already hold (same folded text, other group or link): kept as a duplicate.
    const dup = await db.$queryRaw<{ id: string; post_url: string; job_post_id: string | null }[]>`
      SELECT id, post_url, job_post_id FROM sznapp.fb_post_candidate
      WHERE text_hash = ${row.hash} AND post_url <> ${row.url} AND status <> 'duplicate'
      ORDER BY (status = 'published') DESC, created_at ASC LIMIT 1`
    const status = dup.length ? 'duplicate' : 'pending'
    const reason = dup.length ? `same text as ${dup[0].post_url}` : null
    const n = await db.$executeRaw`
      INSERT INTO sznapp.fb_post_candidate (post_url, group_url, group_name, posted_at, text, text_hash, score, signals, status, reason, job_post_id, apify_run_id)
      VALUES (${row.url}, ${row.group_url}, ${row.group_name}, ${row.posted_at}::timestamptz, ${row.text}, ${row.hash}, ${row.score}, ${JSON.stringify(row.signals)}::jsonb,
              ${status}, ${reason}, ${dup[0]?.job_post_id ?? null}, ${opts.runId ?? null})
      ON CONFLICT (post_url) DO NOTHING`
    if (!n) r.known++
    else if (dup.length) r.duplicates++
    else stored++
  }
  return stored
}

/** https://www.facebook.com/groups/<group> for a post or group link. */
export function canonicalGroupUrl(url: string): string {
  const m = /facebook\.com\/groups\/([^/?#]+)/i.exec(url)
  return m ? `https://www.facebook.com/groups/${m[1]}` : url.slice(0, 300)
}

interface PublishedRow { candidate_id: string; job_id: string; post_url: string; text: string; reason: string | null }

/**
 * Published Facebook jobs whose post, read again in this batch, now says the
 * job is filled (findFilled): archived like an expired one (status
 * 'archived'), with meta.filled = true and meta.facebook.closed_reason =
 * 'filled', closed_phrase, closed_source, closed_rule, closed_at and
 * closed_prev (what to put back); the candidate's reason becomes
 * 'filled: "<phrase>"' (it stays 'published'). Undo: `fb-review.ts reopen
 * <job id>`, which also sets meta.facebook.filled_check = 'off' so the job is
 * never closed this way again. Returns how many jobs were closed.
 */
export async function closeFilledJobs(
  db: PrismaClient | null,
  items: ApifyItem[],
  r: Pick<FacebookReport, 'closed' | 'closedJobs' | 'rechecked'>,
  opts: { dryRun?: boolean; now?: Date; log?: (m: string) => void; comments?: (index: number) => Promise<string[]>; published?: PublishedRow[] } = {},
): Promise<number> {
  const at = (opts.now ?? new Date()).toISOString()
  const index = new Map<string, number>()
  items.forEach((it, i) => { const u = canonicalPostUrl(it.url); if (u && !index.has(u)) index.set(u, i) })
  if (!index.size) return 0
  const rows = opts.published ?? (db ? await db.$queryRaw<PublishedRow[]>`
    SELECT c.id::text AS candidate_id, c.job_post_id AS job_id, c.post_url, c.text, c.reason
    FROM sznapp.fb_post_candidate c JOIN sznapp.job_post j ON j.id = c.job_post_id
    WHERE c.status = 'published' AND c.post_url = ANY(${[...index.keys()]}::text[])
      AND j.status = 'active' AND j.source_site = ${FB_SOURCE_SITE}
      AND coalesce(j.meta #>> '{facebook,filled_check}', 'on') <> 'off'` : [])
  r.rechecked = (r.rechecked ?? 0) + rows.length
  let closed = 0
  for (const row of rows) {
    const i = index.get(row.post_url)
    if (i === undefined) continue
    const it = items[i]
    let comments = (it.topComments ?? []).map(c => c?.text ?? '')
    if (!comments.length && opts.comments) {
      try { comments = await opts.comments(i) } catch (err) { opts.log?.(`comments of ${row.post_url} not read: ${err instanceof Error ? err.message : err}`) }
    }
    // Same cut as when it was stored, so a long post's tail never reads as new wording.
    const hit = findFilled({ storedText: row.text, text: (it.text ?? '').replace(/\u0000/g, '').trim().slice(0, 6000), comments })
    if (!hit) continue
    opts.log?.(`filled: job ${row.job_id} (${hit.source}, ${hit.rule}: "${hit.phrase}")${opts.dryRun || !db ? ' [dry run]' : ''}`)
    if (db && !opts.dryRun) {
      const res = await db.$queryRaw<{ jobs: number; cands: number }[]>`
        WITH j AS (
          UPDATE sznapp.job_post
          SET status = 'archived', updated_at = now(),
              meta = jsonb_set(coalesce(meta, '{}'::jsonb) || '{"filled": true}'::jsonb, '{facebook}',
                coalesce(meta -> 'facebook', '{}'::jsonb) || jsonb_build_object(
                  'closed_reason', 'filled', 'closed_phrase', ${hit.phrase}::text, 'closed_source', ${hit.source}::text,
                  'closed_rule', ${hit.rule}::text, 'closed_at', ${at}::text, 'closed_by', 'scraper',
                  'closed_prev', jsonb_build_object('status', status, 'filled', coalesce(meta -> 'filled', 'false'::jsonb), 'candidate_reason', ${row.reason}::text)))
          WHERE id = ${row.job_id} AND status = 'active' AND source_site = ${FB_SOURCE_SITE}
            AND coalesce(meta #>> '{facebook,filled_check}', 'on') <> 'off'
          RETURNING id),
        c AS (
          UPDATE sznapp.fb_post_candidate SET reason = ${`filled: "${hit.phrase}"`.slice(0, 300)}
          WHERE id::text = ${row.candidate_id} AND status = 'published' AND EXISTS (SELECT 1 FROM j)
          RETURNING id)
        SELECT (SELECT count(*) FROM j)::int AS jobs, (SELECT count(*) FROM c)::int AS cands`
      if (!res[0]?.jobs) continue
    }
    closed++
    ;(r.closedJobs ??= []).push({ job_id: row.job_id, candidate_id: row.candidate_id, phrase: hit.phrase, source: hit.source, rule: hit.rule })
  }
  r.closed += closed
  return closed
}
