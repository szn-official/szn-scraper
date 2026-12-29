/**
 * Old adverts that a source still shows. Tourist-office and regional boards
 * (Val Gardena, Paznaun-Ischgl, Serfaus-Fiss-Ladis, Lech-Zürs) and some
 * careers pages keep last season's ads up for a year or more, so "still on
 * the source" does not mean "still hiring" (George, 29 Dec 2026: /jobs showed
 * Ortisei cards dated "10 months ago" and "1 year ago").
 *
 * The age is the employer's own posted date for this run (a repost with a
 * newer date counts as fresh), else the date we stored.
 *
 *  - A job we don't hold yet is not taken in once its ad is older than
 *    MAX_NEW_AGE_DAYS (~4 months).
 *  - A job we already list is archived once its ad is older than MAX_AGE_DAYS
 *    (~9 months: last season's ad), or MAX_NEW_AGE_DAYS on a multi-employer
 *    board (strict), where ads are never taken down. ATS postings between the
 *    two stay while the ATS still lists them: ATS adverts close when filled,
 *    and winter roles are posted from the summer before.
 *  - Never stale: an ad that names the current or coming season or a date
 *    still ahead ("Wintersaison 26-27", "starting in December 2026",
 *    "Contract Period: 11/2/2026 - 3/30/2027"), or that has a closing date
 *    from the source still ahead (validThrough / deadline): the employer has
 *    refreshed it.
 */

export const MAX_NEW_AGE_DAYS = 120
export const MAX_AGE_DAYS = 270

const DAY = 86_400_000

export interface StaleInput {
  /** The employer's posted date (this run's, else the stored one). */
  postedAt?: Date | null
  /** We hold this job and it is live. */
  held: boolean
  /** A multi-employer board that never takes ads down: held jobs use MAX_NEW_AGE_DAYS too. */
  strict?: boolean
  /** Title + description, for a current-season mention. */
  text?: string
  /** A closing date from the source (validThrough / deadline). */
  openUntil?: Date | null
}

export interface StaleVerdict {
  reason: 'posted too long ago'
  ageDays: number
  limitDays: number
}

const SEASON_WORD = String.raw`(?:winter(?:\s*season)?|winterseason|wintersaison|saison\s+(?:d['’]hiver|hivernale)|saison|stagione(?:\s+invernale)?|temporada(?:\s+de\s+invierno)?|ski\s+season|season)`
const MONTHS: Record<string, number> = {
  jan: 0, feb: 1, fév: 1, fev: 1, mar: 2, mär: 2, apr: 3, avr: 3, may: 4, mai: 4, jun: 5, jui: 5, jul: 6, aug: 7, aoû: 7, sep: 8, set: 8, oct: 9, okt: 9, nov: 10, dec: 11, déc: 11, dez: 11, dic: 11, gen: 0, giu: 5, lug: 6, ago: 7, ott: 9,
}
const MONTH_RE = String.raw`(jan(?:uary|vier)?|janv|gen(?:naio)?|feb(?:ruary|braio)?|f[ée]v(?:rier)?|mar(?:ch|s|zo)?|m[äa]rz|apr(?:il|ile)?|avr(?:il)?|may|mai|maggio|june?|juin|giu(?:gno)?|july?|juil(?:let)?|lug(?:lio)?|aug(?:ust)?|ao[ûu]t|ago(?:sto)?|sep(?:t|tember|tembre)?|set(?:tembre)?|oct(?:ober|obre)?|okt(?:ober)?|ott(?:obre)?|nov(?:ember|embre)?|dec(?:ember)?|d[ée]c(?:embre)?|dez(?:ember)?|dic(?:embre)?)`

function monthOf(word: string): number | undefined {
  const w = word.toLowerCase()
  if (w.startsWith('juil')) return 6
  if (w.startsWith('juin')) return 5
  return MONTHS[w.slice(0, 3)]
}

/**
 * Whether an ad names the current or coming season or a date still ahead.
 * "Current" winter: the one that started this year (from July) or last year
 * (January to June), i.e. 26/27 from July 2026 to June 2027.
 */
export function namesCurrentSeason(text: string, now = new Date()): string | null {
  if (!text) return null
  const y = now.getUTCFullYear()
  const winterStart = now.getUTCMonth() >= 6 ? y : y - 1
  const t = text.replace(/\s+/g, ' ')
  const hit = (re: RegExp, ok: (m: RegExpMatchArray) => boolean): string | null => {
    for (const m of t.matchAll(re)) if (ok(m)) return m[0]
    return null
  }
  // Season pairs: 2026/27, 26-27, 2026-2027, "Winter-2627" (Workday slugs)
  const pair = hit(/(?<!\d)(20)?(\d\d)\s*[/\-–]\s*(20)?(\d\d)(?!\d)|(?<!\d)(\d\d)(\d\d)(?=_|\b)/g, m => {
    const a = Number(m[2] ?? m[5]); const b = Number(m[4] ?? m[6])
    if (Number.isNaN(a) || Number.isNaN(b) || b !== a + 1) return false
    if (m[5] && !/winter|season|saison|-$/i.test(t.slice(Math.max(0, (m.index ?? 0) - 12), m.index))) return false
    return 2000 + a >= winterStart
  })
  if (pair) return pair
  // "winter season 2026", "Wintersaison 2026", "saison d'hiver 2026"
  const word = hit(new RegExp(`${SEASON_WORD}\\s*(20\\d\\d)(?!\\s*[/\\-–]\\s*(?:20)?\\d\\d)`, 'gi'), m => Number(m[1]) >= winterStart)
  if (word) return word
  // "summer 2027", "Sommer 2027"
  const summer = hit(/(?:summer|sommer(?:saison)?|estate|été)\s*(20\d\d)/gi, m => Number(m[1]) >= y)
  if (summer) return summer
  // "December 2026", "January 2027": a month not over yet
  const month = hit(new RegExp(`\\b${MONTH_RE}\\.?,?\\s+(20\\d\\d)\\b`, 'gi'), m => {
    const mo = monthOf(m[1]); const yr = Number(m[2])
    return mo !== undefined && Date.UTC(yr, mo + 1, 0) >= now.getTime() - DAY
  })
  if (month) return month
  // Numeric dates: any date in a later year; this year only when day-first
  // with dots (dd.mm.yyyy) and still ahead, since 12/02/2026 can be February.
  const numeric = hit(/\b(\d{1,2})([./-])(\d{1,2})\2(20\d\d)\b/g, m => {
    const yr = Number(m[4])
    if (yr > y) return true
    if (yr < y || m[2] !== '.') return false
    const d = Number(m[1]); const mo = Number(m[3]) - 1
    return mo >= 0 && mo < 12 && Date.UTC(yr, mo, d) >= now.getTime() - DAY
  })
  return numeric
}

/** Whether a posting's ad is too old to list (see the file comment). */
export function staleJob(input: StaleInput, now = new Date()): StaleVerdict | null {
  const at = input.postedAt
  if (!at || Number.isNaN(at.getTime())) return null
  const ageDays = Math.floor((now.getTime() - at.getTime()) / DAY)
  const limitDays = input.held && !input.strict ? MAX_AGE_DAYS : MAX_NEW_AGE_DAYS
  if (ageDays <= limitDays) return null
  if (input.openUntil && input.openUntil.getTime() > now.getTime()) return null
  if (input.text && namesCurrentSeason(input.text, now)) return null
  return { reason: 'posted too long ago', ageDays, limitDays }
}

/** Multi-employer boards whose ads are never taken down (held jobs use the ~4-month limit). */
export function strictAgeSource(id: string): boolean {
  return id.startsWith('board-')
}

/**
 * Sources George asked to keep live whatever their ads' age: Seiblishof
 * (Ischgl), whose ads still say "Winter 2025/2026" (George, 29 Dec 2026 18:51).
 */
const AGE_EXEMPT = new Set(['dir-seiblishof'])
export function ageExemptSource(id: string): boolean {
  return AGE_EXEMPT.has(id)
}
