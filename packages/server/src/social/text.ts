// Role slide text (31 Dec 2026, George): a title that reads on one line and a
// one- or two-line blurb about the job. Pure and deterministic: no LLM, nothing
// paid. Both come from the job's own data and land in the slide data, so the
// reviewer (Hark) can rewrite them with `social-review.ts blurb` / `slides`.

import { resortKey } from '../lib/facets.js'

// ------------------------------------------------------------------ helpers

/** Accent- and punctuation-folded words, for comparing places and names. */
export function textKey(s: string | null | undefined): string {
  return resortKey((s ?? '').replace(/\bmt\.?(?=\s)/gi, 'mount').replace(/\bst\.?(?=\s)/gi, 'saint'))
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

const has = (hay: string, needle: string) => !!needle && ` ${hay} `.includes(` ${needle} `)

/** Words that only say "it's a resort" ("Aspen Ski Resort", "Stowe Mountain Resort"). */
const GENERIC_PLACE_WORDS = new Set(['ski', 'resort', 'resorts', 'mountain', 'area', 'the', 'region', 'valley'])
/** Words too common to tie a venue to its employer. */
const WEAK_WORDS = new Set([
  'the', 'and', 'des', 'les', 'del', 'la', 'le', 'de', 'du', 'resort', 'resorts', 'hotel', 'hotels', 'club', 'mountain', 'ski', 'group', 'company',
  'travel', 'spa', 'lodge', 'inn', 'village', 'house', 'parks', 'park', 'restaurant', 'bar', 'beach', 'holiday', 'holidays', 'collection', 'limited', 'ltd',
])

// US states and Canadian provinces that may follow a place ("Jackson Hole, WY").
const REGION_ABBR = new Set('al ak az ar ca co ct de fl ga hi id il in ia ks ky la me md ma mi mn ms mo mt ne nv nh nj nm ny nc nd oh ok or pa ri sc sd tn tx ut vt va wa wv wi wy bc ab on qc nsw vic qld tas'.split(' '))

export type TitleContext = { place?: string | null; country?: string | null; employer?: string | null }

/** True when a title segment only names the place (or country) the meta line already shows. */
function isPlaceSegment(seg: string, ctx: TitleContext): boolean {
  const k = textKey(seg)
  if (!k) return false
  const place = textKey(ctx.place)
  const country = textKey(ctx.country)
  if (k === place || k === country) return true
  if (!place || !has(k, place)) return false
  // The place plus only country / region / generic words: "Niseko, Japan", "Jackson Hole, WY", "Aspen Ski Resort".
  const rest = ` ${k} `.replace(` ${place} `, ' ').trim().split(' ').filter(Boolean)
  return rest.every(w => GENERIC_PLACE_WORDS.has(w) || REGION_ABBR.has(w) || (country && has(country, w)))
}

/** True when a segment is (part of) the employer's name: "HTM" for "HTM Niseko", "Six Senses Crans Montana". */
function isEmployerSegment(seg: string, ctx: TitleContext): boolean {
  const k = textKey(seg)
  const e = textKey(ctx.employer)
  if (!k || !e) return false
  if (k === e || e.startsWith(`${k} `) || (k.length >= 6 && has(e, k))) return true
  // Initials: "NAD" for "Niseko Alpine Developments".
  const initials = e.split(' ').filter(w => !WEAK_WORDS.has(w) || w.length > 3).map(w => w[0]).join('')
  return /^[A-Z]{2,5}$/.test(seg.trim()) && k === initials
}

/** True when an " at …" tail names a venue the meta line covers: it contains the place, or shares a real word with the employer. */
function isCoveredVenue(venue: string, ctx: TitleContext): boolean {
  const k = textKey(venue)
  if (!k) return false
  const place = textKey(ctx.place)
  if (place && has(k, place)) return true
  if (isEmployerSegment(venue, ctx)) return true
  const e = textKey(ctx.employer)
  if (!e) return false
  if (has(k, e)) return true
  const strong = (s: string) => s.split(' ').filter(w => w.length >= 4 && !WEAK_WORDS.has(w))
  const ew = new Set(strong(e))
  return strong(k).some(w => ew.has(w))
}

/** Reference codes nobody reads: "(EDJ – 5278)", "(Ref 1234)". */
const REF_CODE = /^(?:ref(?:erence)?\.?\s*:?\s*)?[A-Z]{0,5}\s*[-–#]?\s*\d{3,}$/i

/** Splits on " – " and " | " outside brackets. */
function segments(t: string): string[] {
  const out: string[] = []
  let depth = 0
  let cur = ''
  for (let i = 0; i < t.length; i++) {
    const c = t[i]
    if ('(«['.includes(c)) depth++
    if (')»]'.includes(c)) depth = Math.max(0, depth - 1)
    if (depth === 0 && (t.startsWith(' – ', i) || t.startsWith(' | ', i))) {
      out.push(cur)
      cur = ''
      i += 2
      continue
    }
    cur += c
  }
  out.push(cur)
  return out.map(s => s.trim()).filter(Boolean)
}

/**
 * Cleans a job title for a slide: the employer and place sit on the line
 * below it, so saying them again in the title only pushes it onto two lines.
 *
 * - dashes normalised: " - ", " — " and " – " all become " – ";
 * - a segment or "(…)" that only names the slide's place or country goes
 *   ("Kitchen Hand (Niseko)", "… – Jackson Hole", "Housekeeper - Niseko");
 *   a different place stays ("Guest Experience Ambassador (Rusutsu)" on a Niseko slide);
 * - an employer-name prefix or segment goes ("HTM - QA Engineer" at HTM Niseko);
 * - an " at …" / " @ …" / ": …" venue tail goes when it contains the place or
 *   shares a real word with the employer ("Int. Cook at Jackson Hole Golf & Tennis Club");
 * - reference codes in brackets go ("(EDJ – 5278)").
 *
 * Never empties a title: when nothing would be left it returns the original, tidied.
 */
export function cleanTitle(title: string, ctx: TitleContext = {}): string {
  const tidy = (title ?? '')
    .replace(/\u00a0/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/\s+[-–—]+\s+/g, ' – ')
    .replace(/\s*\|\s*/g, ' | ')
    .trim()
  let t = tidy
  // Brackets that only repeat the place / employer, or hold a reference code.
  t = t.replace(/\s*[(\[]([^()\[\]]{1,60})[)\]]/g, (m, inner: string) => {
    const s = inner.replace(/\s+[-–—]+\s+/g, ' – ').trim()
    return isPlaceSegment(s, ctx) || isEmployerSegment(s, ctx) || REF_CODE.test(s.replace(/ – /g, '-')) ? '' : m
  })
  // Segments: drop the ones that only repeat the place or the employer (never the whole title).
  let segs = segments(t)
  if (segs.length > 1) {
    const kept = segs.filter(s => !isPlaceSegment(s, ctx) && !isEmployerSegment(s, ctx))
    if (kept.length) segs = kept
  }
  t = segs.join(' – ')
  // Venue tails: "… at Jackson Hole Golf & Tennis Club", "… @ The Hythe Vail", "Attendant: NRMA Murramarang Resort".
  const tail = /^(.{3,}?)(?:\s+(?:at|@)\s+|:\s+)(.{3,})$/.exec(t)
  if (tail && isCoveredVenue(tail[2], ctx) && textKey(tail[1]).length >= 3) t = tail[1]
  t = t.replace(/\s+[–|:,]\s*$/, '').replace(/^[–|:,]\s*/, '').replace(/\s+/g, ' ').trim()
  return t.length >= 3 ? t : tidy
}

// ------------------------------------------------------------------ blurb

/** Blurbs aim for 90-120 characters: one or two lines under the employer line (BLURB_LIMIT in types.ts is the hard cap). */
export const BLURB_MAX = 125
const CORE_MIN = 40

export type BlurbInput = {
  title: string
  employer: string
  /** job_post.description_clean.html (clean structured HTML) when there is one. */
  html?: string | null
  /** job_post.description (raw text), used when there is no clean HTML. */
  description?: string | null
  /** job_post.perks (perks.ts flags). */
  perks?: Record<string, unknown> | null
  /** Unused since perks moved to the chips (kept so callers needn't change). */
  housing?: boolean
  season?: string | null
  language?: string | null
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', ndash: '–', mdash: '—', hellip: '…', bull: '•', eacute: 'é', egrave: 'è', agrave: 'à' }
export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === '#') {
      const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)
      return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : ' '
    }
    return ENTITIES[e.toLowerCase()] ?? m
  })
}

type Block = { kind: 'h' | 'p' | 'li'; text: string }

const BULLET = /^\s*(?:[•●▪◦·*]|[-–]\s|\d{1,2}[.)]\s)\s*/
const HEADING_WORDS = /^(?:about|the role|your role|role|job|position|overview|summary|description|responsibilit|duties|key|main|tasks?|what|who|why|how|benefits?|perks?|requirements?|qualifications?|skills|experience|package|salary|compensation|our|we offer|profile|missions?|your|ideal|essential|desirable|in return|location|schedule|hours)/i

function inline(s: string): string {
  return decodeEntities(s.replace(/<[^>]+>/g, ' '))
    .replace(/\*\*|__/g, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/[\u00a0\u202f\u200b]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/** Headings, paragraphs and list items, from clean HTML or raw text. */
export function descriptionBlocks(html: string | null | undefined, text: string | null | undefined): Block[] {
  const out: Block[] = []
  if (html && /<(p|li|h\d|ul|dl)\b/i.test(html)) {
    const marked = html
      .replace(/<h\d[^>]*>([\s\S]*?)<\/h\d>/gi, (_m, x: string) => `\n\u0001H${x}\n`)
      .replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, (_m, x: string) => `\n\u0001L${x}\n`)
      .replace(/<dt[^>]*>([\s\S]*?)<\/dt>\s*<dd[^>]*>([\s\S]*?)<\/dd>/gi, (_m, a: string, b: string) => `\n\u0001K${a}: ${b}\n`)
      .replace(/<\/?(p|div|br|ul|ol|dl|section|tr|table)[^>]*>/gi, '\n')
    for (const line of marked.split('\n')) {
      const kind = line.startsWith('\u0001H') ? 'h' : line.startsWith('\u0001L') ? 'li' : line.startsWith('\u0001K') ? 'li' : 'p'
      const t = inline(line.replace(/^\u0001[HLK]/, ''))
      if (t) out.push({ kind, text: line.startsWith('\u0001K') ? `\u0002${t}` : t })
    }
    return out
  }
  for (const raw of (text ?? '').replace(/\r/g, '').split('\n')) {
    const isBullet = BULLET.test(raw)
    const t = inline(raw.replace(BULLET, ''))
    if (!t) continue
    const short = t.length <= 70 && !/[.!?]$/.test(t)
    if (!isBullet && short && (/:$/.test(t) || HEADING_WORDS.test(t))) out.push({ kind: 'h', text: t.replace(/:$/, '') })
    else out.push({ kind: isBullet ? 'li' : 'p', text: t })
  }
  return out
}

const ROLE_HEAD = /about the (?:role|job|position|opportunity)|\bthe (?:role|job|position|opportunity)\b|your (?:role|day|mission|tasks?|responsibilit\w*)|role (?:summary|overview|description|purpose)|job (?:summary|description|overview|purpose|responsibilit\w*|duties)|position (?:summary|overview|description|purpose)|^(?:overview|summary|description|responsibilit\w*|duties|key (?:tasks|responsibilit\w*|duties)|main (?:tasks|responsibilit\w*|duties)|tasks|missions?)\b|what (?:you(?:'|’)ll|you will|will you) (?:do|be doing)|the work|day[- ]to[- ]day|make an impact|what(?:'|’)s involved|key accountabilit|in this role/i
const SKIP_HEAD = /^about(?! the (?:role|job|position|opportunity))|\blove\b|why (?:join|work|you)|who we are|company|benefits?|perks?|what we offer|we offer|in return|requirements?|qualifications?|skills|experience|how to apply|apply|specifications?|profile|who you are|what you(?:'|’)ll need|what you need|you have|package|eligib|compensation|salary|pay|wage|equal|diversity|disclaimer|location|schedule|hours|contract|details|ideal candidate|essential|desirable|criteria|our (?!role)/i

/** Sentences of a paragraph (keeps "Int.", "e.g.", "approx." together). */
export function sentences(p: string): string[] {
  const safe = p.replace(/\b(e\.g|i\.e|etc|approx|incl|int|asst|dept|mr|mrs|ms|dr|st|mt|no|vs|min|max|hrs?)\./gi, '$1\u0003')
  return safe.split(/(?<=[.!?])\s+(?=["“(]?[A-Z0-9])/).map(s => s.replace(/\u0003/g, '.').trim()).filter(Boolean)
}

/** Common duty verbs: gerund -> imperative ("Assisting with…" -> "Assist with…"). */
const VERBS = [
  'assist', 'provide', 'ensure', 'maintain', 'manage', 'operate', 'prepare', 'serve', 'deliver', 'support', 'create', 'lead', 'help', 'work', 'clean',
  'cook', 'greet', 'check', 'handle', 'oversee', 'coordinate', 'supervise', 'perform', 'monitor', 'run', 'drive', 'teach', 'sell', 'build', 'install',
  'repair', 'inspect', 'organise', 'organize', 'welcome', 'keep', 'make', 'take', 'set', 'care', 'look', 'promote', 'execute', 'plan', 'train', 'guide',
  'process', 'answer', 'respond', 'fit', 'tune', 'wax', 'groom', 'patrol', 'host', 'mix', 'pour', 'bake', 'wash', 'stock', 'load', 'unload', 'pack',
  'pick', 'carry', 'move', 'protect', 'coach', 'instruct', 'deal', 'contribute', 'collaborate', 'oversee', 'direct', 'develop', 'design', 'use',
  'bring', 'join', 'keep', 'share', 'show', 'meet', 'give', 'act', 'report', 'resolve', 'troubleshoot', 'service', 'update', 'record', 'track',
  'conduct', 'facilitate', 'implement', 'represent', 'engage', 'ride', 'ski', 'snowboard', 'lift', 'scan', 'rent', 'clear', 'set up', 'tidy',
  'play', 'enjoy', 'spend', 'become', 'explore', 'cater', 'prep', 'plate', 'sweep', 'launder', 'fold', 'harvest', 'prune', 'plant', 'irrigate', 'sort',
  'grade', 'sail', 'navigate', 'dive', 'entertain', 'animate', 'schedule', 'book', 'upsell', 'advise', 'bartend', 'wait', 'transport', 'shuttle',
  'get', 'turn', 'do', 'go', 'oversee', 'liaise', 'communicate', 'interact', 'inspire', 'motivate', 'focus', 'drive', 'lead', 'install', 'feed',
  'watch', 'dust', 'polish', 'replace', 'vacuum', 'restock', 'strip', 'remake', 'wipe', 'sanitise', 'sanitize', 'mop', 'empty', 'refill', 'store',
  'water', 'tend', 'brew', 'stage', 'rig', 'operate', 'manage', 'audit', 'reconcile', 'analyse', 'analyze', 'write', 'edit', 'film', 'photograph',
]
const GERUND = new Map<string, string>()
for (const v of VERBS) {
  if (v.includes(' ')) continue
  const stem = /e$/.test(v) && !/(ee|ye|oe)$/.test(v) ? v.slice(0, -1) : /^(run|set|plan|ship|shop|stop|swim|put|get|cut)$/.test(v) ? v + v.slice(-1) : v
  GERUND.set(`${stem}ing`, v)
}
const VERB_SET = new Set(VERBS)

function startsWithVerb(s: string): boolean {
  const w = s.split(/\s+/)[0]?.toLowerCase().replace(/[^a-z]/g, '') ?? ''
  return VERB_SET.has(w) || GERUND.has(w)
}

/** "Assisting" / "Cleans" / "Washes" -> "assist" / "clean" / "wash" for known duty verbs; other words unchanged. */
function baseVerb(w: string, first: boolean): string {
  const lw = w.toLowerCase()
  let base: string | undefined = GERUND.get(lw)
  if (!base && first && /s$/.test(lw)) {
    if (/ies$/.test(lw) && VERB_SET.has(lw.slice(0, -3) + 'y')) base = lw.slice(0, -3) + 'y'
    else if (/(?:sh|ch|ss|x|z)es$/.test(lw) && VERB_SET.has(lw.slice(0, -2))) base = lw.slice(0, -2)
    else if (VERB_SET.has(lw.slice(0, -1))) base = lw.slice(0, -1)
  }
  if (!base) return w
  return /^[A-Z]/.test(w) ? cap(base) : base
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/** Turns a description sentence into a blurb clause: drops the "You will be responsible for" wind-up, imperative first verb. */
export function rewriteClause(s: string, title = ''): string {
  let t = s.trim().replace(/[.!;:]+$/, '').replace(/\s+/g, ' ')
  const titleK = textKey(title)
  const before = () => t
  for (let i = 0; i < 4; i++) {
    const was = before()
    t = t
      .replace(/^as (?:an?|the|our|your)\s+[^,]{2,60},\s*/i, '')
      .replace(/^(?:in|within) (?:this|the) (?:role|position|job)[^,]{0,30},\s*/i, '')
      .replace(/^(?:the|this|our) (?:successful candidate|ideal candidate|role|position|job|post)\s+(?:will|is|involves)\s+/i, '')
      .replace(/^you(?:'|’)?ll\s+|^you will\s+|^you would\s+/i, '')
      .replace(/^(?:be\s+)?(?:primarily\s+|mainly\s+|also\s+)?(?:responsible for|in charge of|tasked with)\s+/i, '')
      .replace(/^(?:your|the) (?:main |key |primary |core )?(?:role|job|mission|responsibilit(?:y|ies)|tasks?|duties|work)\s+(?:will be|is|are|include|includes|involves?|consists? of)\s*(?:to\s+)?:?\s*/i, '')
      .replace(/^(?:responsibilities|duties|tasks) include\s+/i, '')
      .replace(/^(?:involves|including)\s+/i, '')
      .replace(/^to\s+(?=[a-z])/i, '')
      .replace(/^you are (?=(?:the|a|an|part of|our|at the heart)\b)/i, 'be ')
      .replace(/^you\s+(?=([a-z]+)\b)/i, (m, _x, off, str: string) => (VERB_SET.has(str.slice(m.length).split(/\s/)[0].toLowerCase()) ? '' : m))
    // "The Nordic Center attendant will be responsible for…": a subject that names the role.
    const subj = /^(?:the |our |each |every )?([A-Za-z][\w&/' -]{2,60}?)\s+(?:will be|will|is|are)\s+(?:responsible for|in charge of|tasked with)\s+/i.exec(t)
    if (subj) t = t.slice(subj[0].length)
    // "We are looking for a Commis Chef to join…" -> "Join…"
    const hiring = /^(?:we are|we're|we)\s+(?:currently\s+)?(?:looking for|seeking|recruiting|hiring)\s+.+?\s+to\s+(?=[a-z])/i.exec(t)
    if (hiring) t = t.slice(hiring[0].length)
    if (t === was) break
  }
  // "Working within the team allows you…": a gerund that is the subject, not a duty.
  if (/^[a-z]+ing\b[^,]{0,60}?\b(?:allows|is|are|means|gives|makes|requires|will|offers|lets)\b/i.test(t) && !/^[^,]{3,90},\s*you/i.test(t)) return ''
  // "Reporting to the Head Chef, you'll run…", "From A to B, you'll help…": keep what follows "you'll".
  t = t.replace(/^[^,;]{3,90},\s*you(?:'|’)?ll\s+(?:also\s+)?/i, '').replace(/^[^,;]{3,90},\s*you will\s+(?:also\s+)?/i, '')
  // A semicolon ends the thought.
  const semi = t.indexOf('; ')
  if (semi >= 0) {
    if (semi < CORE_MIN) return ''
    t = t.slice(0, semi)
  }
  t = t.replace(/^be ([a-z]+ing)\b/i, (m, g: string) => (GERUND.has(g.toLowerCase()) ? GERUND.get(g.toLowerCase())! : m))
  const ws = t.split(' ')
  // "Cooks are part of…" is a noun, not a duty.
  if (/^[A-Za-z]+s\s+(?:are|is|will|have|has|can|play|work)\b/.test(t) && !/^(?:is|was|has)\b/i.test(t)) return ''
  const firstChanged = !!ws[0] && baseVerb(ws[0], true) !== ws[0]
  t = ws.map((w, i, all) => (i === 0 ? baseVerb(w, true) : firstChanged && /^(?:and|or)$/i.test(all[i - 1]) ? baseVerb(w, true) : w)).join(' ')
  // Lists and asides that would run on.
  t = t.replace(/\s*\((?:e\.g|i\.e|including|such as|incl)[^)]*\)/gi, '')
    .replace(/,?\s+including,? but not limited to\b.*$/i, '')
    .replace(/:\s.*$/, m => (m.length > 3 ? '' : m))
    .replace(/\s+etc\.?$/i, '')
    .replace(/(?:\s+(?:and|or|with|to|the|a|an|of|for|in|on|at|by|from|as|while|including|such as))+$/i, '')
    .replace(/\bour\b/gi, 'the')
    .replace(/\byour (team|guests)\b/gi, 'the $1')
    .replace(/\s+/g, ' ')
    .trim()
  t = t.replace(/\s+,/g, ',').replace(/,?\s+and you(?:'|’)ll\s+/gi, ' and ').replace(/,?\s+(?:where|while) you(?:'|’)ll\s+/gi, ', ')
  if (titleK && textKey(t) === titleK) return ''
  return t ? cap(t) : ''
}

/** A blurb clause should say what you do: it starts with a verb ("Run…", "Assist…", "Be…", "Watching…"). */
export function verbLed(s: string): boolean {
  const w = s.split(/\s+/)[0]?.toLowerCase().replace(/[^a-z]/g, '') ?? ''
  return w === 'be' || VERB_SET.has(w) || GERUND.has(w)
}

const JUNK_START = /^(?:we\b|we(?:'|’)re|our\b|us\b|at\s|here at|founded|established|since\b|with (?:over|more than|roots|\d|a team)|join\b|come\b|are you|do you|if you|want\b|looking\b|whether\b|located|situated|nestled|set in|thank you|location|contract|please|apply|click|to apply|this is (?:an?|the) (?:great|fantastic|exciting|unique|amazing|perfect)|imagine|ready to|love\b|calling all|hiring|now hiring|position|job title|start date|salary|pay|hours|dates?\b|season\b)/i
const JUNK_ANY = /\?|experience of a lifetime|develop new and varied skills|dynamic work environment|https?:|www\.|@|[€£$¥]\s?\d|\d\s?(?:€|eur|chf|nzd|aud|usd)\b|\bapply\b|\bapplication|\bcandidate|\bapplicant|\bmust\b|\brequired\b|\brequirements?\b|\bqualification|\bexperience (?:is |in |with )?(?:required|preferred|necessary|essential|desirable)|equal opportunit|\beligib|\bvisa\b|\bcv\b|\bresume\b|\bsalary\b|\bwage\b|\bper hour\b|\/hr\b|\bminimum age\b|\b(?:\d+|eighteen) years\b|\bdiscriminat|\bdisabilit|lorem ipsum|\bcookies?\b|\bprivacy\b/i

/** Plain English check: posts are in English, and the blurb must read as a sentence. */
function readsAsEnglish(s: string): boolean {
  const letters = s.replace(/[^\p{L}]/gu, '')
  if (!letters) return false
  const ascii = letters.replace(/[^A-Za-z]/g, '').length / letters.length
  if (ascii < 0.9) return false
  const upper = letters.replace(/[^A-Z]/g, '').length / letters.length
  if (upper > 0.4) return false
  return /\b(?:the|and|to|of|with|for|in|on|at|from|a|an|all|across)\b/i.test(s)
}

function isEmployerIntro(s: string, employer: string): boolean {
  const e = textKey(employer)
  const k = textKey(s)
  if (!e) return false
  // Sentences about the employer: start with its name, or say it at all ("… at Vail Resorts").
  if (k.startsWith(e) || has(k, e)) return true
  const firstWord = e.split(' ').find(w => w.length >= 4 && !WEAK_WORDS.has(w))
  return !!firstWord && k.startsWith(`${firstWord} `)
}

/** Cuts text to at most max characters at a clause boundary (never mid-word, no ellipsis); '' when no clean cut. */
export function trimClause(s: string, max: number, min = CORE_MIN): string {
  const t = s.replace(/[.,;:\s]+$/, '')
  if (t.length <= max) return t
  const balanced = (i: number) => {
    const head = t.slice(0, i)
    return (head.match(/\(/g)?.length ?? 0) === (head.match(/\)/g)?.length ?? 0)
  }
  // Strongest boundaries first: a dash or a "while / so that / including" clause, then a comma or "and" before a new verb.
  const classes: RegExp[] = [
    /;\s|\s[–—]\s|,?\s(?:while|whilst|so that|to ensure|in order to|including|such as|as well as|which|where|who|ensuring|helping|making|working|providing|keeping|creating|delivering|supporting)\s/gi,
    /,\s(?:and\s)?(?=[a-z]+\s)|\s(?:and|or)\s(?=[a-z]+\s)/gi,
  ]
  for (const [ci, re] of classes.entries()) {
    const ok: number[] = []
    let m: RegExpExecArray | null
    re.lastIndex = 0
    while ((m = re.exec(t))) {
      const i = m.index
      if (i > max || i < min || !balanced(i)) continue
      if (ci === 1) {
        // Only before a new duty ("…, and restock the bar"), never inside a list of nouns or adjectives.
        const next = t.slice(i + m[0].length).split(/\s/)[0]
        if (!VERB_SET.has(next.toLowerCase()) && !GERUND.has(next.toLowerCase())) continue
      }
      ok.push(i)
    }
    if (!ok.length) continue
    const out = tidyEnd(t.slice(0, Math.max(...ok)))
    if (out.length >= min) return out
  }
  return ''
}

const TRAILING = /(?:\s+(?:and|or|with|to|the|a|an|of|for|in|on|at|by|from|as|while|including|such as|through|like|responsible|both|your|their|its|&))+$/i

/** Drops a dangling end: trailing small words, and a last list item of one or two words ("…, support"). */
export function tidyEnd(s: string): string {
  let t = s.replace(/[,;:\s–—-]+$/, '').replace(TRAILING, '').replace(/[,;:\s–—-]+$/, '')
  const lastComma = t.lastIndexOf(', ')
  if (lastComma >= CORE_MIN && t.slice(lastComma + 2).split(/\s+/).length <= 2) t = t.slice(0, lastComma).replace(TRAILING, '')
  return t.replace(/[,;:\s–—-]+$/, '')
}

/** Most perk chips a role slide shows (the renderer drops the last ones that don't fit one row). */
export const PERK_CHIPS_MAX = 4

/** Chip labels for the yes/no perks (scrapers/lib/perks.ts), after pay, housing, ski pass and meals. */
const OTHER_PERK_CHIPS: [string, string][] = [
  ['ski_lessons', 'Ski lessons'], ['bonus', 'Season bonus'], ['transport', 'Staff transport'], ['travel', 'Travel paid'],
  ['visa', 'Visa help'], ['gear', 'Gear discounts'], ['discounts', 'Staff discounts'], ['tips', 'Tips'],
]

/**
 * The perk chips at the bottom of a role slide (George, 31 Dec 2026: the chips
 * replace the "Apply on SZN" button): pay as the posting gives it, then
 * housing, ski pass (lift pass outside winter), staff meals, then the rest, at
 * most PERK_CHIPS_MAX. Only from job_post.perks (stated in the posting), never
 * guessed.
 */
export function perkChips(job: { pay?: string | null; perks?: Record<string, unknown> | null; season?: string | null }, max = PERK_CHIPS_MAX): string[] {
  const perks = job.perks ?? {}
  const on = (k: string) => perks[k] === true
  const out: string[] = []
  const pay = (job.pay ?? '').replace(/\s+/g, ' ').trim()
  if (pay) out.push(pay.slice(0, 40))
  if (on('accommodation')) out.push('Housing included')
  if (on('lift_pass')) out.push((job.season ?? '').startsWith('winter') ? 'Ski pass' : 'Lift pass')
  if (on('meals')) out.push('Staff meals')
  for (const [k, label] of OTHER_PERK_CHIPS) if (on(k)) out.push(label)
  return out.slice(0, max)
}

const GENERIC_DUTY = /other duties|develop new and varied skills|dynamic (?:work )?environment|demeanou?r|courteous|make connections|share (?:the|our) passion|as (?:assigned|directed|required|needed)|safety (?:policies|procedures|rules)|policies|procedures|punctual|clock(?:ing)? in|professional (?:appearance|manner|demeanou?r)|ability to|able to|\bmust\b|willing|positive attitude|team player|flexib|reliab|physical|lift(?:ing)? (?:up to )?\d|\blbs?\b|\bkg\b|regulations|compliance|commitment to|maintain a (?:positive|professional|clean|safe)|adhere|follow(?:ing)? (?:all )?(?:company|department)/i

/** Candidate sentences, best first: the role section's prose, the intro's role sentences, then its duty bullets. */
function candidates(blocks: Block[], employer: string): { tier: number; text: string }[] {
  const out: { tier: number; text: string }[] = []
  let section: 'intro' | 'role' | 'skip' | 'other' = 'intro'
  const duties: string[] = []
  for (const b of blocks) {
    if (b.kind === 'h') {
      section = SKIP_HEAD.test(b.text) && !ROLE_HEAD.test(b.text) ? 'skip' : ROLE_HEAD.test(b.text) ? 'role' : 'other'
      continue
    }
    if (b.text.startsWith('\u0002')) continue // key: value rows
    if (/^[^.!?]{1,30}:\s/.test(b.text) && b.kind !== 'li') continue // "Location: …", "Contract: …"
    if (section === 'skip') continue
    if (b.kind === 'li') {
      if (section === 'role') duties.push(b.text)
      continue
    }
    for (const s of sentences(b.text)) {
      if (isEmployerIntro(s, employer) || JUNK_START.test(s)) continue
      const roleSignal = /\b(?:you(?:'|’)ll|you will|responsible for|in charge of|as (?:an?|the) |this role|the role|in this (?:role|position)|duties include|your (?:role|job|day|mission)|will be (?:working|helping|joining|part)|tasked with)\b/i.test(s)
      if (section === 'role') out.push({ tier: roleSignal ? 0 : 1, text: s })
      else if (section === 'intro') out.push({ tier: roleSignal ? 0 : 4, text: s })
      else if (roleSignal) out.push({ tier: 2, text: s })
    }
  }
  // Duty bullets: the first one or two that say what the job is.
  const good = duties.map(d => d.replace(/[.;]+$/, '')).filter(d => !GENERIC_DUTY.test(d) && !JUNK_ANY.test(d) && d.length >= 12 && d.length <= 110)
  if (good.length) {
    const a = rewriteClause(good[0])
    const b = good[1] ? rewriteClause(good[1]) : ''
    const both = b && startsWithVerb(b) && a.length + b.length + 6 <= BLURB_MAX ? `${a} and ${b.charAt(0).toLowerCase()}${b.slice(1)}` : ''
    if (both) out.push({ tier: 3, text: both })
    out.push({ tier: 3, text: a })
  }
  return out.sort((x, y) => x.tier - y.tier)
}

/** docs/brand-voice.md's banned words, plus hype that reads as an ad. */
const HYPE = /\b(?:revolutionis|seamless|effortless|unlock|supercharg|game-changer|cutting-edge|ai-powered|powered by|all-in-one|journey|leverage|empower|elevate|world-class|dream job|in seconds|look no further|don(?:'|’)t miss out|amazing|awesome|incredible|unforgettable|epic|ultimate|exciting|fantastic|passionate|rockstar|ninja|best-in-class|second to none|lifetime)\b/i
/** Vague lines that say nothing about the work. */
const VAGUE = /^(?:play (?:an?|the) (?:\w+ )?(?:role|part)\b|be (?:a|an|the) (?:\w+ )?(?:part|member|asset|ambassador|face|heart)\b|become (?:a |an |the )?part\b|be trusted\b|be responsible\b|join (?:the|a|an)\b|enjoy\b|work and play\b|be part of\b|help (?:create|deliver|make) (?:an?|the) (?:\w+ )?experience|deliver (?:an?|the) (?:\w+ )?experience|provide (?:excellent|outstanding|exceptional|superior|great|the best) (?:guest |customer )?service\b|provide (?:the )?(?:best possible|world)|ensure (?:that )?guests have\b)/i
const EMOJI = /[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}]/u

/**
 * Why a blurb isn't good enough to go out on its own (George, 31 Dec 2026: no
 * inference and no rewriting at review, so a weak line is dropped, not shown).
 * Empty when it passes. Used by jobBlurb for its own output and by the
 * auto-approve check for any blurb on a slide (including one typed by hand).
 */
export function blurbIssues(text: string, ctx: { employer?: string | null; title?: string | null } = {}): string[] {
  const t = (text ?? '').trim()
  const out: string[] = []
  if (!t) return out
  if (t.length > BLURB_MAX) out.push(`longer than ${BLURB_MAX} characters`)
  if (t.length < 50) out.push('shorter than 50 characters')
  if (!/[a-z0-9)]\.$/.test(t)) out.push('not a finished sentence (must end in a full stop)')
  if (/<[a-z/][^>]*>|&[a-z#0-9]+;/i.test(t)) out.push('HTML or entities')
  if (EMOJI.test(t)) out.push('emoji')
  if (/[!?]/.test(t)) out.push('exclamation or question mark')
  if (/…|\.\.\./.test(t)) out.push('ellipsis')
  if (/\s[,;:.]|[,;:]\./.test(t) || /\s{2,}/.test(t)) out.push('broken punctuation')
  if ((t.match(/\(/g)?.length ?? 0) !== (t.match(/\)/g)?.length ?? 0)) out.push('unbalanced brackets')
  if (/\b(?:we|we(?:'|’)re|us|our|you|your|you(?:'|’)ll|they|them|this|these|it(?:'|’)s)\b/i.test(t)) out.push('speaks as the employer or to the reader')
  if (/looking for|seeking|recruiting|hiring|apply|application|candidate|applicant|vacanc|position available/i.test(t)) out.push('recruitment boilerplate')
  if (/[€£$¥]|\b\d+(?:[.,]\d+)?\s?(?:k|eur|chf|nzd|aud|usd|gbp)\b|\b(?:salary|wage|per hour|\/hr|hourly|competitive pay)\b/i.test(t)) out.push('pay (the chip shows it)')
  if (/https?:|www\.|@|\.com\b/i.test(t)) out.push('link or email')
  if (/\b(?:(?:ski|lift) pass(?:es)?|staff meals|meals|housing|accommodation|ski lessons|staff transport)\b[^.;]{0,30}\bincluded\b/i.test(t)) out.push('perk (the chips show it)')
  if (HYPE.test(t)) out.push('hype or banned word')
  if (VAGUE.test(t)) out.push('too vague: says nothing about the work')
  const letters = t.replace(/[^\p{L}]/gu, '')
  if (letters && letters.replace(/[^A-Z]/g, '').length / letters.length > 0.3) out.push('too many capitals')
  if (letters && letters.replace(/[^A-Za-z]/g, '').length / letters.length < 0.95) out.push('not English')
  const core = t.split('; ')[0].replace(/\.$/, '')
  if (!verbLed(core)) out.push('does not start with what you do (a verb)')
  if (TRAILING.test(core)) out.push('ends mid-thought')
  if (ctx.employer && isEmployerIntro(t, ctx.employer)) out.push('about the employer, not the job')
  if (ctx.title && textKey(core) === textKey(ctx.title)) out.push('repeats the title')
  return out
}

/**
 * One or two lines about the job for its role slide: what the role involves
 * (perks are the chips' job, not the blurb's). From the description's own words
 * (clean HTML first, else the raw text), skipping employer intros, apply
 * boilerplate, requirements and pay; cut at a clause boundary, never mid-word
 * and never with an ellipsis. Every line must pass blurbIssues(); '' when none
 * does, and the slide then shows no blurb rather than a weak one.
 */
export function jobBlurb(job: BlurbInput, max = BLURB_MAX): string {
  if ((job.language ?? 'en') !== 'en') return ''
  const blocks = descriptionBlocks(job.html, job.description)
  for (const c of candidates(blocks, job.employer)) {
    const clause = rewriteClause(c.text, job.title)
    if (!clause || !verbLed(clause) || clause.length < CORE_MIN || JUNK_ANY.test(clause) || JUNK_START.test(clause) || !readsAsEnglish(clause)) continue
    if (/\b(?:we|us|our|them|they|this|these)\b/i.test(clause) || isEmployerIntro(clause, job.employer)) continue
    const core = tidyEnd(trimClause(clause, max))
    const b = core.length >= CORE_MIN ? `${core}.` : ''
    if (b && !blurbIssues(b, { employer: job.employer, title: job.title }).length) return b
  }
  // No description sentence passes: no blurb (perks are the chips' job now).
  return ''
}
