// TikTok Content Posting API: photo posts (carousel of 9:16 JPEGs).
// Official reference (checked 30 Dec 2026):
//   https://developers.tiktok.com/doc/content-posting-api-reference-photo-post
//   https://developers.tiktok.com/doc/content-posting-api-media-transfer-guide
//   https://developers.tiktok.com/doc/oauth-user-access-token-management
//
// What shapes the design:
// - Photos can only be sent with PULL_FROM_URL, from a domain or URL prefix
//   verified for the app. We verify sznofficial.com (DNS TXT on the
//   Cloudflare zone) and serve slides at https://sznofficial.com/social-media/…
//   (the Worker passes them through from Supabase Storage, no redirect:
//   TikTok doesn't follow 3xx).
// - Until the app passes TikTok's Content Posting API audit, a DIRECT_POST
//   is private (SELF_ONLY) and fails on a public account with
//   unaudited_client_can_only_post_to_private_accounts. MEDIA_UPLOAD (the
//   default here) needs no audit: the photos land in the account's TikTok
//   inbox as a draft, and George adds a sound and posts it in the app. A user
//   can hold at most 5 unposted uploads per 24 hours.
// - Direct posts must query creator info first and use one of its
//   privacy_level_options.
// - Access tokens live 2 hours; every refresh returns a NEW refresh token
//   (the old one stops working), so the CLI stores it (sznapp.social_credential).

import type { HttpFetch } from './meta.js'
import type { PlatformResult } from './types.js'

export const TIKTOK_API = 'https://open.tiktokapis.com'

export type TikTokMode = 'MEDIA_UPLOAD' | 'DIRECT_POST'

export type TikTokConfig = {
  accessToken?: string | null
  mode: TikTokMode
  /** For DIRECT_POST; must be one of the creator's privacy_level_options. */
  privacyLevel?: string
  fetch: HttpFetch
  dryRun: boolean
  sleep?: (ms: number) => Promise<void>
  pollTries?: number
}

export type TikTokPost = { imageUrls: string[]; title: string; description: string; coverIndex?: number }

export type TikTokTokens = {
  access_token: string
  expires_in: number
  refresh_token: string
  refresh_expires_in: number
  open_id: string
  scope: string
}

const sleepDefault = (ms: number) => new Promise<void>(r => setTimeout(r, ms))

async function call<T>(cfg: Pick<TikTokConfig, 'accessToken' | 'fetch'>, path: string, body: unknown, calls: string[]): Promise<T> {
  calls.push(`POST ${path}`)
  const headers: Record<string, string> = { 'Content-Type': 'application/json; charset=UTF-8' }
  if (cfg.accessToken) headers.Authorization = `Bearer ${cfg.accessToken}`
  const res = await cfg.fetch(`${TIKTOK_API}${path}`, { method: 'POST', headers, body: body === undefined ? undefined : JSON.stringify(body) })
  const text = await res.text()
  let json: { data?: T; error?: { code?: string; message?: string; log_id?: string } } = {}
  try { json = text ? JSON.parse(text) : {} } catch { /* not JSON */ }
  const code = json.error?.code
  if (!res.ok || (code && code !== 'ok')) {
    throw new Error(`${path}: HTTP ${res.status} ${code ?? ''} ${json.error?.message ?? text.slice(0, 300)}`.trim())
  }
  return (json.data ?? {}) as T
}

/** Exchanges the stored refresh token for a fresh access token (and a new refresh token, which must be saved). */
export async function refreshTikTokToken(opts: { clientKey: string; clientSecret: string; refreshToken: string; fetch: HttpFetch }): Promise<TikTokTokens> {
  const res = await opts.fetch(`${TIKTOK_API}/v2/oauth/token/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Cache-Control': 'no-cache' },
    body: new URLSearchParams({ client_key: opts.clientKey, client_secret: opts.clientSecret, grant_type: 'refresh_token', refresh_token: opts.refreshToken }).toString(),
  })
  const json = await res.json().catch(() => ({})) as Partial<TikTokTokens> & { error?: string; error_description?: string }
  if (!res.ok || !json.access_token || !json.refresh_token) {
    throw new Error(`TikTok token refresh failed: HTTP ${res.status} ${json.error ?? ''} ${json.error_description ?? ''}`.trim())
  }
  return json as TikTokTokens
}

/** Exchanges an OAuth authorization code (first connection) for tokens. */
export async function exchangeTikTokCode(opts: { clientKey: string; clientSecret: string; code: string; redirectUri: string; fetch: HttpFetch }): Promise<TikTokTokens> {
  const res = await opts.fetch(`${TIKTOK_API}/v2/oauth/token/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Cache-Control': 'no-cache' },
    body: new URLSearchParams({ client_key: opts.clientKey, client_secret: opts.clientSecret, code: opts.code, grant_type: 'authorization_code', redirect_uri: opts.redirectUri }).toString(),
  })
  const json = await res.json().catch(() => ({})) as Partial<TikTokTokens> & { error?: string; error_description?: string }
  if (!res.ok || !json.access_token || !json.refresh_token) {
    throw new Error(`TikTok code exchange failed: HTTP ${res.status} ${json.error ?? ''} ${json.error_description ?? ''}`.trim())
  }
  return json as TikTokTokens
}

function checkImages(urls: string[]): string | null {
  if (urls.length === 0) return 'no images'
  if (urls.length > 35) return 'TikTok photo posts take at most 35 images'
  const bad = urls.find(u => !/^https:\/\//.test(u) || !/\.(jpe?g|webp)(\?|$)/i.test(u))
  return bad ? `not a public https JPEG/WebP URL: ${bad}` : null
}

/**
 * Sends a photo post. MEDIA_UPLOAD: succeeds once TikTok has the photos in
 * the account's inbox (SEND_TO_USER_INBOX). DIRECT_POST: succeeds on
 * PUBLISH_COMPLETE; still processing after the checks is reported as sent,
 * with the publish id to check later.
 */
export async function publishTikTok(cfg: TikTokConfig, post: TikTokPost): Promise<PlatformResult> {
  const at = new Date().toISOString()
  const calls: string[] = []
  const bad = checkImages(post.imageUrls)
  if (bad) return { ok: false, error: bad, at, calls }
  const direct = cfg.mode === 'DIRECT_POST'
  const body = {
    media_type: 'PHOTO',
    post_mode: cfg.mode,
    post_info: direct
      ? { title: post.title, description: post.description, privacy_level: cfg.privacyLevel ?? 'PUBLIC_TO_EVERYONE', disable_comment: false, auto_add_music: true, brand_content_toggle: false, brand_organic_toggle: true }
      : { title: post.title, description: post.description },
    source_info: { source: 'PULL_FROM_URL', photo_cover_index: Math.min(post.coverIndex ?? 0, post.imageUrls.length - 1), photo_images: post.imageUrls },
  }
  if (cfg.dryRun) {
    if (direct) calls.push('POST /v2/post/publish/creator_info/query/')
    calls.push(`POST /v2/post/publish/content/init/ ${cfg.mode} ${post.imageUrls.length} photos`, 'POST /v2/post/publish/status/fetch/')
    return { ok: true, dryRun: true, at, calls }
  }
  try {
    if (direct) {
      const info = await call<{ privacy_level_options?: string[]; creator_username?: string }>(cfg, '/v2/post/publish/creator_info/query/', undefined, calls)
      const options = info.privacy_level_options ?? []
      if (!options.includes(body.post_info.privacy_level as string)) {
        throw new Error(`privacy level ${body.post_info.privacy_level} isn't one of @${info.creator_username ?? '?'}'s options (${options.join(', ') || 'none'}); an unaudited app can only post SELF_ONLY, use TIKTOK_POST_MODE=MEDIA_UPLOAD until the audit passes`)
      }
    }
    const init = await call<{ publish_id: string }>(cfg, '/v2/post/publish/content/init/', body, calls)
    const sleep = cfg.sleep ?? sleepDefault
    const tries = cfg.pollTries ?? 10
    let status = 'PROCESSING_DOWNLOAD'
    for (let i = 0; i < tries; i++) {
      await sleep(3000)
      const s = await call<{ status?: string; fail_reason?: string; publicaly_available_post_id?: (string | number)[] }>(cfg, '/v2/post/publish/status/fetch/', { publish_id: init.publish_id }, calls)
      status = s.status ?? status
      if (status === 'FAILED') throw new Error(`TikTok ${init.publish_id} failed: ${s.fail_reason ?? 'unknown'}`)
      if (status === 'PUBLISH_COMPLETE') {
        const postId = s.publicaly_available_post_id?.[0]
        return { ok: true, id: init.publish_id, url: postId ? `https://www.tiktok.com/video/${postId}` : null, at, calls }
      }
      if (!direct && status === 'SEND_TO_USER_INBOX') return { ok: true, id: init.publish_id, url: null, note: 'draft in the TikTok inbox: add a sound and post it in the app', at, calls }
    }
    return { ok: true, id: init.publish_id, url: null, note: `still ${status}; check later with the publish id`, at, calls }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e), at, calls }
  }
}
