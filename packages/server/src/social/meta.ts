// Meta Graph API publishers: Instagram carousel (container flow) and a
// Facebook Page multi-photo post. Dry run unless told otherwise: a dry run
// returns the calls it would make and touches nothing.
//
// One long-lived Page access token does both (Instagram API with Facebook
// Login: the Instagram professional account is linked to the SZN Facebook
// Page). Permissions: instagram_basic, instagram_content_publish,
// pages_show_list, pages_read_engagement, pages_manage_posts. docs/social.md
// has the setup checklist. Tokens come from the environment only; when no
// token is set the request goes out without one (Hark's credential gateway
// adds it on the wire), and the CLI refuses --live with neither.
//
// Instagram only takes JPEG, fetched by Meta from a public URL.
// Official reference (checked 30 Dec 2026):
// https://developers.facebook.com/docs/instagram-platform/content-publishing/

import type { PlatformResult } from './types.js'

/**
 * SZN's Meta assets (George, 30 Dec 2026): Facebook Page "SZN" (API id
 * 212593915280650), Instagram @sznxofficial (business account id
 * 17841465730430929), app "SZN Social" 2395506644323119. Ids, not secrets;
 * the Page token is only ever in the environment / Hark's vault.
 */
export const META_DEFAULTS = {
  graphVersion: 'v27.0',
  pageId: '212593915280650',
  igUserId: '17841465730430929',
  appId: '2395506644323119',
} as const

export type HttpFetch = (url: string, init?: RequestInit) => Promise<Response>

export type MetaConfig = {
  /** e.g. v27.0 (META_GRAPH_VERSION). */
  graphVersion: string
  /**
   * Graph API host (META_GRAPH_HOST), default graph.facebook.com. In Hark's
   * sandbox graph.facebook.com carries another app's token on the wire, so the
   * SZN Page token is bound to graph-video.facebook.com (same Graph API) and
   * the CLI uses that host when SOCIAL_TOKENS_VIA_GATEWAY=1.
   */
  graphHost?: string | null
  pageId?: string | null
  igUserId?: string | null
  token?: string | null
  fetch: HttpFetch
  dryRun: boolean
  sleep?: (ms: number) => Promise<void>
  /** Container status checks before giving up (2 s apart). */
  pollTries?: number
}

export type MetaPost = { imageUrls: string[]; caption: string }

export class GraphError extends Error {
  constructor(message: string, readonly code?: number, readonly subcode?: number) { super(message) }
}

const sleepDefault = (ms: number) => new Promise<void>(r => setTimeout(r, ms))

export const META_GRAPH_HOST = 'graph.facebook.com'

function base(cfg: MetaConfig): string {
  const host = cfg.graphHost || META_GRAPH_HOST
  if (!/^[a-z0-9-]+\.facebook\.com$/.test(host)) throw new Error(`not a Graph API host: ${host}`)
  return `https://${host}/${cfg.graphVersion}`
}

/** A call as logged: method, path and parameter names, never the token. */
function describe(method: string, path: string, params: Record<string, string>): string {
  const shown = Object.entries(params).map(([k, v]) => (k === 'caption' || k === 'message' ? `${k}=<${v.length} chars>` : `${k}=${v.length > 80 ? `${v.slice(0, 77)}...` : v}`))
  return `${method} ${path}${shown.length ? ` ${shown.join(' ')}` : ''}`
}

async function graph<T = Record<string, unknown>>(cfg: MetaConfig, method: 'GET' | 'POST' | 'DELETE', path: string, params: Record<string, string>, calls: string[]): Promise<T> {
  calls.push(describe(method, path, params))
  const headers: Record<string, string> = {}
  if (cfg.token) headers.Authorization = `Bearer ${cfg.token}`
  const body = new URLSearchParams(params)
  const url = method === 'GET' || method === 'DELETE' ? `${base(cfg)}${path}${body.toString() ? `?${body}` : ''}` : `${base(cfg)}${path}`
  const res = await cfg.fetch(url, method === 'POST' ? { method, headers: { ...headers, 'Content-Type': 'application/x-www-form-urlencoded' }, body: body.toString() } : { method, headers })
  const text = await res.text()
  let json: Record<string, unknown> = {}
  try { json = text ? JSON.parse(text) : {} } catch { /* not JSON */ }
  const err = json.error as { message?: string; code?: number; error_subcode?: number; error_user_msg?: string } | undefined
  if (!res.ok || err) {
    throw new GraphError(`${method} ${path}: HTTP ${res.status} ${err?.error_user_msg ?? err?.message ?? text.slice(0, 300)}`, err?.code, err?.error_subcode)
  }
  return json as T
}

function checkImages(urls: string[]): string | null {
  if (urls.length === 0) return 'no images'
  if (urls.length > 10) return 'Instagram carousels take at most 10 images'
  const bad = urls.find(u => !/^https:\/\//.test(u) || !/\.jpe?g(\?|$)/i.test(u))
  return bad ? `not a public https JPEG URL: ${bad}` : null
}

/**
 * Instagram: one container per image (is_carousel_item), a CAROUSEL container
 * with the caption, wait for FINISHED, then media_publish. A single image is
 * published directly. Carousels count as one post towards the 100 posts a day limit.
 */
export async function publishInstagram(cfg: MetaConfig, post: MetaPost): Promise<PlatformResult> {
  const at = new Date().toISOString()
  const calls: string[] = []
  const bad = checkImages(post.imageUrls) ?? (cfg.igUserId ? null : 'META_IG_USER_ID is not set')
  if (bad) return { ok: false, error: bad, at, calls }
  const ig = `/${cfg.igUserId}`
  if (cfg.dryRun) {
    if (post.imageUrls.length === 1) calls.push(describe('POST', `${ig}/media`, { image_url: post.imageUrls[0], caption: post.caption }))
    else {
      for (const u of post.imageUrls) calls.push(describe('POST', `${ig}/media`, { image_url: u, is_carousel_item: 'true' }))
      calls.push(describe('POST', `${ig}/media`, { media_type: 'CAROUSEL', children: '<child ids>', caption: post.caption }))
    }
    calls.push(describe('GET', '/<container>', { fields: 'status_code' }), describe('POST', `${ig}/media_publish`, { creation_id: '<container>' }))
    return { ok: true, dryRun: true, at, calls }
  }
  const sleep = cfg.sleep ?? sleepDefault
  try {
    let container: string
    if (post.imageUrls.length === 1) {
      container = (await graph<{ id: string }>(cfg, 'POST', `${ig}/media`, { image_url: post.imageUrls[0], caption: post.caption }, calls)).id
    } else {
      const children: string[] = []
      for (const u of post.imageUrls) children.push((await graph<{ id: string }>(cfg, 'POST', `${ig}/media`, { image_url: u, is_carousel_item: 'true' }, calls)).id)
      container = (await graph<{ id: string }>(cfg, 'POST', `${ig}/media`, { media_type: 'CAROUSEL', children: children.join(','), caption: post.caption }, calls)).id
    }
    const tries = cfg.pollTries ?? 15
    for (let i = 0; ; i++) {
      const s = await graph<{ status_code?: string; status?: string }>(cfg, 'GET', `/${container}`, { fields: 'status_code,status' }, calls)
      if (s.status_code === 'FINISHED') break
      if (s.status_code === 'ERROR' || s.status_code === 'EXPIRED') throw new GraphError(`container ${container} ${s.status_code}: ${s.status ?? ''}`)
      if (i + 1 >= tries) throw new GraphError(`container ${container} still ${s.status_code ?? 'unknown'} after ${tries} checks`)
      await sleep(2000)
    }
    const media = await graph<{ id: string }>(cfg, 'POST', `${ig}/media_publish`, { creation_id: container }, calls)
    let url: string | null = null
    try { url = (await graph<{ permalink?: string }>(cfg, 'GET', `/${media.id}`, { fields: 'permalink' }, calls)).permalink ?? null } catch { /* permalink is a nicety */ }
    return { ok: true, id: media.id, url, at, calls }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e), at, calls }
  }
}

/**
 * Facebook Page: each photo uploaded unpublished, then one feed post with the
 * photos attached (attached_media). A single photo is posted directly.
 */
export async function publishFacebook(cfg: MetaConfig, post: MetaPost): Promise<PlatformResult> {
  const at = new Date().toISOString()
  const calls: string[] = []
  const bad = checkImages(post.imageUrls) ?? (cfg.pageId ? null : 'META_PAGE_ID is not set')
  if (bad) return { ok: false, error: bad, at, calls }
  const pg = `/${cfg.pageId}`
  if (cfg.dryRun) {
    if (post.imageUrls.length === 1) calls.push(describe('POST', `${pg}/photos`, { url: post.imageUrls[0], message: post.caption }))
    else {
      for (const u of post.imageUrls) calls.push(describe('POST', `${pg}/photos`, { url: u, published: 'false' }))
      calls.push(describe('POST', `${pg}/feed`, { message: post.caption, attached_media: `<${post.imageUrls.length} photo ids>` }))
    }
    return { ok: true, dryRun: true, at, calls }
  }
  try {
    if (post.imageUrls.length === 1) {
      const r = await graph<{ id: string; post_id?: string }>(cfg, 'POST', `${pg}/photos`, { url: post.imageUrls[0], message: post.caption }, calls)
      const id = r.post_id ?? r.id
      return { ok: true, id, url: `https://www.facebook.com/${id}`, at, calls }
    }
    const params: Record<string, string> = { message: post.caption }
    for (const [i, u] of post.imageUrls.entries()) {
      const photo = await graph<{ id: string }>(cfg, 'POST', `${pg}/photos`, { url: u, published: 'false' }, calls)
      params[`attached_media[${i}]`] = JSON.stringify({ media_fbid: photo.id })
    }
    const r = await graph<{ id: string }>(cfg, 'POST', `${pg}/feed`, params, calls)
    return { ok: true, id: r.id, url: `https://www.facebook.com/${r.id}`, at, calls }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e), at, calls }
  }
}

/** Takes a Page post down (used by `social-review.ts undo`). Instagram media can't be deleted through the API. */
export async function deleteFacebookPost(cfg: MetaConfig, id: string): Promise<PlatformResult> {
  const at = new Date().toISOString()
  const calls: string[] = []
  if (cfg.dryRun) return { ok: true, dryRun: true, at, calls: [describe('DELETE', `/${id}`, {})] }
  try {
    await graph(cfg, 'DELETE', `/${id}`, {}, calls)
    return { ok: true, id, at, calls }
  } catch (e) {
    return { ok: false, id, error: e instanceof Error ? e.message : String(e), at, calls }
  }
}

export type MetaAccountCheck = {
  ok: boolean
  /** What each read-only call found (no token, no values of it). */
  page: { id: string | null; name: string | null; instagram: string | null } | null
  instagram: { id: string | null; username: string | null; followers: number | null } | null
  publishingLimit: { used: number | null; total: number | null; hours: number | null } | null
  problems: string[]
  calls: string[]
}

/**
 * Read-only check of the token before anything is posted (and `meta-check`):
 * GET /me must be the SZN Page, the Page's linked Instagram account must be
 * SZN's, and Instagram's content_publishing_limit must be readable (it needs
 * instagram_content_publish). GET calls only; nothing is created or posted.
 * A token for anything else (another app's Page or system user) fails here,
 * so publish-due never posts with the wrong token.
 */
export async function checkMetaAccount(cfg: MetaConfig): Promise<MetaAccountCheck> {
  const calls: string[] = []
  const problems: string[] = []
  const out: MetaAccountCheck = { ok: false, page: null, instagram: null, publishingLimit: null, problems, calls }
  try {
    const me = await graph<{ id?: string; name?: string; instagram_business_account?: { id?: string } }>(cfg, 'GET', '/me', { fields: 'id,name,instagram_business_account' }, calls)
    out.page = { id: me.id ?? null, name: me.name ?? null, instagram: me.instagram_business_account?.id ?? null }
    if (cfg.pageId && me.id !== cfg.pageId) problems.push(`token is not the SZN Page token: /me is ${me.id ?? '?'} (${me.name ?? '?'}), expected Page ${cfg.pageId}`)
    if (cfg.igUserId && out.page.instagram !== cfg.igUserId) problems.push(`Page's linked Instagram account is ${out.page.instagram ?? 'none'}, expected ${cfg.igUserId}`)
  } catch (e) {
    problems.push(`GET /me failed: ${e instanceof Error ? e.message : String(e)}`)
    return out
  }
  if (!problems.length && cfg.igUserId) {
    try {
      const ig = await graph<{ id?: string; username?: string; followers_count?: number }>(cfg, 'GET', `/${cfg.igUserId}`, { fields: 'id,username,followers_count' }, calls)
      out.instagram = { id: ig.id ?? null, username: ig.username ?? null, followers: ig.followers_count ?? null }
      const lim = await graph<{ data?: { quota_usage?: number; config?: { quota_total?: number; quota_duration?: number } }[] }>(cfg, 'GET', `/${cfg.igUserId}/content_publishing_limit`, { fields: 'config,quota_usage' }, calls)
      const d = lim.data?.[0]
      out.publishingLimit = { used: d?.quota_usage ?? null, total: d?.config?.quota_total ?? null, hours: d?.config?.quota_duration ? d.config.quota_duration / 3600 : null }
      if (out.publishingLimit.used != null && out.publishingLimit.total != null && out.publishingLimit.used >= out.publishingLimit.total) problems.push(`Instagram publishing limit reached (${out.publishingLimit.used}/${out.publishingLimit.total} in 24 h)`)
    } catch (e) {
      problems.push(`Instagram check failed: ${e instanceof Error ? e.message : String(e)}`)
    }
  }
  out.ok = problems.length === 0
  return out
}
