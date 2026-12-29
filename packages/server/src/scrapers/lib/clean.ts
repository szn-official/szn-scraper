/**
 * Clean-up rules for scraped text: display titles, location lines,
 * description boilerplate. Pure functions shared by the scraper (applied at
 * scrape time) and the one-off data clean-up (applied to stored rows), so a
 * stored row and a freshly scraped one always read the same.
 */
import { fold } from './geo.js'
import { categorise } from './classify.js'

// ── Titles ───────────────────────────────────────────────────────────────

/** Gender markers that French/German/Swiss postings add to every title. */
const SL = String.raw`\s*[\/|]\s*`
const GENDER_SETS = ['h,f', 'f,h', 'm,w,d', 'w,m,d', 'm,f,d', 'f,m,d', 'm,d,w', 'd,m,w', 'm,w', 'w,m', 'm,f', 'f,m', 'h,f,x', 'f,h,x']
  .map(set => set.split(',').join(SL))
const GENDER_PAREN = new RegExp(String.raw`\s*[([]\s*(?:${GENDER_SETS.join('|')}|all genders?|alle geschlechter)\s*[)\]]`, 'gi')
const GENDER_BARE = /(^|[\s\-–—|,])(?:h\/f|f\/h|m\/w\/d|w\/m\/d|m\/f\/d|f\/m\/d|h\/f\/x|f\/h\/x)(?=$|[\s\-–—|,)])/gi

/**
 * One metadata token: words that the job's chips (type, season, housing) already
 * carry. Matched on a whole segment or at a segment's start/end.
 */
const META_TOKEN = [
  // season + years: "Winter 26/27", "Winter 2026 - 27", "2026/27 Season", "26.27", "Hiver 2026"
  String.raw`(?:(?:winter|hiver|invierno|inverno|vinter|wintersaison|saison d'hiver|ski season|season|saison|temporada)\s*){0,2}(?:20)?\d{2}\s*[\/.\-–]\s*(?:20)?\d{2}(?:\s*(?:winter|hiver|summer))?(?:\s*(?:season|saison|seasonal|temporary))?`,
  String.raw`(?:winter|hiver|invierno|inverno)\s+20\d{2}`,
  String.raw`winter(?:\s+season)?|hiver|wintersaison|saison d'hiver|ski season`,
  String.raw`seasonal|seasonnal|saisonnier(?:\(e\)|e)?|saisonni[eè]re|temporada|stagionale`,
  // contract: "Full Time", "Full/Part Time", "Part-Time & On-Call", "FT"
  String.raw`(?:full|part)(?:[\s-]?time)?\s*(?:\/|&|and|or)\s*(?:full|part)[\s-]?time|(?:full|part)[\s-]?time|ft|pt|temps (?:plein|partiel)`,
  String.raw`year[\s-]?round|permanent|temporary|temporaire|occasional|on[\s-]?call|hourly|cdd|cdi`,
  // housing
  String.raw`(?:employee |staff )?housing (?:available|provided|included)!?|staff housing available|with housing|accommodation (?:available|provided|included)|logement (?:fourni|possible)|log[ée]\(?e?\)?`,
  // pay and requisition numbers: "$20/Hour", "$21 Per Hour", "(#40)"
  String.raw`\$\s?\d+(?:\.\d+)?\s*(?:\/|per)\s*(?:hour|hr)`,
  String.raw`\(?#\d+\)?`,
].join('|')
const META_ONLY = new RegExp(`^(?:(?:${META_TOKEN})(?:[\\s,&/+-]+|$))+$`, 'i')
const META_TAIL = new RegExp(`(?:^|[\\s\\-–—|,:/(\\[]+)(?:${META_TOKEN})[\\s)\\]!./-]*$`, 'i')
const META_HEAD = new RegExp(`^\\s*(?:${META_TOKEN})\\s*[:\\-–—|]\\s+`, 'i')

const STOPWORD_END = /\b(?:for|a|an|the|of|per|this|our|de|du|la|le|les|des|pour|en|in|im|für|fur|am|um|at|par)\s*$/i

function isMetaSegment(s: string): boolean {
  const t = s.replace(/[()[\]]/g, ' ').replace(/[!.\s]+$/, '').replace(/\s+/g, ' ').trim()
  return !t || META_ONLY.test(t)
}

/** Strip metadata tokens from the start and end of one title segment. */
function trimMeta(seg: string): string {
  let s = seg
  for (let i = 0; i < 6; i++) {
    const before = s
    s = s.replace(META_HEAD, '')
    const m = META_TAIL.exec(s)
    // "jobs for a ski season" / "wage of $26/hour" read as prose: keep them.
    if (m && m.index > 0 && !STOPWORD_END.test(s.slice(0, m.index))) s = s.slice(0, m.index)
    // "… für die Wintersaison 26/27": the season went, so the dangling "für die" goes too
    s = s.replace(/\s+(?:für|fuer|fur)\s+(?:die|den|das|unsere?n?)\s*$/i, '')
    s = s.replace(/[\s\-–—|,:/]+$/, '').trim()
    if (s === before) break
  }
  return s
}

/** Sentence case for SHOUTED titles ("PERSONAL DE SALA" -> "Personal de sala"). */
function unshout(s: string): string {
  const letters = s.replace(/[^\p{L}]/gu, '')
  if (letters.length < 4 || letters !== letters.toUpperCase()) return s
  const lower = s.toLocaleLowerCase('fr')
  return lower.charAt(0).toLocaleUpperCase('fr') + lower.slice(1)
}

/**
 * The display title for a scraped job: the role and venue, without the
 * metadata the job's chips already carry ("– Seasonal – Full Time – Housing
 * Available", "Winter 26/27", "H/F", "(m/w/d)", "$20/Hour"). Returns the input
 * (whitespace-normalised) if cleaning would leave nothing.
 */
export function cleanJobTitle(raw: string): string {
  const original = raw.replace(/\s+/g, ' ').trim()
  let t = stripPictographs(original).replace(GENDER_PAREN, '').replace(GENDER_BARE, '$1')
  // "Winter 2026 - 27" is one token, not two segments
  t = t.replace(/\b(20\d{2})\s+[-–]\s+(\d{2})\b/g, '$1-$2')
  // Parentheticals made only of metadata: "(Seasonal, Full-time)", "( Winter Season)"
  // and trailing metadata inside one: "(Albreda Lodge Winter 2026-2027)" -> "(Albreda Lodge)"
  t = t.replace(/\s*\(([^()]*)\)/g, (m, inner: string) => {
    if (inner.split(/\s*[,/&]\s*|\s+and\s+/).every(isMetaSegment)) return ' '
    const kept = trimMeta(inner)
    return kept && kept !== inner.trim() ? ` (${kept})` : m
  })
  // Segments: "Role – Venue – Seasonal – Full Time" / "Role, Winter 26-27"
  const parts = t.split(/(\s+[-–—|]\s+|\s*[–—|]\s*|,\s+)/)
  const out: string[] = []
  for (let i = 0; i < parts.length; i += 2) {
    const seg = trimMeta(parts[i] ?? '')
    if (isMetaSegment(seg)) continue
    if (out.length) out.push(normaliseSep(parts[i - 1] ?? ' – '))
    out.push(seg)
  }
  t = out.join('').replace(/\s{2,}/g, ' ').replace(/^[\s\-–—|,:]+|[\s\-–—|,:.]+$/g, '').trim()
  t = unshout(t)
  // A careers-page heading used as the title: "Chalet Host Jobs", "Being a Ski
  // Season Resort Manager" -> the role. Only when what is left names a role
  // ("Temporary / Peak Week Roles" stays as it is).
  const h = stripHeadingWords(t)
  if (h.heading && h.title.length >= 2 && categorise(h.title) !== 'other') t = h.title
  // "H/F réceptionniste" -> "Réceptionniste"
  t = t.replace(/^\p{Ll}/u, c => c.toLocaleUpperCase('fr'))
  return t.length >= 2 ? t : original
}

// ── Page headings used as titles ─────────────────────────────────────────
// Employer pages head a role with "Chalet Host Jobs", "Childcare Roles",
// "Being a Ski Season Resort Manager", "Ski Season Jobs in our Logistics
// Teams" (Skiworld, Ski Famille, VIP SKI, Dec 2026). The role is the rest.

const HEADING_LEAD = /^(?:being|becoming|become|life as|working as|work as|a (?:day|week) in the life of|a typical (?:day|week) as)\s+(?:an?\s+)?(?=\S)/i
const HEADING_WORD = String.raw`(?:jobs?|roles|positions|vacancies|opportunities|careers)`
// "Chalet Host Jobs", "Chalet Host jobs for a ski season"; never "Chef Jobs in Whistler" (keeps the place)
const HEADING_TAIL = new RegExp(String.raw`\s+${HEADING_WORD}(?:\s+for\s+(?:a|the|this|next|your)?\s*(?:ski\s+|winter\s+|summer\s+)?season\b.*)?$`, 'i')
const SEASON_WORDS = String.raw`(?:(?:ski|snow|winter|summer)\s+season|seasonal|winter|summer)`
// "Ski Season Jobs in our Logistics Teams" -> "Logistics" (only when nothing but season words come first)
const HEADING_JOBS_IN = new RegExp(String.raw`^(?:${SEASON_WORDS}\s+)?jobs?\s+in\s+(?:our\s+|the\s+)?(.+?)(?:\s+(?:roles|teams?|positions|departments?))?$`, 'i')
const SEASON_LEAD = new RegExp(String.raw`^${SEASON_WORDS}\s+(?=\S)`, 'i')

/**
 * A title with careers-page heading words taken off ("Chalet Host Jobs" ->
 * "Chalet Host", "Being a Ski Season Resort Manager" -> "Resort Manager").
 * `heading` says whether any were found; `title` may name no role at all
 * ("Winter Seasonal Jobs" -> "Winter Seasonal"), which callers check.
 */
export function stripHeadingWords(title: string): { title: string; heading: boolean } {
  let t = title.replace(/\s+/g, ' ').trim()
  let heading = false
  const jobsIn = HEADING_JOBS_IN.exec(t)
  if (jobsIn) {
    t = jobsIn[1]
    heading = true
  } else {
    const lead = t.replace(HEADING_LEAD, '')
    if (lead !== t) { t = lead; heading = true }
    const tail = t.replace(HEADING_TAIL, '')
    if (tail !== t && tail.trim()) { t = tail; heading = true }
  }
  if (heading) t = t.replace(SEASON_LEAD, '')
  t = t.replace(/[\s\-–—|,:/]+$/, '').trim()
  return { title: t, heading }
}

function normaliseSep(sep: string): string {
  if (sep.includes(',')) return ', '
  if (sep.includes('|')) return ' | '
  return sep.includes('–') || sep.includes('—') ? ' – ' : ' - '
}

/** Year-round / permanent role (title or contract text). */
export function isYearRound(text: string | undefined | null): boolean {
  if (!text) return false
  return /\b(year round|yearround|permanent|cdi|full year|ganzjahres\w*|ganzjahrig|toute l annee|a l annee)\b/.test(fold(text))
}

export function isPartTime(text: string | undefined | null): boolean {
  if (!text) return false
  const f = fold(text)
  return /\b(part time|parttime|temps partiel|teilzeit|osa aikainen)\b/.test(f) && !/\bfull part time\b|\bfull or part time\b|\bfull and part time\b/.test(f)
}

// ── Location line ────────────────────────────────────────────────────────

/**
 * "France, France" -> "France"; "Tignes, Savoie, France, Tignes, France" ->
 * "Tignes, Savoie, France"; "St. Moritz, St. Moritz, Switzerland - St. Moritz"
 * -> "St. Moritz, Switzerland". Parts are compared accent- and case-blind.
 */
export function dedupeLocationText(text: string): string {
  const seen = new Set<string>()
  const groups = text.split(/\s+-\s+/).map(g => g.split(/\s*,\s*/).filter(p => {
    const k = fold(p)
    if (!k || seen.has(k)) return false
    seen.add(k)
    return true
  }).join(', ')).filter(Boolean)
  return groups.join(' - ') || text.trim()
}

/** Apply dedupeLocationText to a description's leading "Location: …" line. */
export function dedupeLocationLine(description: string): string {
  return description.replace(/^Location: ([^\n]*)/, (_m, loc: string) => `Location: ${dedupeLocationText(loc)}`)
}

// ── Description boilerplate ──────────────────────────────────────────────

/** Site navigation lines that page readers pick up above the job text. */
const NAV_LINE = /^(?:•|·|-|\||open positions|apply now|apply|benefits|our vision|share|partager|retour|retourner a la liste des offres|retour aux offres|back|back to (?:jobs|all jobs|job list|search results|listings)|zuruck(?: zur ubersicht)?|alle jobs|jetzt bewerben|postuler|candidater|menu|home|accueil|print|imprimer|drucken|teilen|condividi|torna indietro|all jobs|view all jobs|careers|jobs|karriere|offres d emploi)$/

/**
 * Strip navigation text from the start of a page-read description: lines
 * such as "Open Positions • Apply Now • Benefits" or "Retourner à la liste des
 * offres / Partager", and a repeat of the job title right after them. A
 * leading "Location:/Pay:/Contract:" header written by the scraper is kept.
 */
export function stripLeadingNav(description: string, title?: string): string {
  const header: string[] = []
  const lines = description.split('\n')
  let i = 0
  while (i < lines.length && /^(Location|Pay|Contract): /.test(lines[i])) header.push(lines[i++])
  const startBody = i
  while (i < lines.length && lines[i].trim() === '') i++
  let stripped = 0
  const titleKey = title ? fold(cleanJobTitle(title)) : ''
  for (let n = 0; i < lines.length && n < 20; n++) {
    const line = lines[i].trim()
    const k = fold(line)
    if (line === '' ) { i++; continue }
    if (line.length <= 60 && (NAV_LINE.test(k) || /^[•·|]+$/.test(line))) { i++; stripped++; continue }
    if (stripped > 0 && titleKey && k && fold(cleanJobTitle(line)) === titleKey) { i++; stripped++; continue }
    break
  }
  if (!stripped) return description
  const body = lines.slice(i).join('\n').trim()
  if (!body) return description
  return header.length ? `${header.join('\n')}\n\n${body}` : (startBody === 0 ? body : description)
}

/** Remove "Source listing: <url>" lines (and inline mentions) from imported text. */
export function stripSourceListing(text: string | null | undefined): string | null {
  if (text == null) return text ?? null
  const out = text
    .replace(/^[ \t]*Source listing:[ \t]*\S+[ \t]*(?:\r?\n|$)/gim, '')
    .replace(/[ \t]*Source listing:[ \t]*\S+/gi, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
  return out || null
}

// ── Pictographs ──────────────────────────────────────────────────────────

const PICTOGRAPHS = /[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}\u{FE0F}\u{200D}\u{20E3}]/gu

/** Remove emoji and pictographs (fonts render many as tofu boxes). */
export function stripPictographs(text: string): string {
  return text.replace(PICTOGRAPHS, '').replace(/[ \t]{2,}/g, ' ').trim()
}
