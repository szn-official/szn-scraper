/**
 * Polite HTTP client for scrapers: a real User-Agent, per-host throttling,
 * robots.txt checks, and retry with backoff on 429/5xx.
 */

/** The public site the bot names (repo variable SITE_URL in the scraper workflow; https://sznofficial.com by default). */
const BOT_SITE = ((typeof process !== 'undefined' && process.env?.SITE_URL) || 'https://sznofficial.com').replace(/\/+$/, '')

export const USER_AGENT = `SZNJobsBot/1.0 (+${BOT_SITE}; ski-season jobs board; contact via site)`

export class HttpError extends Error {
  constructor(public status: number, public url: string, message?: string) {
    super(message ?? `HTTP ${status} fetching ${url}`)
  }
}

export class RobotsDisallowedError extends Error {
  constructor(public url: string) {
    super(`robots.txt disallows ${url}`)
  }
}

export interface FetchOptions {
  method?: 'GET' | 'POST'
  body?: string
  headers?: Record<string, string>
  /** Skip the robots check (only for documented public APIs like the SmartRecruiters API). */
  skipRobots?: boolean
  /**
   * Retries on 429/5xx/network errors for this call (default: the client's,
   * 3). A host behind a hard rate-limit challenge answers 429 to every retry,
   * each after up to 60 s of Retry-After, so callers that already know the
   * host is throttling pass 0.
   */
  retries?: number
}

interface RobotsRules { disallow: string[]; allow: string[]; crawlDelayMs?: number }

export class PoliteHttp {
  private lastRequest = new Map<string, number>()
  private robots = new Map<string, Promise<RobotsRules | null>>()
  public requests = 0

  constructor(
    private readonly minDelayMs = 1000,
    private readonly maxRetries = 3,
    private readonly timeoutMs = 30_000,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  async text(url: string, opts: FetchOptions = {}): Promise<string> {
    const res = await this.request(url, opts)
    return res.text()
  }

  async json<T>(url: string, opts: FetchOptions = {}): Promise<T> {
    const res = await this.request(url, {
      ...opts,
      headers: { Accept: 'application/json', ...(opts.body ? { 'Content-Type': 'application/json' } : {}), ...opts.headers },
    })
    return (await res.json()) as T
  }

  /**
   * JSON plus the cookies the response sets ("name=value; name2=value2"), for
   * public job boards that hand out a CSRF token and its cookie before a
   * search (Dayforce Jobs: GET /api/auth/csrf).
   */
  async jsonWithCookies<T>(url: string, opts: FetchOptions = {}): Promise<{ data: T; cookies: string }> {
    const res = await this.request(url, { ...opts, headers: { Accept: 'application/json', ...opts.headers } })
    const h = res.headers as Headers & { getSetCookie?: () => string[] }
    const raw = h.getSetCookie?.() ?? (res.headers.get('set-cookie') ? [res.headers.get('set-cookie') as string] : [])
    const cookies = raw.map(c => c.split(';')[0].trim()).filter(Boolean).join('; ')
    return { data: (await res.json()) as T, cookies }
  }

  /** A page with its final URL after redirects (for resolving relative links). */
  async page(url: string, opts: FetchOptions = {}): Promise<{ url: string; text: string; contentType: string; etag?: string; lastModified?: string }> {
    const res = await this.request(url, { ...opts, headers: { Accept: 'text/html,application/xhtml+xml', ...opts.headers } })
    const contentType = res.headers.get('content-type') ?? ''
    // Cap what we read: a homepage's <head> and footer links are all we need.
    const text = await readCapped(res, 1_500_000)
    return { url: res.url || url, text, contentType, etag: res.headers.get('etag') ?? undefined, lastModified: res.headers.get('last-modified') ?? undefined }
  }

  /**
   * A page fetched conditionally: with the validators from the last fetch it
   * sends If-None-Match / If-Modified-Since and returns `notModified` on a 304
   * (no body is downloaded).
   */
  async pageIfChanged(url: string, prev: { etag?: string; lastModified?: string } = {}): Promise<
    { notModified: true } | { notModified: false; url: string; text: string; contentType: string; etag?: string; lastModified?: string }
  > {
    const headers: Record<string, string> = {}
    if (prev.etag) headers['If-None-Match'] = prev.etag
    if (prev.lastModified) headers['If-Modified-Since'] = prev.lastModified
    try {
      const p = await this.page(url, { headers })
      return { notModified: false, ...p }
    } catch (err) {
      if (err instanceof HttpError && err.status === 304) return { notModified: true }
      throw err
    }
  }

  /**
   * The first bytes of a resource plus its headers, without downloading the
   * rest (Range request, and the body stream is cancelled after `maxBytes`).
   */
  async head(url: string, maxBytes = 65_536, opts: FetchOptions = {}): Promise<{ url: string; status: number; contentType: string; length: number | null; bytes: Uint8Array }> {
    const res = await this.request(url, { ...opts, headers: { Range: `bytes=0-${maxBytes - 1}`, Accept: 'image/*,*/*;q=0.5', ...opts.headers } })
    const contentType = (res.headers.get('content-type') ?? '').toLowerCase()
    const range = res.headers.get('content-range')
    const total = range?.match(/\/(\d+)$/)?.[1]
    const len = total ? Number(total) : res.status === 200 && res.headers.get('content-length') ? Number(res.headers.get('content-length')) : null
    const bytes = await readBytesCapped(res, maxBytes)
    return { url: res.url || url, status: res.status, contentType, length: len, bytes }
  }

  private async request(url: string, opts: FetchOptions): Promise<Response> {
    if (!opts.skipRobots && !(await this.allowed(url))) throw new RobotsDisallowedError(url)
    const crawlDelay = opts.skipRobots ? 0 : (await this.robots.get(new URL(url).origin))?.crawlDelayMs ?? 0
    let attempt = 0
    const maxRetries = opts.retries ?? this.maxRetries
    for (;;) {
      await this.throttle(url, crawlDelay)
      this.requests++
      const ctrl = new AbortController()
      const timer = setTimeout(() => ctrl.abort(), this.timeoutMs)
      let res: Response
      try {
        res = await this.fetchImpl(url, {
          method: opts.method ?? 'GET',
          body: opts.body,
          headers: { 'User-Agent': USER_AGENT, 'Accept-Language': 'en-GB,en;q=0.8', ...opts.headers },
          signal: ctrl.signal,
          redirect: 'follow',
        })
      } catch (err) {
        clearTimeout(timer)
        if (attempt++ < maxRetries) { await sleep(backoff(attempt)); continue }
        throw err
      }
      clearTimeout(timer)
      if (res.ok) return res
      if ((res.status === 429 || res.status >= 500) && attempt++ < maxRetries) {
        const ra = Number(res.headers.get('retry-after'))
        await sleep(Number.isFinite(ra) && ra > 0 ? Math.min(ra * 1000, 60_000) : backoff(attempt))
        continue
      }
      throw new HttpError(res.status, url)
    }
  }

  private async throttle(url: string, crawlDelayMs = 0) {
    const host = new URL(url).host
    const last = this.lastRequest.get(host) ?? 0
    const wait = last + Math.max(this.minDelayMs, crawlDelayMs) - Date.now()
    if (wait > 0) await sleep(wait)
    this.lastRequest.set(host, Date.now())
  }

  async allowed(url: string): Promise<boolean> {
    const u = new URL(url)
    let p = this.robots.get(u.origin)
    if (!p) {
      p = this.loadRobots(u.origin)
      this.robots.set(u.origin, p)
    }
    const rules = await p
    if (!rules) return true
    return robotsAllows(rules, u.pathname + u.search)
  }

  private async loadRobots(origin: string): Promise<RobotsRules | null> {
    try {
      await this.throttle(origin)
      const res = await this.fetchImpl(`${origin}/robots.txt`, { headers: { 'User-Agent': USER_AGENT }, signal: AbortSignal.timeout(Math.min(this.timeoutMs, 15_000)) })
      if (!res.ok) return null
      const ct = res.headers.get('content-type') ?? ''
      if (!ct.includes('text/plain')) return null // HTML error pages = no robots file
      return parseRobots(await res.text())
    } catch {
      return null
    }
  }
}

/** Parse the rules that apply to us: our own UA group, else the `*` group. */
export function parseRobots(txt: string): RobotsRules {
  type Group = { agents: string[]; disallow: string[]; allow: string[]; crawlDelayMs?: number }
  const groups: Group[] = []
  let cur: Group | null = null
  let lastWasAgent = false
  for (const raw of txt.split(/\r?\n/)) {
    const line = raw.replace(/#.*/, '').trim()
    if (!line) continue
    const idx = line.indexOf(':')
    if (idx < 0) continue
    const key = line.slice(0, idx).trim().toLowerCase()
    const val = line.slice(idx + 1).trim()
    if (key === 'user-agent') {
      if (!cur || !lastWasAgent) { cur = { agents: [], disallow: [], allow: [] }; groups.push(cur) }
      cur.agents.push(val.toLowerCase())
      lastWasAgent = true
      continue
    }
    lastWasAgent = false
    if (!cur) continue
    if (key === 'disallow' && val) cur.disallow.push(val)
    if (key === 'allow' && val) cur.allow.push(val)
    if (key === 'crawl-delay' && Number(val) > 0) cur.crawlDelayMs = Math.min(Number(val), 15) * 1000
  }
  const mine = groups.find(g => g.agents.some(a => a !== '*' && 'sznjobsbot'.includes(a)))
  const star = groups.find(g => g.agents.includes('*'))
  const g = mine ?? star
  // Crawl-delay is honoured (capped at 15 s) so slow-crawl sites set their own pace
  return { disallow: g?.disallow ?? [], allow: g?.allow ?? [], crawlDelayMs: g?.crawlDelayMs }
}

export function robotsAllows(rules: RobotsRules, path: string): boolean {
  const match = (pattern: string) => {
    const re = new RegExp(
      '^' + pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\\\$$/, '$'),
    )
    return re.test(path)
  }
  let best: { len: number; allow: boolean } | null = null
  for (const d of rules.disallow) if (match(d) && (!best || d.length > best.len)) best = { len: d.length, allow: false }
  for (const a of rules.allow) if (match(a) && (!best || a.length >= best.len)) best = { len: a.length, allow: true }
  return best ? best.allow : true
}

function backoff(attempt: number) {
  return Math.min(2 ** attempt * 2000, 30_000) + Math.floor(Math.random() * 500)
}

async function readBytesCapped(res: Response, max: number): Promise<Uint8Array> {
  if (!res.body) return new Uint8Array(await res.arrayBuffer()).slice(0, max)
  const reader = res.body.getReader()
  const chunks: Uint8Array[] = []
  let n = 0
  while (n < max) {
    const { done, value } = await reader.read()
    if (done || !value) break
    chunks.push(value)
    n += value.length
  }
  await reader.cancel().catch(() => {})
  const out = new Uint8Array(Math.min(n, max))
  let off = 0
  for (const c of chunks) {
    const take = Math.min(c.length, out.length - off)
    out.set(c.subarray(0, take), off)
    off += take
    if (off >= out.length) break
  }
  return out
}

async function readCapped(res: Response, max: number): Promise<string> {
  return new TextDecoder('utf-8', { fatal: false }).decode(await readBytesCapped(res, max))
}

export function sleep(ms: number) {
  return new Promise(r => setTimeout(r, ms))
}
