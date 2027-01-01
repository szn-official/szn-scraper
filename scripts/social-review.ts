#!/usr/bin/env -S npx tsx
/**
 * Social posts: generate, review and publish (30 Dec 2026). docs/social.md.
 *
 * The jobs feed is the content engine. `generate` (after each scraper run)
 * turns new roles, busy resorts, hiring employers and our guides into
 * 'pending' posts in sznapp.social_post with branded slides rendered to JPEG
 * (public bucket 'social'). With SOCIAL_AUTOPUBLISH=1 (auto-post, the intended
 * default once George says go; OFF until then, and --hold turns it off per run)
 * every post that passes all checks (review.ts
 * autoApproveIssues: true place photos, clean titles and blurbs, nothing cut
 * or spilling on the rendered slides, caption limits) is scheduled for its
 * slot; a flagged post waits as 'pending' with the reasons in review_note, for
 * an optional look (list / edit / approve / reject). `publish-due` posts what
 * is due to Instagram, the Facebook Page and TikTok. No LLM runs anywhere and
 * nothing needs rewriting. Publishing is a DRY RUN unless --live is given.
 *
 *   npx tsx scripts/social-review.ts generate [--hold] [--dry-run] [--out DIR] [--kinds job_drop,tip] [--max 3] [--since ISO] [--place NAME] [--now ISO (dry run)]
 *   npx tsx scripts/social-review.ts list [--status pending] [--limit 30]           > pending.json
 *   npx tsx scripts/social-review.ts show <id> [--download DIR]
 *   npx tsx scripts/social-review.ts caption <id> (--text "…" | --file caption.txt) [--platform instagram|facebook|tiktok|tiktok_title]
 *   npx tsx scripts/social-review.ts slides <id> --file slides.json                # replace slide data, re-render
 *   npx tsx scripts/social-review.ts refresh <id>                                  # drop roles that closed, re-render
 *   npx tsx scripts/social-review.ts photo <id> <slide> <asset|url|none>           # swap one slide's photo, re-render
 *   npx tsx scripts/social-review.ts blurb <id> <slide> "<text>"|none|auto        # set a role slide's blurb (none clears, auto re-derives), re-render
 *   npx tsx scripts/social-review.ts photos [--place "Val Thorens"]                # photo catalogue: seasons per place, coverage
 *   npx tsx scripts/social-review.ts approve <id> [--at ISO|now|suggested] [--platforms instagram,facebook]
 *   npx tsx scripts/social-review.ts reject <id> [--reason "…"]
 *   npx tsx scripts/social-review.ts publish-due [--live] [--id <id>] [--limit 2]   # --live also schedules recent posts held only by the switch (go-live)
 *   npx tsx scripts/social-review.ts meta-check                                    # read-only: token is the SZN Page's, IG linked, publishing limit readable
 *   npx tsx scripts/social-review.ts undo <log.json>
 *   npx tsx scripts/social-review.ts report [--days 14]
 *   npx tsx scripts/social-review.ts prune [--days 30] [--dry-run]                 # end of every review: delete slide files of posts published 30+ days ago (rejected: 7)
 *   npx tsx scripts/social-review.ts tiktok-auth (--code C --redirect-uri U | --refresh-token RT)
 *
 * Every write logs what it changed (default ./social-review-logs/), and
 * `undo <log>` puts it back: generated posts are deleted with their files;
 * caption / slides / approve / reject return to the old values; a live
 * publish deletes the Facebook post (Instagram and TikTok posts can't be
 * deleted through their APIs: undo lists them to remove by hand).
 *
 * Safety: publish-due re-checks every featured role right before posting and
 * refuses a post whose roles closed, filled or went hidden since it was made
 * (George, 29 Dec 2026: never show full or closed roles). `refresh` fixes it.
 *
 * Auth: SUPABASE_ACCESS_TOKEN (Management API, SQL and the service key for
 * Storage). In the Hark sandbox it is injected for api.supabase.com, so leave
 * it unset. Platform tokens come from the environment only (docs/social.md):
 * META_PAGE_ACCESS_TOKEN (or SOCIAL_TOKENS_VIA_GATEWAY=1 when Hark's vault injects the
 * Page token for graph.facebook.com); META_PAGE_ID, META_IG_USER_ID, META_GRAPH_VERSION
 * default to SZN's (META_DEFAULTS in packages/server/src/social/meta.ts);
 * TIKTOK_CLIENT_KEY, TIKTOK_CLIENT_SECRET (+ the rotating refresh token in
 * sznapp.social_credential), TIKTOK_POST_MODE. Rendering needs Playwright's
 * Chromium (PLAYWRIGHT_BROWSERS_PATH or `npx playwright install chromium`).
 */
import { spawnSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  PLATFORM_FORMAT, SOCIAL_KINDS, META_DEFAULTS, DEFAULT_PLATFORMS, SOCIAL_PLATFORMS, captionForPlatform, deleteFacebookPost, deriveCaptions, isFeaturable,
  mediaPath, planPosts, proxiedUrl, pruneDays, pruneSql, publishFacebook, publishInstagram, publishTikTok, refreshTikTokToken, exchangeTikTokCode,
  storagePublicUrl, approval, parsePlatforms, platformsToDo, statusAfter, slideJobIds, validateSlides, withoutJobs,
  type JobRow, type PlatformResult, type PostMedia, type ResortInfo, type Slide, type SlideFormat, type SocialKind, type SocialPlatform,
  type TikTokMode, checkMetaAccount, freeSlots, heldOnlyBySwitch, HELD_BY_SWITCH_NOTE, buildCatalogue, jobBlurb, withBlurbs, BLURB_LIMIT, autoApproveIssues, type FitReport, photoSummary, photoWarnings, seasonCoverage, stockSeason, type PhotoCatalogue, type PhotoSetEntry,
} from '../packages/server/src/social/index.js'
import { resortKey } from '../packages/server/src/lib/facets.js'
import { formatDescription, storedDescription } from '../packages/server/src/lib/description-format.js'
import { JOB_PHOTOS } from '../packages/server/src/lib/job-photos.js'
import { resortPhoto, photoSlug } from '../packages/web/src/lib/resorts/photos'
import { PLACE_PHOTOS } from '../packages/web/src/lib/resorts/places.generated'
import { RESORT_PHOTOS } from '../packages/web/src/lib/resorts/photos.generated'
import { GUIDES } from '../packages/web/src/lib/guides/index'
import { renderSlides } from './lib/social-render.js'

if ((process.env.HTTPS_PROXY || process.env.https_proxy) && !process.env.NODE_USE_ENV_PROXY) {
  const r = spawnSync(process.execPath, [...process.execArgv, ...process.argv.slice(1)], {
    stdio: 'inherit', env: { ...process.env, NODE_USE_ENV_PROXY: '1', NODE_NO_WARNINGS: '1' },
  })
  process.exit(r.status ?? 2)
}

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..')
const argv = process.argv.slice(2)
const cmd = argv[0]
const flag = (k: string) => argv.includes(k)
const arg = (k: string) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : undefined }
const ref = process.env.PROJECT_REF || /project_id\s*=\s*"([^"]+)"/.exec(readFileSync(join(REPO, 'supabase/config.toml'), 'utf8'))![1]
const SUPABASE_URL = process.env.SUPABASE_URL || `https://${ref}.supabase.co`
const SITE_URL = process.env.SOCIAL_SITE_URL || 'https://sznofficial.com'
const GENERATOR = 'social-review/1'
/**
 * Master switch for anything going out (George, 31 Dec 2026: "Don't post yet").
 * OFF unless SOCIAL_AUTOPUBLISH=1: `generate` then holds every post as
 * 'pending' (nothing is scheduled), and `publish-due --live` refuses to run, so
 * merging and deploying this code never posts. Turn it on only when George says go.
 */
const AUTOPUBLISH = process.env.SOCIAL_AUTOPUBLISH === '1'

/** TikTok is postponed (George, 30 Dec 2026): off unless SOCIAL_TIKTOK_ENABLED=1. */
const TIKTOK_ON = process.env.SOCIAL_TIKTOK_ENABLED === '1'
const NEW_POST_PLATFORMS: SocialPlatform[] = TIKTOK_ON ? [...SOCIAL_PLATFORMS] : DEFAULT_PLATFORMS
/** The platforms a post can go to right now. */
const activePlatforms = (ps: SocialPlatform[]) => ps.filter(p => p !== 'tiktok' || TIKTOK_ON)
const formatsFor = (ps: SocialPlatform[]): SlideFormat[] => [...new Set(ps.map(p => PLATFORM_FORMAT[p]))]
const mgmtHeaders: Record<string, string> = { 'Content-Type': 'application/json' }
if (process.env.SUPABASE_ACCESS_TOKEN) mgmtHeaders.Authorization = `Bearer ${process.env.SUPABASE_ACCESS_TOKEN}`

type Row = Record<string, unknown>

async function sql<T = Row>(query: string, readOnly = true): Promise<T[]> {
  const res = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
    method: 'POST', headers: mgmtHeaders, body: JSON.stringify({ query, read_only: readOnly }),
  })
  const text = await res.text()
  if (!res.ok) throw new Error(`SQL failed: HTTP ${res.status} ${text.slice(0, 500)}`)
  return JSON.parse(text) as T[]
}

/** A dollar-quoted literal that cannot be broken out of. */
function lit(value: unknown, cast = 'jsonb'): string {
  const body = typeof value === 'string' && cast === 'text' ? value : JSON.stringify(value)
  let tag = 'sp'
  while (body.includes(`$${tag}$`)) tag += 'x'
  return `$${tag}$${body}$${tag}$::${cast}`
}
const txt = (v: string | null | undefined) => (v == null ? 'NULL' : lit(v, 'text'))
/** sznapp.social_post.id is uuid; a text literal never compares with it. */
const uid = (v: string) => `${lit(v, 'text')}::uuid`
const arr = (v: string[]) => `ARRAY(SELECT jsonb_array_elements_text(${lit(v)}))::text[]`

const out = (v: unknown) => process.stdout.write(`${JSON.stringify(v, null, 2)}\n`)
const die = (m: string): never => { console.error(m); process.exit(2) }

// ---------------------------------------------------------------- undo log

type LogEntry =
  | { op: 'created'; id: string; paths: string[] }
  | { op: 'updated'; id: string; before: Row }
  | { op: 'published'; id: string; platform: SocialPlatform; external_id: string | null; url: string | null }

function logger(name: string) {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  const dir = resolve(arg('--log-dir') ?? 'social-review-logs')
  const path = join(dir, `social-${name}-${stamp}.json`)
  const log = { command: name, stamp, entries: [] as LogEntry[] }
  return {
    path,
    add(e: LogEntry) { log.entries.push(e); mkdirSync(dir, { recursive: true }); writeFileSync(path, JSON.stringify(log, null, 2)) },
    get used() { return log.entries.length > 0 },
  }
}

// ---------------------------------------------------------------- storage

let serviceKey: string | null = process.env.SUPABASE_SERVICE_ROLE_KEY || null
async function storageKey(): Promise<string> {
  if (serviceKey) return serviceKey
  const res = await fetch(`https://api.supabase.com/v1/projects/${ref}/api-keys?reveal=true`, { headers: mgmtHeaders })
  if (!res.ok) throw new Error(`can't read the project's API keys: HTTP ${res.status}`)
  const keys = await res.json() as { name?: string; type?: string; api_key?: string }[]
  const k = keys.find(x => x.type === 'secret' && x.api_key) ?? keys.find(x => x.name === 'service_role' && x.api_key)
  if (!k?.api_key) throw new Error('no service key found for Storage')
  serviceKey = k.api_key
  return serviceKey
}

async function upload(path: string, jpeg: Buffer): Promise<void> {
  const key = await storageKey()
  const res = await fetch(`${SUPABASE_URL}/storage/v1/object/social/${path}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, apikey: key, 'Content-Type': 'image/jpeg', 'x-upsert': 'true', 'cache-control': 'max-age=31536000' },
    body: new Uint8Array(jpeg),
  })
  if (!res.ok) throw new Error(`upload ${path}: HTTP ${res.status} ${(await res.text()).slice(0, 200)}`)
}

async function removeFiles(paths: string[]): Promise<number> {
  if (!paths.length) return 0
  const key = await storageKey()
  const res = await fetch(`${SUPABASE_URL}/storage/v1/object/social`, {
    method: 'DELETE', headers: { Authorization: `Bearer ${key}`, apikey: key, 'Content-Type': 'application/json' }, body: JSON.stringify({ prefixes: paths }),
  })
  if (!res.ok) throw new Error(`delete files: HTTP ${res.status} ${(await res.text()).slice(0, 200)}`)
  return paths.length
}

const allPaths = (m: PostMedia | null | undefined) => [...(m?.portrait ?? []), ...(m?.story ?? [])]

/** Renders and uploads a post's slides; returns the media record. */
/** What the renderer's fitter did on each slide, for the auto-approve check. */
function fitReports(rendered: { format: SlideFormat; index: number; fit: { titles: { lines: number; size: number }[]; blurb: string | null; overflow: boolean; photoMissing?: boolean } | null }[]): FitReport[] {
  return rendered.flatMap(r => (r.fit ? [{ slide: r.index + 1, format: r.format, titles: r.fit.titles, blurb: r.fit.blurb, overflow: r.fit.overflow, photoMissing: r.fit.photoMissing }] : []))
}

let lastFits: FitReport[] = []

async function renderAndUpload(postId: string, slides: Slide[], formats: SlideFormat[]): Promise<PostMedia> {
  const rendered = await renderSlides(slides, formats)
  lastFits = fitReports(rendered)
  const media: PostMedia = { portrait: [], story: [], rendered_at: new Date().toISOString(), version: 1 }
  for (const r of rendered) {
    const p = mediaPath(postId, r.format, r.index, r.hash)
    await upload(p, r.jpeg)
    media[r.format]!.push(p)
  }
  return media
}

// ---------------------------------------------------------------- data

const JOB_SQL = `
  SELECT j.id, j.title, j.company_id, c.name AS company, c.logo_url AS logo,
         coalesce(l.name, nullif(btrim(j.meta #>> '{scraper,resort}'), ''), nullif(btrim(j.meta #>> '{scraper,place}'), '')) AS resort,
         coalesce(l.country, nullif(btrim(j.meta #>> '{scraper,country}'), '')) AS country,
         cat.name AS category, cat.id::text AS category_id, nullif(btrim(j.perks ->> 'pay'), '') AS pay,
         coalesce(j.perks ->> 'lift_pass', 'false') = 'true' AS lift_pass, coalesce(j.perks ->> 'meals', 'false') = 'true' AS meals,
         coalesce(j.perks ->> 'accommodation', 'false') = 'true' AS housing, j.perks,
         to_char(j.start_date, 'YYYY-MM-DD') AS start_date, to_char(j.created_at, 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS created_at,
         j.language, j.world, j.status, j.hidden, coalesce(j.meta ->> 'filled', 'false') = 'true' AS filled,
         j.closed_at::text AS closed_at, to_char(j.application_deadline, 'YYYY-MM-DD"T"23:59:59"Z"') AS deadline,
         to_char(j.end_date, 'YYYY-MM-DD"T"23:59:59"Z"') AS end_date, left(coalesce(j.description, ''), 600) AS text,
         (c.user_id IS NOT NULL) AS has_account, j.season::text AS season, j.photo ->> 'slug' AS scene_photo, nullif(btrim(j.image_url), '') AS image_url
  FROM sznapp.job_post j
  JOIN sznapp.company_profile c ON c.id = j.company_id
  LEFT JOIN sznapp.location l ON l.id = j.location_id
  LEFT JOIN sznapp.job_category cat ON cat.id = j.category_id`

type JobSqlRow = { id: string; title: string; company_id: string; company: string; logo: string | null; resort: string | null; country: string | null; category: string | null; category_id: string | null; lift_pass: boolean; meals: boolean; perks: Record<string, unknown> | null; pay: string | null; housing: boolean; start_date: string | null; created_at: string; language: string | null; world: string | null; status: string; hidden: boolean; filled: boolean; closed_at: string | null; deadline: string | null; end_date: string | null; text: string; has_account: boolean; season: string | null; scene_photo: string | null; image_url: string | null }

const toJob = (r: JobSqlRow): JobRow => ({
  id: r.id, title: r.title, companyId: r.company_id, company: r.company, logo: r.logo, resort: r.resort, country: r.country, category: r.category,
  pay: r.pay, housing: r.housing, startDate: r.start_date, createdAt: r.created_at, language: r.language, world: r.world, status: r.status,
  hidden: r.hidden, filled: r.filled, closedAt: r.closed_at, deadline: r.deadline, endDate: r.end_date, text: r.text, companyHasAccount: r.has_account,
  season: r.season, scenePhoto: r.scene_photo, image: r.image_url, categoryId: r.category_id, liftPass: r.lift_pass, meals: r.meals, perks: r.perks,
})

/** Live jobs a post may feature. Facebook-group jobs are left out: those are other people's posts. */
async function liveJobs(): Promise<JobRow[]> {
  const rows = await sql<JobSqlRow>(`${JOB_SQL}
    WHERE j.status = 'active' AND j.hidden = false AND c.archived_at IS NULL AND coalesce(j.source_site, '') <> 'facebook_group'`)
  return rows.map(toJob)
}

async function jobsById(ids: string[]): Promise<Map<string, JobRow>> {
  if (!ids.length) return new Map()
  const rows = await sql<JobSqlRow>(`${JOB_SQL} WHERE j.id = ANY (${arr(ids)})`)
  return new Map(rows.map(r => [r.id, toJob(r)]))
}

/**
 * Each role's blurb (text.ts jobBlurb): the description's clean HTML (stored
 * by the scraper when it matches the description, else formatted here), its
 * perks and season. Only for the jobs on this run's slides.
 */
async function blurbsFor(ids: string[]): Promise<Map<string, string>> {
  if (!ids.length) return new Map()
  const rows = await sql<{ id: string; title: string; company: string; description: string; description_clean: unknown; perks: Record<string, unknown> | null; season: string | null; language: string | null; source_site: string | null }>(`
    SELECT j.id, j.title, c.name AS company, coalesce(j.description, '') AS description, j.description_clean, j.perks, j.season::text AS season, j.language, j.source_site
    FROM sznapp.job_post j JOIN sznapp.company_profile c ON c.id = j.company_id WHERE j.id = ANY (${arr(ids)})`)
  const out = new Map<string, string>()
  for (const r of rows) {
    const html = storedDescription(r.description_clean, r.description)?.html ?? formatDescription(r.description, { title: r.title, source: r.source_site }).html
    const b = jobBlurb({ title: r.title, employer: r.company, html, description: r.description, perks: r.perks, housing: r.perks?.accommodation === true, season: r.season, language: r.language })
    if (b) out.set(r.id, b)
  }
  return out
}

/** The largest AVIF of a place photo (sharp at 1080 wide), as a site path. */
function placePhoto(name: string): string | null {
  const p = resortPhoto(name)
  if (!p) return null
  const sets = p.avifSrcSet.split(',').map(s => s.trim().split(' ')).map(([u, w]) => ({ u, w: Number.parseInt(w, 10) }))
  return (sets.filter(s => s.w <= 1600).sort((a, b) => b.w - a.w)[0] ?? sets[0])?.u ?? p.src
}

/** Largest AVIF up to 1600px of a photo set entry. */
function setSrc(dir: string, slug: string, widths: number[]): string {
  const w = [...widths].filter(x => x <= 1600).sort((a, b) => b - a)[0] ?? widths[0]
  return `${dir}/${slug}-${w}.avif`
}

/** Every photo SZN can put on a slide: its place photos (both sets) and its default job photos. */
function photoCatalogue(placeNames: string[]): PhotoCatalogue & { untagged: string[]; skipped: string[] } {
  const entries: PhotoSetEntry[] = [
    ...Object.entries(PLACE_PHOTOS).map(([slug, e]) => ({ set: 'places' as const, slug, src: setSrc('/images/places', slug, e.w) })),
    ...Object.entries(RESORT_PHOTOS).map(([slug, e]) => ({ set: 'v2' as const, slug, src: setSrc('/images/resorts/v2', slug, e.w) })),
  ]
  const stock = Object.fromEntries(Object.keys(JOB_PHOTOS).map(slug => [slug, `/images/jobs/${slug}-1080.avif`]))
  const places = [...new Set(placeNames.filter(Boolean))].map(name => ({ name, slug: photoSlug(name) }))
  return buildCatalogue(entries, places, stock)
}

async function tableExists(): Promise<boolean> {
  const r = await sql<{ ok: boolean }>(`SELECT to_regclass('sznapp.social_post') IS NOT NULL AS ok`)
  return !!r[0]?.ok
}

type PostRow = {
  id: string; kind: SocialKind; platforms: SocialPlatform[]; status: string; dedupe_key: string; subject: Row; feature_keys: string[]
  slides: Slide[]; media: PostMedia; caption: string; captions: Record<string, string>; link_url: string | null
  suggested_at: string | null; scheduled_at: string | null; results: Partial<Record<SocialPlatform, PlatformResult>>
  instagram_media_id: string | null; facebook_post_id: string | null; tiktok_publish_id: string | null; error: string | null
  review_note: string | null; created_at: string; reviewed_at: string | null; published_at: string | null
}

async function getPost(id: string): Promise<PostRow> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) die(`bad id ${id}`)
  const r = await sql<PostRow>(`SELECT * FROM sznapp.social_post WHERE id = ${uid(id)}`)
  return r[0] ?? die(`no post ${id}`)
}

const urlsFor = (m: PostMedia, f: SlideFormat) => (m[f] ?? []).map(p => storagePublicUrl(SUPABASE_URL, p))

// ---------------------------------------------------------------- generate

async function generate() {
  const dry = flag('--dry-run')
  // --now simulates another posting date (previews only); --place keeps one place's roles (a drop or spotlight for it).
  if (arg('--now') && !dry) die('--now is for previews: add --dry-run')
  const now = arg('--now') ? new Date(arg('--now')!) : new Date()
  if (Number.isNaN(now.getTime())) die('bad --now')
  const kinds = arg('--kinds')?.split(',').map(s => s.trim()) as SocialKind[] | undefined
  if (kinds?.some(k => !(SOCIAL_KINDS as readonly string[]).includes(k))) die(`--kinds takes ${SOCIAL_KINDS.join(',')}`)
  const exists = await tableExists()
  if (!exists && !dry) die('sznapp.social_post does not exist yet (migration 00045). Use --dry-run to preview.')
  const recent = exists ? await sql<{ kind: SocialKind; feature_keys: string[]; created_at: string; status: string; template: string | null }>(`
    SELECT kind, feature_keys, created_at::text, status, subject ->> 'caption_template' AS template FROM sznapp.social_post WHERE created_at > now() - interval '120 days'`) : []
  // "New" = since the last job drop was generated (Mon/Wed/Fri cadence), at most 7 days back, at least 2.
  // A rejected drop never went out, so it doesn't move the window (1 Jan 2027: rejecting and regenerating
  // shrank "new" to 2 days and dropped Niseko's roles from the drop).
  const lastDrop = recent.filter(r => r.kind === 'job_drop' && r.status !== 'rejected').map(r => new Date(r.created_at).getTime()).sort((a, b) => b - a)[0]
  const since = arg('--since') ? new Date(arg('--since')!) : new Date(Math.min(now.getTime() - 2 * 86_400_000, Math.max(lastDrop ?? 0, now.getTime() - 7 * 86_400_000)))
  if (Number.isNaN(since.getTime())) die('bad --since')
  const onlyPlace = arg('--place')
  const jobs = (await liveJobs()).filter(j => !onlyPlace || (j.resort && resortKey(j.resort) === resortKey(onlyPlace)))
  const opens = await sql<{ name: string; country: string | null; opens: string }>(`SELECT name, country, season_opens_on::text AS opens FROM sznapp.location WHERE season_opens_on IS NOT NULL`)
  const resorts = new Map<string, ResortInfo>()
  for (const j of jobs) if (j.resort && !resorts.has(resortKey(j.resort))) resorts.set(resortKey(j.resort), { name: j.resort, country: j.country, photo: placePhoto(j.resort), opensOn: null })
  for (const o of opens) {
    const k = resortKey(o.name)
    resorts.set(k, { ...(resorts.get(k) ?? { name: o.name, country: o.country, photo: placePhoto(o.name) }), opensOn: o.opens })
  }
  const photos = photoCatalogue([...jobs.map(j => j.resort ?? ''), ...opens.map(o => o.name)])
  const plan = (js: JobRow[]) => planPosts({
    now, jobs: js, newSince: since,
    recent: recent.map(r => ({ kind: r.kind, featureKeys: r.feature_keys, createdAt: r.created_at, status: r.status, template: r.template })),
    resorts: [...resorts.values()],
    guides: GUIDES.map(g => ({ slug: g.slug, title: g.title, dek: g.dek, category: g.category, faq: g.faq })),
    kinds, maxPosts: Number(arg('--max') ?? 3) || 3, platforms: NEW_POST_PLATFORMS, photos,
  })
  // Slides show only true photos of each place (photos.ts); a job's own photo goes on a slide only by hand (`photo`).
  const planned = plan(jobs.map(j => ({ ...j, image: null })))
  // A line about each job under its chips (no LLM: from its description and perks; the reviewer rewrites weak ones with `blurb`).
  const blurbs = await blurbsFor([...new Set(planned.flatMap(d => slideJobIds(d.slides)))])
  const drafts = planned.map(d => ({ ...d, slides: withBlurbs(d.slides, blurbs) }))
  const results: Row[] = []
  if (dry) {
    const dir = resolve(arg('--out') ?? `social-preview/${now.toISOString().replace(/[:.]/g, '-')}`)
    mkdirSync(dir, { recursive: true })
    for (const [n, d] of drafts.entries()) {
      const rendered = flag('--no-render') ? [] : await renderSlides(d.slides, flag('--all-formats') ? ['portrait', 'story'] : formatsFor(d.platforms))
      const files: string[] = []
      for (const r of rendered) {
        const f = join(dir, `${String(n + 1).padStart(2, '0')}-${d.kind}-${r.format}-${String(r.index + 1).padStart(2, '0')}.jpg`)
        writeFileSync(f, r.jpeg)
        files.push(f)
      }
      writeFileSync(join(dir, `${String(n + 1).padStart(2, '0')}-${d.kind}.json`), JSON.stringify(d, null, 2))
      const fits = rendered.flatMap(r => {
        const sl = d.slides[r.index]
        return sl.type === 'role' ? [{ format: r.format, slide: r.index + 1, title: sl.title, title_raw: sl.titleRaw ?? null, title_lines: r.fit?.titles[0]?.lines ?? null, title_px: r.fit?.titles[0]?.size ?? null, blurb: sl.blurb ?? null, chips: (sl.perks ?? []).slice(0, r.fit?.chips ?? undefined), chips_dropped: sl.perks && r.fit?.chips != null ? sl.perks.slice(r.fit.chips) : [], photo_px: r.fit?.photo ?? null, blurb_fit: r.fit?.blurb ?? null, overflow: r.fit?.overflow ?? null }] : []
      })
      const held = autoApproveIssues(d, fitReports(rendered))
      results.push({ kind: d.kind, dedupe_key: d.dedupeKey, slides: d.slides.length, caption: d.caption, auto: held.length ? { held } : AUTOPUBLISH ? 'would auto-post at its slot' : 'passes all checks (would auto-post once SOCIAL_AUTOPUBLISH=1)', files, roles: fits })
    }
    out({ dry_run: true, since: since.toISOString(), live_jobs: jobs.length, out: dir, drafts: results })
    return
  }
  const log = logger('generate')
  // Auto-post (George, 31 Dec 2026): a post that passes every check is scheduled for its slot. Only with SOCIAL_AUTOPUBLISH=1; --hold keeps all for review.
  const auto = AUTOPUBLISH && !flag('--hold')
  for (const d of drafts) {
    const id = randomUUID()
    const inserted = await sql<{ id: string }>(`
      INSERT INTO sznapp.social_post (id, kind, platforms, status, dedupe_key, subject, feature_keys, slides, caption, captions, link_url, suggested_at, generator)
      VALUES (${uid(id)}, ${txt(d.kind)}, ${arr(d.platforms)}, 'pending', ${txt(d.dedupeKey)}, ${lit(d.subject)}, ${arr(d.featureKeys)}, ${lit(d.slides)},
              ${txt(d.caption)}, ${lit(d.captions)}, ${txt(d.linkUrl)}, ${txt(d.suggestedAt)}::timestamptz, ${txt(GENERATOR)})
      ON CONFLICT (dedupe_key) DO NOTHING RETURNING id::text`, false)
    if (!inserted[0]) { results.push({ dedupe_key: d.dedupeKey, skipped: 'already generated' }); continue }
    log.add({ op: 'created', id, paths: [] })
    try {
      const media = await renderAndUpload(id, d.slides, formatsFor(d.platforms))
      await sql(`UPDATE sznapp.social_post SET media = ${lit(media)}, updated_at = now() WHERE id = ${uid(id)}`, false)
      log.add({ op: 'created', id, paths: allPaths(media) })
      let verdict: Row = {}
      if (!auto) {
        const held = autoApproveIssues(d, lastFits)
        const why = AUTOPUBLISH ? 'held (--hold)' : 'auto-publish is off (SOCIAL_AUTOPUBLISH unset)'
        const note = !AUTOPUBLISH && !held.length ? HELD_BY_SWITCH_NOTE : `${why}${held.length ? `; checks: ${held.join('; ')}` : '; all checks passed'}`
        await sql(`UPDATE sznapp.social_post SET review_note = ${txt(note.slice(0, 1000))}, updated_at = now() WHERE id = ${uid(id)}`, false)
        verdict = { status: 'pending', auto: 'off', checks: held }
      } else {
        const held = autoApproveIssues(d, lastFits)
        if (!held.length) {
          // One post per slot: the suggested slot, else the next free one (a post held at go-live may have taken it).
          const slot = freeSlots(new Date(Math.max(Date.now(), new Date(d.suggestedAt).getTime())), 1, await takenSlots())[0] ?? d.suggestedAt
          const a = approval({ suggestedAt: slot, now: new Date() })
          await sql(`UPDATE sznapp.social_post SET status = ${txt(a.status)}, scheduled_at = ${txt(a.scheduledAt)}::timestamptz, reviewed_at = now(),
                     review_note = 'auto-approved: all checks passed', updated_at = now() WHERE id = ${uid(id)} AND status = 'pending'`, false)
          verdict = { status: a.status, scheduled_at: a.scheduledAt, auto: 'approved' }
        } else {
          await sql(`UPDATE sznapp.social_post SET review_note = ${txt(`held for review: ${held.join('; ')}`.slice(0, 1000))}, updated_at = now() WHERE id = ${uid(id)}`, false)
          verdict = { status: 'pending', auto: 'held', held }
        }
      }
      results.push({ id, kind: d.kind, slides: d.slides.length, suggested_at: d.suggestedAt, preview: urlsFor(media, 'portrait')[0], ...verdict })
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      await sql(`UPDATE sznapp.social_post SET error = ${txt(`render failed: ${msg}`.slice(0, 500))}, updated_at = now() WHERE id = ${uid(id)}`, false)
      results.push({ id, kind: d.kind, error: `render failed: ${msg}` })
    }
  }
  out({ since: since.toISOString(), live_jobs: jobs.length, log: log.used ? log.path : null, posts: results })
}

// ---------------------------------------------------------------- list / show

async function list() {
  const status = arg('--status') ?? 'pending'
  const limit = Math.min(Number(arg('--limit') ?? 30) || 30, 200)
  const rows = await sql<PostRow>(`SELECT * FROM sznapp.social_post WHERE status = ${txt(status)} ORDER BY coalesce(scheduled_at, suggested_at, created_at) LIMIT ${limit}`)
  const allIds = [...new Set(rows.flatMap(r => slideJobIds(r.slides)))]
  const jobs = await jobsById(allIds)
  const now = new Date()
  const counts = await sql(`SELECT status, count(*)::int AS n FROM sznapp.social_post GROUP BY 1 ORDER BY 1`)
  out({
    generated_at: now.toISOString(),
    counts,
    rules: [
      'Review is optional (George, 31 Dec 2026): `generate` auto-posts every post that passes all checks; only posts it held (status pending, reasons in review_note and checks) are waiting, and they can simply be left (they never block the queue).',
      'A held post: fix what its checks name (photo <id> <slide> …, blurb <id> <slide> none|"…", refresh <id>), then approve; or reject it with a reason. Nothing needs rewriting otherwise.',
      'Never feature full, closed or waitlist roles (George, 29 Dec 2026); publish-due re-checks and `refresh <id>` drops roles that closed.',
    ],
    posts: rows.map(r => {
      const ids = slideJobIds(r.slides)
      const closed = ids.filter(id => { const j = jobs.get(id); return !j || !isFeaturable(j, now) })
      return {
        id: r.id, kind: r.kind, status: r.status, platforms: r.platforms, subject: r.subject,
        suggested_at: r.suggested_at, scheduled_at: r.scheduled_at, caption: r.caption, captions: r.captions, link: r.link_url,
        slides: r.slides.map(s => s.type === 'role' ? `role: ${s.title} · ${s.employer}${s.place ? ` · ${s.place}` : ''}${s.blurb ? ` — ${s.blurb}` : ' — (no blurb)'}` : `${s.type}: ${'title' in s ? s.title : 'q' in s ? s.q : ''}`),
        images: urlsFor(r.media, 'portrait'), photos: photoSummary(r.slides),
        warnings: [...(closed.length ? [`${closed.length} role(s) no longer live: run refresh`] : []), ...(r.error ? [r.error] : []), ...(allPaths(r.media).length ? [] : ['not rendered']), ...photoWarnings(r.slides)],
        checks: autoApproveIssues(r),
        review_note: r.review_note,
        results: r.results,
      }
    }),
  })
}

async function show() {
  const p = await getPost(argv[1] ?? die('usage: show <id>'))
  const dir = arg('--download')
  const files: string[] = []
  if (dir) {
    mkdirSync(dir, { recursive: true })
    for (const f of ['portrait', 'story'] as SlideFormat[]) for (const [i, u] of urlsFor(p.media, f).entries()) {
      const res = await fetch(u)
      if (!res.ok) continue
      const file = join(dir, `${p.id.slice(0, 8)}-${f}-${String(i + 1).padStart(2, '0')}.jpg`)
      writeFileSync(file, Buffer.from(await res.arrayBuffer()))
      files.push(file)
    }
  }
  const blurbs = p.slides.flatMap((s, i) => (s.type === 'role' ? [{ slide: i + 1, title: s.title, title_raw: s.titleRaw ?? null, blurb: s.blurb ?? null }] : []))
  out({ ...p, blurbs, photos: photoSummary(p.slides), photo_warnings: photoWarnings(p.slides), images: { portrait: urlsFor(p.media, 'portrait'), story: urlsFor(p.media, 'story'), tiktok: (p.media.story ?? []).map(x => proxiedUrl(SITE_URL, x)) }, downloaded: files })
}

// ---------------------------------------------------------------- edits

const EDITABLE = ['pending', 'approved', 'scheduled', 'failed']

async function snapshot(p: PostRow, log: ReturnType<typeof logger>) {
  log.add({ op: 'updated', id: p.id, before: { status: p.status, caption: p.caption, captions: p.captions, slides: p.slides, media: p.media, scheduled_at: p.scheduled_at, platforms: p.platforms, review_note: p.review_note, reviewed_at: p.reviewed_at, error: p.error, feature_keys: p.feature_keys } })
}

async function caption() {
  const p = await getPost(argv[1] ?? die('usage: caption <id> (--text … | --file …) [--platform …]'))
  if (!EDITABLE.includes(p.status)) die(`post is ${p.status}; only ${EDITABLE.join('/')} posts can be edited`)
  const text = (arg('--text') ?? (arg('--file') ? readFileSync(arg('--file')!, 'utf8') : die('give --text or --file'))).trim()
  if (!text) die('empty caption')
  const platform = arg('--platform')
  if (platform && !['instagram', 'facebook', 'tiktok', 'tiktok_title'].includes(platform)) die('--platform takes instagram, facebook, tiktok or tiktok_title')
  if (platform === 'tiktok_title' && text.length > 90) die('TikTok titles are at most 90 characters')
  if (text.length > 2200) die('Instagram captions are at most 2,200 characters')
  const log = logger('caption')
  await snapshot(p, log)
  let main = p.caption
  let captions = { ...p.captions }
  if (!platform || platform === 'instagram') {
    main = text
    if (!platform) captions = deriveCaptions(text, { kind: p.kind, linkUrl: p.link_url ?? '/jobs', suggestedAt: p.scheduled_at ?? p.suggested_at ?? new Date().toISOString(), captions: p.captions })
  } else captions[platform] = text
  await sql(`UPDATE sznapp.social_post SET caption = ${txt(main)}, captions = ${lit(captions)}, updated_at = now() WHERE id = ${uid(p.id)}`, false)
  out({ id: p.id, caption: main, captions, log: log.path })
}

async function rerender(p: PostRow, slides: Slide[], log: ReturnType<typeof logger>, extra = '') {
  const media = await renderAndUpload(p.id, slides, formatsFor(p.platforms))
  const jobKeys = slideJobIds(slides).map(id => `job:${id}`)
  const keys = [...p.feature_keys.filter(k => !k.startsWith('job:')), ...jobKeys]
  await sql(`UPDATE sznapp.social_post SET slides = ${lit(slides)}, media = ${lit(media)}, feature_keys = ${arr(keys)}, error = NULL, updated_at = now() ${extra} WHERE id = ${uid(p.id)}`, false)
  // Old files go once the row points at the new ones (undo re-renders from the old slide data if needed).
  const old = allPaths(p.media).filter(x => !allPaths(media).includes(x))
  log.add({ op: 'updated', id: p.id, before: { media_replaced: old } })
  return media
}

async function slidesCmd() {
  const p = await getPost(argv[1] ?? die('usage: slides <id> --file slides.json'))
  if (!EDITABLE.includes(p.status)) die(`post is ${p.status}; only ${EDITABLE.join('/')} posts can be edited`)
  const slides = validateSlides(JSON.parse(readFileSync(arg('--file') ?? die('give --file slides.json'), 'utf8')))
  const ids = slideJobIds(slides)
  const jobs = await jobsById(ids)
  const now = new Date()
  const bad = ids.filter(id => { const j = jobs.get(id); return !j || !isFeaturable(j, now) })
  if (bad.length) die(`these roles aren't live (closed, full, hidden or unknown): ${bad.join(', ')}`)
  const log = logger('slides')
  await snapshot(p, log)
  const media = await rerender(p, slides, log)
  out({ id: p.id, slides: slides.length, images: urlsFor(media, 'portrait'), log: log.path })
}

async function refresh() {
  const p = await getPost(argv[1] ?? die('usage: refresh <id>'))
  if (!EDITABLE.includes(p.status)) die(`post is ${p.status}`)
  const ids = slideJobIds(p.slides)
  const jobs = await jobsById(ids)
  const now = new Date()
  const gone = new Set(ids.filter(id => { const j = jobs.get(id); return !j || !isFeaturable(j, now) }))
  if (!gone.size && allPaths(p.media).length) { out({ id: p.id, unchanged: true }); return }
  const log = logger('refresh')
  await snapshot(p, log)
  const slides = withoutJobs(p.slides, gone)
  if (!slides) {
    await sql(`UPDATE sznapp.social_post SET status = 'rejected', review_note = 'every featured role closed', reviewed_at = now(), updated_at = now() WHERE id = ${uid(p.id)}`, false)
    out({ id: p.id, rejected: 'every featured role closed', log: log.path })
    return
  }
  // The cover's "N new jobs" count stays true (it counts what was new); the role slides just get fewer.
  const media = await rerender(p, slides, log)
  out({ id: p.id, dropped: [...gone], slides: slides.length, images: urlsFor(media, 'portrait'), log: log.path })
}

/** Where an `photo` argument points: a catalogue id, a site path, or an https URL SZN may use. */
async function resolvePhoto(p: PostRow, value: string, cat: PhotoCatalogue): Promise<{ src: string | null; id: string | null; season: string }> {
  if (value === 'none') return { src: null, id: null, season: 'any' }
  const hit = cat.all.find(x => x.id === value || x.src === value)
  if (hit) return { src: hit.src, id: hit.id, season: hit.season }
  const stock = /^jobs\/([a-z0-9-]+)$/.exec(value)?.[1] ?? /^\/images\/jobs\/([a-z0-9-]+)-\d+\.(?:avif|webp)$/.exec(value)?.[1]
  if (stock && cat.stock[stock]) return { src: cat.stock[stock], id: `jobs/${stock}`, season: stockSeason(stock) }
  if (/^https:\/\//.test(value)) {
    // Only images SZN already shows: its own Storage, or a featured job's own photo / its employer's cover or gallery.
    if (new URL(value).host === new URL(SUPABASE_URL).host) return { src: value, id: value, season: 'unknown' }
    const ids = slideJobIds(p.slides)
    const known = ids.length ? await sql<{ ok: boolean }>(`
      SELECT EXISTS (
        SELECT 1 FROM sznapp.job_post j JOIN sznapp.company_profile c ON c.id = j.company_id
        LEFT JOIN sznapp.company_gallery_image g ON g.company_id = c.id
        WHERE j.id = ANY (${arr(ids)}) AND ${txt(value)} IN (j.image_url, c.cover_image_url, g.image_url)) AS ok`) : []
    if (known[0]?.ok) return { src: value, id: value, season: 'unknown' }
    die('that URL is not one of SZN\'s own images or a featured job\'s / employer\'s photo; add the photo to the site first (docs/social.md, Photos)')
  }
  return die(`unknown photo ${value}: give places/<slug>, v2/<slug>, jobs/<slug>, a /images/… path, an https URL SZN already uses, or none (see \`photos --place\`)`)
}

async function photoCmd() {
  const p = await getPost(argv[1] ?? die('usage: photo <id> <slide> <asset|url|none>'))
  if (!EDITABLE.includes(p.status)) die(`post is ${p.status}; only ${EDITABLE.join('/')} posts can be edited`)
  const n = Number(argv[2])
  const value = argv[3] ?? die('usage: photo <id> <slide> <asset|url|none>')
  if (!Number.isInteger(n) || n < 1 || n > p.slides.length) die(`slide must be 1-${p.slides.length}`)
  const slide = p.slides[n - 1]
  if (!['cover', 'role', 'facts', 'countdown', 'cta'].includes(slide.type)) die(`slide ${n} is a ${slide.type} slide, which has no photo`)
  const cat = photoCatalogue([String(p.subject.resort ?? ''), ...p.slides.flatMap(s => (s.type === 'role' && s.place ? [s.place] : []))])
  const r = await resolvePhoto(p, value, cat)
  const old = 'photoMeta' in slide ? slide.photoMeta : null
  const slides = p.slides.map((s, i) => (i === n - 1
    ? ({ ...s, photo: r.src, photoMeta: r.src ? { source: 'manual', id: r.id, season: r.season, want: old?.want ?? null, place: old?.place ?? null, fallback: false } : null } as Slide)
    : s))
  validateSlides(slides)
  const log = logger('photo')
  await snapshot(p, log)
  const media = await rerender(p, slides, log)
  out({ id: p.id, slide: n, photo: r.src, warnings: photoWarnings(slides), images: urlsFor(media, 'portrait'), log: log.path })
}

/** Sets one role slide's blurb ("…", none to clear, auto to derive it again from the job), then re-renders. */
async function blurbCmd() {
  const usage = 'usage: blurb <id> <slide> "<text>"|none|auto'
  const p = await getPost(argv[1] ?? die(usage))
  if (!EDITABLE.includes(p.status)) die(`post is ${p.status}; only ${EDITABLE.join('/')} posts can be edited`)
  const n = Number(argv[2])
  if (!Number.isInteger(n) || n < 1 || n > p.slides.length) die(`slide must be 1-${p.slides.length}`)
  const any = p.slides[n - 1]
  if (any.type !== 'role') die(`slide ${n} is a ${any.type} slide; blurbs go on role slides (${p.slides.flatMap((s, i) => (s.type === 'role' ? [i + 1] : [])).join(', ')})`)
  const slide = any as Extract<Slide, { type: 'role' }>
  const value = (argv[3] ?? die(usage)).replace(/\s+/g, ' ').trim()
  let blurb: string | null
  if (value === 'none' || value === '') blurb = null
  else if (value === 'auto') blurb = (await blurbsFor([slide.jobId])).get(slide.jobId) ?? null
  else blurb = value
  if (blurb && blurb.length > BLURB_LIMIT) die(`a blurb is at most ${BLURB_LIMIT} characters (two lines); this one is ${blurb.length}`)
  const slides = p.slides.map((s, i) => (i === n - 1 ? ({ ...s, blurb } as Slide) : s))
  validateSlides(slides)
  const log = logger('blurb')
  await snapshot(p, log)
  const media = await rerender(p, slides, log)
  out({ id: p.id, slide: n, title: slide.title, blurb, images: urlsFor(media, 'portrait'), log: log.path })
}

/** The photo catalogue: what each place has per season, and overall coverage. */
async function photosCmd() {
  const place = arg('--place')
  const cat = photoCatalogue(place ? [place] : [])
  if (place) {
    const own = cat.byPlace.get(resortKey(place)) ?? []
    out({ place, slug: photoSlug(place), photos: own.map(x => ({ id: x.id, season: x.season, country: x.country, src: x.src })) })
    return
  }
  const cov = seasonCoverage(cat)
  out({ photos: cat.all.length, untagged: cat.untagged, skipped: cat.skipped, coverage: { places: cov.places, with_winter: cov.winter, with_summer: cov.summer, with_both: cov.both, neither_only_any: cov.anyOnly.length }, winter_only: cov.winterOnly, summer_only: cov.summerOnly, any_only: cov.anyOnly })
}

async function approve() {
  const p = await getPost(argv[1] ?? die('usage: approve <id> [--at ISO|now|suggested] [--platforms …]'))
  if (!['pending', 'approved', 'scheduled', 'failed'].includes(p.status)) die(`post is ${p.status}`)
  if (!allPaths(p.media).length) die('post has no rendered slides; run refresh <id> first')
  if (!p.caption.trim()) die('post has no caption')
  const a = approval({ at: arg('--at'), suggestedAt: p.suggested_at, now: new Date() })
  const platforms = parsePlatforms(arg('--platforms')) ?? p.platforms
  if (platforms.includes('tiktok') && !TIKTOK_ON && arg('--platforms')) die('TikTok is postponed: set SOCIAL_TIKTOK_ENABLED=1 first')
  if (platforms.includes('tiktok') && !(p.media.story ?? []).length) die('no TikTok (9:16) slides rendered for this post; run slides/refresh with TikTok on')
  const log = logger('approve')
  await snapshot(p, log)
  await sql(`UPDATE sznapp.social_post SET status = ${txt(a.status)}, scheduled_at = ${txt(a.scheduledAt)}::timestamptz, platforms = ${arr(platforms)},
             reviewed_at = now(), review_note = ${txt(arg('--note') ?? p.review_note)}, updated_at = now() WHERE id = ${uid(p.id)}`, false)
  out({ id: p.id, status: a.status, scheduled_at: a.scheduledAt, platforms, log: log.path })
}

async function reject() {
  const p = await getPost(argv[1] ?? die('usage: reject <id> [--reason …]'))
  if (['published', 'publishing'].includes(p.status)) die(`post is ${p.status}; use undo on its publish log`)
  const log = logger('reject')
  await snapshot(p, log)
  await sql(`UPDATE sznapp.social_post SET status = 'rejected', review_note = ${txt((arg('--reason') ?? 'rejected in review').slice(0, 300))}, reviewed_at = now(), updated_at = now() WHERE id = ${uid(p.id)}`, false)
  out({ id: p.id, status: 'rejected', log: log.path })
}

// ---------------------------------------------------------------- publish

type Missing = Partial<Record<SocialPlatform, string[]>>

function metaConfig(live: boolean) {
  return {
    graphVersion: process.env.META_GRAPH_VERSION || META_DEFAULTS.graphVersion,
    // Hark's sandbox: graph.facebook.com carries another app's token on the wire; SZN's is bound to graph-video.facebook.com.
    graphHost: process.env.META_GRAPH_HOST || (process.env.SOCIAL_TOKENS_VIA_GATEWAY === '1' && !process.env.META_PAGE_ACCESS_TOKEN ? 'graph-video.facebook.com' : null),
    pageId: process.env.META_PAGE_ID || META_DEFAULTS.pageId,
    igUserId: process.env.META_IG_USER_ID || META_DEFAULTS.igUserId,
    token: process.env.META_PAGE_ACCESS_TOKEN || null,
    fetch: (u: string, i?: RequestInit) => fetch(u, i),
    dryRun: !live,
  }
}

function missingConfig(platforms: SocialPlatform[]): Missing {
  const m: Missing = {}
  const gateway = process.env.SOCIAL_TOKENS_VIA_GATEWAY === '1'
  for (const p of platforms) {
    const need: string[] = []
    if ((p === 'instagram' || p === 'facebook') && !process.env.META_PAGE_ACCESS_TOKEN && !gateway) need.push('META_PAGE_ACCESS_TOKEN')
    if (p === 'tiktok' && !process.env.TIKTOK_ACCESS_TOKEN && !(process.env.TIKTOK_CLIENT_KEY && process.env.TIKTOK_CLIENT_SECRET)) need.push('TIKTOK_CLIENT_KEY', 'TIKTOK_CLIENT_SECRET')
    if (need.length) m[p] = need
  }
  return m
}

/** A TikTok access token: TIKTOK_ACCESS_TOKEN, else a refresh of the stored refresh token (the new refresh token is saved). */
async function tiktokToken(): Promise<string> {
  if (process.env.TIKTOK_ACCESS_TOKEN) return process.env.TIKTOK_ACCESS_TOKEN
  const row = (await sql<{ refresh_token: string }>(`SELECT refresh_token FROM sznapp.social_credential WHERE provider = 'tiktok'`))[0]
  const refreshToken = row?.refresh_token ?? process.env.TIKTOK_REFRESH_TOKEN ?? die('no TikTok refresh token: run tiktok-auth first')
  const t = await refreshTikTokToken({ clientKey: process.env.TIKTOK_CLIENT_KEY!, clientSecret: process.env.TIKTOK_CLIENT_SECRET!, refreshToken, fetch: (u, i) => fetch(u, i) })
  await saveTikTok(t)
  return t.access_token
}

async function saveTikTok(t: { refresh_token: string; refresh_expires_in: number; open_id: string; scope: string }) {
  await sql(`INSERT INTO sznapp.social_credential (provider, refresh_token, refresh_expires_at, open_id, scope, updated_at)
             VALUES ('tiktok', ${txt(t.refresh_token)}, now() + make_interval(secs => ${Math.floor(Number(t.refresh_expires_in) || 0)}), ${txt(t.open_id)}, ${txt(t.scope)}, now())
             ON CONFLICT (provider) DO UPDATE SET refresh_token = EXCLUDED.refresh_token, refresh_expires_at = EXCLUDED.refresh_expires_at,
               open_id = EXCLUDED.open_id, scope = EXCLUDED.scope, updated_at = now()`, false)
}

async function reachable(urls: string[]): Promise<string | null> {
  for (const u of urls) {
    const r = await fetch(u, { method: 'HEAD', redirect: 'manual' }).catch(() => null)
    if (!r || r.status !== 200 || !(r.headers.get('content-type') ?? '').startsWith('image/jpeg')) return `${u} answered ${r?.status ?? 'nothing'} (needs 200 image/jpeg, no redirect)`
  }
  return null
}

/** A post whose slot passed this long ago (publishing was off, or runs failed) isn't posted late by the schedule; `--id` still can. */
const STALE_HOURS = 36

async function publishDue() {
  const live = flag('--live')
  if (live && !AUTOPUBLISH) die('publishing is switched off: SOCIAL_AUTOPUBLISH is not 1 (George, 31 Dec 2026: "Don\'t post yet"). Run without --live for a dry run.')
  const limit = Math.min(Number(arg('--limit') ?? 2) || 2, 10)
  const id = arg('--id')
  const promoted = live && !id ? await promoteHeld() : []
  const due = await sql<PostRow>(`
    SELECT * FROM sznapp.social_post
    WHERE ${id ? `id = ${uid(id)} AND status IN ('approved', 'scheduled', 'failed')` : `status IN ('approved', 'scheduled') AND coalesce(scheduled_at, now()) <= now() AND coalesce(scheduled_at, now()) > now() - interval '${STALE_HOURS} hours'`}
    ORDER BY scheduled_at NULLS FIRST LIMIT ${limit}`)
  const log = logger('publish')
  const now = new Date()
  const report: Row[] = []
  // Before anything goes to Meta: the token must be the SZN Page's (GET calls only).
  let metaOk: boolean | null = null
  let metaCheck: Row | null = null
  if (live && due.some(p => activePlatforms(p.platforms).some(x => x === 'instagram' || x === 'facebook')) && !Object.keys(missingConfig(['instagram'])).length) {
    const c = await checkMetaAccount(metaConfig(true))
    metaOk = c.ok
    metaCheck = { ok: c.ok, page: c.page, instagram: c.instagram?.username ?? null, publishing_limit: c.publishingLimit, problems: c.problems }
  }
  for (const p of due) {
    // TikTok posts nothing while it's postponed; the post counts as done on the rest.
    const targets = activePlatforms(p.platforms)
    if (!targets.length) { report.push({ id: p.id, skipped: 'only TikTok, which is off (SOCIAL_TIKTOK_ENABLED)' }); continue }
    const todo = platformsToDo(targets, p.results ?? {})
    const missing = missingConfig(todo)
    if (live && Object.keys(missing).length) { report.push({ id: p.id, skipped: 'not configured', missing }); continue }
    if (live && metaOk === false && todo.some(x => x === 'instagram' || x === 'facebook')) { report.push({ id: p.id, skipped: 'Meta token check failed (nothing posted)', problems: metaCheck?.problems }); continue }
    // Right before posting: every featured role must still be live.
    const ids = slideJobIds(p.slides)
    const jobs = await jobsById(ids)
    const closed = ids.filter(x => { const j = jobs.get(x); return !j || !isFeaturable(j, now) })
    if (closed.length) {
      if (live) await sql(`UPDATE sznapp.social_post SET status = 'failed', error = ${txt(`roles no longer live: ${closed.join(', ')}; run refresh`)}, updated_at = now() WHERE id = ${uid(p.id)}`, false)
      report.push({ id: p.id, blocked: 'roles no longer live', closed })
      continue
    }
    if (live) {
      await snapshot(p, log)
      await sql(`UPDATE sznapp.social_post SET status = 'publishing', updated_at = now() WHERE id = ${uid(p.id)}`, false)
    }
    const results: Partial<Record<SocialPlatform, PlatformResult>> = { ...(p.results ?? {}) }
    for (const platform of todo) {
      const format = PLATFORM_FORMAT[platform]
      const paths = p.media[format] ?? []
      const urls = platform === 'tiktok' ? paths.map(x => proxiedUrl(SITE_URL, x)) : paths.map(x => storagePublicUrl(SUPABASE_URL, x))
      const text = captionForPlatform(p, platform)
      let r: PlatformResult
      const pre = live ? await reachable(urls) : null
      if (!paths.length) r = { ok: false, error: `no ${format} slides rendered`, at: new Date().toISOString() }
      else if (pre) r = { ok: false, error: pre, at: new Date().toISOString() }
      else if (platform === 'instagram') r = await publishInstagram(metaConfig(live), { imageUrls: urls, caption: text })
      else if (platform === 'facebook') r = await publishFacebook(metaConfig(live), { imageUrls: urls, caption: text })
      else {
        const mode = (process.env.TIKTOK_POST_MODE === 'DIRECT_POST' ? 'DIRECT_POST' : 'MEDIA_UPLOAD') as TikTokMode
        r = await publishTikTok({ accessToken: live ? await tiktokToken() : null, mode, privacyLevel: process.env.TIKTOK_PRIVACY_LEVEL, fetch: (u, i) => fetch(u, i), dryRun: !live },
          { imageUrls: urls, title: p.captions?.tiktok_title || String(p.subject.title ?? p.subject.resort ?? 'SZN').slice(0, 90), description: text })
      }
      results[platform] = r
      if (live && r.ok) log.add({ op: 'published', id: p.id, platform, external_id: r.id ?? null, url: r.url ?? null })
    }
    if (live) {
      const status = statusAfter(targets, results)
      const errors = Object.entries(results).filter(([, r]) => r && !r.ok).map(([k, r]) => `${k}: ${r!.error}`).join('; ')
      await sql(`UPDATE sznapp.social_post SET status = ${txt(status)}, results = ${lit(results)},
                   instagram_media_id = ${uid(results.instagram?.ok ? results.instagram.id ?? null : p.instagram_media_id)},
                   facebook_post_id = ${uid(results.facebook?.ok ? results.facebook.id ?? null : p.facebook_post_id)},
                   tiktok_publish_id = ${uid(results.tiktok?.ok ? results.tiktok.id ?? null : p.tiktok_publish_id)},
                   error = ${txt(errors || null)}, published_at = ${status === 'published' ? 'now()' : 'published_at'}, updated_at = now()
                 WHERE id = ${uid(p.id)}`, false)
    }
    report.push({ id: p.id, kind: p.kind, dry_run: !live, results, ...(targets.length < p.platforms.length ? { tiktok: 'off (postponed)' } : {}), ...(live ? {} : { not_configured: missing }) })
  }
  out({ dry_run: !live, autopublish: AUTOPUBLISH, promoted, meta_check: metaCheck, due: due.length, log: log.used ? log.path : null, posts: report })
  if (live && metaOk === false) process.exitCode = 1
}

/** scheduled_at of every post waiting to go out (one post per slot). */
async function takenSlots(): Promise<string[]> {
  const r = await sql<{ at: string }>(`SELECT scheduled_at::text AS at FROM sznapp.social_post WHERE status IN ('approved', 'scheduled', 'publishing') AND scheduled_at > now() - interval '1 day'`)
  return r.map(x => x.at)
}

/**
 * Go-live (SOCIAL_AUTOPUBLISH=1, publish-due --live): posts `generate` held only
 * because the switch was off, that passed every check and are at most
 * GO_LIVE_MAX_AGE_DAYS old, are scheduled for the next free slots, oldest first,
 * so flipping the switch alone starts posting. Older held posts stay pending.
 */
async function promoteHeld(): Promise<Row[]> {
  const now = new Date()
  const rows = (await sql<PostRow>(`SELECT * FROM sznapp.social_post WHERE status = 'pending' AND review_note = ${txt(HELD_BY_SWITCH_NOTE)} ORDER BY coalesce(suggested_at, created_at)`))
    .filter(r => heldOnlyBySwitch(r, now) && !autoApproveIssues(r).length)
  if (!rows.length) return []
  const slots = freeSlots(now, rows.length, await takenSlots(), 45)
  const log = logger('go-live')
  const done: Row[] = []
  for (const [i, r] of rows.entries()) {
    const at = slots[i]
    if (!at) break
    await snapshot(r, log)
    const ok = await sql<{ id: string }>(`UPDATE sznapp.social_post SET status = 'scheduled', scheduled_at = ${txt(at)}::timestamptz, reviewed_at = now(),
                 review_note = 'auto-approved at go-live: all checks passed (held while the switch was off)', updated_at = now()
               WHERE id = ${uid(r.id)} AND status = 'pending' RETURNING id::text`, false)
    if (ok[0]) done.push({ id: r.id, kind: r.kind, scheduled_at: at })
  }
  return done
}

/** Read-only: the Meta token is the SZN Page's, its Instagram account is linked, the publishing limit is readable. GET calls only. */
async function metaCheckCmd() {
  const c = await checkMetaAccount(metaConfig(true))
  out({ ok: c.ok, host: metaConfig(true).graphHost || 'graph.facebook.com', page: c.page, instagram: c.instagram, publishing_limit: c.publishingLimit, problems: c.problems, calls: c.calls })
  if (!c.ok) process.exitCode = 1
}

// ---------------------------------------------------------------- undo

async function undo() {
  const file = argv[1] ?? die('usage: undo <log.json>')
  if (!existsSync(file)) die(`no such log: ${file}`)
  const log = JSON.parse(readFileSync(file, 'utf8')) as { command: string; entries: LogEntry[] }
  const done: Row[] = []
  const manual: Row[] = []
  // Newest change first.
  for (const e of [...log.entries].reverse()) {
    if (e.op === 'created') {
      if (!e.paths.length) continue // the second entry for the same post carries the files
      // Auto-approved posts that haven't gone out yet ('approved' / 'scheduled') go too; published ones stay.
      const r = await sql<{ id: string }>(`DELETE FROM sznapp.social_post WHERE id = ${uid(e.id)} AND status IN ('pending', 'approved', 'scheduled', 'rejected', 'failed') RETURNING id::text`, false)
      if (r[0]) { await removeFiles(e.paths).catch(() => 0); done.push({ deleted: e.id }) } else done.push({ kept: e.id, why: 'publishing or published since' })
    } else if (e.op === 'updated' && 'media_replaced' in e.before) {
      continue // files are re-rendered on demand; the old ones are pruned later
    } else if (e.op === 'updated') {
      const b = e.before as Partial<PostRow>
      await sql(`UPDATE sznapp.social_post SET status = ${txt(b.status as string)}, caption = ${txt(b.caption ?? '')}, captions = ${lit(b.captions ?? {})},
                   slides = ${lit(b.slides ?? [])}, media = ${lit(b.media ?? {})}, scheduled_at = ${txt(b.scheduled_at ?? null)}::timestamptz,
                   platforms = ${arr(b.platforms ?? DEFAULT_PLATFORMS)}, review_note = ${txt(b.review_note ?? null)},
                   reviewed_at = ${txt(b.reviewed_at ?? null)}::timestamptz, error = ${txt(b.error ?? null)}, feature_keys = ${arr(b.feature_keys ?? [])}, updated_at = now()
                 WHERE id = ${uid(e.id)}`, false)
      done.push({ restored: e.id, status: b.status })
    } else if (e.op === 'published') {
      if (e.platform === 'facebook' && e.external_id) {
        const r = await deleteFacebookPost(metaConfig(true), e.external_id)
        done.push({ facebook_deleted: e.external_id, ok: r.ok, error: r.error ?? null })
      } else manual.push({ platform: e.platform, id: e.external_id, url: e.url, why: `${e.platform} posts can't be deleted through the API: remove it in the app` })
    }
  }
  if (log.command === 'publish') {
    const ids = [...new Set(log.entries.map(e => e.id))]
    if (ids.length) await sql(`UPDATE sznapp.social_post SET status = 'rejected', review_note = 'publish undone', updated_at = now() WHERE id = ANY (${arr(ids)}::uuid[])`, false)
  }
  out({ undone: file, done, remove_by_hand: manual })
}

// ---------------------------------------------------------------- report / prune / tiktok-auth

async function report() {
  const days = Math.min(Number(arg('--days') ?? 14) || 14, 120)
  const counts = await sql(`SELECT status, kind, count(*)::int AS n FROM sznapp.social_post WHERE created_at > now() - make_interval(days => ${days}) GROUP BY 1, 2 ORDER BY 1, 2`)
  const published = await sql(`SELECT id, kind, published_at, subject, results -> 'instagram' ->> 'url' AS instagram, results -> 'facebook' ->> 'url' AS facebook, results -> 'tiktok' ->> 'id' AS tiktok
                               FROM sznapp.social_post WHERE status = 'published' AND published_at > now() - make_interval(days => ${days}) ORDER BY published_at DESC LIMIT 30`)
  const upcoming = await sql(`SELECT id, kind, status, scheduled_at, platforms, subject FROM sznapp.social_post WHERE status IN ('approved', 'scheduled') ORDER BY scheduled_at LIMIT 30`)
  const failed = await sql(`SELECT id, kind, error, updated_at FROM sznapp.social_post WHERE status = 'failed' ORDER BY updated_at DESC LIMIT 20`)
  const files = await sql(`SELECT count(*)::int AS files, coalesce(sum((metadata ->> 'size')::bigint), 0)::bigint AS bytes FROM storage.objects WHERE bucket_id = 'social'`).catch(() => [])
  out({ days, counts, upcoming, published, failed, storage: files[0] ?? null, tiktok_enabled: TIKTOK_ON, missing_config: missingConfig(activePlatforms([...SOCIAL_PLATFORMS])) })
}

async function prune() {
  // Free-tier storage (docs/social.md, Cost): slides are only needed until
  // Instagram and Facebook have fetched them. Run at the end of every review.
  const days = pruneDays(arg('--days'))
  const dry = flag('--dry-run')
  const rows = await sql<{ id: string; media: PostMedia }>(pruneSql(days))
  let removed = 0
  for (const r of rows) {
    if (dry) { removed += allPaths(r.media).length; continue }
    removed += await removeFiles(allPaths(r.media))
    await sql(`UPDATE sznapp.social_post SET media = jsonb_build_object('pruned_at', now()::text), updated_at = now() WHERE id = ${uid(r.id)}`, false)
  }
  out({ days, dry_run: dry, posts: rows.length, files_removed: removed })
}

async function tiktokAuth() {
  const clientKey = process.env.TIKTOK_CLIENT_KEY ?? die('TIKTOK_CLIENT_KEY is not set')
  const clientSecret = process.env.TIKTOK_CLIENT_SECRET ?? die('TIKTOK_CLIENT_SECRET is not set')
  const f = (u: string, i?: RequestInit) => fetch(u, i)
  const t = arg('--code')
    ? await exchangeTikTokCode({ clientKey, clientSecret, code: arg('--code')!, redirectUri: arg('--redirect-uri') ?? die('give --redirect-uri (as registered on the app)'), fetch: f })
    : await refreshTikTokToken({ clientKey, clientSecret, refreshToken: arg('--refresh-token') ?? die('give --code or --refresh-token'), fetch: f })
  await saveTikTok(t)
  out({ saved: true, open_id: t.open_id, scope: t.scope, refresh_expires_in_days: Math.round(t.refresh_expires_in / 86400) })
}

const commands: Record<string, () => Promise<void>> = {
  generate, list, show, caption, slides: slidesCmd, refresh, photo: photoCmd, blurb: blurbCmd, photos: photosCmd, approve, reject, 'publish-due': publishDue, 'meta-check': metaCheckCmd, undo, report, prune, 'tiktok-auth': tiktokAuth,
}
if (!cmd || !commands[cmd]) die(`usage: social-review.ts ${Object.keys(commands).join('|')} …  (see the header of scripts/social-review.ts)`)
commands[cmd]().catch(err => { console.error(err instanceof Error ? err.message : err); process.exit(1) })
