// Branded slide templates: one self-contained HTML page per slide, which
// scripts/lib/social-render.ts screenshots to JPEG with headless Chromium
// (Instagram's API takes JPEG only). Pure strings, no I/O.
//
// The look follows the site: white surfaces, the logo's ink (#0c0d10), Inter
// for headings and Geist for text, 20px card radius, photography where we
// have it, nothing else: no gradients, no emoji, no stock icons. Every slide
// carries the same wordmark in the same place. The last slide is the ink one.

import { SLIDE_FORMATS, type Slide, type SlideFormat } from './types.js'

/**
 * The SZN wordmark path, copied from packages/web/src/components/brand/logo.tsx
 * (viewBox 0 0 2548 715, drawn upside down at 0.1 scale like the master art).
 * test/social.test.ts checks the two stay identical.
 */
export const WORDMARK_PATH =
  "M3470 7130 c-1669 -97 -2766 -582 -3243 -1432 -271 -485 -298 -1125 -67 -1605 256 -532 710 -814 1580 -982 516 -99 990 -147 2020 -201 1300 -69 1732 -113 1971 -203 270 -102 384 -252 383 -502 -5 -547 -505 -773 -1804 -815 -1600 -53 -2412 264 -2457 958 l-6 92 -898 0 -899 0 0 -105 c0 -793 412 -1442 1157 -1823 818 -417 2135 -591 3648 -482 1938 141 3007 754 3224 1850 175 887 -132 1561 -880 1925 -511 249 -1152 350 -2919 460 -961 60 -1311 90 -1589 136 -472 78 -677 251 -675 569 4 501 596 760 1799 786 1205 27 1944 -212 2139 -692 29 -71 56 -196 56 -259 l0 -45 902 0 901 0 -6 168 c-53 1384 -978 2042 -3087 2192 -191 14 -1065 21 -1250 10z M8820 6275 l0 -745 2400 0 c1489 0 2400 -4 2400 -9 0 -6 -1091 -927 -2425 -2047 l-2425 -2038 0 -653 0 -653 3650 0 3650 0 0 740 0 740 -2340 0 c-1287 0 -2340 3 -2340 8 1 4 1062 896 2360 1982 l2359 1975 0 723 1 722 -3645 0 -3645 0 0 -745z M17040 3575 l0 -3445 975 0 975 0 2 2532 3 2532 2245 -2532 2244 -2532 998 0 998 0 0 3445 0 3445 -975 0 -975 0 -2 -2076 -3 -2077 -1840 2076 -1840 2076 -1402 1 -1403 0 0 -3445z";

export const INK = '#0c0d10'
const MUTED = '#686a72'
const LINE = '#e7e7e4'
const SOFT = '#f4f4f2'

export function escapeHtml(s: string | null | undefined): string {
  return (s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)
}

function wordmark(height: number, color: string): string {
  return `<svg viewBox="0 0 2548 715" style="height:${height}px;width:auto;display:block" xmlns="http://www.w3.org/2000/svg" aria-label="SZN"><g transform="translate(0 715) scale(.1 -.1)" fill="${color}"><path d="${WORDMARK_PATH}"/></g></svg>`
}

/** Headline size that fits: shorter titles get bigger type. */
export function fitSize(text: string, max: number, min: number, perChar = 22): number {
  const len = [...(text ?? '')].length
  if (len <= perChar) return max
  return Math.max(min, Math.round(max * Math.sqrt(perChar / len)))
}

/**
 * Runs in the slide page after its fonts load (the renderer calls
 * window.__sznFit()). Titles marked data-fit get the largest listed size that
 * keeps them on one line; when none does they wrap to two lines at the
 * data-wrap sizes (three at the smallest as a last resort), never cut. The
 * perk chips (data-chips) keep to one row: the last (lowest-priority) ones go
 * until the rest fit beside sznofficial.com. Then,
 * if the slide's content runs past its frame, the photo (data-shrink) gets
 * shorter down to its data-min height, and only after that the blurb drops to
 * one line, then goes. Returns what it did, for the renderer's report.
 */
export const FIT_SCRIPT = `window.__sznFit=function(){
var out={titles:[],photo:null,blurb:null,chips:null};
var row=document.querySelector('[data-chips]');
if(row){while(row.children.length>1&&row.scrollWidth>row.clientWidth+1)row.removeChild(row.lastElementChild);out.chips=row.children.length}
document.querySelectorAll('[data-fit]').forEach(function(el){
var one=el.getAttribute('data-fit').split(',').map(Number),wrap=(el.getAttribute('data-wrap')||'').split(',').filter(Boolean).map(Number);
var lh=parseFloat(getComputedStyle(el).lineHeight)/parseFloat(getComputedStyle(el).fontSize)||1.04;
el.style.webkitLineClamp='unset';el.style.display='block';el.style.overflow='visible';
el.style.whiteSpace='nowrap';var done=null;
for(var i=0;i<one.length;i++){el.style.fontSize=one[i]+'px';if(el.scrollWidth<=el.clientWidth+1){done={lines:1,size:one[i]};break}}
el.style.whiteSpace='normal';
if(!done){for(var j=0;j<wrap.length;j++){el.style.fontSize=wrap[j]+'px';if(Math.round(el.scrollHeight/(wrap[j]*lh))<=2){done={lines:2,size:wrap[j]};break}}}
if(!done){var last=wrap.length?wrap[wrap.length-1]:one[one.length-1];el.style.fontSize=last+'px';done={lines:Math.round(el.scrollHeight/(last*lh)),size:last}}
out.titles.push(done)});
var main=document.querySelector('.main'),ph=document.querySelector('[data-shrink]'),bl=document.querySelector('[data-blurb]');
var over=function(){return main&&main.scrollHeight>main.clientHeight+1};
if(ph&&over()){var h=ph.getBoundingClientRect().height,min=Number(ph.getAttribute('data-min'))||400;while(over()&&h>min){h-=10;ph.style.height=h+'px'}out.photo=Math.round(h)}
if(bl&&over()){bl.style.webkitLineClamp='1';out.blurb='one line';if(over()){bl.style.display='none';out.blurb='hidden'}}
out.overflow=over();return out}`

type Box = { top: number; bottom: number; x: number; right: number }

/** Story (TikTok) keeps clear of TikTok's own UI: the caption and buttons at the bottom, the icon column on the right. */
const SAFE: Record<SlideFormat, Box> = {
  portrait: { top: 64, bottom: 64, x: 72, right: 72 },
  story: { top: 170, bottom: 400, x: 80, right: 150 },
}

export type RenderOptions = {
  format: SlideFormat
  /** @font-face rules (data URLs) for 'Geist' and 'Inter'. */
  fontCss: string
  /** 1-based position and total, for the counter. */
  index: number
  total: number
}

function page(o: RenderOptions, body: string, dark = false): string {
  const { width, height } = SLIDE_FORMATS[o.format]
  const safe = SAFE[o.format]
  const bg = dark ? INK : '#ffffff'
  const fg = dark ? '#ffffff' : INK
  return `<!doctype html><html><head><meta charset="utf-8"><style>
${o.fontCss}
*{box-sizing:border-box;margin:0;padding:0}
html,body{width:${width}px;height:${height}px;background:${bg};color:${fg};overflow:hidden}
body{font-family:Geist,system-ui,sans-serif;-webkit-font-smoothing:antialiased;text-rendering:geometricPrecision}
.frame{position:absolute;inset:0;padding:${safe.top}px ${safe.right}px ${safe.bottom}px ${safe.x}px;display:flex;flex-direction:column}
.top{display:flex;align-items:center;justify-content:space-between;height:52px;flex:none}
.count{font-size:28px;font-weight:500;color:${dark ? '#9a9ca3' : MUTED};letter-spacing:.02em;font-variant-numeric:tabular-nums}
.main{flex:1;display:flex;flex-direction:column;min-height:0}
h1,h2{font-family:Inter,Geist,sans-serif;font-weight:650;letter-spacing:-.025em;line-height:1.04}
.eyebrow{font-size:32px;font-weight:500;color:${dark ? '#9a9ca3' : MUTED}}
.muted{color:${dark ? '#9a9ca3' : MUTED}}
.clamp{display:-webkit-box;-webkit-box-orient:vertical;overflow:hidden}
.photo{border-radius:28px;overflow:hidden;background:${SOFT};flex:none}
.photo img{width:100%;height:100%;object-fit:cover;display:block}
.chips{display:flex;flex-wrap:wrap;gap:16px}
.chip{border:2px solid ${LINE};border-radius:999px;padding:14px 28px;font-size:30px;font-weight:500;line-height:1}
.foot{flex:none;display:flex;align-items:center;justify-content:space-between;font-size:28px;color:${dark ? '#9a9ca3' : MUTED}}
.pill{display:inline-flex;align-items:center;border-radius:999px;padding:20px 40px;font-size:34px;font-weight:600;line-height:1}
.logo{width:150px;height:150px;border-radius:20px;border:2px solid ${LINE};background:#fff;display:flex;align-items:center;justify-content:center;overflow:hidden;flex:none}
.logo img{max-width:82%;max-height:82%;object-fit:contain;display:block}
.mono{font-family:Inter,sans-serif;font-weight:650;font-size:64px;color:${MUTED};background:${SOFT};border:none}
.lift{border:6px solid #fff;box-shadow:0 0 0 2px ${LINE}}
</style></head><body><div class="frame">
<div class="top">${wordmark(40, fg)}<span class="count">${o.total > 1 ? `${o.index}/${o.total}` : ''}</span></div>
<div class="main">${body}</div>
</div><script>${FIT_SCRIPT}</script></body></html>`
}

function logoBox(src: string | null | undefined, name: string, size = 150): string {
  const s = `width:${size}px;height:${size}px`
  if (src) return `<div class="logo" style="${s}"><img src="${escapeHtml(src)}" alt=""></div>`
  const initial = escapeHtml([...(name.trim() || 'S')][0].toUpperCase())
  return `<div class="logo mono" style="${s};font-size:${Math.round(size * 0.42)}px">${initial}</div>`
}

function cover(s: Extract<Slide, { type: 'cover' }>, o: RenderOptions): string {
  const story = o.format === 'story'
  const photoH = story ? 760 : 640
  const top = s.photo
    ? `<div class="photo" style="height:${photoH}px;margin-top:40px"><img src="${escapeHtml(s.photo)}" alt=""></div>`
    : s.logo !== undefined
      ? `<div style="margin-top:${story ? 140 : 110}px">${logoBox(s.logo, s.title, story ? 240 : 220)}</div>`
      : ''
  const size = fitSize(s.title, s.photo ? 96 : 112, 60, s.photo ? 18 : 16)
  return page(o, `${top}
<div style="margin-top:${s.photo ? 52 : 64}px">
  <div class="eyebrow">${escapeHtml(s.eyebrow)}</div>
  <h1 class="clamp" style="font-size:${size}px;margin-top:18px;-webkit-line-clamp:${s.photo ? 3 : 5}">${escapeHtml(s.title)}</h1>
  ${s.subtitle ? `<p class="muted clamp" style="font-size:38px;line-height:1.3;margin-top:24px;-webkit-line-clamp:3">${escapeHtml(s.subtitle)}</p>` : ''}
</div>
<div style="flex:1"></div>
<div class="foot"><span>sznofficial.com</span><span>${o.total > 1 ? 'Swipe' : ''}</span></div>`)
}

/** A rounded photo card, optionally with the employer's logo sitting on its bottom-left corner. */
function photoCard(src: string, height: number, logo?: string, minHeight?: number): string {
  const shrink = minHeight ? ` data-shrink data-min="${minHeight}"` : ''
  return `<div style="position:relative;flex:none;margin-top:32px"><div class="photo" style="height:${height}px"${shrink}><img src="${escapeHtml(src)}" alt=""></div>${logo ? `<div style="position:absolute;left:32px;bottom:-48px">${logo}</div>` : ''}</div>`
}

/** Title sizes for the fitter: one line from big to the minimum, else two lines at the wrap sizes. */
function fitAttrs(one: number[], wrap: number[]): string {
  return `data-fit="${one.join(',')}" data-wrap="${wrap.join(',')}"`
}

function blurbHtml(s: Extract<Slide, { type: 'role' }>, o: RenderOptions, size: number, marginTop: number): string {
  const text = s.blurb?.trim()
  if (!text) return ''
  const lines = o.format === 'story' ? 3 : 2
  return `<p class="clamp" data-blurb style="flex:none;font-size:${size}px;line-height:1.36;color:#3d3f46;margin-top:${marginTop}px;-webkit-line-clamp:${lines}">${escapeHtml(text)}</p>`
}

/** The slide's perk chips (RoleSlide.perks), or pay + housing for drafts made before perks were stored. */
export function roleChips(s: Extract<Slide, { type: 'role' }>): string[] {
  const chips = s.perks ?? [s.pay, s.housing ? 'Housing included' : null]
  return chips.map(c => (c ?? '').trim()).filter(Boolean).slice(0, 4)
}

/**
 * Bottom row of a role slide (George, 31 Dec 2026: perks where the "Apply on
 * SZN" button was): perk chips on the left, one row, the fitter dropping the
 * last ones that would wrap or touch sznofficial.com on the right.
 */
function roleFoot(chips: string[], size: number): string {
  const chip = (c: string, i: number) => `<span class="chip" style="font-size:${size}px;padding:12px 20px;white-space:nowrap;flex:none${i === 0 ? ';max-width:100%;overflow:hidden;text-overflow:ellipsis' : ''}">${escapeHtml(c)}</span>`
  return `<div class="foot" style="gap:24px"><div class="chips" data-chips style="flex:1;min-width:0;flex-wrap:nowrap;overflow:hidden;gap:10px">${chips.map(chip).join('')}</div><span style="flex:none">sznofficial.com</span></div>`
}

function role(s: Extract<Slide, { type: 'role' }>, o: RenderOptions): string {
  const place = [s.place, s.country].filter(Boolean).join(', ')
  const chips = roleChips(s)
  const hasBlurb = !!s.blurb?.trim()
  const story = o.format === 'story'
  if (s.photo) {
    // Photo of the place on top (~55% of the slide), the role below, perks at the bottom.
    // No button any more, so the photo takes the room back (taller still when there is no blurb).
    const logo = logoBox(s.logo, s.employer, 128).replace('class="logo', 'class="logo lift')
    // Before the fitter runs (and if it can't), a size guessed from the length.
    const size = fitSize(s.title, 76, 50, 20)
    const photoH = story ? (hasBlurb ? 800 : 880) : (hasBlurb ? 680 : 740)
    return page(o, `${photoCard(s.photo, photoH, logo, story ? 600 : 480)}
<div style="margin-top:76px;min-height:0;flex:none">
  ${s.category ? `<div class="eyebrow" style="font-size:28px">${escapeHtml(s.category)}</div>` : ''}
  <h1 class="clamp" ${fitAttrs([76, 72, 68, 64, 60, 56, 52, 48], [64, 60, 56, 52])} style="font-size:${size}px;margin-top:10px;-webkit-line-clamp:2">${escapeHtml(s.title)}</h1>
  <p class="clamp" style="flex:none;font-size:34px;line-height:1.25;margin-top:14px;-webkit-line-clamp:1"><span style="font-weight:600">${escapeHtml(s.employer)}</span>${place ? `<span class="muted"> · ${escapeHtml(place)}</span>` : ''}</p>
</div>
${blurbHtml(s, o, 30, 20)}
<div style="flex:1;min-height:32px"></div>
${roleFoot(chips, 26)}`)
  }
  const size = fitSize(s.title, 100, 56, 16)
  return page(o, `
<div style="flex:.8"></div>
${logoBox(s.logo, s.employer, 180)}
<div style="margin-top:52px">
  ${s.category ? `<div class="eyebrow">${escapeHtml(s.category)}</div>` : ''}
  <h1 class="clamp" ${fitAttrs([100, 92, 84, 76, 68, 62], [80, 72, 64, 58])} style="font-size:${size}px;margin-top:16px;-webkit-line-clamp:4">${escapeHtml(s.title)}</h1>
  <p class="clamp" style="font-size:42px;font-weight:500;line-height:1.25;margin-top:28px;-webkit-line-clamp:2">${escapeHtml(s.employer)}</p>
  ${place ? `<p class="muted clamp" style="font-size:36px;line-height:1.3;margin-top:10px;-webkit-line-clamp:2">${escapeHtml(place)}</p>` : ''}
</div>
${blurbHtml(s, o, 34, 32)}
<div style="flex:1.2;min-height:32px"></div>
${roleFoot(chips, 28)}`)
}

function facts(s: Extract<Slide, { type: 'facts' }>, o: RenderOptions): string {
  if (s.photo) {
    // Photo on top, the first four facts in a 2x2 grid below.
    const story = o.format === 'story'
    const cells = s.items.slice(0, 4).map(i => `
<div style="border-top:2px solid ${LINE};padding:22px 0 0;display:flex;flex-direction:column;gap:6px;min-width:0">
  <span class="muted" style="font-size:27px">${escapeHtml(i.label)}</span>
  <span class="clamp" style="font-family:Inter,sans-serif;font-weight:600;font-size:${i.value.length > 16 ? 34 : 52}px;letter-spacing:-.02em;line-height:1.15;-webkit-line-clamp:2">${escapeHtml(i.value)}</span>
</div>`).join('')
    return page(o, `${photoCard(s.photo, story ? 680 : 520)}
<h2 class="clamp" style="font-size:${fitSize(s.title, 64, 46, 26)}px;margin-top:40px;-webkit-line-clamp:2">${escapeHtml(s.title)}</h2>
<div style="margin-top:32px;display:grid;grid-template-columns:1fr 1fr;column-gap:40px;row-gap:26px">${cells}</div>
<div style="flex:1"></div>
<div class="foot"><span>Live on sznofficial.com</span><span></span></div>`)
  }
  const rows = s.items.slice(0, 5).map(i => `
<div style="border-top:2px solid ${LINE};padding:30px 0;display:flex;flex-direction:column;gap:8px">
  <span class="muted" style="font-size:30px">${escapeHtml(i.label)}</span>
  <span class="clamp" style="font-family:Inter,sans-serif;font-weight:600;font-size:${i.value.length > 24 ? 42 : 60}px;letter-spacing:-.02em;line-height:1.15;-webkit-line-clamp:2">${escapeHtml(i.value)}</span>
</div>`).join('')
  return page(o, `
<div style="flex:.7"></div>
<h2 class="clamp" style="font-size:${fitSize(s.title, 80, 52, 22)}px;-webkit-line-clamp:3">${escapeHtml(s.title)}</h2>
<div style="margin-top:48px">${rows}</div>
<div style="flex:1.1"></div>
<div class="foot"><span>Live on sznofficial.com</span><span></span></div>`)
}

function tip(s: Extract<Slide, { type: 'tip' }>, o: RenderOptions): string {
  const story = o.format === 'story'
  return page(o, `
<div style="flex:.8"></div>
<div style="font-family:Inter,sans-serif;font-weight:600;font-size:44px;color:${MUTED}">${String(s.n).padStart(2, '0')}</div>
<h2 class="clamp" style="font-size:${fitSize(s.q, 78, 52, 30)}px;margin-top:24px;-webkit-line-clamp:4">${escapeHtml(s.q)}</h2>
<p class="clamp" style="font-size:40px;line-height:1.45;margin-top:40px;color:#2b2d33;-webkit-line-clamp:${story ? 12 : 9}">${escapeHtml(s.a)}</p>
<div style="flex:1.2"></div>
<div class="foot"><span>SZN guides</span><span>sznofficial.com/guides</span></div>`)
}

function countdown(s: Extract<Slide, { type: 'countdown' }>, o: RenderOptions): string {
  const story = o.format === 'story'
  const photo = s.photo ? `<div class="photo" style="height:${story ? 700 : 560}px;margin-top:40px"><img src="${escapeHtml(s.photo)}" alt=""></div>` : ''
  return page(o, `${photo}
<div style="margin-top:44px;font-family:Inter,sans-serif;font-weight:700;font-size:${s.photo ? 220 : 320}px;letter-spacing:-.05em;line-height:.9">${s.days}</div>
<h1 class="clamp" style="font-size:${fitSize(s.title, 72, 50, 26)}px;margin-top:24px;-webkit-line-clamp:3">${escapeHtml(s.title)}</h1>
${s.subtitle ? `<p class="muted" style="font-size:36px;margin-top:18px">${escapeHtml(s.subtitle)}</p>` : ''}
<div style="flex:1"></div>
<div class="foot"><span>sznofficial.com</span><span>Swipe</span></div>`)
}

function cta(s: Extract<Slide, { type: 'cta' }>, o: RenderOptions): string {
  const story = o.format === 'story'
  if (s.photo) {
    return page(o, `${photoCard(s.photo, story ? 640 : 500)}
<h1 class="clamp" style="font-size:${fitSize(s.title, 84, 56, 20)}px;margin-top:52px;-webkit-line-clamp:3">${escapeHtml(s.title)}</h1>
${s.subtitle ? `<p style="font-size:36px;line-height:1.3;margin-top:20px;color:#b9bbc1">${escapeHtml(s.subtitle)}</p>` : ''}
<div style="margin-top:40px"><span class="pill" style="background:#fff;color:${INK};font-size:36px;padding:22px 40px">${escapeHtml(s.urlLabel)}</span></div>
<div style="flex:1"></div>
<div class="foot"><span>Your season starts here.</span><span></span></div>`, true)
  }
  return page(o, `
<div style="flex:1"></div>
<h1 class="clamp" style="font-size:${fitSize(s.title, 104, 64, 18)}px;-webkit-line-clamp:4">${escapeHtml(s.title)}</h1>
${s.subtitle ? `<p style="font-size:40px;line-height:1.3;margin-top:28px;color:#b9bbc1">${escapeHtml(s.subtitle)}</p>` : ''}
<div style="margin-top:56px"><span class="pill" style="background:#fff;color:${INK};font-size:38px;padding:24px 44px">${escapeHtml(s.urlLabel)}</span></div>
<div style="flex:${story ? 1.2 : 1}"></div>
<div class="foot"><span>Your season starts here.</span><span></span></div>`, true)
}

/** The HTML page for one slide. */
export function slideHtml(slide: Slide, o: RenderOptions): string {
  switch (slide.type) {
    case 'cover': return cover(slide, o)
    case 'role': return role(slide, o)
    case 'facts': return facts(slide, o)
    case 'tip': return tip(slide, o)
    case 'countdown': return countdown(slide, o)
    case 'cta': return cta(slide, o)
  }
}

/** Every https/data/file image a slide loads (the renderer waits for them). */
export function slideImages(slide: Slide): string[] {
  const out: string[] = []
  if ('photo' in slide && slide.photo) out.push(slide.photo)
  if ('logo' in slide && slide.logo) out.push(slide.logo)
  return out
}
