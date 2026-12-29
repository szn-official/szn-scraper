// The language a job ad is written in (29 Dec 2026).
//
// Deterministic and cheap: counts short function words ("the", "und", "pour",
// "della", ...) that are frequent in one language and rare in the others,
// over the title and the cleaned description. Run at scrape/backfill time
// (scrapers/db.ts) and stored in job_post.language; never per request.
//
// Rules:
//   - English unless another language clearly leads: a few hits, a real
//     share of the words, and at least twice English's hits. So an English
//     ad that names "Val d'Isère" or "Chef de partie" stays English, and a
//     bilingual ad with a full English version reads as English (a reader
//     can follow it).
//   - Words shared by two languages ("de", "la", "en", "con", "des", "per")
//     are left out of every list.
//
// Not the same thing as lib/matching.ts AD_LANGUAGES, which finds ads that
// ASK for a language ("fluent French"); both are kept.

export const JOB_LANGUAGES = ['en', 'fr', 'de', 'it', 'es', 'nl', 'pt', 'no', 'sv', 'fi', 'hr', 'el', 'ja'] as const
export type JobLanguage = (typeof JOB_LANGUAGES)[number]

export const LANGUAGE_NAMES: Record<JobLanguage, string> = {
  en: 'English',
  fr: 'French',
  de: 'German',
  it: 'Italian',
  es: 'Spanish',
  nl: 'Dutch',
  pt: 'Portuguese',
  no: 'Norwegian',
  sv: 'Swedish',
  fi: 'Finnish',
  hr: 'Croatian',
  el: 'Greek',
  ja: 'Japanese',
}

export function isJobLanguage(v: unknown): v is JobLanguage {
  return typeof v === 'string' && (JOB_LANGUAGES as readonly string[]).includes(v)
}

const WORDS: Record<JobLanguage, string> = {
  en: 'the and of to with for you your our we are is will be this that have has from they their who which would can it by or if all about into what while been were us must',
  fr: 'le les des et est une pour dans vous nous avec aux votre vos notre nos qui cette ces être êtes avez sont sur au ou pas sera ainsi également poste vos afin chez leur selon tout toute',
  de: 'der die das und ist mit für sie wir ein eine einen einem dem den auf zu von im bei nicht auch oder unsere unser unseren ihre ihr dich dein deine werden wird sind haben wie nach über sowie bist hast zur zum uns sich',
  it: 'di che del della delle dei degli nel nella alla alle sono gli essere siamo nostro nostra nostri anche più ed ai dal dalla sul sulla questo questa presso ci lavoro offriamo cerchiamo',
  es: 'el los las y por para su sus más nuestro nuestra nuestros también estamos buscamos ofrecemos muy está equipo trabajo',
  nl: 'het een van voor met zijn wij jij onze niet bij ook naar wordt worden jouw heeft hebben',
  pt: 'não dos em ao você são também pela pelo uma seu sua nossa nosso trabalho os',
  // Norwegian (Danish reads as Norwegian) and Swedish: Norwegian ski resorts and lodges (SkiStar, Hemsedal).
  no: 'og ikke er til deg skal gjennom ønsker søknad jobbe stilling også vil hos oss våre innen',
  sv: 'och inte är att för dig ska samt söker tjänst arbeta också även kommer hos oss',
  // Finnish: Lapland resorts (Saariselkä, Kakslauttanen).
  fi: 'ja on ovat että tai sinä olet meidän meille olla kanssa myös sekä jos voit haemme etsimme työ työtä',
  // Croatian: Sunsail/Travelopia bases on the Adriatic. ASCII words only, so an ad
  // whose accents arrive garbled ("pruÅ¾iti") still reads as Croatian.
  hr: 'i je su se za od da kao ili smo ste koji koja koje kojih nas vas biti bit ali sa prema tijekom rad posao iz ne nam',
  // Greek and Japanese are found by their script (scriptLanguage), not by words.
  el: '',
  ja: '',
}

/** word -> language (each word belongs to one language only). */
const LEXICON: Map<string, JobLanguage> = (() => {
  const m = new Map<string, JobLanguage>()
  const dup = new Set<string>()
  for (const lang of JOB_LANGUAGES) {
    for (const w of WORDS[lang].split(/\s+/)) {
      if (!w) continue
      if (m.has(w) && m.get(w) !== lang) dup.add(w)
      else m.set(w, lang)
    }
  }
  for (const w of dup) m.delete(w)
  return m
})()

/** Plain text of the first `max` characters' worth of an HTML or text ad. */
export function plainText(s: string | null | undefined, max = 6000): string {
  if (!s) return ''
  return s
    .slice(0, max * 2)
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Math.min(Number(n), 0x10ffff)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n: string) => String.fromCodePoint(Math.min(parseInt(n, 16), 0x10ffff)))
    .replace(/&([a-z])(acute|grave|circ|uml|cedil|tilde);/gi, (_, c: string, k: string) => {
      const mark = { acute: '\u0301', grave: '\u0300', circ: '\u0302', uml: '\u0308', cedil: '\u0327', tilde: '\u0303' }[k.toLowerCase()] ?? ''
      return (c + mark).normalize('NFC')
    })
    .replace(/&szlig;/gi, 'ß')
    .replace(/&[a-z]+;/gi, ' ')
    .slice(0, max)
}

export type LanguageScore = { language: JobLanguage; words: number; hits: Record<JobLanguage, number> }

/** Function-word hits per language over a text (lower-cased words, elisions split). */
export function languageScores(text: string): LanguageScore {
  const hits = Object.fromEntries(JOB_LANGUAGES.map((l) => [l, 0])) as Record<JobLanguage, number>
  let words = 0
  // Letters (any script), apostrophes inside words: "l'équipe" -> "l'", "équipe".
  const re = /[\p{L}]+(?:['’][\p{L}]+)*/gu
  for (const m of text.toLowerCase().matchAll(re)) {
    let w = m[0]
    words++
    const ap = w.search(/['’]/)
    if (ap > 0) {
      const head = w.slice(0, ap)
      // French elisions: d'expérience, qu'il, l'équipe, n'hésitez (Italian l'/un' also elide, so only d'/qu'/n' count).
      if (head === 'd' || head === 'qu' || head === 'n') hits.fr++
      w = w.slice(ap + 1)
    }
    const lang = LEXICON.get(w)
    if (lang) hits[lang]++
  }
  let best: JobLanguage = 'en'
  for (const l of JOB_LANGUAGES) if (l !== 'en' && hits[l] > (best === 'en' ? 0 : hits[best])) best = l
  return { language: best, words, hits }
}

/**
 * Greek or Japanese by their script: the share of letters written in it.
 * Han characters count for Japanese only when there is kana too (a Japanese
 * ad mixes them; Han alone could be Chinese, which no source posts yet).
 */
export function scriptLanguage(text: string): { language: 'el' | 'ja' | null; share: number } {
  const count = (re: RegExp) => text.match(re)?.length ?? 0
  const letters = count(/\p{L}/gu)
  if (!letters) return { language: null, share: 0 }
  const greek = count(/[\u0370-\u03ff\u1f00-\u1fff]/g)
  const kana = count(/[\u3040-\u30ff\u31f0-\u31ff\uff66-\uff9f]/g)
  const han = kana > 0 ? count(/[\u3400-\u4dbf\u4e00-\u9fff]/g) : 0
  const ja = (kana + han) / letters
  const el = greek / letters
  if (el > 0 && el >= ja) return { language: 'el', share: el }
  if (ja > 0) return { language: 'ja', share: ja }
  return { language: null, share: 0 }
}

/**
 * The ad's language: 'en' unless another language clearly leads (see the
 * file comment). Title and description together; the description is the
 * cleaned HTML when there is one.
 */
export function detectLanguage(title: string | null | undefined, description: string | null | undefined): JobLanguage {
  const text = `${plainText(title, 300)}\n${plainText(description)}`
  // Mostly written in another script: that language (an English title on a Greek ad is still a Greek ad).
  const script = scriptLanguage(text)
  if (script.language && script.share >= 0.4) return script.language
  const s = languageScores(text)
  if (s.language === 'en') return 'en'
  const top = s.hits[s.language]
  const en = s.hits.en
  // Too little text to tell (a title and a line): stay English.
  if (top < 4) return 'en'
  if (top / Math.max(1, s.words) < 0.05) return 'en'
  if (top < 2 * en) return 'en'
  return s.language
}

/** "In French" for a non-English job, else null (the job card and page label). */
export function languageLabel(lang: string | null | undefined): string | null {
  if (!isJobLanguage(lang) || lang === 'en') return null
  return `In ${LANGUAGE_NAMES[lang]}`
}

/** Google Translate's text box takes at most 5,000 characters. */
const TRANSLATE_MAX_CHARS = 4800
/** Google answers 400 once the whole URL passes ~16 KB; keep the encoded text well under it. */
const TRANSLATE_MAX_ENCODED = 12000

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'" }

/** The job's stored HTML (description_clean) as plain text with paragraph breaks and bullets. */
export function jobHtmlToText(html: string | null | undefined): string {
  if (!html) return ''
  return html
    .replace(/<\s*(script|style)[^>]*>[\s\S]*?<\/\s*\1\s*>/gi, '')
    .replace(/<\s*li[^>]*>/gi, '\n• ')
    .replace(/<\s*br\s*\/?>/gi, '\n')
    .replace(/<\/\s*(p|div|li|ul|ol|h[1-6]|tr|section|dl|dt|dd|blockquote)\s*>/gi, '\n')
    .replace(/<\s*(p|div|h[1-6]|ul|ol|tr|section|dl|blockquote)[^>]*>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+|#39);/gi, (m, e: string) => {
      const k = e.toLowerCase()
      if (k in ENTITIES) return ENTITIES[k]
      if (k.startsWith('#x')) return String.fromCodePoint(parseInt(k.slice(2), 16))
      if (k.startsWith('#')) return String.fromCodePoint(parseInt(k.slice(1), 10))
      return m
    })
    .replace(/[ \t\u00a0]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/\n\n(?=• )/g, '\n')
    .trim()
}

function fits(text: string): boolean {
  return text.length <= TRANSLATE_MAX_CHARS && encodeURIComponent(text).length <= TRANSLATE_MAX_ENCODED
}

/** Longest start of `text` that fits, cut at a paragraph, then a sentence, then a word, with "…". */
function clip(text: string): string {
  if (fits(text)) return text
  // Upper bound by characters first, then shrink until the encoded form fits too.
  let n = Math.min(text.length, TRANSLATE_MAX_CHARS - 1)
  while (n > 0 && !fits(text.slice(0, n) + '…')) n = Math.floor(n * 0.9)
  const head = text.slice(0, n)
  const cut = Math.max(head.lastIndexOf('\n'), head.search(/[.!?。]\s[^.!?。]*$/) + 1)
  const at = cut > n * 0.6 ? cut : Math.max(head.lastIndexOf(' '), Math.floor(n * 0.6))
  return head.slice(0, at).trimEnd() + ' …'
}

/**
 * Google Translate with our own cleaned text (title + description) pasted in,
 * into English: opens instantly, with none of the employer site's chrome,
 * cookie walls or Google's site-proxy delays (29 Dec 2026). Long ads are
 * clipped to what Google takes. Null when the ad is English or has no text.
 */
export function googleTranslateTextHref(
  title: string | null | undefined,
  html: string | null | undefined,
  lang: string | null | undefined,
): string | null {
  if (!isJobLanguage(lang) || lang === 'en') return null
  const body = jobHtmlToText(html)
  if (!body) return null
  const text = clip([title?.trim(), body].filter(Boolean).join('\n\n'))
  return `https://translate.google.com/?sl=${lang}&tl=en&text=${encodeURIComponent(text)}&op=translate`
}

/**
 * Google Translate's view of the employer's own listing, into English, for a
 * non-English ad (the job page's "Translate to English"). Null when the ad is
 * English or there is no public http(s) listing to point at.
 */
export function googleTranslateHref(sourceUrl: string | null | undefined, lang: string | null | undefined): string | null {
  if (!isJobLanguage(lang) || lang === 'en' || !sourceUrl) return null
  let u: URL
  try {
    u = new URL(sourceUrl.trim())
  } catch {
    return null
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null
  return `https://translate.google.com/translate?sl=${lang}&tl=en&u=${encodeURIComponent(u.toString())}`
}
