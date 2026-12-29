/**
 * The date the employer posted a job (job_post.source_posted_at), as opposed
 * to the day SZN first saw it (created_at).
 *
 * Sources say it in many shapes: ISO strings, RFC 822 dates in RSS,
 * SuccessFactors' Java
 * "Sat Dec 19 08:00:00 UTC 2026", Workday's "Posted 3 Days Ago", and page text
 * like "Publiée le 02/11/2026". Everything goes through sanePostedAt(): a date
 * in the future or older than MAX_POSTED_AGE_DAYS (an evergreen posting from
 * 2017) is not believed, and the job falls back to the day we first saw it.
 */

/** Older than this (about 18 months) is an evergreen/recycled posting, not a real posted date. */
export const MAX_POSTED_AGE_DAYS = 548

import type { AdapterContext, RawPosting } from '../types.js'

const DAY = 86_400_000

const MONTHS: Record<string, number> = {
  jan: 0, january: 0, janvier: 0, januar: 0, janv: 0, enero: 0, gennaio: 0,
  feb: 1, february: 1, fevrier: 1, février: 1, februar: 1, fevr: 1, févr: 1, febrero: 1, febbraio: 1,
  mar: 2, march: 2, mars: 2, marz: 2, märz: 2, marzo: 2,
  apr: 3, april: 3, avril: 3, avr: 3, abril: 3, aprile: 3,
  may: 4, mai: 4, mayo: 4, maggio: 4,
  jun: 5, june: 5, juin: 5, juni: 5, junio: 5, giugno: 5,
  jul: 6, july: 6, juillet: 6, juil: 6, juli: 6, julio: 6, luglio: 6,
  aug: 7, august: 7, aout: 7, août: 7, agosto: 7,
  sep: 8, sept: 8, september: 8, septembre: 8, septiembre: 8, settembre: 8,
  oct: 9, october: 9, octobre: 9, oktober: 9, octubre: 9, ottobre: 9,
  nov: 10, november: 10, novembre: 10, noviembre: 10,
  dec: 11, december: 11, decembre: 11, décembre: 11, dezember: 11, diciembre: 11, dicembre: 11,
}

function utc(y: number, m: number, d: number, h = 0, min = 0): Date | undefined {
  if (y < 100) y += 2000
  if (m < 0 || m > 11 || d < 1 || d > 31 || y < 2000 || y > 2100) return undefined
  const t = new Date(Date.UTC(y, m, d, h, min))
  return t.getUTCDate() === d ? t : undefined
}

/**
 * Parse a source's date string. Returns undefined for anything it can't read
 * with confidence (never guesses a month/day order it can't tell apart).
 * `dayFirst` (default true, European sources): how to read 02/11/2026.
 */
export function parsePostedDate(input: unknown, opts: { dayFirst?: boolean } = {}): Date | undefined {
  if (input instanceof Date) return Number.isNaN(input.getTime()) ? undefined : input
  if (typeof input === 'number') return input > 1e11 ? new Date(input) : input > 1e9 ? new Date(input * 1000) : undefined
  if (typeof input !== 'string') return undefined
  const s = input.trim()
  if (!s) return undefined

  // ISO 8601 (2026-12-01, 2026-12-01T10:00:00Z, 2026-12-01 10:00:00 +0100)
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?\s*(Z|[+-]\d{2}:?\d{2})?)?$/i)
  if (m) {
    if (!m[4]) return utc(+m[1], +m[2] - 1, +m[3])
    const iso = `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6] ?? '00'}${m[7] ? m[7].replace(/^([+-]\d{2})(\d{2})$/, '$1:$2') : 'Z'}`
    const d = new Date(iso)
    return Number.isNaN(d.getTime()) ? undefined : d
  }
  // Java toString (SuccessFactors microdata): "Sat Dec 19 08:00:00 UTC 2026"
  m = s.match(/^\w{3}\s+(\w{3})\s+(\d{1,2})\s+(\d{2}):(\d{2}):\d{2}\s+(?:UTC|GMT)\s+(\d{4})$/i)
  if (m && MONTHS[m[1].toLowerCase()] !== undefined) return utc(+m[5], MONTHS[m[1].toLowerCase()], +m[2], +m[3], +m[4])
  // Numeric dates: 02/11/2026, 2.11.2026, 02-11-26
  m = s.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{2}|\d{4})$/)
  if (m) {
    const a = +m[1], b = +m[2]
    const dayFirst = a > 12 ? true : b > 12 ? false : (opts.dayFirst ?? true)
    return dayFirst ? utc(+m[3], b - 1, a) : utc(+m[3], a - 1, b)
  }
  // RFC 822 / a full date-time Date understands with an explicit zone
  if (/(\bGMT|\bUTC|[+-]\d{4})\b/.test(s)) {
    const d = new Date(s)
    if (!Number.isNaN(d.getTime())) return d
  }
  // "19 December 2026", "19. Dezember 2026", "1er décembre 2026", "Dec 19, 2026", "December 19 2026"
  const words = s.toLowerCase().replace(/(\d)(st|nd|rd|th|er)\b/g, '$1').replace(/[.,]/g, ' ').replace(/\s+/g, ' ').trim()
  m = words.match(/(?:^|\s)(\d{1,2}) ([a-zéûä]+) (\d{4})(?:\s|$)/)
  if (m && MONTHS[m[2]] !== undefined) return utc(+m[3], MONTHS[m[2]], +m[1])
  m = words.match(/(?:^|\s)([a-zéûä]+) (\d{1,2}) (\d{4})(?:\s|$)/)
  if (m && MONTHS[m[1]] !== undefined) return utc(+m[3], MONTHS[m[1]], +m[2])
  return undefined
}

/**
 * Workday's listing text and similar relative phrases, read against the
 * moment we scraped them: "Posted Today", "Posted Yesterday", "Posted 3 Days
 * Ago", "il y a 2 jours", "vor 5 Tagen", "2 weeks ago". Open-ended buckets
 * ("Posted 30+ Days Ago") give no date.
 */
export function parseRelativePosted(text: string | undefined, now: Date): Date | undefined {
  if (!text) return undefined
  const s = text.toLowerCase().replace(/\s+/g, ' ').trim()
  if (/\d+\s*\+/.test(s)) return undefined
  const startOfDay = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
  const daysAgo = (n: number) => new Date(startOfDay - n * DAY)
  if (/\b(today|aujourd'hui|aujourd’hui|heute|oggi|hoy|just now|il y a quelques heures|\d+ (hours?|heures?|stunden?|minutes?) ago)\b/.test(s)) return daysAgo(0)
  if (/\b(yesterday|hier|gestern|ieri|ayer)\b/.test(s)) return daysAgo(1)
  const m = s.match(/(\d+)\s*(days?|jours?|tagen?|giorni|días?|dias?|weeks?|semaines?|wochen?|settimane|semanas?|months?|mois|monate?n?)\b/)
  if (!m || !/\b(ago|il y a|vor|fa|hace|posted|publié|publiée)\b/.test(s)) return undefined
  const n = +m[1]
  const unit = m[2]
  if (/^(week|semaine|woche|settiman|semana)/.test(unit)) return daysAgo(n * 7)
  if (/^(month|mois|monat)/.test(unit)) return daysAgo(n * 30)
  return daysAgo(n)
}

/**
 * The posted date to believe, or undefined. Not in the future (a day of slack
 * for time zones) and not older than MAX_POSTED_AGE_DAYS.
 */
export function sanePostedAt(d: Date | undefined, now: Date): Date | undefined {
  if (!d || Number.isNaN(d.getTime())) return undefined
  const t = d.getTime()
  if (t > now.getTime() + DAY) return undefined
  if (t < now.getTime() - MAX_POSTED_AGE_DAYS * DAY) return undefined
  return d
}

/**
 * Whether a newly read posted date should replace the stored one. The stored
 * date never moves forward (a repost or a re-scrape doesn't make a job newer);
 * an earlier date replaces it only when it is clearly earlier (36 h), so
 * relative "3 days ago" rounding can't nudge it about from run to run.
 */
export function postedAtChange(stored: Date | null | undefined, next: Date | undefined): Date | undefined {
  if (!next) return undefined
  if (!stored) return next
  return next.getTime() < stored.getTime() - 36 * 3_600_000 ? next : undefined
}

/** The labels a job page puts before its posted date, in the languages our sources use. */
const POSTED_LABEL = /(?:date posted|posted on|posted|date de publication|publi[ée]e? le|publi[ée]e?|mise en ligne le|ver[öo]ffentlicht am|ver[öo]ffentlicht|online seit|pubblicato il|pubblicato|publicado el|publicado|publiceringsdatum|publicerad|julkaistu|reference date)\s*[:\-–]?\s*/i

/**
 * A job page's own posted date: schema.org datePosted (JSON-LD or microdata),
 * else a labelled date in the page text ("Publiée le 02/11/2026", "Posted on
 * 12 Dec 2026", "Posted 3 days ago"). `ldDatePosted` is the JSON-LD value when
 * the caller already parsed it.
 */
export function postedFromHtml(html: string, now: Date, ldDatePosted?: string): Date | undefined {
  const fromLd = parsePostedDate(ldDatePosted)
  if (fromLd) return fromLd
  const ld = html.match(/"datePosted"\s*:\s*"([^"]+)"/)?.[1]
  const a = parsePostedDate(ld)
  if (a) return a
  const micro = html.match(/itemprop=["']datePosted["'][^>]*?(?:content|datetime)=["']([^"']+)["']/i)?.[1]
    ?? html.match(/(?:content|datetime)=["']([^"']+)["'][^>]*itemprop=["']datePosted["']/i)?.[1]
  const b = parsePostedDate(micro)
  if (b) return b
  // Labelled text. Only the visible text, never scripts or "Reference Date" of a requisition.
  const text = html
    .replace(/<(script|style|noscript)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;|&#160;/g, ' ')
    .replace(/\s+/g, ' ')
  for (const m of text.matchAll(new RegExp(POSTED_LABEL.source + '(.{0,40})', 'gi'))) {
    const label = m[0].slice(0, m[0].length - m[1].length).toLowerCase()
    if (/reference date/.test(label)) continue
    const rest = m[1]
    const rel = parseRelativePosted(`posted ${rest.slice(0, 30)}`, now)
    if (rel && /ago|il y a|vor|today|yesterday|aujourd|hier|heute|gestern/i.test(rest.slice(0, 30))) return rel
    const date = rest.match(/^(\d{1,2}[./-]\d{1,2}[./-]\d{2,4}|\d{4}-\d{2}-\d{2}|\d{1,2}(?:st|nd|rd|th|er)?\.? [A-Za-zéûä]+\.? \d{4}|[A-Za-z]+\.? \d{1,2},? \d{4})/)?.[1]
    const d = parsePostedDate(date)
    if (d) return d
  }
  return undefined
}

/**
 * For feeds whose listing carries no date (Vail's SuccessFactors feed,
 * Pinpoint): read the job page of each posting that still needs one
 * (ctx.needsPostedAt) and take its datePosted, within ctx.detailBudget page
 * requests. Without ctx.needsPostedAt (unit tests) no
 * page is requested. Postings the season gate would drop are skipped.
 */
export async function probePostedDates(list: RawPosting[], ctx: AdapterContext, now = new Date()): Promise<number> {
  if (!ctx.needsPostedAt) return 0
  let budget = ctx.detailBudget
  let read = 0
  for (const p of list) {
    if (budget <= 0) break
    if (p.postedAt || !ctx.needsPostedAt(p.url) || !(ctx.relevant?.(p) ?? true)) continue
    budget--
    try {
      const html = await ctx.http.text(p.url)
      p.postedAt = postedFromHtml(html, now)
      p.postedChecked = true
      read++
    } catch { /* tried again next run */ }
  }
  return read
}
