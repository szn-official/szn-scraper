// Pure rules behind scripts/social-review.ts (kept here so they are typed and tested).

import { photoWarnings } from './photos.js'
import { blurbIssues } from './text.js'
import { BLURB_LIMIT, MAX_SLIDES, SOCIAL_PLATFORMS, type PlatformResult, type Slide, type SocialPlatform, type SocialStatus } from './types.js'

/** Checks reviewer-edited slide JSON; returns the slides or throws with what is wrong. */
export function validateSlides(raw: unknown): Slide[] {
  if (!Array.isArray(raw)) throw new Error('slides must be a JSON array')
  if (raw.length < 2 || raw.length > MAX_SLIDES) throw new Error(`a post has 2-${MAX_SLIDES} slides (got ${raw.length})`)
  const str = (v: unknown, name: string, i: number, required = true) => {
    if (v == null || v === '') { if (required) throw new Error(`slide ${i + 1}: ${name} is required`); return }
    if (typeof v !== 'string') throw new Error(`slide ${i + 1}: ${name} must be text`)
    if (v.length > 400) throw new Error(`slide ${i + 1}: ${name} is too long`)
  }
  const img = (v: unknown, name: string, i: number) => {
    if (v == null) return
    if (typeof v !== 'string' || !(/^https:\/\//.test(v) || /^\/images\/[a-z0-9/_.-]+$/i.test(v))) throw new Error(`slide ${i + 1}: ${name} must be an https URL or a /images/… path`)
  }
  const meta = (v: unknown, i: number) => {
    if (v == null) return
    const m = v as Record<string, unknown>
    if (typeof v !== 'object' || !['place', 'job', 'scene', 'region', 'neutral', 'manual', 'none'].includes(String(m.source))) throw new Error(`slide ${i + 1}: photoMeta.source must be place, job, scene, region, neutral, manual or none`)
  }
  raw.forEach((s: Record<string, unknown>, i) => {
    if (!s || typeof s !== 'object') throw new Error(`slide ${i + 1} is not an object`)
    meta(s.photoMeta, i)
    switch (s.type) {
      case 'cover': str(s.eyebrow, 'eyebrow', i); str(s.title, 'title', i); str(s.subtitle, 'subtitle', i, false); img(s.photo, 'photo', i); img(s.logo, 'logo', i); break
      case 'role':
        str(s.jobId, 'jobId', i); str(s.title, 'title', i); str(s.employer, 'employer', i); str(s.titleRaw, 'titleRaw', i, false); img(s.logo, 'logo', i); img(s.photo, 'photo', i)
        str(s.blurb, 'blurb', i, false)
        if (typeof s.blurb === 'string' && s.blurb.length > BLURB_LIMIT) throw new Error(`slide ${i + 1}: blurb is at most ${BLURB_LIMIT} characters (two lines)`)
        break
      case 'facts':
        str(s.title, 'title', i)
        img(s.photo, 'photo', i)
        if (!Array.isArray(s.items) || !s.items.length) throw new Error(`slide ${i + 1}: items are required`)
        break
      case 'tip': str(s.q, 'q', i); str(s.a, 'a', i); break
      case 'countdown': if (typeof s.days !== 'number') throw new Error(`slide ${i + 1}: days must be a number`); str(s.title, 'title', i); img(s.photo, 'photo', i); break
      case 'cta': str(s.title, 'title', i); str(s.urlLabel, 'urlLabel', i); img(s.photo, 'photo', i); break
      default: throw new Error(`slide ${i + 1}: unknown type ${String(s.type)}`)
    }
  })
  if ((raw as Slide[])[raw.length - 1].type !== 'cta') throw new Error('the last slide must be the cta slide')
  return raw as Slide[]
}

export function parsePlatforms(value: string | undefined | null): SocialPlatform[] | null {
  if (!value) return null
  const list = value.split(',').map(s => s.trim().toLowerCase()).filter(Boolean)
  const bad = list.filter(p => !(SOCIAL_PLATFORMS as readonly string[]).includes(p))
  if (bad.length || !list.length) throw new Error(`unknown platform(s): ${bad.join(', ') || '(none)'}; use ${SOCIAL_PLATFORMS.join(', ')}`)
  return [...new Set(list)] as SocialPlatform[]
}

/**
 * Status and time for `approve <id> [--at]`: no --at uses the suggested slot
 * when it is still ahead, else "now" (approved: goes at the next publish-due).
 */
export function approval(opts: { at?: string | null; suggestedAt?: string | null; now: Date }): { status: SocialStatus; scheduledAt: string } {
  const { now } = opts
  let at: Date
  if (!opts.at || opts.at === 'suggested') at = opts.suggestedAt && new Date(opts.suggestedAt).getTime() > now.getTime() ? new Date(opts.suggestedAt) : now
  else if (opts.at === 'now') at = now
  else {
    at = new Date(opts.at)
    if (Number.isNaN(at.getTime())) throw new Error(`bad --at "${opts.at}" (ISO time like 2027-01-04T18:00:00Z, "now" or "suggested")`)
    if (at.getTime() > now.getTime() + 60 * 86_400_000) throw new Error('--at is more than 60 days ahead')
  }
  return { status: at.getTime() > now.getTime() + 60_000 ? 'scheduled' : 'approved', scheduledAt: at.toISOString() }
}

/**
 * review_note that `generate` writes while the switch is off and the post
 * passed every check. At go-live (SOCIAL_AUTOPUBLISH=1) `publish-due --live`
 * schedules the recent ones for the next free slots, so the switch alone
 * starts posting (no generate run needed).
 */
export const HELD_BY_SWITCH_NOTE = 'auto-publish is off (SOCIAL_AUTOPUBLISH unset); all checks passed'
/** Held posts older than this are stale (their "new jobs" aren't new) and stay held. */
export const GO_LIVE_MAX_AGE_DAYS = 4

export function heldOnlyBySwitch(p: { status: string; review_note?: string | null; created_at: string }, now: Date): boolean {
  return p.status === 'pending' && p.review_note === HELD_BY_SWITCH_NOTE
    && now.getTime() - new Date(p.created_at).getTime() <= GO_LIVE_MAX_AGE_DAYS * 86_400_000
}

/** Platforms still to post (a retry skips the ones that already went out). */
export function platformsToDo(platforms: SocialPlatform[], results: Partial<Record<SocialPlatform, PlatformResult>>): SocialPlatform[] {
  return platforms.filter(p => !(results[p]?.ok && !results[p]?.dryRun))
}

/** The post's status after a publish attempt. */
export function statusAfter(platforms: SocialPlatform[], results: Partial<Record<SocialPlatform, PlatformResult>>): SocialStatus {
  return platforms.every(p => results[p]?.ok && !results[p]?.dryRun) ? 'published' : 'failed'
}

/** Job ids a post's role slides feature. */
export function slideJobIds(slides: Slide[]): string[] {
  return slides.flatMap(s => (s.type === 'role' ? [s.jobId] : []))
}

/**
 * Drops role slides for jobs that are no longer featurable (`refresh`).
 * Returns null when no role is left in a post that was about roles.
 */
export function withoutJobs(slides: Slide[], gone: Set<string>): Slide[] | null {
  const hadRoles = slides.some(s => s.type === 'role')
  const kept = slides.filter(s => s.type !== 'role' || !gone.has(s.jobId))
  if (hadRoles && !kept.some(s => s.type === 'role')) return null
  return kept.length >= 2 ? kept : null
}

/** What the renderer's fitter reported for one rendered slide (scripts/lib/social-render.ts SlideFit). */
export type FitReport = { slide: number; format: string; titles: { lines: number; size: number }[]; blurb: string | null; overflow: boolean; photoMissing?: boolean }

/** A title the slide can show as it is: Latin script, not shouting, not a code. */
export function titleIssues(title: string): string[] {
  const t = (title ?? '').trim()
  const out: string[] = []
  if (t.length < 3) out.push('title too short')
  if (t.length > 70) out.push('title longer than 70 characters')
  const letters = t.replace(/[^\p{L}]/gu, '')
  if (letters && letters.replace(/[^\p{Script=Latin}]/gu, '').length / letters.length < 0.95) out.push('title not in Latin script')
  if (letters.length >= 8 && letters.replace(/[^A-Z]/g, '').length / letters.length > 0.6) out.push('title in capitals')
  if (/<[a-z/]|&[a-z#0-9]+;|[\p{Extended_Pictographic}]/iu.test(t)) out.push('title has HTML or emoji')
  return out
}

/**
 * Why a generated post can't go out without a person looking (George, 31 Dec
 * 2026: auto-approve by default, hold only what is flagged). Empty = approve
 * for its slot. Checks: true place photos (no nearby/none fallbacks, no repeat
 * of one photo on adjacent slides), each role's title and blurb, how the slides
 * rendered (a title on 3+ lines, a blurb cut short, anything spilling out), and
 * the captions' platform limits.
 */
export function autoApproveIssues(post: { kind: string; slides: Slide[]; caption: string; captions?: Record<string, string | undefined> | null }, fits: FitReport[] = []): string[] {
  const out: string[] = []
  for (const w of photoWarnings(post.slides)) out.push(`photo: ${w.split(' — ')[0]}`)
  const roles = post.slides.filter(s => s.type === 'role')
  if (['job_drop', 'region_drop', 'category_drop', 'perk_drop', 'employer_spotlight'].includes(post.kind) && !roles.length) out.push('no roles left')
  post.slides.forEach((s, i) => {
    if (s.type !== 'role') return
    for (const x of titleIssues(s.title)) out.push(`slide ${i + 1}: ${x}`)
    if (s.blurb) for (const x of blurbIssues(s.blurb, { employer: s.employer, title: s.title })) out.push(`slide ${i + 1}: blurb ${x}`)
  })
  for (const f of fits) {
    if (f.titles.some(t => t.lines > 2)) out.push(`slide ${f.slide} (${f.format}): title runs to ${Math.max(...f.titles.map(t => t.lines))} lines`)
    if (f.blurb) out.push(`slide ${f.slide} (${f.format}): blurb ${f.blurb === 'hidden' ? 'did not fit' : 'cut to one line'}`)
    if (f.overflow) out.push(`slide ${f.slide} (${f.format}): content spills past the frame`)
    if (f.photoMissing) out.push(`slide ${f.slide} (${f.format}): photo did not load`)
  }
  if (!post.caption.trim()) out.push('no caption')
  if (post.caption.length > 2200) out.push('caption over 2,200 characters')
  if ((post.captions?.tiktok_title ?? '').length > 90) out.push('TikTok title over 90 characters')
  if (/!/.test(post.caption)) out.push('caption has an exclamation mark')
  if ((post.caption.match(/\p{Extended_Pictographic}/gu)?.length ?? 0) > 1) out.push('caption has more than one emoji')
  const tags = post.caption.match(/#[a-z0-9]+/g)?.length ?? 0
  if (tags && (tags < 8 || tags > 15)) out.push(`caption has ${tags} hashtags (8-15)`)
  return [...new Set(out)]
}
