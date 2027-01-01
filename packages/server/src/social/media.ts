// Where rendered slides live: the public Supabase Storage bucket 'social'
// (migration 00045). Instagram and Facebook fetch them straight from Supabase;
// TikTok only pulls from a verified domain, so it gets the same files through
// the Worker at https://sznofficial.com/social-media/<path>
// (packages/web/src/lib/social-media-proxy.ts).

import type { SlideFormat } from './types.js'

export const SOCIAL_BUCKET = 'social'
export const SOCIAL_MEDIA_PREFIX = '/social-media/'

/** <post id>/<format>-<nn>-<content hash>.jpg: a re-render gets new URLs, so no cache serves an old slide. */
export function mediaPath(postId: string, format: SlideFormat, index: number, hash: string): string {
  if (!/^[0-9a-f-]{36}$/i.test(postId)) throw new Error(`bad post id ${postId}`)
  if (!/^[0-9a-f]{6,64}$/i.test(hash)) throw new Error(`bad hash ${hash}`)
  return `${postId}/${format}-${String(index + 1).padStart(2, '0')}-${hash.slice(0, 12)}.jpg`
}

/** Only paths mediaPath() makes (the Worker proxy refuses everything else). */
export const MEDIA_PATH_RE = /^[0-9a-f-]{36}\/(portrait|story)-\d{2}-[0-9a-f]{6,64}\.jpg$/i

export function storagePublicUrl(supabaseUrl: string, path: string): string {
  return `${supabaseUrl.replace(/\/+$/, '')}/storage/v1/object/public/${SOCIAL_BUCKET}/${path}`
}

export function proxiedUrl(siteUrl: string, path: string): string {
  return `${siteUrl.replace(/\/+$/, '')}${SOCIAL_MEDIA_PREFIX}${path}`
}

/** social_post.media: the rendered sets, by format, as storage paths. */
export type PostMedia = { portrait?: string[]; story?: string[]; rendered_at?: string; version?: number }

// ------------------------------------------------------------------ cost (free tiers)
// George, 30 Dec 2026: the cheapest setup inside each platform's free limits.
// Slides live in Supabase Storage (free plan: 1 GB stored, 5 GB egress a month)
// only until Instagram and Facebook have fetched them, so they are kept small
// and deleted after publishing (`social-review.ts prune`, run at the end of
// every review). Place photos are static site assets on Cloudflare (free
// egress), never in Storage.

/** JPEG quality slides are rendered at. */
export const SLIDE_JPEG_QUALITY = 82
/** A slide over this many bytes is re-encoded at a lower quality (down to SLIDE_JPEG_MIN_QUALITY). */
export const SLIDE_MAX_BYTES = 350_000
export const SLIDE_JPEG_MIN_QUALITY = 64
/** The qualities to try, best first: 82, 76, 70, 64. */
export function slideQualities(): number[] {
  const q: number[] = []
  for (let v = SLIDE_JPEG_QUALITY; v >= SLIDE_JPEG_MIN_QUALITY; v -= 6) q.push(v)
  return q
}

/** Days after publishing a post's slide files are deleted from Storage (`prune`). */
export const PRUNE_DAYS_DEFAULT = 30
/** Rejected posts' files go after this many days. */
export const PRUNE_REJECTED_DAYS = 7

/** `prune --days N`: a whole number of days, at least 7 (Meta may re-fetch for a few days), at most 365; default 30. */
export function pruneDays(value: string | null | undefined): number {
  const n = Math.floor(Number(value ?? PRUNE_DAYS_DEFAULT))
  if (!Number.isFinite(n) || n <= 0) return PRUNE_DAYS_DEFAULT
  return Math.min(Math.max(n, 7), 365)
}

/**
 * Posts whose slide files `prune` deletes: published more than `days` ago, or
 * rejected more than PRUNE_REJECTED_DAYS ago. Drafts (pending, approved,
 * scheduled, publishing) and failed posts keep theirs; so does anything
 * already pruned (media = {pruned_at}).
 */
export function pruneSql(days: number): string {
  const d = Math.floor(days)
  return `SELECT id::text, media FROM sznapp.social_post
    WHERE (media ? 'portrait' OR media ? 'story')
      AND ((status = 'published' AND published_at IS NOT NULL AND published_at < now() - make_interval(days => ${d}))
        OR (status = 'rejected' AND updated_at < now() - make_interval(days => ${PRUNE_REJECTED_DAYS})))
    ORDER BY id`
}
