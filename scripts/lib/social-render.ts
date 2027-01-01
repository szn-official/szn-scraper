/**
 * Renders social slides to JPEG with headless Chromium (Playwright), for
 * scripts/social-review.ts. Runs in Node (Hark's sandbox or GitHub Actions),
 * never in the Worker: a render takes seconds of CPU, far past Workers Free's
 * 10 ms. Images are inlined as data URLs first so a slide never waits on the
 * network or renders half-loaded.
 *
 * Fonts: Geist and Inter (SIL Open Font License), latin + latin-ext subsets,
 * in scripts/lib/social-fonts/. Playwright: the repo's existing devDependency
 * (packages/client); in CI run `npx playwright install chromium` first.
 */
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, extname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { SLIDE_FORMATS, SLIDE_MAX_BYTES, slideHtml, slideQualities, type Slide, type SlideFormat } from '../../packages/server/src/social/index.js'

const HERE = dirname(fileURLToPath(import.meta.url))
const REPO = join(HERE, '..', '..')
const PUBLIC = join(REPO, 'packages/web/public')

const MIME: Record<string, string> = { '.webp': 'image/webp', '.avif': 'image/avif', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml' }

let fontCssCache: string | null = null
export function fontCss(): string {
  if (fontCssCache) return fontCssCache
  const face = (family: string, file: string, weight: string, range: string) => {
    const data = readFileSync(join(HERE, 'social-fonts', file)).toString('base64')
    return `@font-face{font-family:'${family}';font-style:normal;font-weight:${weight};font-display:block;src:url(data:font/woff2;base64,${data}) format('woff2');unicode-range:${range}}`
  }
  const LATIN = 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD'
  const EXT = 'U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF'
  fontCssCache = [
    face('Geist', 'geist-latin-ext.woff2', '400 700', EXT), face('Geist', 'geist-latin.woff2', '400 700', LATIN),
    face('Inter', 'inter-latin-ext.woff2', '500 700', EXT), face('Inter', 'inter-latin.woff2', '500 700', LATIN),
  ].join('\n')
  return fontCssCache
}

async function fetchImage(url: string): Promise<string | null> {
  const res = await fetch(url, { signal: AbortSignal.timeout(15_000) })
  const type = res.headers.get('content-type')?.split(';')[0] ?? ''
  return res.ok && type.startsWith('image/') ? `data:${type};base64,${Buffer.from(await res.arrayBuffer()).toString('base64')}` : null
}

/** A slide image as a data URL: site paths read from packages/web/public (else fetched from the live site), https fetched. null when it can't be had. */
export async function inlineImage(src: string | null | undefined, cache = new Map<string, string | null>()): Promise<string | null> {
  if (!src) return null
  if (src.startsWith('data:')) return src
  if (cache.has(src)) return cache.get(src)!
  let out: string | null = null
  try {
    if (src.startsWith('/images/')) {
      const file = join(PUBLIC, src.split('?')[0])
      if (file.startsWith(PUBLIC) && existsSync(file)) out = `data:${MIME[extname(file).toLowerCase()] ?? 'application/octet-stream'};base64,${readFileSync(file).toString('base64')}`
      // A checkout without the site's images (the szn-scraper repo, where `generate` runs on a
      // schedule) fetches the same static file from the live site (Cloudflare, free egress).
      else out = await fetchImage(`${(process.env.SOCIAL_SITE_URL || 'https://sznofficial.com').replace(/\/$/, '')}${src}`)
    } else if (/^https:\/\//.test(src)) {
      out = await fetchImage(src)
    }
  } catch { out = null }
  cache.set(src, out)
  return out
}

async function inlineSlides(slides: Slide[]): Promise<Slide[]> {
  const cache = new Map<string, string | null>()
  return Promise.all(slides.map(async s => {
    const c = { ...s } as Slide & { photo?: string | null; logo?: string | null }
    if ('photo' in c && c.photo) c.photo = await inlineImage(c.photo, cache)
    if ('logo' in c && c.logo) c.logo = await inlineImage(c.logo, cache) // a logo that won't load becomes the monogram
    return c
  }))
}

/** What the page's fitter did (slides-html.ts FIT_SCRIPT): each title's lines and size, a shortened photo, a trimmed blurb. */
export type SlideFit = { titles: { lines: number; size: number }[]; photo: number | null; blurb: string | null; chips?: number | null; overflow: boolean; photoMissing?: boolean }

export type RenderedSlide = { format: SlideFormat; index: number; jpeg: Buffer; hash: string; fit: SlideFit | null }

/** Renders every slide in each format: sRGB, exact pixel size, JPEG quality 82, stepped down (76, 70, 64) for a slide over 350 KB (media.ts, free-tier storage). */
export async function renderSlides(slides: Slide[], formats: SlideFormat[] = ['portrait', 'story']): Promise<RenderedSlide[]> {
  const { chromium } = await import('playwright')
  const ready = await inlineSlides(slides)
  const css = fontCss()
  const browser = await chromium.launch()
  const out: RenderedSlide[] = []
  try {
    for (const format of formats) {
      const { width, height } = SLIDE_FORMATS[format]
      const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 })
      for (const [i, slide] of ready.entries()) {
        await page.setContent(slideHtml(slide, { format, fontCss: css, index: i + 1, total: ready.length }), { waitUntil: 'load' })
        await page.evaluate(() => document.fonts.ready.then(() => undefined))
        // Fit titles to one line where they can, then keep everything inside the frame (FIT_SCRIPT).
        const fit = await page.evaluate(() => {
          const w = window as unknown as { __sznFit?: () => unknown }
          return w.__sznFit ? w.__sznFit() : null
        }) as SlideFit | null
        // The slide wanted a photo but it couldn't be loaded (missing file, site down): it renders in the plain layout, so say so.
        const wanted = 'photo' in slides[i] && !!(slides[i] as { photo?: string | null }).photo
        const missing = wanted && !(slide as { photo?: string | null }).photo
        const fitOut: SlideFit | null = missing ? { ...(fit ?? { titles: [], photo: null, blurb: null, overflow: false }), photoMissing: true } : fit
        let jpeg: Buffer = Buffer.alloc(0)
        for (const quality of slideQualities()) {
          jpeg = await page.screenshot({ type: 'jpeg', quality, clip: { x: 0, y: 0, width, height } })
          if (jpeg.length <= SLIDE_MAX_BYTES) break
        }
        out.push({ format, index: i, jpeg, hash: createHash('sha256').update(jpeg).digest('hex'), fit: fitOut })
      }
      await page.close()
    }
  } finally {
    await browser.close()
  }
  return out
}
