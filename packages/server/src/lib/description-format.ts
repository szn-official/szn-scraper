/**
 * Turns a scraped plain-text job description into clean, structured HTML:
 * headings, bullet/numbered lists and definition rows, with the scraper's
 * "Location: … / Contract: …" preamble and a repeated title removed.
 *
 * Scraped descriptions arrive as text with the employer's structure flattened
 * into characters: "•" / "-" / "1." bullets, ALL-CAPS or colon-ended headings
 * ("POSITION SUMMARY", "Missions principales :"), line-broken lists under a
 * heading, and "Key: value" lines ("Starting wage: $20/hr").
 *
 * Runs at scrape/enrich time (description-clean-backfill.ts stores the result
 * in job_post.description_clean) and, as a fallback, on a page request: it is
 * one linear pass over the lines with only anchored, non-backtracking regexes,
 * so an 8k-character description costs well under a millisecond.
 *
 * Output is built from escaped text and a fixed set of tags
 * (h3 h4 p ul ol li dl div dt dd strong small). The page still runs it
 * through the allow-list sanitizer.
 *
 * Before structuring, description-cleanup.ts removes page chrome, link-less
 * calls to action, dead "click here" sentences and ATS bookkeeping, using the
 * generic and per-source patterns in description-rules.ts (how to add one is
 * described there). After structuring, the layout is tidied: a leading block
 * of "Key: value" facts moves below the intro (facts the page shows in its
 * Key facts panel leave the text), a company section that leads moves after
 * the role, per-source section order, and legal boilerplate becomes small
 * print at the end.
 *
 * Pure (imports only the pure cleanup/rules modules), so the web package and
 * the server's vitest can both use it.
 */
import { cleanupDescription, COMPANY_HEADING, fixPayPlaceholder } from './description-cleanup.js'
import { NOTICE_HEADING } from './description-rules.js'

/** Bump when the output changes so the backfill rewrites stored HTML. */
export const DESCRIPTION_FORMAT_VERSION = 6
/** Stored HTML from this version on is still shown (while the backfill catches up) when built from the same text. */
export const MIN_STORED_VERSION = 2

export interface DescriptionFacts {
  /** "Winter 2026/27", "Dec 2026 – Apr 2027". */
  season?: string
  /** "1 December 2026", from a "Start date:" line. */
  starts?: string
  /** From a "Contract:" preamble or "Employment type:" line. */
  contract?: string
  /** From a "Starting wage:" / "Salaire :" line. */
  pay?: string
  /** From a "Hours:" / "Schedule:" line. */
  hours?: string
}

export interface DescriptionStats {
  headings: number
  lists: number
  items: number
  defs: number
  paragraphs: number
  /** Visible characters (for "Show more"); small print not counted. */
  chars: number
  /** Small-print paragraphs at the end. */
  fine?: number
}

/**
 * Layout problems the cleaned output still has (description-audit.ts groups
 * them by source so new rules can be written):
 * lead-list, link-residue, chrome, long-list, no-paragraph, wall,
 * short-lines, dup-heading, stub, empty.
 */
export type DescriptionIssue =
  | 'lead-list' | 'link-residue' | 'chrome' | 'long-list' | 'no-paragraph' | 'wall' | 'short-lines' | 'dup-heading' | 'stub' | 'empty'

export interface FormattedDescription {
  html: string
  facts: DescriptionFacts
  stats: DescriptionStats
  /** Remaining layout problems (empty when the text reads well). */
  issues?: DescriptionIssue[]
  /** Which cleanups changed something. */
  applied?: string[]
}

/** What job_post.description_clean holds. */
export interface StoredDescription extends FormattedDescription {
  v: number
  /** fnv1a(description) the HTML was built from; stale when it differs. */
  h: string
  at?: string
}

type Node =
  | { t: 'h'; level: 3 | 4; text: string }
  | { t: 'p'; html: string }
  | { t: 'ul' | 'ol'; items: string[] }
  | { t: 'dl'; rows: [string, string][] }

// ── helpers ────────────────────────────────────────────────────────────────

/** 32-bit FNV-1a as 8 hex chars: cheap change detection for the stored HTML. */
export function fnv1a(s: string): string {
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return (h >>> 0).toString(16).padStart(8, '0')
}

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

const BULLET = /^[ \t]*(?:[•●▪◦‣⁃∙·■□▫◆◇►▸▶➢➤➔→✓✔✗☐☑*+\-–—][ \t]+|[・●])(\S.*)$/
const NUMBERED = /^[ \t]*(\d{1,2})[.)][ \t]+(\S.*)$/
/** "Key: value" with a short key that starts with a capital. */
const KEY_VALUE = /^(\p{Lu}[^:]{0,40}?)[ \t]?:[ \t]+(\S.*)$/u
/** Heading ending in a colon: "Responsibilities:" / "Missions principales :". */
const COLON_HEADING = /^(\S[^:]{1,70}?)[ \t]*:$/
/** Headings that only wrap the next one ("Job Description" / "Position Summary"). */
const WRAPPER_HEADING =
  /^(job description|description|the job|job details|details|about the (job|role|position)|position|description du poste|descriptif du poste|offre d'emploi|stellenbeschreibung|stellenangebot|descrizione( del ruolo)?|descripción( del puesto)?|job|additional information|further information|other information|more information|informations? (supplémentaires|complémentaires)|zusätzliche informationen|weitere informationen|informazioni (aggiuntive|supplementari)|información adicional)$/i
const TERMINAL = /[.!?,;…。！？]$/
const NOISE_LINE =
  /^(?:requisition id\b.*|reference date:.*|job code function:.*|job req(?:uisition)? (?:id|number):?\s*[\w-]+|#[\p{L}\p{N}_]+|apply now|apply here|se connecter|postuler|jetzt bewerben|bewerben)$/iu
const PREAMBLE_KEY = /^(location|contract|pay|lieu|contrat|standort|ort|vertrag|luogo|contratto|ubicación|contrato)$/i
const CONTRACT_KEY = /^(contract|contract term|contract type|type of contract|contrat|vertrag|contratto|contrato|employment type|employment status|job type|position status|type de contrat|anstellungsart|tipo de contrato)$/i
const LOCATION_KEY = /^(location|work location|job location|lieu|lieu de travail|standort|arbeitsort|ort|luogo|ubicación|base)$/i
const SEASON_KEY = /^(season|season dates|seasonal dates|dates de (la )?saison|saisondaten|period|dates|contract dates|employment dates|contract period|saison|période|zeitraum|stagione|temporada)$/i
const START_KEY = /^(start date|starting date|start|date de début|début|prise de poste|date de prise de poste|startdatum|eintritt|eintrittsdatum|beginn|arbeitsbeginn|data di inizio|inizio|fecha de inicio|incorporación|available from)$/i
const HOURS_KEY = /^(hours|work hours|working hours|working time|schedule|shift|shift type|workload|horaires|temps de travail|arbeitszeit|arbeitszeiten|pensum|orario|horario|jornada)$/i
const PAY_KEY = /(wage|pay\b|pay rate|salary|compensation|hourly rate|salaire|rémunération|gehalt|lohn|stipendio|retribuzione|salario|sueldo)/i
const ACRONYMS = new Set([
  'ISO', 'HR', 'US', 'USA', 'UK', 'EU', 'CV', 'VIP', 'ESF', 'ESS', 'BASI', 'CSIA', 'PSIA', 'AASI', 'ISIA', 'CASI', 'NZ', 'CPR',
  'EMT', 'OEC', 'CDL', 'DBS', 'PADI', 'HACCP', 'POS', 'IT', 'QC', 'BC', 'CO', 'UT', 'CA', 'NY', 'OH', 'PA', 'MI', 'VT', 'NH',
  'WY', 'MT', 'ID', 'SPA', 'DJ', 'PR', 'KPI', 'CDI', 'CDD', 'H/F', 'M/W/D', 'M/F', 'F/H', 'GM', 'AM', 'PM', 'ATV', 'IOS', 'NSW', 'VIC',
])

function wordCount(s: string) {
  let n = 0
  for (const w of s.split(/\s+/)) if (w) n++
  return n
}

function isAllCaps(s: string) {
  if (s !== s.toUpperCase() || s === s.toLowerCase()) return false
  let letters = 0
  for (const ch of s) if (ch.toLowerCase() !== ch.toUpperCase()) letters++
  return letters >= 4
}

function normKey(s: string) {
  return s.toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
}

/**
 * "POSITION DUTIES & RESPONSIBILITIES" → "Position duties & responsibilities".
 * Keeps acronyms, tokens with digits/&, and words the text itself writes with
 * a capital mid-sentence (proper nouns such as "Vail", "Courchevel").
 */
function sentenceCase(s: string, proper: Map<string, string>): string {
  let first = true
  return s
    .split(/(\s+)/)
    .map(tok => {
      if (!tok.trim()) return tok
      const bare = tok.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}/&]+$/gu, '')
      let out: string
      if (ACRONYMS.has(bare) || /[\d&]/.test(tok) || (bare.length <= 2 && /\//.test(tok))) out = tok
      else {
        const lower = tok.toLowerCase()
        const p = proper.get(bare.toLowerCase())
        if (p) out = lower.replace(bare.toLowerCase(), p)
        else if (first) out = lower.replace(/\p{L}/u, c => c.toUpperCase())
        else out = lower
      }
      if (/\p{L}/u.test(tok)) first = false
      return out
    })
    .join('')
}

/** Words written with a capital after a lowercase word ("work at Vail Resorts"). */
function properNouns(text: string): Map<string, string> {
  const m = new Map<string, string>()
  const re = /\p{Ll}[,]? (\p{Lu}\p{Ll}{2,})/gu
  let r: RegExpExecArray | null
  let guard = 0
  while ((r = re.exec(text)) && guard++ < 2000) {
    const w = r[1]
    m.set(w.toLowerCase(), w)
    re.lastIndex = r.index + 2 // allow "at Vail Resorts" to also catch "Resorts"
  }
  return m
}

function leadIn(s: string, maxWords: number): RegExpExecArray | null {
  const kv = KEY_VALUE.exec(s)
  return kv && wordCount(kv[1]) <= maxWords && !/https?|www\./i.test(kv[1]) ? kv : null
}

/** Inline HTML for a list item / paragraph: "Lead-in: rest" gets a bold lead-in when `bold`. */
function inline(s: string, bold = true, maxWords = 5): string {
  const kv = bold ? leadIn(s, maxWords) : null
  if (kv) {
    return `<strong>${esc(kv[1].trim())}:</strong> ${esc(kv[2].trim())}`
  }
  return esc(s)
}

/** A short "Key: value" that reads as a fact row (not a sentence). */
function asRow(s: string): [string, string] | null {
  const kv = KEY_VALUE.exec(s)
  if (!kv) return null
  const key = kv[1].trim()
  const value = kv[2].trim()
  if (wordCount(key) > 4 || /https?|www\./i.test(key) || value.length > 80) return null
  if (/[.!?]\s+\p{Lu}/u.test(value)) return null
  return [key, value]
}

function headingText(line: string): string | null {
  const s = line.trim()
  if (s.length > 80 || s.length < 2) return null
  const colon = COLON_HEADING.exec(s)
  if (colon && (wordCount(colon[1]) <= 9 || (/\?$/.test(colon[1]) && wordCount(colon[1]) <= 14)) && !/https?|www\./i.test(colon[1])) return colon[1].trim()
  if (isAllCaps(s) && wordCount(s) <= 10 && !TERMINAL.test(s)) return s
  // "WHAT'S INCLUDED?", "WHY JOIN US?"
  if (isAllCaps(s) && wordCount(s) <= 6 && /[^?]\?$/.test(s)) return s
  return null
}

/** Short, title-like line ("Employee Benefits", "Why us", "Das bieten wir"). */
function isTitleLike(s: string) {
  // "💰 Salaire brut", "📅 Prise de poste": judge the words, not the emoji.
  const t = s.trim().replace(/^\p{Extended_Pictographic}\uFE0F?\s*/u, '')
  // Japanese/Chinese section labels ("仕事内容", "【待遇】").
  if (/^[【\[「]?[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(t)) return t.length <= 20 && !TERMINAL.test(t)
  return (
    t.length >= 3 &&
    t.length <= 50 &&
    wordCount(t) <= 6 &&
    !TERMINAL.test(t) &&
    /^[\p{Lu}\p{N}"'“‘(]/u.test(t) &&
    !/^https?:|www\.|@/.test(t) &&
    !KEY_VALUE.test(t)
  )
}

// ── facts ──────────────────────────────────────────────────────────────────

const MONTHS: Record<string, number> = {}
;[
  ['jan', 'january', 'janvier', 'januar', 'gennaio', 'enero', 'jänner', 'janv'],
  ['feb', 'february', 'février', 'fevrier', 'februar', 'febbraio', 'febrero', 'févr'],
  ['mar', 'march', 'mars', 'märz', 'marz', 'marzo'],
  ['apr', 'april', 'avril', 'aprile', 'abril'],
  ['may', 'mai', 'maggio', 'mayo'],
  ['jun', 'june', 'juin', 'juni', 'giugno', 'junio'],
  ['jul', 'july', 'juillet', 'juli', 'luglio', 'julio', 'juil'],
  ['aug', 'august', 'août', 'aout', 'agosto'],
  ['sep', 'sept', 'september', 'septembre', 'settembre', 'septiembre'],
  ['oct', 'october', 'octobre', 'oktober', 'ottobre', 'octubre'],
  ['nov', 'november', 'novembre', 'noviembre'],
  ['dec', 'december', 'décembre', 'decembre', 'dezember', 'dicembre', 'diciembre', 'déc'],
].forEach((names, i) => names.forEach(n => (MONTHS[n] = i)))
const SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const MONTH_ALT = Object.keys(MONTHS).sort((a, b) => b.length - a.length).join('|')
const MONTH_RANGE = new RegExp(
  `\\b(${MONTH_ALT})\\.?\\s+(20\\d\\d)?\\s*(?:-|–|—|to|until|bis|au|à|al|a|jusqu'(?:à|au)|through)\\s*(?:(?:end|fin|ende|fine|finales)\\s+(?:of\\s+|de\\s+|d')?)?(?:\\d{1,2}(?:st|nd|rd|th|er)?\\s+)?(${MONTH_ALT})\\.?\\s+(20\\d\\d)\\b`,
  'iu',
)
const WINTER = 'winter|hiver|hivernale|invernale|inverno|invierno|wintersaison|talvi|vinter|vintern|vintersäsong'
const SUMMER = 'summer|été|ete|estiva|estate|verano|sommer|sommersaison|kesä|sommar'
const SEASON_YEARS = new RegExp(
  `(?:\\b(${WINTER}|${SUMMER})\\b[^\\n.]{0,24}?\\b(20\\d\\d)(?:\\s*[/\\-–]\\s*(?:20)?(\\d\\d))?\\b)|(?:\\b(20\\d\\d)\\s*[/\\-–]\\s*(?:20)?(\\d\\d)\\b[^\\n.]{0,12}?\\b(${WINTER}|${SUMMER}))`,
  'iu',
)
const SEASON_WORD = new RegExp(`^(?:${WINTER})`, 'i')

function seasonFact(text: string, year: number): string | undefined {
  const head = text.slice(0, 6000)
  const mr = MONTH_RANGE.exec(head)
  if (mr) {
    const m1 = MONTHS[mr[1].toLowerCase()]
    const m2 = MONTHS[mr[3].toLowerCase()]
    const y2 = Number(mr[4])
    const y1 = mr[2] ? Number(mr[2]) : m1 > m2 ? y2 - 1 : y2
    if (m1 !== undefined && m2 !== undefined && y2 - y1 <= 1 && y2 >= year && (y1 < y2 || m1 < m2)) {
      return `${SHORT[m1]} ${y1} – ${SHORT[m2]} ${y2}`
    }
  }
  const s = SEASON_YEARS.exec(head)
  if (s) {
    const word = s[1] ?? s[6]
    const y = Number(s[2] ?? s[4])
    const y2 = s[3] ?? s[5]
    const label = SEASON_WORD.test(word) ? 'Winter' : 'Summer'
    const span = y2 && Number(y2) === (y + 1) % 100
    // A season that has already ended is old boilerplate, not this job's dates.
    if ((span ? y + 1 : y) >= year && y <= year + 2) return span ? `${label} ${y}/${y2}` : `${label} ${y}`
  }
  return undefined
}

function cleanValue(v: string) {
  return v.trim().replace(/[,;.!]+$/, '').trim()
}

/**
 * "Full Time and Part Time hours available" → "Full time and part time"; "45" → "45 h/week";
 * "variabel" (TUI's German) → "Variable". Not hours at all ("Summer 2027", "0 hours per week",
 * Vail's "Temporary Help hours available") → undefined.
 */
function cleanHours(v: string): string | undefined {
  if (/^\d{1,2}$/.test(v.trim())) return `${v.trim()} h/week`
  const t = v.replace(/\s+hours?(\s+available)?$/i, '').replace(/\b(Full|Part)[ -]Time\b/g, (m, a: string) => `${a} time`)
  const out = t
    .replace(/\b(and|or) (Full|Part) time\b/g, (m, c: string, a: string) => `${c} ${a.toLowerCase()} time`)
    // "Minimum 25 hours per week" → "Minimum 25 h/week"
    .replace(/(\d+(?:\.\d+)?(?:\s*[-–]\s*\d+(?:\.\d+)?)?)\s*(?:hours|hrs)\s*(?:per|a|\/)\s*week\b/i, '$1 h/week')
    .trim()
  if (/^(variabel|variable|variabile|variable?s?|variabl[ae])$/i.test(out)) return 'Variable'
  if (!out || /^0\s*(h|hours?)\b/i.test(out) || /^(temporary|holiday|seasonal) help$/i.test(out)) return undefined
  if (new RegExp(`^(${WINTER}|${SUMMER})\\s+(20)?\\d\\d([/\\-–](20)?\\d\\d)?$`, 'i').test(out)) return undefined
  return capitalise(out)
}

function capitalise(v: string) {
  return v.replace(/^\p{Ll}/u, c => c.toUpperCase())
}

/** "9–9 USD / hour" (a feed's min = max) → "9 USD / hour"; "$0.01/hr - $25.01/hr" (placeholder low end) → "Up to $25.01/hr". */
function cleanPay(v: string) {
  const t = v.replace(/(\d[\d.,]*)\s*[–-]\s*\1(?!\d)/, '$1').replace(/(\d)\s*(?:per|an|a)\s+hour\b/gi, '$1/hr').replace(/(\d)\s*per\s+week\b/gi, '$1/week').trim()
  return capitalise(fixPayPlaceholder(t))
}

/**
 * A long pay line ("In excess of £850 net per calendar month, plus
 * accommodation, meals, return flights and other benefits."): the pay itself
 * for Key facts, and what comes with it.
 */
function splitPay(v: string): { pay: string; rest: string } | null {
  const m = /^(.{3,60}?)(?:,\s*|\s+)(?:plus|\+|with|including|incl\.?|as well as)\s+(.+)$/i.exec(v) ?? /^(.{3,60}?)[.;]\s+(.+)$/.exec(v)
  if (!m || !/\d/.test(m[1])) return null
  return { pay: cleanPay(cleanValue(m[1])), rest: capitalise(cleanValue(m[2])) }
}

/** "PART_TIME" / "FULL_TIME, " (feed enums) → "Part time". */
function cleanContract(v: string) {
  const t = cleanValue(v)
  return /^[A-Z_]+$/.test(t) ? capitalise(t.toLowerCase().replace(/_/g, ' ')) : t
}

function plainText(html: string) {
  return html.replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&')
}

// ── main ───────────────────────────────────────────────────────────────────

export function formatDescription(
  input: string | null | undefined,
  opts: {
    title?: string | null
    /** Current year, for dropping past seasons. */
    year?: number
    /** job_post.source_site: picks the per-source rules (description-rules.ts). */
    source?: string | null
  } = {},
): FormattedDescription {
  const facts: DescriptionFacts = {}
  const stats: DescriptionStats = { headings: 0, lists: 0, items: 0, defs: 0, paragraphs: 0, chars: 0 }
  const normalised = (input ?? '')
    .slice(0, 64 * 1024)
    .replace(/\r\n?/g, '\n')
    .replace(/[\u00a0\u2007\u202f\t]/g, ' ')
    .replace(/[\u200b\u200c\u200d\ufeff]/g, '')
  if (!normalised.trim()) return { html: '', facts, stats, issues: ['empty'] }
  let cleaned = cleanupDescription(normalised, { source: opts.source, title: opts.title })
  // Safety net: cleanup never empties a real description (only our own listing-only stub).
  const bodyOf = (t: string) => t.split('\n').filter(l => !/^(Location|Pay|Contract):/.test(l)).join('\n').trim()
  if (!bodyOf(cleaned.text) && bodyOf(normalised).length >= 15 && !/See the full job description and apply on the employer's site\.$/.test(bodyOf(normalised))) {
    cleaned = { text: normalised, fine: [], applied: ['kept-original'], rules: cleaned.rules }
  }
  const text = cleaned.text
  const rules = cleaned.rules

  // Sentences/headings glued together when a feed dropped its line breaks:
  // "again.We are" / "creativity.Your Role"; and, in text with almost no line
  // breaks at all, "ResponsibilitiesTake responsibility…servicesProvide".
  // Never inside an email address ("TasBerry.Recruitment@costagroup.com.au").
  let body = text.replace(/([\p{Ll})]{2}[.!?])(?![\p{L}\p{N}._%+-]*@)(\p{Lu}\p{Ll})/gu, '$1\n$2')
  if (body.length > 800 && (body.match(/\n/g)?.length ?? 0) < body.length / 400) {
    body = body
      .replace(/(\p{Ll}{3}[)’']?)(\p{Lu}\p{Ll})/gu, '$1\n$2')
      // "…the environment. Qualified Childcarer's Responsibilities" (heading at the end of a line)
      .replace(/([.!?]) +([^.!?\n]{3,50})$/gmu, (m, p: string, tail: string) => (isTitleLike(tail) ? `${p}\n${tail}` : m))
  }

  // Lines, with inline bullets ("Perks • Pass • Housing") split out.
  const raw: string[] = []
  for (const line of body.split('\n')) {
    const l = line.replace(/\s+$/, '')
    const parts = l.split(/\s+[•●▪]\s+/)
    if (parts.length >= 3) {
      const lead = parts[0].replace(/^\s*[•●▪]\s*/, '')
      if (lead.trim()) raw.push(/^\s*[•●▪]/.test(l) ? `• ${lead}` : lead)
      for (const p of parts.slice(1)) raw.push(`• ${p}`)
    } else raw.push(l)
  }

  // A bullet on its own line with the item on the next ("•\nResponsible for…").
  for (let j = 0; j < raw.length; j++) {
    if (/^\s*[•●▪◦·*\-–]\s*$/.test(raw[j])) {
      let m = j + 1
      while (m < raw.length && !raw[m].trim()) m++
      // Bullets with nothing after them ("•\n\n•\nPay range…", Vail; a row of empty dots after the job, Setsu) stay empty.
      if (m < raw.length && !BULLET.test(raw[m]) && !/^\s*[•●▪◦·*\-–]\s*$/.test(raw[m])) raw[m] = `• ${raw[m].trim()}`
      raw[j] = ''
    }
  }
  // ATS bookkeeping and page chrome that means nothing to a seasonaire.
  for (let j = 0; j < raw.length; j++) {
    if (NOISE_LINE.test(raw[j].trim())) raw[j] = ''
  }

  // Preamble the scraper adds ("Location: X", "Contract: Y"): shown as key facts.
  let i = 0
  let preambleLocation: string | null = null
  while (i < raw.length && !raw[i].trim()) i++
  for (let guard = 0; guard < 4 && i < raw.length; guard++) {
    const kv = /^([^:]{2,20}):\s*(.*)$/.exec(raw[i].trim())
    if (!kv || !PREAMBLE_KEY.test(kv[1].trim())) break
    let value = kv[2].trim()
    i++
    if (!value && i < raw.length && raw[i].trim() && raw[i].trim().length <= 40 && !BULLET.test(raw[i])) {
      value = raw[i].trim()
      i++
    }
    value = cleanValue(value)
    if (/^(location|lieu|standort|ort|luogo|ubicación)$/i.test(kv[1].trim())) preambleLocation = rules.some(r => r.dropPreambleLocation) ? null : value
    else if (/^pay$/i.test(kv[1].trim())) { if (value) facts.pay = cleanPay(value) }
    else if (value) facts.contract = cleanContract(value)
    while (i < raw.length && !raw[i].trim()) i++
  }
  let lines = raw.slice(i)

  // A title repeated as the first line(s) ("Chalet" / "Host").
  if (opts.title) {
    const want = normKey(opts.title)
    let joined = ''
    for (let j = 0, seen = 0; j < lines.length && seen < 3; j++) {
      if (!lines[j].trim()) continue
      seen++
      joined = normKey(`${joined} ${lines[j]}`)
      if (joined === want) {
        lines = lines.slice(j + 1)
        break
      }
      if (joined.length > want.length) break
    }
    // An announcement line wrapped around the title ("Vendôm Talents –
    // Nouvelle opportunité - Chef de réception H/F - Hôtel Mont-Blanc"):
    // every title word, a few extra words, no sentence.
    const first = lines.findIndex(l => l.trim())
    if (first >= 0) {
      const line = lines[first].trim()
      const words = normKey(line).split(' ')
      const titleWords = want.split(' ').filter(Boolean)
      const has = new Set(words)
      if (
        titleWords.length >= 2 &&
        titleWords.every(w => has.has(w)) &&
        words.length <= titleWords.length + 10 &&
        /\s[-–—|]\s/.test(line) &&
        !/[.!?:]$/.test(line) &&
        !BULLET.test(line)
      ) lines = lines.slice(first + 1)
    }
  }

  // Question headings on their own line ("Why work for YHA?", per source): a heading.
  if (rules.some(r => r.questionHeadings)) {
    lines = lines.map(l => {
      const t = l.trim()
      return /^\p{Lu}[^.!?:]{3,100}\?$/u.test(t) && wordCount(t) <= 14 && !BULLET.test(l) ? `${t}:` : l
    })
  }

  // Text whose headings end in a colon ("Les avantages :"): a short line with
  // no colon between two bullets is an item that lost its bullet
  // ("Portabilité de la mutuelle (selon condition)"), not a heading.
  let colonHeadings = 0
  for (const l of lines) if (COLON_HEADING.test(l.trim()) && wordCount(l) <= 6 && !BULLET.test(l)) colonHeadings++
  if (colonHeadings >= 2) {
    const prevNb = (k: number) => { let j = k - 1; while (j >= 0 && !lines[j].trim()) j--; return j }
    const nextNb = (k: number) => { let j = k + 1; while (j < lines.length && !lines[j].trim()) j++; return j < lines.length ? j : -1 }
    const out: string[] = []
    for (let j = 0; j < lines.length; j++) {
      const t = lines[j].trim()
      const pj = prevNb(j)
      const nj = nextNb(j)
      // The item sits directly on the next bullet; a heading usually has a blank line after it, and section words stay headings.
      if (t && !BULLET.test(lines[j]) && !/[:：]$/.test(t) && isTitleLike(t) && pj >= 0 && nj === j + 1 && BULLET.test(lines[pj]) && BULLET.test(lines[nj]) && !SECTION_WORD.test(t)) {
        while (out.length && !out[out.length - 1].trim()) out.pop()
        out.push(`• ${t}`)
        continue
      }
      out.push(lines[j])
    }
    lines = out
  }

  const proper = properNouns(text)
  const nodes: Node[] = []
  const n = lines.length
  const blank = (k: number) => k < 0 || k >= n || !lines[k].trim()
  const nextNonBlank = (k: number) => {
    let j = k + 1
    while (j < n && !lines[j].trim()) j++
    return j < n ? j : -1
  }

  /** A short title-like line that starts a block or follows a finished sentence, with content after it. */
  const isTitleAt = (at: number, afterHeading: boolean): boolean => {
    const line = lines[at].trim()
    if (!isTitleLike(line)) return false
    const prev = at > 0 ? lines[at - 1].trim() : ''
    if (!(blank(at - 1) || /[.!?:。]$/.test(prev) || BULLET.test(lines[at - 1]) || afterHeading)) return false
    if (nextNonBlank(at) === -1) return false
    const next = at + 1 < n ? lines[at + 1] : ''
    return blank(at + 1) || BULLET.test(next) || NUMBERED.test(next) || next.trim().length > 60 || headingText(next.trim()) !== null || isTitleLike(next)
  }

  let k = 0
  let afterHeading = false
  while (k < n) {
    const line = lines[k]
    const s = line.trim()
    if (!s) {
      k++
      continue
    }

    // Bullet list (blank lines between items allowed; lowercase continuation lines join the item).
    if (BULLET.test(line)) {
      const items: string[] = []
      // Items one per line with a blank line between groups (APIs that join
      // fields, Pinpoint): the blank line ends the list. Items that are all
      // blank-separated (BambooHR, Teamtailor) stay one list.
      let tight = 0
      let loose = 0
      let sawBlank = false
      while (k < n) {
        if (!lines[k].trim()) {
          const j = nextNonBlank(k)
          if (j !== -1 && BULLET.test(lines[j])) {
            if (tight > 0 && loose === 0 && items.length >= 2) break
            sawBlank = true
            k = j
            continue
          }
          break
        }
        const b = BULLET.exec(lines[k])
        if (b && items.length) {
          if (sawBlank) loose++
          else tight++
        }
        sawBlank = false
        if (b) items.push(b[1].trim())
        else if (items.length && /^\p{Ll}/u.test(lines[k].trim())) items[items.length - 1] += ` ${lines[k].trim()}`
        else break
        k++
      }
      pushList(nodes, 'ul', items)
      afterHeading = false
      continue
    }

    // Numbered: a short numbered line followed by bullets is a sub-heading.
    const num = NUMBERED.exec(line)
    if (num) {
      const j = nextNonBlank(k)
      if (num[2].length <= 70 && !TERMINAL.test(num[2]) && j !== -1 && BULLET.test(lines[j])) {
        nodes.push({ t: 'h', level: 4, text: num[2].trim() })
        k++
        afterHeading = true
        continue
      }
      const items: string[] = []
      while (k < n) {
        if (!lines[k].trim()) {
          const jj = nextNonBlank(k)
          if (jj !== -1 && NUMBERED.test(lines[jj])) {
            k = jj
            continue
          }
          break
        }
        const m = NUMBERED.exec(lines[k])
        if (m) items.push(m[2].trim())
        else if (items.length && /^\p{Ll}/u.test(lines[k].trim())) items[items.length - 1] += ` ${lines[k].trim()}`
        else break
        k++
      }
      if (items.length >= 2) pushList(nodes, 'ol', items)
      else nodes.push({ t: 'p', html: inline(`${num[1]}. ${items[0] ?? num[2]}`) })
      afterHeading = false
      continue
    }

    // Headings.
    const h = headingText(s)
    const jn = nextNonBlank(k)
    const titleLike = !h && isTitleAt(k, afterHeading)
    if (h !== null || titleLike) {
      let t = (h ?? s).replace(/[:：]\s*$/, '').trim()
      if (isAllCaps(t)) t = sentenceCase(t, proper)
      // Two headings in a row: a wrapper ("Job description") gives way to the
      // second; otherwise the second is a sub-heading.
      const prev = nodes[nodes.length - 1]
      let level: 3 | 4 = 3
      if (prev && prev.t === 'h' && prev.level === 3) {
        if (WRAPPER_HEADING.test(prev.text)) nodes.pop()
        else level = 4
      }
      if (jn !== -1) nodes.push({ t: 'h', level, text: t })
      k++
      afterHeading = true
      continue
    }

    // A block of plain lines (no blank line between them).
    const block: string[] = []
    while (k < n && lines[k].trim() && !BULLET.test(lines[k]) && !NUMBERED.test(lines[k])) {
      if (block.length && (headingText(lines[k].trim()) !== null || isTitleAt(k, false))) break
      block.push(lines[k].trim())
      k++
    }
    // Repeated "Location: X" lines.
    const kept = block.filter(l => {
      const kv = /^([^:]{2,20}):\s*(.*)$/.exec(l)
      return !(kv && preambleLocation && PREAMBLE_KEY.test(kv[1].trim()) && normKey(kv[2]) === normKey(preambleLocation))
    })
    if (!kept.length) continue
    const rows = kept.map(asRow)
    const last = nodes[nodes.length - 1]
    if (rows.every(Boolean) && (kept.length >= 2 || (last && last.t === 'dl') || leadIn(kept[0], 3))) {
      if (last && last.t === 'dl') last.rows.push(...(rows as [string, string][]))
      else nodes.push({ t: 'dl', rows: rows as [string, string][] })
    } else if (
      kept.length >= 2 &&
      (afterHeading || /:$/.test(lastText(nodes))) &&
      // Sentences that introduce a list ("…vous aurez les missions suivantes :", "Nous recherchons…") stay paragraphs.
      !kept.some(l => /[:：]$/.test(l)) &&
      !INTRO_SENTENCE.test(kept[0]) &&
      kept.every(l => l.length <= 220) &&
      kept.reduce((a, l) => a + l.length, 0) / kept.length <= 160
    ) {
      pushList(nodes, 'ul', kept)
    } else {
      for (const l of kept) nodes.push({ t: 'p', html: inline(l, true, 3) })
    }
    afterHeading = false
  }

  // Facts from rows/items/paragraph lead-ins.
  const pairs: [string, string][] = []
  for (const nd of nodes) {
    if (nd.t === 'dl') pairs.push(...nd.rows)
    else if (nd.t === 'ul' || nd.t === 'ol') for (const it of nd.items) { const r = asRow(it); if (r) pairs.push(r) }
  }
  for (const l of lines) { const r = asRow(l.trim()); if (r) pairs.push(r) }
  for (const [key, value] of pairs) {
    const kk = key.trim()
    const v = cleanValue(value)
    if (!v || v.length > 50) continue
    if (!facts.starts && START_KEY.test(kk) && v.length <= 40) facts.starts = capitalise(v)
    else if (!facts.hours && HOURS_KEY.test(kk)) facts.hours = cleanHours(v)
    else if (!facts.pay && PAY_KEY.test(kk) && /\d/.test(v)) facts.pay = cleanPay(v)
    else if (!facts.contract && CONTRACT_KEY.test(kk)) facts.contract = v
  }
  const year = opts.year ?? new Date().getFullYear()
  // The text first; the title ("Bar Staff – Croatia Summer 2027") when the text gives no dates.
  const season = seasonFact(text, year) ?? (opts.title ? seasonFact(opts.title, year) : undefined)
  if (season) facts.season = season

  // ── Layout ──────────────────────────────────────────────────────────────
  let doc: Node[] = dropTopWrapper(nodes)
  doc = relocateLeadFacts(doc, facts, { title: opts.title ?? null, location: preambleLocation, year })
  for (const r of rules) if (r.listHeadings) doc = labelLists(doc, r.listHeadings)
  for (const r of rules) if (r.lead) doc = leadSection(doc, r.lead, r.introHeading)
  doc = companyLast(doc)
  doc = noticeLater(doc)
  doc = dropTopWrapper(doc)
  doc = introNotList(doc)
  doc = dropFactRows(doc, facts)
  doc = dedupe(doc)

  // Render.
  const out: string[] = []
  for (const nd of doc) {
    if (nd.t === 'h') {
      stats.headings++
      stats.chars += nd.text.length
      out.push(`<h${nd.level}>${esc(nd.text)}</h${nd.level}>`)
    } else if (nd.t === 'p') {
      stats.paragraphs++
      stats.chars += nd.html.length
      out.push(`<p>${nd.html}</p>`)
    } else if (nd.t === 'dl') {
      stats.defs += nd.rows.length
      for (const [a, b] of nd.rows) stats.chars += a.length + b.length
      out.push(`<dl>${nd.rows.map(([a, b]) => `<div><dt>${esc(a)}</dt><dd>${esc(b)}</dd></div>`).join('')}</dl>`)
    } else {
      stats.lists++
      stats.items += nd.items.length
      for (const it of nd.items) stats.chars += it.length
      // Bold lead-ins only when most items have one ("Mise en place: …"), not for a stray "…(se): le linge".
      const bold = nd.items.filter(it => leadIn(it, 5)).length * 2 >= nd.items.length
      out.push(`<${nd.t}>${nd.items.map(it => `<li>${inline(it, bold)}</li>`).join('')}</${nd.t}>`)
    }
  }
  // Legal and process boilerplate: once, quietly, at the end.
  if (cleaned.fine.length && out.length) {
    stats.fine = cleaned.fine.length
    for (const f of cleaned.fine) out.push(`<p><small>${esc(f)}</small></p>`)
  }
  const html = out.join('')
  return { html, facts, stats, issues: descriptionIssues(html), applied: cleaned.applied }
}

// ── Layout passes ───────────────────────────────────────────────────────────

const META_HEADING = /^(job introduction|introduction|position details|job details|details|key (information|details|facts)|at a glance|the essentials|infos?|job information|position information)$/i
const TOP_WRAPPER =
  /^(job summary|position summary|summary|job introduction|introduction|overview|role overview|the role overview|job overview|the role|about the role|about the job|about the position|job description|description|description du poste|descriptif du poste|stellenbeschreibung|descrizione del ruolo|descripción del puesto)$/i

function rowKeyKind(key: string): 'starts' | 'hours' | 'pay' | 'contract' | 'season' | 'location' | null {
  const k = key.trim()
  if (START_KEY.test(k)) return 'starts'
  if (HOURS_KEY.test(k)) return 'hours'
  if (PAY_KEY.test(k)) return 'pay'
  if (CONTRACT_KEY.test(k)) return 'contract'
  if (SEASON_KEY.test(k)) return 'season'
  if (LOCATION_KEY.test(k)) return 'location'
  return null
}

const UK_POSTCODE = /\b[A-Z]{1,2}\d[A-Z\d]?\s?\d[A-Z]{2}$/

const ROLE_STOP = new Set(['seasonal', 'season', 'the', 'and', 'of', 'a', 'an', 'de', 'la', 'le', 'm', 'f', 'd', 'h', 'w', 'x', 'summer', 'winter', '2026', '2027', '2028'])
/** The title, or the title without "Seasonal …" ("Hospitality Team Member" for "Seasonal Hospitality Team Member"). */
function sameRole(title: string, k: string): boolean {
  if (!k) return false
  if (title.startsWith(k) || k.startsWith(title)) return true
  return wordCountKey(k) >= 2 && (title.includes(k) || k.includes(title))
}
/** A short first line naming a related role ("Kitchen Manager" for "Seasonal Catering Manager"). */
function sharesRoleWord(title: string, k: string): boolean {
  const tw = new Set(title.split(' ').filter(w => w.length > 2 && !ROLE_STOP.has(w)))
  const kw = k.split(' ').filter(Boolean)
  return kw.length <= 5 && kw.some(w => tw.has(w)) && !/\d/.test(k)
}
function wordCountKey(k: string) {
  return k.split(' ').filter(Boolean).length
}

const MONTH_WORD = new RegExp(`\\b(${MONTH_ALT})\\b`, 'i')
const PAY_LINE = /(^|\s)([£$€¥]\s?\d|\d[\d.,]*\s?(€|eur|usd|cad|aud|nzd|chf|gbp|nok|sek|jpy|円)\b)/i
const CONTRACT_LINE = /^(full[- ]time|part[- ]time|seasonal|fixed[- ]term|permanent|temporary)\b[^.]{0,50}\b(contract|position|role|seasonal|fixed[- ]term)\b[^.]*$/i
const HOURS_LINE = /\b\d{1,2}(\s*[-–]\s*\d{1,2})?\s*(hours|hrs|h)\s*(per|a|\/)\s*week\b/i

/**
 * A block of facts before the intro ("Location: …", "Salary: …", "Period: …",
 * or short headline lines) moves below the intro. Facts the page shows in its
 * Key facts panel (pay, season, start, hours, contract) are read and leave
 * the text; the rest ("Reports to", "Minimum age", "Housing") stays as rows.
 */
function relocateLeadFacts(nodes: Node[], facts: DescriptionFacts, ctx: { title: string | null; location: string | null; year: number }): Node[] {
  const rows: [string, string][] = []
  const loose: string[] = []
  const title = ctx.title ? normKey(ctx.title) : ''
  // After a "Job Description" heading the text has begun: a sentence there is the intro, not a loose fact.
  let textBegun = false
  let i = 0
  for (; i < nodes.length; i++) {
    const nd = nodes[i]
    if (nd.t === 'dl') rows.push(...nd.rows)
    else if (nd.t === 'ul' || nd.t === 'ol') {
      // A row, or a "Key: longer value" lead-in ("Salary & package: Up to €1900 pm gross + …").
      const rs = nd.items.map(it => asRow(it) ?? (leadIn(it, 4) ? ([leadIn(it, 4)![1].trim(), leadIn(it, 4)![2].trim()] as [string, string]) : null))
      const hits = rs.filter(Boolean).length
      if (hits * 5 < nd.items.length * 3) break
      nd.items.forEach((it, j) => (rs[j] ? rows.push(rs[j] as [string, string]) : loose.push(it)))
    } else if (nd.t === 'p') {
      const t = plainText(nd.html).trim()
      const row = asRow(t)
      if (row) rows.push(row)
      else if (t.length <= 90 && wordCount(t) <= 14 && (!TERMINAL.test(t) || (rows.length > 0 && !textBegun))) loose.push(t)
      else break
    } else if (nd.t === 'h') {
      const k = normKey(nd.text)
      if (META_HEADING.test(nd.text) || TOP_WRAPPER.test(nd.text) || (title && (sameRole(title, k) || (i === 0 && sharesRoleWord(title, k))))) {
        if (TOP_WRAPPER.test(nd.text) && rows.length) textBegun = true
        continue
      }
      break
    } else break
  }
  const introNext = i < nodes.length && nodes[i].t === 'p'
  if (i >= nodes.length || (rows.length + loose.length < 2 && !(rows.length === 1 && introNext)) || (!rows.length && loose.length < 3)) return nodes

  const keepRows: [string, string][] = []
  for (const [key, value] of rows) {
    const v = cleanValue(value)
    const kind = rowKeyKind(key)
    if (/^(position|job|role)? ?title$|^(intitulé|poste)$/i.test(key.trim()) || (title && normKey(v) === title)) continue
    // "Contract term: November 2026 – April 2027" is the season.
    if ((kind === 'contract' || kind === 'season') && v.length <= 60 && (MONTH_WORD.test(v) || /20\d\d/.test(v)) && /\d/.test(v)) {
      if (!facts.season) facts.season = seasonFact(v.replace(/,/g, ""), ctx.year) ?? capitalise(v)
      continue
    }
    if (kind === 'location') {
      if (ctx.location && normKey(ctx.location).includes(normKey(v.split(',')[0]))) continue
    } else if (kind === 'pay' && /\d/.test(v) && v.length <= 60) {
      if (!facts.pay) facts.pay = cleanPay(v)
      continue
    } else if (kind === 'pay' && /\d/.test(v) && splitPay(v)) {
      // Pay to Key facts; what comes with it stays ("Package: Accommodation, meals, …").
      const sp = splitPay(v)!
      if (!facts.pay) facts.pay = sp.pay
      if (normKey(facts.pay) === normKey(sp.pay)) {
        keepRows.push([/^(salary|pay|wage|compensation|package)\b/i.test(key.trim()) ? 'Package' : key.trim(), sp.rest])
        continue
      }
    } else if (kind === 'starts' && v.length <= 40) {
      if (!facts.starts) facts.starts = capitalise(v)
      continue
    } else if (kind === 'hours' && v.length <= 50) {
      if (!facts.hours) facts.hours = cleanHours(v)
      continue
    } else if (kind === 'contract' && v.length <= 50) {
      if (!facts.contract) facts.contract = cleanContract(v)
      continue
    } else if (kind === 'season' && v.length <= 50 && (MONTH_WORD.test(v) || /20\d\d/.test(v))) {
      if (!facts.season) facts.season = seasonFact(v.replace(/,/g, ""), ctx.year) ?? capitalise(v)
      continue
    }
    keepRows.push([key.trim(), value.trim()])
  }
  const keepLoose: string[] = []
  const placeKey = ctx.location ? normKey(ctx.location.split(',')[0]) : ''
  for (const [j, l] of loose.entries()) {
    const k = normKey(l)
    if (title && (sameRole(title, k) || (j === 0 && rows.length === 0 && sharesRoleWord(title, k) && isTitleLike(l)))) continue
    // The workplace address ("YHA Ravenstor, Millers Dale, Buxton, Derbyshire, SK17 8SS"): the page header shows the place.
    if (!TERMINAL.test(l) && l.length <= 120 && (UK_POSTCODE.test(l) || (placeKey.length >= 4 && k.startsWith(placeKey) && l.includes(',')))) continue
    // "£12.71 per hour (applies to all, including those under the age of 21)": the pay, without the aside.
    const short = l.replace(/\s*\([^)]{0,80}\)\s*$/, '').trim()
    if (!facts.pay && short.length <= 60 && PAY_LINE.test(short) && !/\baccommodation|housing|rent\b/i.test(short)) { facts.pay = cleanPay(short); continue }
    if (HOURS_LINE.test(short) && short.length <= 60) { if (!facts.hours) facts.hours = cleanHours(short); continue }
    // "Seasonal, flexible contract - February to October 2027": the dates are the season.
    const contract = short.replace(/\s*[-–—]\s*[^-–—]*\b20\d\d\b[^-–—]*$/, '').trim()
    if (!facts.contract && contract.length <= 60 && CONTRACT_LINE.test(contract)) { facts.contract = contract; continue }
    keepLoose.push(l)
  }

  // The role leads: a company section or a notice is not where its facts go.
  const rest = noticeLater(companyLast(nodes.slice(i)))
  const glance: Node[] = []
  if (keepRows.length) glance.push({ t: 'dl', rows: keepRows })
  // Sentences stay paragraphs; short lines read as a list (one line: a paragraph).
  const sentences = keepLoose.filter(l => (l.length > 60 || keepRows.length > 0) && TERMINAL.test(l))
  const short = keepLoose.filter(l => !sentences.includes(l))
  if (short.length > 1) glance.push({ t: 'ul', items: short })
  else if (short.length) glance.push({ t: 'p', html: esc(short[0]) })
  for (const l of sentences) glance.push({ t: 'p', html: esc(l) })
  if (!glance.length) return rest
  let intro = 0
  while (intro < rest.length && rest[intro].t === 'p') intro++
  if (intro > 0) return [...rest.slice(0, intro), ...glance, ...rest.slice(intro)]
  // A first section that is only paragraphs ("Missions principales"), or one short list
  // ("In a nutshell" and three bullets), is the intro.
  let sec = 1
  while (sec < rest.length && rest[sec].t === 'p') sec++
  const shortList = (nd: Node | undefined) => !!nd && (nd.t === 'ul' || nd.t === 'ol') && nd.items.length <= 5
  if (rest[0]?.t === 'h' && sec === 1 && shortList(rest[1]) && (rest.length <= 2 || rest[2].t === 'h')) sec = 2
  if (rest[0]?.t === 'h' && sec > 1 && (sec >= rest.length || rest[sec].t === 'h')) return [...rest.slice(0, sec), ...glance, ...rest.slice(sec)]
  return [...rest, { t: 'h', level: 3, text: 'Details' }, ...glance]
}

/** Lists with no heading of their own get one (per-source rule). */
function labelLists(nodes: Node[], rule: { first?: string; byItem?: Array<[RegExp, string]> }): Node[] {
  const out: Node[] = []
  let first = true
  for (const nd of nodes) {
    const prev = out[out.length - 1]
    const labelled = prev && (prev.t === 'h' || (prev.t === 'p' && /:<\/strong>$|:$/.test(prev.html)))
    if (nd.t === 'ul' && !labelled) {
      const by = rule.byItem?.find(([re]) => re.test(nd.items[0] ?? ''))
      const text = by ? by[1] : first ? rule.first : undefined
      if (text) out.push({ t: 'h', level: 3, text })
      first = false
    } else if (nd.t === 'ul') first = false
    out.push(nd)
  }
  return out
}

/** The role's own section (from `lead` on) goes first; the employer's standard intro follows under `introHeading`. */
function leadSection(nodes: Node[], lead: RegExp, introHeading?: string): Node[] {
  const at = nodes.findIndex(nd => nd.t === 'h' && lead.test(nd.text))
  if (at <= 0) return nodes
  const head = nodes.slice(0, at)
  const intro: Node[] = head[0].t === 'h' || !introHeading ? head : [{ t: 'h', level: 3, text: introHeading }, ...head]
  return [...nodes.slice(at), ...intro]
}

/** A "Company description" / "About us" section that leads moves after the role. */
function companyLast(nodes: Node[]): Node[] {
  const h = nodes[0]
  if (!h || h.t !== 'h' || !COMPANY_HEADING.test(h.text)) return nodes
  let end = 1
  while (end < nodes.length) {
    const nd = nodes[end]
    if (nd.t === 'h' && nd.level <= h.level) break
    end++
  }
  if (end >= nodes.length - 1) return nodes
  return [...nodes.slice(end), ...nodes.slice(0, end)]
}

/** "Job summary" / "Job introduction" as the first line only repeats the page's "About the role". */
function dropTopWrapper(nodes: Node[]): Node[] {
  let out = nodes
  for (let guard = 0; guard < 2; guard++) {
    const h = out[0]
    const next = out[1]
    if (h && h.t === 'h' && TOP_WRAPPER.test(h.text) && next && next.t !== 'h') out = out.slice(1)
    else if (h && h.t === 'h' && TOP_WRAPPER.test(h.text) && next && next.t === 'h') out = out.slice(1).map((nd, j) => (j === 0 && nd.t === 'h' ? { ...nd, level: 3 as const } : nd))
    else break
  }
  return out
}

/** Section names that are headings even without a colon (SmartRecruiters: "Qualifications"). */
const SECTION_WORD =
  /^(qualifications?|requirements?|responsibilities|duties|benefits|perks|profile|profil( recherché)?|missions?( principales)?|avantages|description\b.*|informations?\b.*|additional information|about\b.*|à propos\b.*|your profile|votre profil|ihr profil|aufgaben|anforderungen|wir bieten|we offer|what we offer|nous offrons)$/i

/** First-person openers of an intro ("Nous recherchons un coiffeur…", "We are looking for…"). */
const INTRO_SENTENCE =
  /^(nous recherchons|nous sommes à la recherche|we are (looking|seeking|searching)|we're (looking|seeking)|we are currently (looking|seeking)|are you (looking|ready)|wir suchen|cerchiamo|stiamo cercando|buscamos|estamos buscando|vi söker|vi søker)\b/i

/**
 * A list at the very top whose first items are the intro (the source made
 * every line a bullet): "Nous recherchons…" / "…les missions suivantes :"
 * become paragraphs; the rest stays a list.
 */
function introNotList(nodes: Node[]): Node[] {
  const first = nodes[0]
  if (!first || first.t !== 'ul') return nodes
  let upto = -1
  for (let j = 0; j < Math.min(first.items.length, 3); j++) {
    const it = first.items[j]
    if (/[:：]$/.test(it) || (j === 0 && INTRO_SENTENCE.test(it))) upto = j
  }
  if (upto < 0) return nodes
  // "Nous recherchons…" then plain items: only the opener (and anything up to a ':' line) is intro.
  const intro = first.items.slice(0, upto + 1).map(it => ({ t: 'p', html: esc(it) }) as Node)
  const rest = first.items.slice(upto + 1)
  return [...intro, ...(rest.length ? [{ t: 'ul', items: rest } as Node] : []), ...nodes.slice(1)]
}

/** A notice section that leads ("IMPORTANT – THIRD-PARTY EMPLOYMENT") moves after the role. */
function noticeLater(nodes: Node[]): Node[] {
  const h = nodes[0]
  if (!h || h.t !== 'h' || !NOTICE_HEADING.test(h.text)) return nodes
  let end = 1
  while (end < nodes.length && !(nodes[end].t === 'h' && (nodes[end] as { level: number }).level <= h.level)) end++
  if (end >= nodes.length) return nodes
  return [...nodes.slice(end), ...nodes.slice(0, end)]
}

/**
 * Rows after the role text that only repeat what Key facts shows (pay, start,
 * hours, contract, season), e.g. Softy's "Salaire brut / Prise de poste"
 * boxes: a definition list made only of those goes.
 */
function dropFactRows(nodes: Node[], facts: DescriptionFacts): Node[] {
  let seenText = false
  return nodes.filter(nd => {
    if (nd.t === 'p' || nd.t === 'ul' || nd.t === 'ol') seenText = true
    if (nd.t !== 'dl' || !seenText) return true
    const all = nd.rows.every(([key]) => {
      const kind = rowKeyKind(key)
      return kind !== null && kind !== 'location' && !!facts[kind]
    })
    return !all
  })
}

/** Headings whose whole section is boilerplate we move to the small print. */
function cleanedAway(text: string) {
  return /^(union required statement|equal (employment )?opportunity( employer)?|eeo statement|e-verify|disclaimer|legal|diversity statement)$/i.test(text.trim())
}

/** The same heading or paragraph twice in a row. */
function dedupe(nodes: Node[]): Node[] {
  const out: Node[] = []
  for (const nd of nodes) {
    const prev = out[out.length - 1]
    if (prev && prev.t === nd.t) {
      if (nd.t === 'h' && prev.t === 'h' && normKey(nd.text) === normKey(prev.text)) continue
      if (nd.t === 'p' && prev.t === 'p' && nd.html === prev.html) continue
    }
    // A heading with nothing under it (its content was cleaned away or moved).
    if (prev && prev.t === 'h' && nd.t === 'h' && (nd.level < prev.level || (nd.level === prev.level && (nd.level === 3 || cleanedAway(prev.text))))) out.pop()
    out.push(nd)
  }
  while (out.length && out[out.length - 1].t === 'h') out.pop()
  return out
}

const LINK_RESIDUE = /\b(click here|apply now|apply here)\b|(^|[.!?]\s+)(learn|read|find out) more\b|https?:\/\/|\bwww\.[a-z0-9-]+\./i
const CHROME = /\b(cookie (policy|settings|consent|preferences)|accept (all )?cookies|privacy policy|all rights reserved|terms (and|&) conditions)\b|©/i

/**
 * What still reads badly in a description's HTML (ours, or any stored
 * version): for the audit (description-audit.ts), never shown to visitors.
 * Small print (<p><small>) is not judged.
 */
export function descriptionIssues(html: string): DescriptionIssue[] {
  const issues = new Set<DescriptionIssue>()
  const blocks = [...html.matchAll(/<(h3|h4|p|ul|ol|dl)>([\s\S]*?)<\/\1>/g)].filter(m => !m[2].startsWith('<small>'))
  if (!blocks.length) return ['empty']
  const first = blocks[0][1]
  // Facts or bullets before any intro (a heading over a list is normal structure).
  if (/^(ul|ol|dl)$/.test(first)) issues.add('lead-list')
  const seen = new Set<string>()
  let shortRun = 0
  let hasP = false
  let chars = 0
  for (const [, tag, inner] of blocks) {
    const text = plainText(inner.replace(/<\/(li|dd|div)>/g, '\n').replace(/<\/dt>/g, ': '))
    chars += text.length
    if (LINK_RESIDUE.test(text)) issues.add('link-residue')
    if (CHROME.test(text)) issues.add('chrome')
    if ((tag === 'ul' || tag === 'ol') && (inner.match(/<li>/g)?.length ?? 0) > 15) issues.add('long-list')
    if (tag === 'p') {
      hasP = true
      if (text.length > 1200) issues.add('wall')
      // CJK text is dense: a short line there is a sentence.
      shortRun = text.length < 50 && !/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(text) ? shortRun + 1 : 0
      if (shortRun >= 5) issues.add('short-lines')
    } else shortRun = 0
    if (tag === 'h3' || tag === 'h4') {
      const k = normKey(text)
      if (seen.has(k)) issues.add('dup-heading')
      seen.add(k)
    }
  }
  if (!hasP && chars > 300) issues.add('no-paragraph')
  if (chars < 150) issues.add('stub')
  return [...issues]
}

function lastText(nodes: Node[]): string {
  const last = nodes[nodes.length - 1]
  return last && last.t === 'p' ? last.html : ''
}

/** A list whose items are all short "Key: value" pairs reads better as rows. */
function pushList(nodes: Node[], t: 'ul' | 'ol', items: string[]) {
  // An item that is only bullet marks or dashes ("•", "• •") is an empty bullet, never content.
  items = items.filter(it => /[\p{L}\p{N}]/u.test(it))
  if (!items.length) return
  if (t === 'ul' && items.length >= 2) {
    const rows = items.map(asRow)
    if (rows.every(r => r && r[1].length <= 60)) {
      nodes.push({ t: 'dl', rows: rows as [string, string][] })
      return
    }
  }
  nodes.push({ t, items })
}

/**
 * The stored result when it was built from this exact text, otherwise null
 * (the caller formats on the fly). HTML built with older rules (from
 * MIN_STORED_VERSION) is still used, so a rules bump never moves formatting
 * onto page requests: the backfill (description-clean-backfill.ts, after
 * each scraper run or --descriptions-only) rewrites it.
 */
export function storedDescription(stored: unknown, description: string | null | undefined): StoredDescription | null {
  if (!stored || typeof stored !== 'object') return null
  const s = stored as Partial<StoredDescription>
  if (typeof s.v !== 'number' || s.v < MIN_STORED_VERSION || s.v > DESCRIPTION_FORMAT_VERSION || typeof s.html !== 'string' || typeof s.h !== 'string') return null
  if (s.h !== fnv1a(description ?? '')) return null
  return s as StoredDescription
}

/** What the scraper stores for a description. `source` is job_post.source_site (per-source rules). */
export function buildStoredDescription(description: string | null | undefined, title?: string | null, source?: string | null): StoredDescription {
  const f = formatDescription(description, { title, source })
  return { v: DESCRIPTION_FORMAT_VERSION, h: fnv1a(description ?? ''), at: new Date().toISOString(), ...f }
}
