/**
 * Perks: what a posting says is included (staff housing, a lift pass, meals,
 * visa help) and its stated pay. Read from the title and description by
 * keyword rules at scrape time and stored in job_post.perks, so a page never
 * does this work.
 *
 * Conservative by design: a perk is only set when one clause both names it and
 * says it is offered (provided, included, free, available, subsidised…), and a
 * clause that says it isn't (or is about something else, such as "reasonable
 * accommodation" or "discounts on lodging") never counts. When in doubt, leave
 * it out: a missing chip costs little, a wrong one misleads.
 */

/** Bump when the rules change; the backfill re-reads rows with an older version. */
export const PERKS_VERSION = 2

/**
 * Yes/no perks, in display order. v1 had the first four; v2 (27 Dec 2026)
 * added the rest after reading ~1,800 live listings (EN/FR/DE/IT/JP/SV).
 */
export const BOOL_PERKS = [
  'accommodation', 'lift_pass', 'meals', 'visa',
  'ski_lessons', 'gear', 'discounts', 'transport', 'travel', 'bonus',
  'insurance', 'retirement', 'paid_leave', 'childcare', 'uniform', 'tips',
] as const
export type BoolPerk = (typeof BOOL_PERKS)[number]
export type PerkKey = BoolPerk | 'pay'

export type JobPerks = { v: number; pay?: string; at?: string } & Partial<Record<BoolPerk, true>>

export interface PerkInput {
  title: string
  description: string
  /** Extra employer-written text (benefit_details, additional_info). */
  extra?: (string | null | undefined)[]
  /** The employer's own benefit picks (job_benefit rows), read as a benefits list. */
  benefits?: (string | null | undefined)[]
  /** Employer ticked "visa sponsorship available" on their own job form. */
  visaSponsorship?: boolean | null
}

/** Break text into clauses: lines, bullets and sentences. */
export function clauses(text: string): string[] {
  return text
    .replace(/\u00a0|\u202f/g, ' ')
    .split(/\n+|\s*[•●▪◦·]\s*|\s+\*\s+|(?<=[a-z0-9)][.!?])\s+(?=[A-Z])/)
    .map(s => s.replace(/\s+/g, ' ').replace(/^[-–*・·]\s*/, '').trim())
    .filter(s => s.length > 1)
}

const BENEFITS_HEAD = /\b(?:benefits?|perks?|what we offer|we offer|what we can do for you|what we provide|what(?:'|’)s in it for you|in return|the package|package|rewards|employment conditions|avantages|ce que nous (?:vous )?(?:offrons|proposons)|nous (?:vous )?(?:offrons|proposons)|vorteile|wir bieten|das bieten wir|unser angebot|cosa offriamo|offriamo|förmåner|vi erbjuder|fordeler|vi tilbyr|edut|tarjoamme)\b|^(?:les\s+)?conditions(?:\s+du\s+poste)?\s*:?$|^remuneration\s*:?$|待遇|福利厚生|当社の魅力/i
const OTHER_HEAD = /\b(?:requirements?|responsibilities|qualifications?|duties|job summary|summary|about (?:us|the (?:role|job|company))|what you(?:'|’)ll do|what you need|the role|key tasks|skills|experience|profil|missions?|your profile|who you are|how to apply|physical demands|job specifications?|prerequisites|competencies)\b|応募資格|仕事内容/i

/**
 * Which clauses sit in a benefits list ("Benefits and perks:", "What we offer"),
 * so a bare bullet like "Season lift passes" counts there and nowhere else.
 */
export function inBenefits(cs: string[]): boolean[] {
  let on = false
  return cs.map(c => {
    const heading = c.length <= 70 || /:\s*$/.test(c)
    if (heading && BENEFITS_HEAD.test(c) && !OTHER_HEAD.test(c)) { on = true; return false }
    if (heading && OTHER_HEAD.test(c) && /:\s*$|^[A-Z][^.]{0,40}$/.test(c)) on = false
    return on
  })
}

/**
 * Clauses that only apply to some staff: a "Full Time roles are eligible for
 * the above, plus:" block, or a line qualified "for benefit eligible employees"
 * / "after working 500 hours". Insurance, retirement, paid leave and childcare
 * found only there are left out (a seasonal part-timer would not get them).
 */
export function conditional(cs: string[]): boolean[] {
  let on = false
  return cs.map(c => {
    if (/^(?:full[- ]time|year[- ]round|regular)\b.{0,60}\beligible\b.{0,40}$/i.test(c)) { on = true; return true }
    if (on && (c.length <= 40 && /:\s*$/.test(c) || OTHER_HEAD.test(c) && c.length <= 70)) on = false
    return on || /\b(?:year[- ]round|full[- ]time)(?:\s*\/\s*(?:year[- ]round|full[- ]time))?\b[^.]{0,30}\b(?:qualify|are eligible)\b|\bfor (?:regular\s+)?full[- ]time\b|\b(?:for|to) (?:benefits?[- ])?eligible\b|\bafter (?:working )?\d+ hours\b|\bbenefits?[- ]eligible (?:employees|associates|staff|positions|roles)\b/i.test(c)
  })
}
// ---- accommodation -------------------------------------------------------

const OFFERED = /\b(provided|provides?|providing|included|includes?|including|free|complimentary|offered|offers?|offering|available|availability:?\s*yes|subsidi[sz]ed|subsidy|affordable|discounted rent|access to|receive|you(?:'|’)ll get|we (?:give|cover)|covered|on-site|onsite|benefits?|perks?|assistance|assist|help)\b/i

const ACC_NOUN = /\b(staff|employee|seasonal|on-mountain|on mountain|shared|private|subsidi[sz]ed|affordable|free|live-in|workforce)\s+(staff\s+|employee\s+)?(housing|accommodation|lodging|rooms?|dorms?)\b|\b(housing|accommodation)\b/i
const ACC_STRONG = [
  /\bhousing availab(?:le|ility)\s*:?\s*yes\b/i,
  /\b(housing|accommodation)\s+(?:is\s+|are\s+)?(?:provided|included|available|offered|guaranteed)\b/i,
  /\b(?:provides?|offers?|offering|includes?|including|with)\s+(?:free\s+|subsidi[sz]ed\s+|shared\s+|staff\s+|employee\s+)*(?:housing|accommodation)\b/i,
  /\b(?:meals|food|board)\s+(?:and|&)\s+(?:shared\s+|private\s+)?accommodation\b/i,
  /\baccommodation\s+(?:and|&)\s+(?:meals|food|board)\b/i,
  /\blive-in\b/i,
  /\blogement\s+(?:fourni|inclus|offert|assur[ée])|\blog[ée]e?s?,?\s+(?:et\s+)?nourri|\bnourri(?:e|s|es)?,?\s+(?:et\s+)?log[ée]|^log[ée]e?s?$/i,
  // "Poste logé", "Logement : sur place", "Logement mis à disposition", "Avantage Logement", "Logement individuel à proximité"
  /\bposte\s+log[ée](?![a-z])|\blogement\s+(?:mis\s+à\s+disposition|sur\s+place|en\s+station|individuel|dans\s+le|à\s+proximité)|\blogement\s*:\s*(?:sur\s+place|oui|fourni|inclus|compris)|^(?:avantages?\s+)?logement$/i,
  /\b(?:staff|employee)\s+housing\s+program/i,
  /\bunterkunft\s+(?:wird\s+)?(?:gestellt|vorhanden|inklusive|m[öo]glich)|\bpersonalunterkunft\b|\bkost\s+und\s+logis\b|\b(?:personalhaus|personalzimmer|mitarbeiterwohnung|mitarbeiterunterkunft)\b/i,
  /\bvitto\s+e\s+alloggio\b|\balloggio\s+(?:incluso|fornito|offerto|garantito|gratuito|per\s+il\s+personale)\b/i,
  /\b(?:personalboende|boende\s+(?:ing[åa]r|finns|erbjuds|ordnas)|bolig\s+(?:kan\s+)?(?:ordnes|tilbys|inkludert)|personalbolig|asunto\s+(?:järjestetään|tarjotaan))\b/i,
  /(?:社員寮|スタッフ寮|従業員寮|寮)(?:あり|有り|完備|を?ご用意|もございます|\s*[（(])/,
]
/** Only inside a benefits list: a bare "Säsongsboende" or "Staff accommodation" bullet. */
const ACC_BENEFIT_ONLY = /^(?:säsongsboende|personalboende|staff accommodation|staff housing|employee housing|accommodation|housing)$/i
const ACC_NEGATIVE = /\breasonable accommodations?\b|\bhousing availab(?:le|ility)\s*:?\s*no\b|\bno\s+(?:staff\s+|employee\s+)?(?:housing|accommodation)\b|\b(?:housing|accommodation)\s+(?:is\s+)?not\s+(?:provided|available|included|offered)\b|\bnot\s+(?:provide|offer|include)\s+(?:staff\s+)?(?:housing|accommodation)\b|\bdiscount(?:s|ed)?\b[^.]{0,40}\b(?:lodging|accommodation|hotel)\b|\b(?:lodging|accommodation|hotel)\s+discounts?\b|\bmust (?:have|find|arrange|secure) (?:your own |own )?(?:housing|accommodation)\b|\bown (?:housing|accommodation)\b|\bnon[- ]log[ée]|\bpas de logement\b|\blogement\s+non\s+(?:fourni|inclus|compris)|\bpossibilit[ée]s?\s+(?:de\s+)?logement|\blogement\s*:?\s*possibilit|\bkeine\s+unterkunft\b|\b(?:vitto|alloggio)\s+non\b|寮(?:なし|無し)|\brabatt\s+på\s+boende\b|\b(?:housing|accommodation)\b[^.]{0,40}\b(?:are|is)\s+not\s+(?:available|provided|offered|included)\b|\bjob code\b|\bfunction\s*:/i

/** Duty lines in housing-team jobs ("cleans employee housing units"). */
const ACC_DUTY = /\b(clean|cleaning|maintain|maintaining|inspect|manage|managing|coordinat|operations|strategy|supports?|units|properties|residents|occupancy|move-in|move-out|leasing|rent collection|checks)\b/i

function hasAccommodation(cs: string[], title: string, ben: boolean[]): string | null {
  if (/\bhousing available\b/i.test(title)) return title
  // One-line stubs carry the source title: "Housekeeper - Housing Available at Aspen Snowmass."
  const stub = cs.find(c => /\s[-–]\s+housing available\b/i.test(c))
  if (stub) return stub
  const housingRole = /\bhousing\b|\bhousekeep|\baccommodation\b/i.test(title)
  for (const [i, c] of cs.entries()) {
    if (ACC_NEGATIVE.test(c)) continue
    if (/\bhousing availab(?:le|ility)\s*:?\s*yes\b/i.test(c)) return c
    // Housing-team jobs describe housing all day: only the explicit flag or a benefits bullet counts.
    if (housingRole && !ben[i]) continue
    if (ACC_STRONG.some(r => r.test(c))) return c
    if (ben[i] && ACC_BENEFIT_ONLY.test(c.replace(/[.:!]+$/, ''))) return c
    // "Subsidised staff accommodation in shared residence", "employee housing" in a benefits clause
    const m = ACC_NOUN.exec(c)
    if (m && m[1] && (OFFERED.test(c) || ben[i]) && !ACC_DUTY.test(c)) return c
  }
  return null
}

// ---- lift pass -----------------------------------------------------------

const PASS_NOUN = /\b(?:free|complimentary|employee|staff|season(?:al)?|ski|lift|epic|ikon|mountain|resort|alterra|snowbird|mammoth|winter)\s+(?:ski\s+|season\s+|lift\s+)?pass(?:es|\(es\))?\b|\bfree pass(?:es|\(es\))?\b|\bfree (?:skiing|riding|lift access)\b|\blift (?:ticket|access)\s+(?:is\s+)?(?:included|provided)\b|\bforfaits?(?:\s+de)?(?:\s+ski)?\s+(?:offert|inclus|gratuit|fourni|pris en charge)|\bskipass\b|\bliftkarte\b|\bsaisonkarte\b|\bliftkort\b|\bhissikortti\b|\bliftkortti\b|リフト(?:券|パス)/i
const PASS_OFFERED = /\b(free|complimentary|included|includes?|provided|receive|employee|staff|perks?|benefits?|offert|inclus|gratuit|you(?:'|’)ll get|for employees|offers?|opens the doors|reimburse(?:d|ment)?|refundable|pris en charge)\b|支給|無料|付与/i
const PASS_NEGATIVE = /\b(?:pass|ticket)\s+(?:office|sales|sold|holders?|scanning|scan|desk|processing|products?|validation|check|verification)\b|\bsell(?:s|ing)?\b[^.]{0,30}\bpass|\bpass (?:resort|the|a|all|background|drug)\b|\bdiscount(?:ed)?\s+lift tickets?\b|\bno\s+(?:free\s+)?(?:ski\s+|season\s+|lift\s+)?pass\b|\bnot\s+(?:include|provide)\b[^.]{0,30}\bpass/i
/** A pass the worker still pays for: discounted, reduced, "available for purchase", "charged for". */
const PASS_PAID = /\b(?:discount(?:s|ed)?|reduced|remis[ée]e?s?|r[ée]duit|tarifs?\s+pr[ée]f[ée]rentiels?|available for purchase|charged for|at cost)\b|割引/i

function hasLiftPass(cs: string[], title: string, ben: boolean[]): string | null {
  const passRole = /\b(ticket|pass)\s*(?:&|and|\/)?\s*(?:pass|sales|office|ticket)|\bpass(?:es)? (?:office|sales)|\bticketing\b/i.test(title)
  for (const [i, c] of cs.entries()) {
    const bareForfait = ben[i] && /^forfaits?(?:\s+de)?\s+ski$/i.test(c.replace(/[.:!]+$/, ''))
    if (!PASS_NOUN.test(c) && !bareForfait) continue
    const free = /\b(?:free|complimentary)\b[^.,;]{0,25}\bpass|\bfree\s+(?:skiing|riding|lift access)\b|\b(?:refundable|refunded|reimburse(?:d|ment)?)\b/i.test(c)
    if (PASS_NEGATIVE.test(c) && !free) continue
    if (PASS_PAID.test(c) && !free) continue
    if (passRole && !/\b(free|complimentary|employee|staff)\b/i.test(c)) continue
    if (bareForfait || PASS_OFFERED.test(c) || ben[i]) return c
  }
  return null
}

// ---- meals ---------------------------------------------------------------

const MEALS_POSITIVE = [
  /\b(?:staff|employee|shift|free|complimentary|subsidi[sz]ed|daily|family)\s+meals?\b(?!\s+(?:service|prep|preparation|times?|periods?))/i,
  /\bmeals?\s+(?:will\s+be\s+|are\s+|is\s+)?(?:provided|included|plan|allowance|on shift|while working|whilst working|during (?:your )?shifts?|with (?:every|each) shift)\b/i,
  /\bmeals?\s+(?:and|&)\s+(?:shared\s+|private\s+|staff\s+)?(?:accommodation|housing|lodging)\b/i,
  /\b(?:accommodation|housing|lodging)\s+(?:and|&)\s+meals?\b/i,
  /\b(?:full|half)\s+board\b/i,
  /\bfood\s+(?:and|&)\s+(?:accommodation|housing|lodging)\s+(?:is\s+|are\s+)?(?:provided|included)\b/i,
  /\b(?:meal|food)\s+allowance\b/i,
  /\bstaff\s+(?:restaurant|canteen|cafeteria)\b/i,
  /\bnourri\b|\brepas\s+(?:fournis|offerts|inclus|compris|pris en charge|du personnel)\b|\brepas\s*:\s*(?:compris|inclus|fournis|offerts|poste nourri)|\b\d\s+repas\s*(?:\/|par)\s*jour|\btickets?[- ]restaurants?\b/i,
  /\bverpflegung\b|\bpersonalessen\b|\bkost\s+und\s+logis\b/i,
  /\bvitto\b|\bpasti\s+(?:inclusi|forniti|offerti)\b/i,
  /\b(?:personalmat|kost\s+og\s+losji|fri\s+kost)\b/i,
  /まかない|賄い|食事(?:付き|補助|手当|支給|提供)/,
]
const MEALS_NEGATIVE = /\b(?:serv(?:e|es|ing)|prepar(?:e|es|ing)|cook(?:s|ing)?|plat(?:e|ing)|deliver(?:s|ing)?|clear(?:s|ing)?|make|making|preparation|planning|plan)\b[^.]{0,40}\bmeals?\b|\bmeals?\s+for\s+(?:guests|customers|clients|children|residents)\b|\bno\s+(?:staff\s+)?meals?\b|\bmeals?\s+(?:are\s+|is\s+)?not\s+(?:provided|included)\b|\bmeal (?:and|&) rest breaks?\b|\bmeal breaks?\b|\bmeal periods?\b|\bdiscount|\bnon[- ]nourri|\brepas\s+non\s+(?:fournis|compris)/i

function hasMeals(cs: string[]): string | null {
  for (const c of cs) {
    if (MEALS_NEGATIVE.test(c)) continue
    if (MEALS_POSITIVE.some(r => r.test(c))) {
      // "Meals and accommodation" needs an offer word unless it is "included/provided" already.
      if (/\b(?:full|half)\s+board\b|\bmeals?\s+(?:and|&)|\s(?:and|&)\s+meals?\b/i.test(c) && !OFFERED.test(c) && !/\bnourri\b/i.test(c)) continue
      return c
    }
  }
  return null
}

// ---- visa ----------------------------------------------------------------

const VISA_POSITIVE = [
  /\bvisa\s+(?:sponsorship|support|assistance|help|application support)\s+(?:is\s+)?(?:available|provided|offered|possible)\b/i,
  /\b(?:we|can|will|may|able to|happy to)\s+(?:sponsor|support|assist|help)\b[^.]{0,40}\bvisas?\b/i,
  /\b(?:assist|help|support|assistance)\s+(?:you\s+)?with\s+(?:your\s+|the\s+)?(?:[a-z]+\s+){0,2}(?:work\s+)?visas?\b/i,
  /\bsponsorship\s+(?:is\s+)?available\b/i,
  /\b(?:offer|offers|provide|provides)\s+(?:visa|work permit)\s+(?:sponsorship|support|assistance)\b/i,
  /\bh-?2b\b[^.]{0,40}\b(?:sponsor|program|visa)\b/i,
  /\bwork permit\s+(?:support|assistance|sponsorship)\s+(?:is\s+)?(?:available|provided|offered)\b/i,
  /\bfully sponsored visa\b|\bsponsored (?:work )?visa eligibility\b/i,
]
/** A bare "Visa sponsorship (if required)" bullet counts inside a benefits list. */
const VISA_BENEFIT = /^(?:visa sponsorship|visa support|visa assistance|sponsored visa|work visa sponsorship)\b/i
const VISA_NEGATIVE = /\b(?:no|not|unable|cannot|can't|can’t|won't|do not|does not|don't|doesn't|aren't|are not|is not)\b[^.]{0,30}\b(?:sponsor|sponsorship|visa)/i
/** "Must have or be eligible for a Working Holiday Visa or meet the requirements for a Sponsored working visa": a requirement, not an offer. */
const VISA_REQUIREMENT = /\b(?:must|required|requirements?|eligible for|need to|legal right|valid)\b/i

function hasVisa(cs: string[], ben: boolean[]): string | null {
  let pos: string | null = null
  for (const [i, c] of cs.entries()) {
    if (VISA_NEGATIVE.test(c.replace(/\bno visa (?:agency )?fees?\b/i, ''))) return null
    if (pos) continue
    if (VISA_REQUIREMENT.test(c) && !/\bif required\b|\b(?:is|are)\s+(?:offered|available|provided)\b/i.test(c)) continue
    if (VISA_POSITIVE.some(r => r.test(c)) || (ben[i] && VISA_BENEFIT.test(c))) pos = c
  }
  return pos
}

// ---- more perks (v2) -----------------------------------------------------
//
// Each rule: `strong` patterns count anywhere (they carry their own offer
// word: "free ski lessons", "uniform provided"); `bare` patterns count only
// inside a benefits list ("Bonuses", "Insurance", "Mutuelle d'entreprise");
// `neg` throws a clause out (duties, "a bonus" as in "nice to have").

interface Rule {
  strong: RegExp[]
  bare?: RegExp[]
  neg?: RegExp
  /** Skip clauses that only apply to some staff (see conditional()). */
  skipConditional?: boolean
  /** Title of a job whose duties mention the perk all day (only strong-in-benefits counts). */
  roleTitle?: RegExp
}

const RULES: Record<Exclude<BoolPerk, 'accommodation' | 'lift_pass' | 'meals' | 'visa'>, Rule> = {
  ski_lessons: {
    strong: [
      /\b(?:free|complimentary)\s+(?:(?:ski|snowboard|ride|riding|group|private|snowsports?|rentals?|and|or|&|\/|-)\s*){0,5}(?:lessons?|clinics?)\b/i,
      /\bcours\s+de\s+(?:ski|snowboard)\s+(?:offerts|gratuits)\b/i,
      /無料.{0,20}レッスン/,
    ],
    neg: /\b(?:teach|instruct|book(?:ing)?s?|sell(?:ing)?|process)\b/i,
  },
  gear: {
    strong: [
      /\b(?:free|complimentary|discount(?:s|ed)?|reduced)\b[^.;]{0,50}\b(?:rentals?|gear|equipment|ski hire|equipment hire|rental shops?)\b/i,
      /\b(?:ski|snowboard|equipment|ski or snowboard equipment|ski\/snowboard)\s+hire\s+(?:is\s+)?(?:provided|included)\b/i,
      /\b(?:rentals?|(?:ski|snowboard|ride|rental)\s+(?:equipment|gear))\s+(?:discounts?|provided|included)\b|\bequipment\s+rentals?\s+discounts?\b/i,
      /\b(?:tarifs?\s+pr[ée]f[ée]rentiels?|r[ée]ductions?|remise)\b[^.]{0,40}\blocation\b|\blocation\s+(?:du\s+|de\s+)?mat[ée]riel\b[^.]{0,30}\b(?:offerte|gratuite|r[ée]duit)/i,
      /\b(?:gratis|rabatt)\b[^.]{0,40}\bskidutrustning\b|\bskidutrustning\b[^.]{0,30}\b(?:gratis|rabatt)/i,
      /レンタル.{0,20}(?:割引|無料)|(?:割引|無料).{0,20}レンタル/,
    ],
    bare: [/^ski\s*\/?\s*snowboard rental$|^(?:ski|equipment) rental$/i],
    neg: /\b(?:fit(?:ting)?|tun(?:e|ing)|repair|assists?\s+guests|set\s?up|maintain|maintenance|outfit|operate|clean|process(?:ing)?|provide your own|own (?:ski|equipment)|guests?(?:['’]s?)? (?:rental|equipment))\b/i,
  },
  discounts: {
    strong: [
      /\b(?:employee|staff|team member|associate)s?['’]?\s+(?:discounts?|deals|rates|pricing)\b/i,
      /\bdiscounts?\s+(?:on|at|in|across|for)\s+(?!guests|customers)/i,
      /\b(?:personalrabatt|mitarbeiterrabatt|mitarbeiterrabatte|personalrabatte)\b/i,
      /\btarifs?\s+pr[ée]f[ée]rentiels?\b|\b\d{1,2}\s?%\s+(?:de\s+)?r[ée]duction\s+sur\b/i,
      /割引制度|社員割引|スタッフ割引/,
    ],
    bare: [/\bdiscounts?\b|\bsconti\b|\brabatt(?:e)?\b|\bverg[üu]nstigungen\b|\br[ée]ductions?\b|割引/i],
    neg: /\b(?:apply(?:ing)?|process(?:ing)?|offer(?:ing)? guests|sell(?:ing)?|promot\w*|upsell\w*)\b[^.]{0,30}\bdiscount|\bdiscounts?\s+(?:to|for)\s+(?:guests|customers)\b/i,
  },
  transport: {
    strong: [
      /\b(?:free|complimentary|gratuit\w*)\s+(?:staff\s+|employee\s+)?(?:shuttles?|bus(?:es)?|transport\w*|transit|ski[- ]bus|navettes?|parking)\b/i,
      /\bnavettes?\s+gratuites?\b|\btransport\s+(?:assur[ée]|gratuit|pris en charge|fourni|provided|included)(?![a-z])/i,
      /\bfree\s+(?:bus|transit|ski[- ]bus)\s+pass\b|\b(?:bus|transit)\s+pass(?:es)?\s+(?:provided|included)\b/i,
      /\b(?:commut(?:e|ing)|commuter)\s+(?:allowance|benefits?|subsidy)\b|\bjobticket\b/i,
      /通勤手当|交通費(?:支給|全額)/,
    ],
    neg: /\b(?:driv(?:e|er|ing)|transporting|discount(?:s|ed)?)\b/i,
  },
  travel: {
    strong: [
      /\btravel\s+(?:contribution|reimbursements?|allowance|stipend|costs?\s+(?:are\s+)?(?:covered|paid|reimbursed)|expenses\s+(?:are\s+)?(?:covered|paid|reimbursed))\b/i,
      /\bcontribution\s+towards?\s+(?:your\s+)?travel\b/i,
      /\bflights?\s+(?:are\s+|is\s+)?(?:paid|included|covered|provided|reimbursed)\b|\b(?:paid|free)\s+(?:return\s+)?(?:flights?|airfare)\b/i,
      /\brelocation\s+(?:assistance|allowance|package|support|bonus)\b/i,
      /\bfrais\s+de\s+(?:voyage|d[ée]placement|transport)\s+(?:rembours|pris en charge)|\breisekosten(?:erstattung|zuschuss)\b/i,
    ],
    bare: [/^travel reimbursements?$|^travel contribution$/i],
    neg: /\b(?:book(?:ing)?|arrang(?:e|ing)|coordinat\w*|process(?:ing)?|plan(?:ning)?)\b[^.]{0,30}\btravel\b/i,
  },
  bonus: {
    strong: [
      /\b(?:end[- ]of[- ](?:the[- ])?season|completion|seasonal|season|retention|loyalty|sign[- ]?(?:on|ing)|annual|performance|year[- ]end|discretionary)\s+bonus(?:es)?\b/i,
      /\+\s*(?:an?\s+)?(?:annual\s+)?bonus\b|\bbonus\s+eligib/i,
      /\b13th(?:\s+and\s+14th)?[- ](?:month(?:['’]s)?\s+)?(?:salary|salaries|pay|wage)\b|\b13(?:e|[èe]me)\s+mois\b|\b13\.\s*monatslohn\b|\bprime\s+de\s+fin\s+de\s+saison\b/i,
      /賞与|ボーナス/,
    ],
    bare: [/\bbonus(?:es)?\b/i],
    neg: /\breferral\b|\bbonus (?:points|miles|card)\b|\b(?:is|would be|be|a|an added)\s+(?:a\s+)?(?:big\s+|huge\s+|real\s+|definite\s+)?bonus\b|\bbonus if\b/i,
  },
  insurance: {
    strong: [
      /\b(?:health|medical|dental|vision|travel)\s+(?:insurance|coverage|care package|plans?)\b[^.]{0,40}\b(?:provided|included|offered|available|covered|eligible|programs?)\b/i,
      /\binsurance\s+(?:is\s+)?(?:provided|included|offered|covered)\b/i,
      /\bmutuelle\b/i,
      /社会保険(?:完備|加入|あり|、)/,
    ],
    bare: [/\b(?:health|medical|dental|vision|travel|social|employment)\s+(?:insurance|coverage)\b|\bhealth\s?care\b|^insurance$|\bkrankenversicherung\b|\bsozialversicherung/i],
    neg: /\b(?:verif\w*|claims?|billing|bill|insurance (?:companies|providers?|carriers?)|workers['’]? comp\w*|liability)\b/i,
    skipConditional: true,
  },
  retirement: {
    strong: [
      /\b401\s?\(?k\)?/i,
      /\bretirement\s+(?:plan|savings|benefits?|account|contributions?|program)\b/i,
      /\b(?:employee(?:s['’])?|company|workplace)\s+pension\b|\bpension\s+(?:plan|scheme|contributions?|fund)\b/i,
      /\bplan\s+de\s+retraite\b|\bretraite\s+collective\b|\bPERE?CO\b|\bpensionskasse\b|\bbetriebliche\s+altersvorsorge\b|厚生年金/i,
    ],
    neg: /\b(?:records|data entry|administ\w*|process(?:es|ing)?)\b/i,
    skipConditional: true,
  },
  paid_leave: {
    strong: [
      /\bpaid\s+(?:time\s+off|vacation|(?:public\s+|statutory\s+|bank\s+)?holidays?|leave|sick\s+(?:time|leave|days))\b/i,
      /\bPTO\b/,
      /\bholiday pay\b|\bannual (?:paid )?leave\b|\bsick (?:leave|time|days)\s*:?\s*\d/i,
      /\bcong[ée]s\s+pay[ée]s\b|\bbezahlter\s+urlaub\b/i,
      /有給休暇|有休/,
    ],
    neg: /\bunpaid\b|\bno\s+(?:paid|pto)\b/i,
    skipConditional: true,
  },
  childcare: {
    strong: [
      /\b(?:free|discounted|subsidi[sz]ed|on-?site)\b[^.]{0,30}\b(?:daycare|day care|childcare|child care|cr[èe]che|kita)\b[^.]{0,40}\b(?:employees|staff|children|for you)\b/i,
      /\b(?:discounted|free|subsidi[sz]ed|on-?site)\s+(?:daycare|day care|childcare|child care)\b/i,
    ],
    neg: /\b(?:attendant|staff\s+are|experience|equipment|duties|responsible|caring for)\b/i,
    skipConditional: true,
  },
  uniform: {
    strong: [
      /\buniforms?\s+(?:is\s+|are\s+)?(?:provided|supplied|included|issued|entretenu)\b|\b(?:free|complimentary)\s+(?:staff\s+)?uniforms?\b|\b\w+\s+uniform\s+provided\b/i,
      /\buniforme\s+(?:fourni|entretenu|offert)|\btenue\s+(?:de\s+travail\s+)?fournie\b|\bdivisa\b[^.]{0,30}\b(?:fornit|aziendal)|\b(?:dienstkleidung|arbeitskleidung)\b[^.]{0,30}\bgestellt\b|制服(?:貸与|支給)/i,
    ],
    bare: [/^uniforms?$/i],
    neg: /\b(?:wear|must|maintain|launder)\b/i,
  },
  tips: {
    strong: [
      /\+\s*tips\b|\bplus\s+tips\b|\bshare\s+of\s+(?:the\s+)?(?:weekly\s+)?tips\b|\btips?\s+(?:pool|share)\b(?!\s+(?:compliance|procedures))/i,
    ],
    bare: [/^gratuities$|^tips$|\bpourboires\b|\btrinkgeld\b/i],
    neg: /\b(?:handl\w*|process\w*|count\w*|report\w*|compl\w*|accurately)\b/i,
  },
}

function hasRule(rule: Rule, cs: string[], ben: boolean[], cond: boolean[]): string | null {
  for (const [i, c] of cs.entries()) {
    if (rule.neg?.test(c)) continue
    if (rule.skipConditional && cond[i]) continue
    if (rule.strong.some(r => r.test(c))) return c
    if (ben[i] && c.length <= 160 && rule.bare?.some(r => r.test(c.replace(/[.:!]+$/, '')))) return c
  }
  return null
}

// ---- pay -----------------------------------------------------------------

const PAY_LABEL = /\b(?:pay|pays|paid|wage|wages|salary|salaire|rémunération|lohn|gehalt|lön|lønn|palkka|compensation|hourly rate|rate of pay|pay rate|earn|earning|starting at|starts at|base rate|gross)\b|\btarif\b/i
const PAY_NOT = /\b(?:rent|rental|accommodation|housing|lodging|deposit|fees?|costs?|charged?|deduct(?:ed|ion)?|price|discount|bonus|bonuses|stipend for|allowance for|per night|retail|value|worth|reimburse)\b/i

type Period = 'hr' | 'day' | 'wk' | 'mo' | 'yr'
const PERIOD_RE = /^\s*(?:\/\s*|per\s+|an?\s+|a\s+|par\s+|pro\s+|\/\s*per\s+)?(hour|hr|h|heure|stunde|timme|time|tunti|day|jour|tag|dag|päivä|week|wk|semaine|woche|vecka|uke|month|mo|mois|monat|månad|måned|kuukausi|year|yr|annum|annually|an|jahr|år|vuosi)\b/i
const PERIOD_MAP: Record<string, Period> = {
  hour: 'hr', hr: 'hr', h: 'hr', heure: 'hr', stunde: 'hr', timme: 'hr', time: 'hr', tunti: 'hr',
  day: 'day', jour: 'day', tag: 'day', dag: 'day', 'päivä': 'day',
  week: 'wk', wk: 'wk', semaine: 'wk', woche: 'wk', vecka: 'wk', uke: 'wk',
  month: 'mo', mo: 'mo', mois: 'mo', monat: 'mo', 'månad': 'mo', 'måned': 'mo', kuukausi: 'mo',
  year: 'yr', yr: 'yr', annum: 'yr', annually: 'yr', an: 'yr', jahr: 'yr', 'år': 'yr', vuosi: 'yr',
}
const RANGES: Record<Period, [number, number]> = {
  hr: [5, 250], day: [40, 2500], wk: [150, 10000], mo: [500, 25000], yr: [10000, 600000],
}

const CUR = '(\\$|€|£|CHF|CA\\$|C\\$|A\\$|NZ\\$|USD|CAD|EUR|GBP|SEK|NOK|DKK|¥|JPY)'
const NUM = '(\\d{1,3}(?:[,.\\s]\\d{3})+(?:[.,]\\d{1,2})?|\\d+(?:[.,]\\d{1,2})?)'
const SUFFIX_CUR = '(€|eur|euros?|e|chf|sek|kr|nok|dkk|£|\\$|usd|cad|jpy|yen)'
// "$22.00/hr - $29.22/hr", "$18 - $22 per hour", "USD 20/hour", "2356e/month", "€1,800 - €2,000 per month"
const MONEY_PREFIX = new RegExp(`${CUR}\\s?${NUM}(?:\\s*(?:\\/\\s*(?:hr|hour|h)\\.?)?\\s*(?:-|–|—|to|à|bis)\\s*${CUR}?\\s?${NUM})?`, 'gi')
const MONEY_SUFFIX = new RegExp(`(?<![\\w$€£])${NUM}(?:\\s*(?:-|–|—|to|à|bis)\\s*${NUM})?\\s?${SUFFIX_CUR}(?![a-z])`, 'gi')

function parseNum(s: string): number {
  const t = s.replace(/\s/g, '')
  // 1,234.56 / 1.234,56 / 1234 / 22.00 / 22,50
  if (/^\d{1,3}([,.]\d{3})+([.,]\d{1,2})?$/.test(t)) {
    const dec = /[.,]\d{1,2}$/.exec(t)
    const intPart = dec ? t.slice(0, -dec[0].length) : t
    return Number(intPart.replace(/[,.]/g, '') + (dec ? '.' + dec[0].slice(1) : ''))
  }
  return Number(t.replace(',', '.'))
}

function symbolFor(cur: string): string {
  const c = cur.toUpperCase()
  if (c === '$' || c === 'USD') return '$'
  if (c === 'CA$' || c === 'C$' || c === 'CAD') return 'CA$'
  if (c === 'A$') return 'A$'
  if (c === 'NZ$') return 'NZ$'
  if (c === '€' || c === 'EUR' || c === 'EUROS' || c === 'EURO' || c === 'E') return '€'
  if (c === '£' || c === 'GBP') return '£'
  if (c === '¥' || c === 'JPY' || c === 'YEN') return '¥'
  if (c === 'KR') return 'kr '
  return c + ' '
}

function fmt(n: number, period: Period): string {
  if (period === 'yr' && n >= 10000) return `${Math.round(n / 1000)}k`
  const decimals = period === 'hr' && n % 1 !== 0 ? 2 : 0
  return new Intl.NumberFormat('en-GB', { minimumFractionDigits: decimals, maximumFractionDigits: decimals }).format(n)
}

interface PayHit { text: string; period: Period }

function payIn(clause: string): PayHit | null {
  if (!PAY_LABEL.test(clause) || PAY_NOT.test(clause)) return null
  const hits: { cur: string; a: number; b?: number; end: number }[] = []
  for (const m of clause.matchAll(MONEY_PREFIX)) {
    hits.push({ cur: m[1], a: parseNum(m[2]), b: m[4] ? parseNum(m[4]) : undefined, end: (m.index ?? 0) + m[0].length })
  }
  if (!hits.length) {
    for (const m of clause.matchAll(MONEY_SUFFIX)) {
      hits.push({ cur: m[3], a: parseNum(m[1]), b: m[2] ? parseNum(m[2]) : undefined, end: (m.index ?? 0) + m[0].length })
    }
  }
  for (const h of hits) {
    // Period right after the amount ("/hr", "per month"), else a trailing "/hr" on the range.
    let p = PERIOD_RE.exec(clause.slice(h.end))
    if (!p) {
      const tail = clause.slice(h.end, h.end + 25)
      p = /(?:\/|per\s+)(hour|hr|day|week|month|year|annum)\b/i.exec(tail)
      if (!p && /\b(?:annual|yearly|per annum)\b/i.test(clause)) p = ['', 'year'] as unknown as RegExpExecArray
      if (!p && /\bhourly\b/i.test(clause)) p = ['', 'hour'] as unknown as RegExpExecArray
      if (!p && /\bmonthly\b/i.test(clause)) p = ['', 'month'] as unknown as RegExpExecArray
    }
    if (!p) continue
    const period = PERIOD_MAP[p[1].toLowerCase()]
    if (!period) continue
    const [lo, hi] = RANGES[period]
    if (!(h.a >= lo && h.a <= hi)) continue
    if (h.b !== undefined && !(h.b >= h.a && h.b <= hi)) continue
    const sym = symbolFor(h.cur)
    // CHF/SEK style codes read better after a space; symbols sit on the number.
    const body = h.b !== undefined && h.b !== h.a ? `${fmt(h.a, period)}–${fmt(h.b, period)}` : fmt(h.a, period)
    return { text: `${sym}${body}/${period}`, period }
  }
  return null
}

function findPay(cs: string[]): { text: string; clause: string } | undefined {
  for (const c of cs) {
    const hit = payIn(c)
    if (hit) return { text: hit.text, clause: c }
  }
  return undefined
}

// ---- entry ---------------------------------------------------------------

/** Pass `why` to collect the clause behind each perk (audits, tests). */
export function extractPerks(input: PerkInput, why?: Partial<Record<PerkKey, string>>): JobPerks {
  const picks = (input.benefits ?? []).map(b => (b ?? '').trim()).filter(Boolean)
  const text = [input.description, ...(input.extra ?? []), picks.length ? `Benefits:\n${picks.join('\n')}` : ''].filter(Boolean).join('\n')
  const cs = clauses(text)
  const out: JobPerks = { v: PERKS_VERSION }
  const ben = inBenefits(cs)
  const cond = conditional(cs)
  const set = (k: PerkKey, clause: string | null) => {
    if (!clause) return
    if (k !== 'pay') out[k] = true
    if (why) why[k] = clause
  }
  set('accommodation', hasAccommodation(cs, input.title, ben))
  set('lift_pass', hasLiftPass(cs, input.title, ben))
  set('meals', hasMeals(cs))
  set('visa', input.visaSponsorship === true ? 'employer: visa sponsorship available' : hasVisa(cs, ben))
  for (const [k, rule] of Object.entries(RULES) as [BoolPerk, Rule][]) set(k, hasRule(rule, cs, ben, cond))
  const pay = findPay(cs)
  if (pay) { out.pay = pay.text; if (why) why.pay = pay.clause }
  return out
}

export function perksEqual(a: unknown, b: JobPerks): boolean {
  if (!a || typeof a !== 'object') return false
  const x = a as Record<string, unknown>
  const keys: string[] = ['v', 'pay', ...BOOL_PERKS]
  return keys.every(k => (x[k] ?? undefined) === ((b as Record<string, unknown>)[k] ?? undefined))
}

/** Read a stored perks value (job_post.perks) safely; null when unset or malformed. */
export function normalizePerks(raw: unknown): Omit<JobPerks, 'v' | 'at'> | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const r = raw as Record<string, unknown>
  const out: Omit<JobPerks, 'v' | 'at'> = {}
  for (const k of BOOL_PERKS) if (r[k] === true) out[k] = true
  if (typeof r.pay === 'string' && r.pay.length > 0 && r.pay.length <= 40) out.pay = r.pay
  return Object.keys(out).length ? out : null
}
