// Tiny in-memory cache for PUBLIC, user-independent read data (job listings,
// a public job, company directory, categories, home page data).
//
// Why in memory: the site runs on a workers.dev subdomain, where the Workers
// Cache API is a no-op, and ISR would need R2/KV writes. A Worker isolate
// serves many requests in a row, so a short TTL here skips the database (and
// Prisma's CPU) for repeat visits, which keeps pages fast and well under the
// Free plan's CPU limit.
//
// Rules for callers:
// - Only cache results that are identical for every visitor. Never cache
//   anything that depends on the signed-in user, their role, or their company.
// - Keep TTLs short (30-120 s). Each isolate has its own copy, so a change can
//   take up to one TTL to show everywhere; mutations call invalidatePublic()
//   so the isolate that made the change is fresh immediately.

type Entry = { value: unknown; expires: number }

const MAX_ENTRIES = 300
const store = new Map<string, Entry>()

function disabled(): boolean {
  // Tests reuse the same inputs with different fixtures.
  return !!process.env.VITEST || process.env.NODE_ENV === 'test' || process.env.SZN_PUBLIC_CACHE === 'off'
}

/**
 * Returns the cached value for `key`, or runs `load`, caches its result for
 * `ttlMs` and returns it.
 * Pass `shouldCache` to skip caching some results (errors, private rows).
 */
export async function cachedPublic<T>(
  key: string,
  ttlMs: number,
  load: () => Promise<T>,
  shouldCache: (value: T) => boolean = () => true,
): Promise<T> {
  const hit = getPublic<T>(key)
  if (hit !== undefined) return hit

  // No in-flight sharing: on Workers a promise started by one request can't
  // safely be awaited from another, so concurrent misses each load.
  const value = await load()
  if (shouldCache(value)) setPublic(key, value, ttlMs)
  return value
}

/** Drop cached entries whose key starts with `prefix` (all when omitted). */
export function invalidatePublic(prefix?: string): void {
  if (!prefix) {
    store.clear()
    return
  }
  for (const k of store.keys()) if (k.startsWith(prefix)) store.delete(k)
}

/** Read a cached value without loading (undefined on miss or when disabled). */
export function getPublic<T>(key: string): T | undefined {
  if (disabled()) return undefined
  const hit = store.get(key)
  if (!hit) return undefined
  if (hit.expires <= Date.now()) {
    store.delete(key)
    return undefined
  }
  return hit.value as T
}

/** Store a value for `ttlMs` (no-op when disabled). */
export function setPublic(key: string, value: unknown, ttlMs: number): void {
  if (disabled()) return
  if (store.size >= MAX_ENTRIES) {
    // Drop the oldest entry (Map keeps insertion order).
    const oldest = store.keys().next().value
    if (oldest !== undefined) store.delete(oldest)
  }
  store.set(key, { value, expires: Date.now() + ttlMs })
}
