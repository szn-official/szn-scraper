/**
 * Line-level cleanup of a scraped job description, before it is structured
 * into HTML (description-format.ts). Uses the patterns in
 * description-rules.ts: page header/footer cut, link-less calls to action,
 * ATS bookkeeping, dead "click here" sentences, legal small print, "Key:" /
 * value pairs split over lines, hard-wrapped lines.
 *
 * Pure and linear in the number of lines (each line meets a fixed list of
 * anchored patterns). Runs at scrape/backfill time; the page only runs it as
 * a fallback when nothing was stored.
 */
import {
  COMPANY_HEADING,
  DEAD_SENTENCE_HINT,
  GENERIC_CUT_AT,
  GENERIC_DEAD_SENTENCE,
  GENERIC_DROP,
  GENERIC_FINE,
  GENERIC_TAIL,
  rulesFor,
  type SourceRule,
} from './description-rules.js'

export { COMPANY_HEADING }

export interface CleanupResult {
  /** The text with the noise removed; the scraper's preamble lines kept at the top. */
  text: string
  /** Legal/process paragraphs for the small print. */
  fine: string[]
  /** Which kinds of cleanup changed something (for the audit report). */
  applied: string[]
  rules: SourceRule[]
}

const LONE_BULLET = /^[ \t]*[•●▪◦·*\-–]\s*$/
/** Field labels of a job page's facts box, each on its own line with the value on the next ("Job Type" / "Casual", Spirit of Tasmania). */
const FACT_LABEL = /^(job type|employment type|contract type|work type|job location|work location|location|apply before|closing date|applications close|salary|pay rate|start date|duration|working hours)$/i
const BULLET_PREFIX = /^[ \t]*(?:[•●▪◦‣⁃∙·■□▫◆◇►▸▶➢➤➔→✓✔*+\-–—][ \t]+|[・])/
const PREAMBLE = /^(Location|Pay|Contract):\s/
const TERMINAL = /[.!?…。！？]$/
const PICTO_LEAD = /^\p{Extended_Pictographic}\uFE0F?\s*/u
/** Words a sentence can't end on (headings often end on a preposition, so those are left out). */
const FUNCTION_WORD = /(?:^|\s)(a|an|the|of|and|or|our|your|their|de|la|le|les|des|du|et|à|au|aux|der|die|das|und)$/i

function bare(line: string): string {
  return line.trim().replace(BULLET_PREFIX, '').trim()
}

function normKey(s: string) {
  return s.toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
}

function words(s: string) {
  let n = 0
  for (const w of s.split(/\s+/)) if (w) n++
  return n
}

function anyMatch(list: RegExp[] | undefined, s: string): boolean {
  if (!list) return false
  for (const re of list) if (re.test(s)) return true
  return false
}

/** "Label:" on its own line: short, ends with a colon, no other colon. */
function labelLine(s: string): string | null {
  const t = s.trim()
  if (t.length > 40 || !/:$/.test(t)) return null
  const label = t.slice(0, -1).trim()
  if (!label || label.includes(':') || words(label) > 4 || /^[•·*\-–]/.test(label)) return null
  if (!/^[\p{Lu}\p{N}"'“(]/u.test(label.replace(PICTO_LEAD, ''))) return null
  return label
}

/** A short value: one line, no trailing colon, not a bullet, not a sentence. */
function valueLine(s: string | undefined, max = 60): boolean {
  if (s === undefined) return false
  const t = s.trim()
  return !!t && t.length <= max && !/:$/.test(t) && !BULLET_PREFIX.test(s) && !LONE_BULLET.test(s) && !(TERMINAL.test(t) && words(t) > 6)
}

/** A short label without a colon ("Employer", "Salary", "Work location"). */
function bareLabel(s: string | undefined): boolean {
  if (s === undefined) return false
  const t = s.trim()
  return !!t && t.length <= 40 && words(t) <= 4 && !t.includes(':') && !TERMINAL.test(t) && /^[\p{Lu}\p{N}]/u.test(t) && !LONE_BULLET.test(s)
}

/**
 * "Publiée le 02/11/2026CDD - 4 moisTemps pleinDébutant acceptéPermis: BAucun diplôme exigé"
 * → "Contrat: CDD - 4 mois", "Temps de travail: Temps plein", "• Débutant accepté", "• Permis B", "• Aucun diplôme exigé".
 */
function splitGlued(run: string, labels: Array<[RegExp, string]>): string[] {
  const parts = run
    // "moisTemps", "acceptéPermis", "2026CDD" (a word or number ends, a capitalised word starts)
    .replace(/([\p{Ll}\d)])(?=\p{Lu})/gu, '$1\n')
    // "CDITemps plein" (a contract acronym, then the next item)
    .replace(/\b(CDI|CDD|CDII)(?=\p{Lu}\p{Ll})/gu, '$1\n')
    // "Permis: BAucun" (a one-letter value, then the next item)
    .replace(/(:\s?\p{Lu})(?=\p{Lu}\p{Ll})/gu, '$1\n')
    .split('\n')
    .map(p => p.trim())
    .filter(Boolean)
  // "Samedi" "Dimanche" (working days) read as one item.
  const DAY = /^(lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche)$/i
  for (let i = parts.length - 1; i > 0; i--) {
    if (DAY.test(parts[i]) && DAY.test(parts[i - 1].split(', ').pop() ?? '')) parts.splice(i - 1, 2, `${parts[i - 1]}, ${parts[i].toLowerCase()}`)
  }
  const rows: string[] = []
  const items: string[] = []
  for (const p of parts) {
    const label = labels.find(([re]) => re.test(p))?.[1]
    if (label) rows.push(`${label}: ${p}`)
    else items.push(`• ${p.replace(/^([^:]{1,30}):\s*(\S{1,3})$/, '$1 $2')}`)
  }
  return [...rows, ...(rows.length && items.length ? [''] : []), ...items]
}

/** Pay ranges whose low end is a placeholder (under 1 a unit: "$0.01/hr - $25.01/hr", "$ 0 - $ 50,000"). */
const PAY_PLACEHOLDER_HINT = /[$£€]\s?0(?:[.,]\d{1,2})?\b/
const PAY_PLACEHOLDER = /([$£€])\s?0(?:[.,]\d{1,2})?(?:\s*\/\s*(?:hr|hour|h|year|yr|month|mo))?\s*(?:-|–|—|to)\s*(?=[$£€]\s?[1-9])/gi

export function fixPayPlaceholder(s: string): string {
  return s.replace(PAY_PLACEHOLDER, (m, _c: string, off: number) => {
    // "Starting Wage: Up to $25.01/hr" at the start of a value; "is up to $25.01/hr" mid-sentence.
    const before = s.slice(0, off).trimEnd()
    return !before || /[:•\-–]$/.test(before) ? 'Up to ' : 'up to '
  })
}

export function cleanupDescription(
  input: string,
  opts: { source?: string | null; title?: string | null } = {},
): CleanupResult {
  const rules = rulesFor(opts.source)
  const applied = new Set<string>()
  const fine: string[] = []
  const all = input.split('\n')

  // The scraper's preamble ("Location: …", "Pay: …", "Contract: …") stays as it is.
  let p = 0
  const pre: string[] = []
  while (p < all.length && PREAMBLE.test(all[p])) {
    pre.push(all[p])
    // "Contract: " with its value on a later line ("\nVollzeit,"): keep them together.
    if (!all[p].slice(all[p].indexOf(':') + 1).trim()) {
      let q = p + 1
      while (q < all.length && !all[q].trim()) q++
      if (q < all.length && all[q].trim().length <= 40 && !PREAMBLE.test(all[q])) {
        pre.push(all[q].trim())
        p = q
      }
    }
    p++
  }
  const preLocation = pre.find(l => l.startsWith('Location:'))?.slice(9).trim() ?? ''
  let lines = all.slice(p)

  // ── Page header / footer ────────────────────────────────────────────────
  const startAfter = rules.flatMap(r => r.startAfter ?? [])
  if (startAfter.length) {
    for (let i = 0; i < Math.min(lines.length, 40); i++) {
      if (anyMatch(startAfter, bare(lines[i]))) {
        lines = lines.slice(i + 1)
        applied.add('header')
        break
      }
    }
  }
  const cutAt = [...rules.flatMap(r => r.cutAt ?? []), ...GENERIC_CUT_AT]
  // A source whose footer markers can't be content may cut earlier (short jobs: one intro paragraph, then the footer).
  const earlyCut = rules.filter(r => r.cutAtMinLines !== undefined).flatMap(r => (r.cutAt ?? []).map(re => ({ re, min: r.cutAtMinLines! })))
  let nonEmpty = 0
  for (const l of lines) if (l.trim()) nonEmpty++
  for (let i = 0, seen = 0; i < lines.length; i++) {
    const b = bare(lines[i])
    if (!b) continue
    if ((seen >= 3 && (anyMatch(cutAt, b) || (nonEmpty - seen <= 15 && anyMatch(GENERIC_TAIL, b)))) || earlyCut.some(e => seen >= e.min && e.re.test(b))) {
      lines = lines.slice(0, i)
      applied.add('footer')
      break
    }
    seen++
  }

  // ── A run of facts glued into one line (per-source) ─────────────────────
  for (const r of rules) {
    const g = r.gluedFacts
    if (!g) continue
    for (let i = 0; i < lines.length; i++) {
      const m = g.line.exec(bare(lines[i]))
      if (!m) continue
      lines.splice(i, 1, ...splitGlued(m[1], g.labels))
      for (let j = i - 1; j >= 0 && j >= i - 2; j--) {
        if (g.dropBefore && g.dropBefore.test(bare(lines[j]))) lines[j] = ''
        else if (lines[j].trim()) break
      }
      applied.add('glued-facts')
      break
    }
  }

  // ── "Key:" and its value on separate lines → "Key: value" ───────────────
  const joined: string[] = []
  let pairRun = -1
  let factRun = -1
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    // "Location:\n\nAntalya, TR" (TUI), "Start date:\nflexible" (BambooHR)
    const label = labelLine(line)
    if (label) {
      let j = i + 1
      if (j < lines.length && !lines[j].trim()) j++
      const after = lines[j + 1]
      if (valueLine(lines[j]) && (after === undefined || !after.trim() || labelLine(after) !== null)) {
        joined.push(`${label}: ${lines[j].trim()}`)
        applied.add('split-key-value')
        i = j
        continue
      }
    }
    // "Job Type\n\nCasual\n\nJob Location\n\nDevonport…\n\nApply Before\n\n04/01/2027" (Spirit of Tasmania):
    // two or more known field labels in a row, each with its value on the next line.
    if (FACT_LABEL.test(line.trim())) {
      let j = i + 1
      while (j < lines.length && !lines[j].trim()) j++
      if (j < lines.length && valueLine(lines[j], 80) && !FACT_LABEL.test(lines[j].trim())) {
        let m = j + 1
        while (m < lines.length && !lines[m].trim()) m++
        const inFacts = factRun >= 0 && joined.slice(factRun).every(l => !l.trim())
        if (inFacts || (m < lines.length && FACT_LABEL.test(lines[m].trim()))) {
          joined.push(`${line.trim()}: ${lines[j].trim()}`)
          factRun = joined.length
          applied.add('split-key-value')
          i = j
          continue
        }
      }
    }
    // "•\n\nEmployer\n\nAndermatt Swiss Alps AG\n\n•" (Andermatt), "•\n\nSalary\nCompetitive Package" (Tribepad)
    if (LONE_BULLET.test(line)) {
      const inRun = pairRun >= 0 && joined.slice(pairRun).every(l => !l.trim())
      let j = i + 1
      while (j < lines.length && !lines[j].trim()) j++
      let k = j + 1
      if (k < lines.length && !lines[k].trim()) k++
      let m = k + 1
      while (m < lines.length && !lines[m].trim()) m++
      // The last pair of a run ends at a blank line instead of the next bullet.
      if (bareLabel(lines[j]) && valueLine(lines[k], 100) && (m >= lines.length || LONE_BULLET.test(lines[m]) || (inRun && k + 1 < lines.length && !lines[k + 1].trim()))) {
        joined.push(`${lines[j].trim()}: ${lines[k].trim()}`)
        pairRun = joined.length
        applied.add('split-key-value')
        i = k
        continue
      }
    }
    // "💰 Salaire brut\nÀ définir suivant profil" (Softy)
    if (PICTO_LEAD.test(line.trim())) {
      const lab = line.trim().replace(PICTO_LEAD, '').trim()
      const vals: string[] = []
      let j = i + 1
      while (j < lines.length && lines[j].trim() && !PICTO_LEAD.test(lines[j].trim()) && vals.length < 8) vals.push(lines[j++].trim())
      if (bareLabel(lab) && vals.length === 1 && valueLine(vals[0], 100)) {
        joined.push(`${lab}: ${vals[0]}`)
        applied.add('split-key-value')
        i = j - 1
        continue
      }
      if (bareLabel(lab) && vals.length > 1) {
        joined.push(lab, ...vals.map(v => `• ${v}`))
        applied.add('split-key-value')
        i = j - 1
        continue
      }
    }
    joined.push(line)
  }
  lines = joined

  for (let i = 0; i < lines.length; i++) {
    const l = lines[i]
    // UTF-8 read as Latin-1 by a feed ("dÃ©cor", "Weâ€™re").
    if (/Ã[\u0080-\u00bf]|â€/.test(l)) lines[i] = l.replace(/â€™|â€˜/g, '’').replace(/â€œ|â€\u009d/g, '"').replace(/â€“/g, '–').replace(/â€”/g, '—').replace(/Ã([\u0080-\u00bf])/g, (m, c: string) => String.fromCharCode(0xc0 + c.charCodeAt(0) - 0x80))
    // A placeholder low end on a pay range ("$0.01/hr - $25.01/hr"): only the top is real.
    if (PAY_PLACEHOLDER_HINT.test(lines[i])) lines[i] = fixPayPlaceholder(lines[i])
    // A bare URL after the last sentence ("…staff housing. www.vailresortscareers.com").
    if (/(https?:\/\/|www\.)\S+\s*$/.test(lines[i])) lines[i] = lines[i].replace(/([.!?])\s+(https?:\/\/|www\.)\S+\s*$/, '$1')
  }

  // "Responsibilities include: (but not limited to)" → "Responsibilities include:"
  for (let i = 0; i < lines.length; i++) {
    if (/not limited to/i.test(lines[i])) lines[i] = lines[i].replace(/\s*\((?:but |including,? but )?not limited to\)\s*/i, ' ').replace(/\s+:/, ':').replace(/\s+$/, '')
  }

  // ── Drop / small print / dead sentences ─────────────────────────────────
  const drop = [...rules.flatMap(r => r.drop ?? []), ...GENERIC_DROP]
  const finePat = [...rules.flatMap(r => r.fine ?? []), ...GENERIC_FINE]
  const blankBulletBefore = (i: number) => {
    let j = i - 1
    while (j >= 0 && !lines[j].trim()) j--
    if (j >= 0 && LONE_BULLET.test(lines[j])) lines[j] = ''
  }
  for (let i = 0; i < lines.length; i++) {
    const b = bare(lines[i])
    if (!b) continue
    if (anyMatch(drop, b)) {
      lines[i] = ''
      blankBulletBefore(i)
      applied.add('drop')
      continue
    }
    if (!BULLET_PREFIX.test(lines[i]) && b.length >= 40 && anyMatch(finePat, b)) {
      fine.push(b)
      lines[i] = ''
      applied.add('fine-print')
      continue
    }
    if (DEAD_SENTENCE_HINT.test(b)) {
      const lead = lines[i].match(BULLET_PREFIX)?.[0] ?? ''
      const sentences = b.split(/(?<=[.!?])\s+(?=[\p{Lu}"“(])/u)
      const kept = sentences.filter(s => !anyMatch(GENERIC_DEAD_SENTENCE, s))
      if (kept.length !== sentences.length) {
        lines[i] = kept.length ? `${lead}${kept.join(' ')}` : ''
        if (!kept.length) blankBulletBefore(i)
        applied.add('dead-link')
      }
    }
  }

  // ── The title (or the place) repeated at the top ────────────────────────
  const title = opts.title ? normKey(opts.title) : ''
  // The title split over the first lines ("Chalet" / "Host").
  if (title) {
    let acc = ''
    const at: number[] = []
    for (let i = 0; i < lines.length && at.length < 3; i++) {
      const b = bare(lines[i])
      if (!b) continue
      at.push(i)
      acc = normKey(`${acc} ${b}`)
      if (acc === title) {
        for (const j of at) lines[j] = ''
        applied.add('title-repeat')
        break
      }
      if (!title.startsWith(acc)) break
    }
  }
  for (let i = 0, seen = 0; i < lines.length && seen < 4; i++) {
    const b = bare(lines[i])
    if (!b) continue
    seen++
    const k = normKey(b.replace(/:$/, ''))
    if (!k) continue
    const titleRepeat =
      title &&
      ((k.startsWith(title) && words(k) - words(title) <= 4) ||
        (title.startsWith(k) && words(k) >= 2 && b.length <= 60))
    const placeEcho = preLocation && b.length <= 40 && !b.includes(':') && normKey(preLocation).includes(k) && k.length >= 3
    const kv = /^(location|lieu|standort|ort|luogo|ubicación|work location)\s*:\s*(.+)$/i.exec(b)
    const locEcho = kv && preLocation && normKey(preLocation).includes(normKey(kv[2].split(',')[0]))
    if (titleRepeat || placeEcho || locEcho) {
      lines[i] = ''
      applied.add(titleRepeat ? 'title-repeat' : 'place-repeat')
    }
  }

  // ── Hard-wrapped lines ("Do you love exploring,\nplaying in the outdoors") ──
  // A block (lines without a blank between) where some line clearly breaks
  // mid-sentence was wrapped at a fixed width: there a long line without an
  // end mark also runs on ("…at Manning\nPark Resort.").
  const wrapped = new Set<number>()
  for (let i = 1; i < lines.length; i++) {
    const pt = lines[i - 1].trim()
    const t = lines[i].trim()
    if (pt && t && !BULLET_PREFIX.test(lines[i]) && !LONE_BULLET.test(lines[i - 1]) && !TERMINAL.test(pt) && pt.length >= 12 && (/,$/.test(pt) || /^\p{Ll}/u.test(t) || FUNCTION_WORD.test(pt))) {
      let b = i
      while (b > 0 && lines[b - 1].trim()) b--
      wrapped.add(b)
    }
  }
  let block = 0
  const out: string[] = []
  for (let li = 0; li < lines.length; li++) {
    const line = lines[li]
    if (!line.trim()) block = li + 1
    const prev = out.length ? out[out.length - 1] : ''
    const pt = prev.trim()
    const t = line.trim()
    if (
      pt &&
      t &&
      !LONE_BULLET.test(prev) &&
      !LONE_BULLET.test(line) &&
      !BULLET_PREFIX.test(line) &&
      !/^\d{1,2}[.)]\s/.test(t) &&
      !/[:：]$/.test(pt) &&
      !TERMINAL.test(pt) &&
      pt.length >= 12 &&
      (/,$/.test(pt) || FUNCTION_WORD.test(pt) || /^\p{Ll}/u.test(t) || (wrapped.has(block) && pt.length >= 45 && !/^\p{Lu}[^.!?]{0,40}$/u.test(t))) &&
      !(pt === pt.toUpperCase() && /\p{Lu}{3}/u.test(pt))
    ) {
      out[out.length - 1] = `${prev.replace(/\s+$/, '')} ${t}`
      applied.add('unwrap')
      continue
    }
    // Short function-word lines ("Be" / "At" / "Join") on their own, and short
    // fragments a Word paste broke mid-phrase ("We’re\nlooking for…", "Costa is\nAustralia's…",
    // "How to\nApply", "Why\nJoin Costa?" on Costa's ReadyTech pages).
    if (pt && t && !BULLET_PREFIX.test(line) && !LONE_BULLET.test(prev) && (
      (/^(be|at|join|the|our|we|for|in)$/i.test(pt) && /^[\p{L}]/u.test(t)) ||
      (pt.length < 12 && !TERMINAL.test(pt) && !/[:：]$/.test(pt) && (/^\p{Ll}/u.test(t) || (/(^|\s)(is|to|why|your|we['’]re)$/i.test(pt) && /^\p{L}/u.test(t))))
    )) {
      out[out.length - 1] = `${pt} ${t}`
      applied.add('unwrap')
      continue
    }
    out.push(line)
  }

  // A dead pointer that was itself hard-wrapped ('Watch "Costa Well Grown" to\nlearn more …:') reads whole only now.
  for (let i = 0; i < out.length; i++) {
    const b = bare(out[i])
    if (!b || !DEAD_SENTENCE_HINT.test(b)) continue
    const sentences = b.split(/(?<=[.!?])\s+(?=[\p{Lu}"“(])/u)
    const kept = sentences.filter(s => !anyMatch(GENERIC_DEAD_SENTENCE, s))
    if (kept.length !== sentences.length) {
      out[i] = kept.length ? `${out[i].match(BULLET_PREFIX)?.[0] ?? ''}${kept.join(' ')}` : ''
      // Its heading lines just above ("Learn More" / "About Costa") have nothing left under them.
      for (let j = i - 1, n = 0; !kept.length && j >= 0 && n < 2; j--, n++) {
        const h = out[j].trim()
        if (!h || BULLET_PREFIX.test(out[j]) || TERMINAL.test(h) || words(h) > 4) break
        out[j] = ''
      }
      applied.add('dead-link')
    }
  }

  // Tidy blank runs.
  const text = [...pre, ...(pre.length ? [''] : []), ...out]
    .join('\n')
    .replace(/\n[ \t]*\n(?:[ \t]*\n)+/g, '\n\n')
    .replace(/^\s+|\s+$/g, '')
  return { text: pre.length && !out.some(l => l.trim()) ? pre.join('\n') : text, fine, applied: [...applied], rules }
}
