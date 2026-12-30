/**
 * Self-hosted employer logos (29 Dec 2026). The enricher finds a logo on an
 * employer's own site; instead of hotlinking it (sites change paths, block
 * referrers, go down, or swap in a bot wall), the scraper downloads it once,
 * checks the bytes really are an image, and copies it into Supabase Storage
 * (public bucket profile-images, the same place employers' own uploads go):
 *
 *   companies/<companyId>/logo/auto-<sha256 prefix>.<ext>
 *
 * The external URL stays the fallback: no storage credentials (local runs,
 * tests), an SVG (the bucket only takes raster images), a download that
 * fails, or bytes that aren't an image all keep the URL the enricher found.
 *
 * Costs nothing extra: Supabase Free includes 1 GB of storage, a logo is a few
 * KB, and each company's logo is copied once.
 */
import type { PoliteHttp } from './http.js'
import { imageSize } from './image-probe.js'

/** The bucket's allowed types (storage.buckets.allowed_mime_types for profile-images). */
const RASTER: Record<string, string> = { png: 'image/png', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif' }
const EXT: Record<string, string> = { png: 'png', jpeg: 'jpg', gif: 'gif', webp: 'webp', avif: 'avif' }
/** profile-images file_size_limit is 2 MiB. */
export const MAX_STORED_LOGO_BYTES = 2_000_000
const MIN_LOGO_BYTES = 300

export interface LogoStore {
  /** Public base of stored objects, e.g. https://<ref>.supabase.co/storage/v1/object/public/profile-images/ */
  publicBase: string
  put(key: string, bytes: Uint8Array, contentType: string): Promise<string>
}

/** What a file's first bytes say it is (raster formats the bucket accepts), else null. */
export function sniffRaster(b: Uint8Array): keyof typeof RASTER | null {
  if (b.length < 12) return null
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'png'
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpeg'
  if (b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x38) return 'gif'
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return 'webp'
  const box = String.fromCharCode(b[4], b[5], b[6], b[7]), brand = String.fromCharCode(b[8], b[9], b[10], b[11])
  if (box === 'ftyp' && (brand === 'avif' || brand === 'avis')) return 'avif'
  return null
}

/** A logo URL that is already ours (repo static file or our storage bucket). */
export function isSelfHostedLogo(url: string | null | undefined, publicBase?: string): boolean {
  if (!url) return false
  if (/^\/images\/logos\//.test(url)) return true
  if (publicBase && url.startsWith(publicBase)) return true
  return /\.supabase\.co\/storage\/v1\/object\/public\/profile-images\//.test(url)
}

async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', new Uint8Array(bytes))
  return [...new Uint8Array(d)].map(x => x.toString(16).padStart(2, '0')).join('')
}

export type SelfHostResult = { url: string; stored: true; key: string } | { url: string; stored: false; reason: string }

/**
 * Copy a logo into storage and return our URL; on any problem return the
 * original URL (stored: false) with the reason.
 */
export async function selfHostLogo(http: Pick<PoliteHttp, 'head'>, store: LogoStore | null, companyId: string, url: string): Promise<SelfHostResult> {
  return selfHostImage(http, store, companyId, url, 'logo')
}

/**
 * The same copy for an employer's banner (cover): companies/<id>/cover/auto-<hash>.<ext>.
 * "auto-" marks an unreviewed copy (lib/job-photos coverFamily gives it no
 * family, so job cards treat it as the employer's usual world). Covers over
 * the bucket's 2 MB limit keep their external URL.
 */
export async function selfHostCover(http: Pick<PoliteHttp, 'head'>, store: LogoStore | null, companyId: string, url: string): Promise<SelfHostResult> {
  return selfHostImage(http, store, companyId, url, 'cover')
}

async function selfHostImage(http: Pick<PoliteHttp, 'head'>, store: LogoStore | null, companyId: string, url: string, kind: 'logo' | 'cover'): Promise<SelfHostResult> {
  if (!store) return { url, stored: false, reason: 'no_store' }
  if (isSelfHostedLogo(url, store.publicBase)) return { url, stored: false, reason: 'already_ours' }
  if (!/^https:\/\//i.test(url)) return { url, stored: false, reason: 'not_https' }
  let bytes: Uint8Array
  try {
    // One request for the whole file (Range up to the cap); a file that fills the cap is too big.
    const r = await http.head(url, MAX_STORED_LOGO_BYTES + 1)
    if (r.status !== 200 && r.status !== 206) return { url, stored: false, reason: `http_${r.status}` }
    if (r.status === 206 && r.length !== null && r.length > r.bytes.length) return { url, stored: false, reason: 'too_big' }
    bytes = r.bytes
  } catch {
    return { url, stored: false, reason: 'fetch_failed' }
  }
  if (bytes.length > MAX_STORED_LOGO_BYTES) return { url, stored: false, reason: 'too_big' }
  if (bytes.length < MIN_LOGO_BYTES) return { url, stored: false, reason: 'tiny' }
  const fmt = sniffRaster(bytes)
  // SVG, ICO, HTML bot walls: keep the external URL (the probe already vetted it as a logo).
  if (!fmt) return { url, stored: false, reason: /<svg/i.test(new TextDecoder().decode(bytes.subarray(0, 2048))) ? 'svg' : 'not_raster' }
  const size = imageSize(bytes)
  if (size && (size.width < 16 || size.height < 16)) return { url, stored: false, reason: 'tiny' }
  const key = `companies/${companyId}/${kind}/auto-${(await sha256Hex(bytes)).slice(0, 16)}.${EXT[fmt]}`
  try {
    return { url: await store.put(key, bytes, RASTER[fmt]), stored: true, key }
  } catch (err) {
    return { url, stored: false, reason: `upload_failed: ${err instanceof Error ? err.message.slice(0, 120) : String(err)}` }
  }
}

/**
 * Supabase Storage via its REST API (no SDK, so the scraper stays light).
 * Needs SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY; null without them, which
 * keeps the old behaviour (external URL stored).
 */
export function supabaseLogoStore(env: Record<string, string | undefined> = process.env, fetchImpl: typeof fetch = fetch): LogoStore | null {
  const base = (env.SUPABASE_URL ?? '').replace(/\/+$/, '')
  const key = env.SUPABASE_SERVICE_ROLE_KEY ?? ''
  const bucket = env.SUPABASE_STORAGE_BUCKET || 'profile-images'
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(base) || !key) return null
  const publicBase = `${base}/storage/v1/object/public/${bucket}/`
  return {
    publicBase,
    async put(path, bytes, contentType) {
      const res = await fetchImpl(`${base}/storage/v1/object/${bucket}/${path}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${key}`, apikey: key, 'Content-Type': contentType, 'x-upsert': 'true', 'Cache-Control': 'max-age=31536000' },
        body: new Blob([new Uint8Array(bytes)], { type: contentType }),
      })
      if (!res.ok) throw new Error(`storage ${res.status}: ${(await res.text()).slice(0, 200)}`)
      return publicBase + path
    },
  }
}
