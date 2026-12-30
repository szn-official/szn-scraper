/**
 * "This job is filled" in a Facebook group post (30 Dec 2026, George 22:22
 * GMT: archive a published Facebook job early when its post shows it has
 * been filled; the 21-day expiry stays).
 *
 * When a scraper run reads a post again whose candidate is already
 * published, findFilled() looks for a filled marker in
 *   - the post's text, counting only wording that was NOT in the text we
 *     stored when it was published (so "positions to be filled" in the
 *     original offer never fires, an edit "EDIT: position filled" does), and
 *   - the comments Facebook shows under it (topComments).
 *
 * Conservative on purpose: a false close takes a live job down. A phrase
 * never counts inside a question ("is the position filled?"), after a
 * negation or a condition ("not yet filled", "pas encore pourvu", "noch
 * nicht vergeben", "once the role is filled", "hope you found someone"), or
 * when it reads as something else ("filled in the form", "taken the leap",
 * "à pourvoir", "pourvu que", "je ne suis plus disponible").
 * A text that also says it is still hiring ("chef filled, still looking for
 * a KP") never closes the job: one role of several.
 * "thanks all" / "merci à tous" alone never closes a job: posters write it
 * for "thanks, lots of replies". It only counts as part of "filled, thanks
 * all" or "taken - thanks all".
 *
 * Languages: English, French, German, Italian (the groups' languages).
 */

export interface FilledMatch {
  /** The words that matched, as they appear (folded: lower case, no accents), at most 80 characters. */
  phrase: string
  /** Where: the post's (edited) text or a comment under it. */
  source: 'post' | 'comment'
  /** Which rule fired, for the log and the tests. */
  rule: string
}

type Rule = { name: string; re: RegExp; only?: 'comment-whole' | 'start' }

/** End of a clause after the marker: punctuation, end, an emoji, or "thanks…". */
const END = String.raw`(?=\s*(?:$|[.!,;:)\]*•|/\-–—]|\p{Extended_Pictographic}|thanks?\b|thank you|thx|sorry|merci|danke|grazie))`
const NOUN_EN = String.raw`(?:position|positions|role|roles|job|jobs|vacancy|vacancies|spot|spots|place|places|offer|post)`

const RULES: Rule[] = [
  // "position filled", "the role has now been filled", "jobs are all taken"
  { name: 'en: <role> filled', re: new RegExp(String.raw`\b${NOUN_EN}\s+(?:(?:is|are|has|have|now|already|been|all|just|officially)\s+){0,4}(filled|taken)${END}`, 'u') },
  // "now filled", "has been filled", "all taken" (the role said before)
  { name: 'en: now filled', re: new RegExp(String.raw`\b(?:(?:is|are|been|now|all|already)\s+){1,3}(?:filled|taken)${END}`, 'u') },
  // "FILLED - Chalet host…", "Update: filled", "**TAKEN**" at the start of an edited post or a comment
  { name: 'en: filled tag', re: new RegExp(String.raw`^[^a-z0-9]*(?:(?:update|edit|edited)\s*[:\-–—]?\s*)?(?:position\s+|job\s+|role\s+)?(?:filled|taken)${END}`, 'u'), only: 'start' },
  { name: 'en: no longer available', re: /\bno longer (?:available|hiring|recruiting|looking for (?:anyone|someone|staff))\b/u },
  { name: 'en: found someone', re: /\b(?:we(?:'ve| have)?|i(?:'ve| have)?|have|has|now|already|just)\s+(?:(?:now|already|just)\s+)?found (?:someone|somebody|our (?:new )?\w+|the right (?:person|candidate))\b/u },
  { name: 'en: found someone', re: /^[^a-z0-9]*(?:thanks?(?: (?:all|everyone|you))?[^a-z0-9]+)?found (?:someone|somebody)\b/u },
  // French: "poste pourvu", "c'est pourvu", "postes pourvus" (never "à pourvoir", "pourvu que")
  { name: 'fr: pourvu', re: /\bpourvue?s?\b(?!\s+qu)/u },
  { name: 'fr: plus disponible', re: /\b(?:poste|postes|offre|offres|annonce|place|places|job|jobs)\b[^.!?\n]{0,30}\bplus disponibles?\b|\b(?:n'?est|ne sont)\s+plus disponibles?\b/u },
  { name: 'fr: trouve', re: /\b(?:on a|nous avons|c'est bon,? on a)\s+trouve\b(?!\s+(?:un|une|des|du|le|la|mon|ma)\s+(?:logement|appart\w*|chambre|travail|emploi|job|saison|poste))/u },
  // German: "Stelle ist vergeben", "bereits vergeben"
  { name: 'de: vergeben', re: /\b(?:stelle|stellen|job|jobs|platz|position|ist|sind|bereits|schon|leider|inzwischen)\s+(?:\w+\s+){0,2}vergeben\b/u },
  // Italian: "abbiamo trovato", "trovato qualcuno"
  { name: 'it: trovato', re: /\babbiamo (?:gia )?trovato\b|\btrovato (?:qualcuno|la persona|il candidato|la candidata)\b|\bposizione (?:e )?(?:stata )?(?:coperta|occupata)\b/u },
  // A comment that is only the word: "Filled", "Taken!", "Vergeben", "Pourvu 🙏"
  { name: 'whole: filled', re: /^[^a-z0-9]*(?:filled|taken|job filled|position filled|pourvue?s?|vergeben|trovato)[^a-z0-9]*$/u, only: 'comment-whole' },
]

/** A negation or a condition shortly before the match: "not yet", "pas encore", "noch nicht", "once", "hope". */
const GUARD_BEFORE = /\b(?:not|n't|never|yet|still|unless|until|once|when|if|whether|hope|hoping|hopefully|wish|before|soon|might|may|will|would|could|should|pas|jamais|encore|toujours|si|quand|lorsque|avant|non|nicht|kein|keine|noch|wenn|falls|sobald|bis|se|ancora|appena|quando|prima)\b[^.!?\n]{0,25}$/u
/** Words right after the marker that make it something else: "filled in", "taken the leap". */
const GUARD_AFTER = /^\s*(?:in|out|up|with|by|on|off|over|a|an|the|my|our|your|his|her|their|care|part|into|from|for|at|to|this|that|it)\b/u

/** Lower case, accents and curly quotes folded, spacing collapsed (the text the rules read). */
export function foldForFilled(text: string): string {
  return text.normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[\u2018\u2019\u02bc`´]/g, "'").toLowerCase().replace(/[ \t\u00a0]+/g, ' ').trim()
}

/** Clauses that are not questions: split on sentence ends and new lines; drop any with a "?" or that opens like one. */
function statements(folded: string): string[] {
  return folded.split(/(?<=[.!?\n])\s*|\n+/u).map(s => s.trim()).filter(Boolean)
    .filter(s => !s.includes('?') && !QUESTION_START.test(s))
}
const QUESTION_START = /^(?:(?:is|are|was|were|did|do|does|any|anyone|anybody|still|est-ce|ist|sind|e)\b|(?:has|have)\s+(?:the|it|this|that|you|u|anyone|someone|somebody|they|he|she)\b)/u
/** "my weekends are all taken", "je ne suis plus disponible": about the writer, not the job. */
const PERSONAL_BEFORE = /\b(?:i|i'm|im|me|my|mine|je|j'|mes|mon|ma|ich|mein|meine|io|mio|mia|miei)\b|\bj'/u
/** …unless the clause names the job: "the role I advertised has now been filled". */
const JOB_NOUN = /\b(?:position|role|job|vacancy|spot|offer|poste|offre|annonce|stelle|platz|posizione|lavoro)s?\b/u
const PERSONAL_RULES = new Set(['en: now filled', 'fr: plus disponible', 'de: vergeben'])

/** One role of several filled: "chef position filled, still looking for a KP" leaves the job up. */
const STILL_HIRING = /\b(?:still|also)\s+(?:looking|hiring|recruiting|searching|seeking|need(?:ing)?|require|open|available)\b|\bremaining (?:position|role)s?\b|\b(?:toujours|encore)\s+(?:a la recherche|besoin|disponibles?|ouverts?)\b|\b(?:recherchons|cherchons|recrutons|recherche|cherche)\s+(?:toujours|encore)\b|\bsuchen (?:noch|weiterhin)\b|\bnoch (?:frei|offen)\b|\bcerchiamo ancora\b|\bancora (?:disponibile|aperta|libera)\b/u

function matchIn(folded: string, source: FilledMatch['source']): FilledMatch[] {
  const found: FilledMatch[] = []
  if (STILL_HIRING.test(folded)) return found
  const whole = folded.replace(/\s+/g, ' ').trim()
  for (const rule of RULES) {
    if (rule.only === 'comment-whole') {
      if (source === 'comment' && whole.length <= 40 && rule.re.test(whole)) found.push({ phrase: whole.slice(0, 80), source, rule: rule.name })
      continue
    }
    const clauses = rule.only === 'start' ? statements(folded).slice(0, 1) : statements(folded)
    for (const clause of clauses) {
      const m = rule.re.exec(clause)
      if (!m) continue
      const before = clause.slice(0, m.index)
      const after = clause.slice(m.index + m[0].length)
      if (GUARD_BEFORE.test(before)) continue
      if (PERSONAL_RULES.has(rule.name) && PERSONAL_BEFORE.test(before) && !JOB_NOUN.test(before)) continue
      if (/(?:filled|taken|found|trovato|trouve)\s*$/u.test(m[0]) && GUARD_AFTER.test(after)) continue
      found.push({ phrase: m[0].trim().slice(0, 80), source, rule: rule.name })
      break
    }
  }
  return found
}

/**
 * Does a re-read post show its job has been filled?
 * storedText: the post's text as stored when it was published; text: as read now;
 * comments: the comment texts Facebook shows under it (never stored).
 */
export function findFilled(input: { storedText: string | null | undefined; text?: string | null; comments?: (string | null | undefined)[] | null }): FilledMatch | null {
  const stored = foldForFilled(input.storedText ?? '')
  const now = foldForFilled(input.text ?? '')
  // The post itself: only wording that is new since we stored it (an edit).
  if (stored && now && now !== stored) {
    const before = new Set(matchIn(stored, 'post').map(m => m.phrase))
    // A longer phrase already in the stored text (unmatched there, say inside a question) is not new either.
    const hit = matchIn(now, 'post').find(m => !before.has(m.phrase) && !(m.phrase.length >= 12 && stored.includes(m.phrase)))
    if (hit) return hit
  }
  for (const c of input.comments ?? []) {
    const folded = foldForFilled(c ?? '')
    if (!folded || folded.length > 600) continue
    const hit = matchIn(folded, 'comment')[0]
    if (hit) return hit
  }
  return null
}
