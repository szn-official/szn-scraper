/**
 * Postings that are still on an employer's site but not open: the team is
 * full, applications have closed, or recruitment reopens later. SZN never
 * lists those (George, 29 Dec 2026: "very important to not skew jobs that are
 * full or not actively hiring"). Used for every source, not just careers pages.
 *
 * Deliberately NOT closed:
 *  - a season that hasn't started but is hiring now ("summer 2027 roles, apply now");
 *  - a waitlist / talent pool that still takes applications for named roles
 *    (Rhythm "General Store Roles Waitlist": "a handful left to fill");
 *  - "posting will remain open until all positions are filled" (Brimacombe);
 *  - a waitlist as a duty of the job ("manage waitlists and reservations").
 */

const MONTH = '(?:january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sept?|oct|nov|dec)'

/** The employer says the role or the team is full / closed / not hiring now. */
const CLOSED_PHRASES: Array<[string, RegExp]> = [
  ['fully recruited', /\b(?:we are |we're |we have |we've )?(?:now |currently )?fully (?:recruited|staffed)\b/i],
  ['positions filled', /(?<!(?:until|when|once|till) (?:all )?(?:the )?)\b(?:all (?:of )?(?:our |the |these )?)?(?:positions|roles|vacancies|places|spots) (?:have (?:now )?been|are(?: now)?(?: all)?) filled\b/i],
  ['position filled', /(?<!(?:until|when|once|till) (?:the )?)\b(?:this |the )?(?:position|role|vacancy|job) (?:has (?:now )?been|is(?: now)?) filled\b|\b(?:position|vacancy|role) filled\b(?! by)/i],
  ['applications closed', /\bapplications? (?:are |is |have |has )?(?:now )?closed\b|\b(?:recruitment|hiring|the application (?:process|window)) (?:is |has )?(?:now )?(?:closed|finished|complete|over)\b|\bclosing date has (?:now )?passed\b/i],
  ['no longer accepting', /\b(?:no longer|not (?:currently |presently )?) accepting (?:any )?(?:new )?applications\b|\bwe are not (?:currently |presently )?(?:hiring|recruiting)\b|\bnot (?:currently|presently) (?:hiring|recruiting)\b|\bno (?:current|open) (?:vacancies|positions|roles)\b|\bthere are (?:currently )?no (?:vacancies|open positions|positions available)\b/i],
  ['posting expired', /\bthis (?:job|vacancy|posting|listing|position|advert) (?:has (?:now )?)?(?:expired|closed|been closed|is (?:now )?closed|is no longer available)\b/i],
  ['recruitment reopens later', new RegExp(`\\b(?:recruitment|applications?|hiring) (?:will (?:re-?)?open|re-?opens?|opens? again|starts? again|resumes?|recruitment opens?) (?:in|from|on|during)? ?(?:early |mid |late |mid-)?${MONTH}\\b`, 'i')],
  // French / German / Italian / Spanish / Japanese
  ['fully recruited', /(?<!\p{L})(?:offre|poste|annonce) (?:est )?(?:pourvu|pourvue|clôturée|expirée)(?!\p{L})|(?<!\p{L})recrutement (?:est )?(?:terminé|clos|clôturé|complet)(?!\p{L})|(?<!\p{L})candidatures (?:sont )?(?:closes|clôturées)(?!\p{L})|(?<!\p{L})nous ne recrutons plus(?!\p{L})|(?<!\p{L})we have now filled(?!\p{L})/iu],
  ['fully recruited', /(?<!\p{L})(?:stelle|position) (?:ist )?(?:bereits )?(?:besetzt|vergeben)(?!\p{L})|(?<!\p{L})bereits besetzt(?!\p{L})|(?<!\p{L})bewerbungs(?:phase|frist|zeitraum) (?:ist )?(?:beendet|abgelaufen|vorbei)(?!\p{L})|(?<!\p{L})wir sind (?:bereits )?komplett(?!\p{L})/iu],
  ['fully recruited', /(?<!\p{L})posizione (?:è )?(?:già )?(?:stata )?(?:coperta|chiusa)(?!\p{L})|(?<!\p{L})candidature (?:sono )?chiuse(?!\p{L})|(?<!\p{L})vacante cubierta(?!\p{L})|(?<!\p{L})plazas? cubiertas?(?!\p{L})|(?<!\p{L})proceso (?:de selección )?(?:cerrado|finalizado)(?!\p{L})/iu],
  ['fully recruited', /募集(?:は|を)?終了|締め?切りました|定員に達し/],
]

export interface ClosedCheck {
  /** Why it isn't open, in a few words; null when it reads as open. */
  reason: string | null
  /** The text that decided it (for logs and the DB note). */
  evidence?: string
}

/** Whether a posting's own words say it is full, closed or not hiring now. */
export function closedLanguage(title: string, text: string): ClosedCheck {
  const t = `${title}\n${text}`
  for (const [reason, re] of CLOSED_PHRASES) {
    const m = re.exec(t)
    if (m) return { reason, evidence: snippet(t, m.index, m[0].length) }
  }
  return { reason: null }
}

const MONTHS: Record<string, number> = {
  jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11,
}
const monthIndex = (m: string) => MONTHS[m.slice(0, 3).toLowerCase()]

/** "June – October 2026", "1st of December 2025 until 14th of April 2026", "May to September 2026". */
const SEASON_RANGE = new RegExp(
  `\\b(?:\\d{1,2}(?:st|nd|rd|th)?\\s+(?:of\\s+)?)?(${MONTH})\\.?(?:\\s+(20\\d\\d))?\\s*(?:–|-|—|to|until|till|through)\\s*(?:\\d{1,2}(?:st|nd|rd|th)?\\s+(?:of\\s+)?)?(${MONTH})\\.?,?\\s+(20\\d\\d)\\b`,
  'gi',
)

/**
 * A posting whose stated working season is wholly over ("Season: June –
 * October 2026" read in December 2026), with nothing on it about a later
 * season. A future or current season, or any mention of next year, keeps it.
 */
export function seasonOver(text: string, now = new Date()): ClosedCheck {
  const nextYear = now.getUTCFullYear() + 1
  // Any later year or the current/next season named anywhere: treat as current.
  const yy = String(nextYear).slice(2)
  const cur = String(now.getUTCFullYear()).slice(2)
  if (new RegExp(`\\b(?:${nextYear}|${nextYear + 1})\\b|\\b(?:20)?${cur}\\s*[/\\-–]\\s*(?:20)?${yy}\\b`).test(text)) return { reason: null }
  let ends: Date | null = null
  let ev: string | undefined
  for (const m of text.matchAll(SEASON_RANGE)) {
    const end = monthIndex(m[3])
    const year = Number(m[4])
    if (end === undefined || !year) continue
    const endAt = new Date(Date.UTC(year, end + 1, 0)) // last day of the end month
    if (!ends || endAt > ends) {
      ends = endAt
      ev = snippet(text, m.index ?? 0, m[0].length)
    }
  }
  if (!ends) return { reason: null }
  // Over for more than a month: a season that ended last week may still be a live repost.
  return ends.getTime() < now.getTime() - 30 * 86_400_000 ? { reason: 'season over', evidence: ev } : { reason: null }
}

/**
 * Closed language first, then a stated season that is over. A future closing
 * date from the source (openUntil) beats old season text: Kempinski Bansko's
 * Commis still read "winter season 1 Dec 2025 – 14 Apr 2026" on 29 Dec 2026
 * with applications open until 31 Dec 2026.
 */
export function closedPosting(title: string, text: string, now = new Date(), opts: { openUntil?: Date } = {}): ClosedCheck {
  const c = closedLanguage(title, text)
  if (c.reason) return c
  if (opts.openUntil && opts.openUntil.getTime() > now.getTime()) return { reason: null }
  return seasonOver(`${title}\n${text}`, now)
}

function snippet(t: string, at: number, len: number): string {
  return t.slice(Math.max(0, at - 60), at + len + 60).replace(/\s+/g, ' ').trim()
}
