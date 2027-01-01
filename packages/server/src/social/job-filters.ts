// Which jobs social posts may feature: ONE editable config file, beside hashtags.ts
// (George, 1 Jan 2027: office/tech jobs like "QA Engineer" aren't seasonal resort
// work, so they stay off Instagram/Facebook even when the site lists them).
//
// Deterministic, no LLM. A job is left out of every post (and out of every count
// on a slide, e.g. the cover's "N new jobs") when deskRoleReason() returns a reason:
//   1. its category is in DESK_CATEGORIES, or
//   2. its title matches a DESK_TITLE_TERMS pattern,
// unless its title names a resort trade (RESORT_TRADE_KEEP), which always wins.
// "Engineer" alone is NOT a desk word: hotel, maintenance, lift, marine and yacht
// engineers are resort/crew trades. It only counts with a tech word beside it
// (TECH_ENGINEER). Tests: packages/server/test/social-job-filters.test.ts
// (real titles from the live DB, both ways).
//
// Patterns are matched against the raw title. Lower-case patterns are
// case-insensitive; DESK_TITLE_CASED is case-sensitive (so "IT" is not "it").

/** Categories (job_category.name) that are never seasonal resort work. */
export const DESK_CATEGORIES: readonly string[] = ['IT & Tech', 'Marketing']

/** Title words for corporate / desk / tech roles (case-insensitive, word-bounded by the patterns themselves). */
export const DESK_TITLE_TERMS: Record<string, readonly string[]> = {
  tech: [
    String.raw`\bsoftware\b`, String.raw`\bdevelopers?\b`, String.raw`\bdev ?ops\b`, String.raw`\bprogrammer`, String.raw`\bquality assurance\b`,
    String.raw`\btesters?\b`, String.raw`\bcyber`, String.raw`\binformation (systems|technology)\b`, String.raw`\btechnology\b`,
    String.raw`\bsys ?admin`, String.raw`\bsystems? administrator`, String.raw`\bnetwork (engineer|administrator|admin)`, String.raw`\bhelp ?desk\b`,
    String.raw`\b(tech|technical|it) support\b`, String.raw`\bsolutions? architect`, String.raw`\bscrum master\b`,
  ],
  data: [String.raw`\bdata (analyst|scientist|engineer|entry)`, String.raw`\banalysts?\b`, String.raw`\bbusiness intelligence\b`],
  product_design: [String.raw`\bproduct (manager|owner)s?\b`, String.raw`\b(graphic|ux|ui|product|web|interior|digital|production) designers?\b`],
  finance: [
    String.raw`\baccountants?\b`, String.raw`\baccounting\b`, String.raw`\baccounts (payable|receivable)\b`, String.raw`\bbookkeep`, String.raw`\bfinanc(e|ial)\b`,
    String.raw`\bfinancial controller\b`, String.raw`\btreasury\b`, String.raw`\binvoice`, String.raw`\bpayroll\b`, String.raw`\bcomptab`, String.raw`\bcontabilidad\b`, String.raw`\bbuchhalt`,
    String.raw`\brevenue manag`,
  ],
  people: [
    String.raw`\bhuman resources\b`, String.raw`\bpeople (and|&) culture\b`, String.raw`\brecruit(er|ers|ment|ing)\b`, String.raw`\btalent acquisition\b`,
    String.raw`\bacquisition de talents\b`, String.raw`\bhiring (and|&) payroll\b`,
  ],
  legal: [String.raw`\blegal\b`, String.raw`\blawyer`, String.raw`\bparalegal`, String.raw`\bcounsel\b`, String.raw`\bcompliance (officer|manager|analyst|specialist)`],
  marketing_sales: [
    String.raw`\bmarketing\b`, String.raw`\bsocial media\b`, String.raw`\bcontent (specialist|manager|coordinator|creator|writer|producer)`, String.raw`\bcopywriter`,
    String.raw`\bseo\b`, String.raw`\bbrand manager\b`, String.raw`\bcommunications manager\b`, String.raw`\bpublic relations\b`,
    String.raw`\bsales (executive|manager|director|coordinator)s?\b`, String.raw`\bhead of sales\b`, String.raw`\baccount (executive|manager)s?\b`,
    String.raw`\bkey account`, String.raw`\b(business|economic) development\b`,
  ],
  corporate: [
    String.raw`\bvice president\b`, String.raw`\bchief (executive|financial|operating|technology|marketing|people|information) officer\b`,
    String.raw`\bstrateg(y|ic)\b`, String.raw`\brisk management\b`, String.raw`\bbusiness partner\b`, String.raw`\bsourcing specialist\b`,
    String.raw`\bpro(ject|gramme|gram) manager\b`, String.raw`\bprocurement\b`,
  ],
  remote: [String.raw`\bremote\b`, String.raw`\bhybrid\b`, String.raw`\bwork from home\b`, String.raw`\bhome ?office\b`],
}

/** Case-sensitive title words: abbreviations that are ordinary words in lower case. */
export const DESK_TITLE_CASED: readonly string[] = [
  String.raw`\bIT\b`, String.raw`\bQA\b`, String.raw`\bHR\b`, String.raw`\bUX\b`, String.raw`\bUI\b`, String.raw`\bP&C\b`, String.raw`\bVP\b`,
  String.raw`\bC[EFTOM]O\b`, String.raw`\bCRM\b`, String.raw`\bSRE\b`,
]

/** "Engineer" is a desk role only with one of these beside it (QA Engineer, Data Engineer, Cloud Engineer). */
export const TECH_ENGINEER = String.raw`\b(qa|quality|test|software|data|dev ?ops|cloud|network|web|front ?end|back ?end|full ?stack|platform|site reliability|machine learning|ml|ai|security|application|it|systems|solutions|sales)\b[^a-z]*(automation )?engineer`

/**
 * Resort trades: a title naming one is always kept, whatever else matches
 * ("Lift Maintenance Engineer", "Snowcat Mechanic", "Chef", "Marine Engineer").
 */
export const RESORT_TRADE_KEEP: readonly string[] = [
  String.raw`\bchefs?\b`, String.raw`\bcooks?\b`, String.raw`\bkitchen\b`, String.raw`\bculinary\b`, String.raw`\blifts?\b`, String.raw`\bropeway`, String.raw`\bsnow ?cat`,
  String.raw`\bgroom(er|ers|ing)\b`, String.raw`\bsnowmak`, String.raw`\bmechanic`, String.raw`\belectrician`, String.raw`\bplumb(er|ing)\b`, String.raw`\bmaintenance\b`,
  String.raw`\bhvac\b`, String.raw`\bboiler\b`, String.raw`\brefrigeration\b`, String.raw`\bmarine\b`, String.raw`\byacht\b`, String.raw`\bshipboard\b`,
  String.raw`\bdeck ?hand`, String.raw`\bski patrol`, String.raw`\binstructor`, String.raw`\bhousekeep`, String.raw`\bbartender`, String.raw`\bstore (manager|assistant|associate)`,
]

const ci = (p: string) => new RegExp(p, 'i')
const DESK_RES: { group: string; re: RegExp }[] = [
  ...Object.entries(DESK_TITLE_TERMS).flatMap(([group, ps]) => ps.map(p => ({ group, re: ci(p) }))),
  ...DESK_TITLE_CASED.map(p => ({ group: 'abbrev', re: new RegExp(p) })),
  { group: 'tech', re: ci(TECH_ENGINEER) },
]
const KEEP_RES = RESORT_TRADE_KEEP.map(ci)

/**
 * Why a job is not seasonal resort work, or null when it may be featured.
 * Pure and deterministic; the reason names the matched rule (for dry runs and tests).
 */
export function deskRoleReason(title: string, category?: string | null): string | null {
  const t = title ?? ''
  if (KEEP_RES.some(re => re.test(t))) return null
  if (category && DESK_CATEGORIES.includes(category)) return `category:${category}`
  for (const { group, re } of DESK_RES) {
    const m = re.exec(t)
    if (m) return `${group}:${m[0].trim()}`
  }
  return null
}

/** True when a job is seasonal resort work a post may show (the inverse of deskRoleReason). */
export const isResortRole = (title: string, category?: string | null): boolean => deskRoleReason(title, category) === null
