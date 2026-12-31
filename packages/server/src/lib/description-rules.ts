/**
 * Cleanup rules for scraped job descriptions: the patterns that turn an
 * employer's careers page (as text) into something that reads well on SZN.
 *
 * Deterministic, no LLM. Applied by description-cleanup.ts before
 * description-format.ts builds the HTML, at scrape/backfill time (the result
 * is stored in job_post.description_clean), so none of it runs on a page
 * request in the normal case.
 *
 * Every pattern is tested against ONE trimmed line (leading bullet removed),
 * anchored with ^…$ wherever possible: linear, no backtracking surprises.
 *
 * ── Adding a pattern ("learn as we go") ─────────────────────────────────
 * 1. Run the report: `npm run descriptions:audit -w @szn/server` (live DB) or
 *    `… -- --json dump.json` (a dump). It lists, per source, the jobs whose
 *    cleaned text still trips a check (leading list, link residue, page
 *    chrome, long list, hard-wrapped lines …) and the lines that repeat
 *    across many jobs of one source (usually boilerplate or page chrome).
 * 2. Add the pattern here: GENERIC when it is page furniture any site could
 *    have, otherwise a SOURCE_RULES entry for that source_site with a
 *    one-line `note` naming a real job it fixes.
 * 3. Add that job's text as a fixture in test/description-cleanup.test.ts.
 * 4. Bump DESCRIPTION_FORMAT_VERSION (description-format.ts). The next
 *    scraper run (or `--descriptions-only`) rewrites every stored
 *    description built with older rules; job_post.description stays as
 *    scraped.
 */

export interface SourceRule {
  /** Tested against job_post.source_site ("jobs.tuigroup.com", "careers.smartrecruiters.com/RelaisChateaux"). */
  match: RegExp
  /** Why the rule exists, with a real example. */
  note: string
  /** The first line matching (after the first few body lines) and everything after it is page footer. */
  cutAt?: RegExp[]
  /** Body lines that must come before this source's own cutAt can apply (default 3, like the generic markers). */
  cutAtMinLines?: number
  /** Within the first 40 lines: drop everything up to and including the matching line (page header / nav). */
  startAfter?: RegExp[]
  /** Lines dropped wherever they are. */
  drop?: RegExp[]
  /** Paragraph lines moved to the small print at the end. */
  fine?: RegExp[]
  /**
   * A heading whose section (to the end of the role text) is moved ahead of
   * the employer's standard introduction, which then gets `introHeading`.
   */
  lead?: RegExp
  introHeading?: string
  /** The scraper's "Location:" preamble is garbled for this source: drop it. */
  dropPreambleLocation?: boolean
  /**
   * Bullet lists with no heading of their own get one: by their first item,
   * or `first` for the first such list (APIs that concatenate fields).
   */
  listHeadings?: { first?: string; byItem?: Array<[RegExp, string]> }
  /** Section headings are questions on a line of their own ("Why work for YHA?"). */
  questionHeadings?: boolean
  /**
   * A line of facts the page rendered as separate boxes, run together as text
   * ("Publiée le 02/11/2026CDD - 4 moisTemps pleinDébutant accepté…"):
   * group 1 is the run, split where a word ends and the next starts with a
   * capital. `labels` turns a part into a "Key: value" row (read as a fact);
   * other parts become bullets. Lines matching `dropBefore` just above it go.
   */
  gluedFacts?: { line: RegExp; labels: Array<[RegExp, string]>; dropBefore?: RegExp }
}

// ── Generic: any site ─────────────────────────────────────────────────────

/** Page footer / cookie banner / "related jobs": cut here (never in the first 3 body lines). */
export const GENERIC_CUT_AT: RegExp[] = [
  /^(manage (cookie )?consent|cookie (settings|preferences)|we use cookies\b.*|this (web)?site uses cookies\b.*)$/i,
  // Cookie banners read as text (Stoke Travel "Cookies! Who doesn't love Cookies?" / Complianz, Expr3ss "By continuing you agree to our use of cookies", "To provide the best experiences, we use technologies like cookies…").
  /^(cookies!.{0,60}|manage cookies|(your privacy and our )?cookies? policy\.?.{0,200}|by continuing,? (to use [^,]{0,40},? )?you agree to (our|the) use of cookies\b.*|.{0,60}\bwe use (technologies like )?cookies to\b.*)$/i,
  /^(share (on|this|via)\b.{0,30}|spread the word)$/i,
  /^(jobs in the same category|similar (jobs|vacancies|roles)|find similar jobs:?|related (jobs|vacancies)|other jobs you may like|you may also like|more jobs like this)$/i,
  /^(©|\(c\)|copyright)\s*(©\s*)?\d{4}\b.{0,60}$/i,
  /^(not registered\?.*|previously registered.*|register\s*\/\s*login)$/i,
  /^(powered by|built and maintained by)\b.{0,40}$/i,
  // A booking widget that sits after the job on a travel company's page (Spirit of Tasmania 'Select dates to view sailing schedule / Select your departure location / Loading…').
  /^(select dates to view (sailing|the)? ?schedule|select your departure (location|port)|sailing days date range fit?ler)$/i,
]

/** Site-footer links: cut here only near the end (the last 15 lines), where they can't be content. */
export const GENERIC_TAIL: RegExp[] = [
  /^(imprint|impressum|kontakt|contact|contact us|privacy|privacy policy|privacy notice|datenschutz\w*|cookies?|cookie policy|terms (&|and) conditions|sitemap|newsletter( signup)?)$/i,
]

/** Calls to action, navigation and ATS bookkeeping: dropped as whole lines. */
export const GENERIC_DROP: RegExp[] = [
  // Buttons and navigation that lost their link.
  /^(apply|apply now|apply here|apply here now|apply today|apply online|apply for this (job|position|role)|click to apply|submit (your )?application|je postule|postuler|postulez|candidater|jetzt bewerben|bewerben|jetzt online bewerben|candidati|candidatar|aplicar|inscríbete)[\s.!»›>]*$/i,
  /^(send|cancel|×|print|print this job|share|save|save job|add to watchlist|refer a friend( for this job)?|back|back to (jobs|search|results|all jobs|vacancies|top)|home|login|log in|sign in|register|se connecter|vous avez déjà postulé\s*\??|view (all )?(jobs|vacancies)|all jobs|search jobs|job details|vacancies|manage options|manage services|accept|deny|view preferences|save preferences)[\s.!»›>]*$/i,
  /^(facebook|linkedin|instagram|twitter|x|youtube|tiktok|share on (facebook|x|twitter|linkedin))$/i,
  // Widget and template residue: a spinner, a lone dash, separator rules, unfilled placeholders ("{title}", "Manage {vendor_count} vendors"), an HTML tag fragment ("<div").
  /^(loading|chargement|wird geladen|cargando)\s*(\.\.\.|…)?$/i,
  /^[━─═_=~*•·.\-–—]{3,}$|^—$/,
  /^.{0,30}\{[a-z_]+\}.{0,30}$/i,
  /^<\/?[a-z][a-z0-9]*\b[^>]*>?$/i,
  /^(see all results|show (more|less)|read (more|less)|load more|view more)$/i,
  // A URL on its own, and the scraper's own "continued on" line.
  /^(https?:\/\/\S+|www\.\S+)$/i,
  /^full description on the employer's site:?\s*\S*$/i,
  // Our listing-only stub: nothing to read; the page shows the facts and Apply.
  /^.{3,240}\. See the full job description and apply on the employer's site\.$/,
  // Text of a link whose target was lost.
  /^(click here|to learn more,? (please )?(review|see|visit)|for more information on [^.]{0,60}, click here)\b.{0,120}$/i,
  // ATS bookkeeping.
  /^#[\p{L}\p{N}_-]+$/u,
  /^(job ?(id|ref(erence)?|no\.?|number|code)|ref(erence)?( no\.?| number| id)?|requisition( id| number)?|req(uisition)? id|job segment|posted on|date posted|published on|reference date|job code function|business unit|job category|frequency)\b\s*[:#]?.{0,80}$/i,
  /^(apply by|closing date)\s*:?\s*no (expiry|closing) date$/i,
  // An ATS's hidden "applied via Indeed" notice and account menu, read as text (ReadyTech: Seeka, Costa).
  /^(my account|my applications|my profile)$/i,
  /^(thank you for your interest in this position\.?|we have received your application from (indeed|seek|linkedin)\b.{0,80}|to finish your application,? we will email you further details\.?)$/i,
  // Application-form furniture: the documents to attach, even run together ("Curriculum VitæLettre de motivation").
  /^(?:(?:curriculum vit(?:æ|ae)|cv|lettre de motivation|cover letter|resume|résumé|lebenslauf|anschreiben|motivationsschreiben)[\s,/+&]*){1,4}$/i,
  /^(éléments nécessaires pour postuler|document\(s\)|documents? (requis|à fournir|required)|required documents)$/i,
]

/** Sentences inside a paragraph that only point at a link we no longer have. */
export const GENERIC_DEAD_SENTENCE: RegExp[] = [
  /\bclick here\b/i,
  /^(for (more|further) information|to learn more|find out more|to find out more|learn more)\b[^.]*\b(visit|website|www\.|https?:|follow us|follow @)/i,
  /\b(please )?(visit|see|check out) our [^.]{0,40}\b(website|careers? (page|site)|jobs? (page|site)|faqs?)\b/i,
  /\bfollow @\w+/i,
  /\b(visit|see|go to|check out)\s+(us at\s+)?(https?:\/\/|www\.)\S+/i,
  // A pointer at a video/link that is gone (Costa: 'Watch "Costa Well Grown" to learn more about who we are and what we do:' / 'Check out "Costa Well Grown" at https://vimeo.com/… to learn more').
  /^(watch|check out)\b[^.]{0,80}\bto (learn|find out) more\b[^.]{0,60}:$/i,
  /\b(watch|check out)\b[^.]{0,60}\bat (https?:\/\/|www\.)\S+/i,
  // "Apply now by submitting your CV and cover letter through our online application process." (Seeka): the page's Apply button does this.
  /^apply (now|today) (by|via|through)\b[^.]{0,120}\b(application|apply|form)\b[^.]{0,40}[.!]?$/i,
  // A call to action that ends the text ("Can you see yourself here- Apply now!", "Then apply now!").
  /^(?:.{0,40}[-–—!]\s*|then |so )?apply (now|today)\b[^.]{0,60}[.!]*$/i,
  /^.{0,50}\bapply now!*$/i,
  // 'Click on the "Apply Now" link at the bottom of this page to access the … form.' (Contiki): the page's Apply button.
  /^click (on )?the ["“]?apply( now| here)?["”]? (link|button)\b/i,
]
/** Cheap first test before splitting a line into sentences. */
export const DEAD_SENTENCE_HINT = /click here|click (on )?the|more information|learn more|find out more|website|careers? (page|site)|jobs? (page|site)|faqs?\b|follow @|https?:\/\/|www\.|apply (now|today)/i

/** Legal and process boilerplate: kept, quietly, as small print at the end. */
export const GENERIC_FINE: RegExp[] = [
  /\bequal (employment )?opportunit(y|ies)\b.{0,40}\bemployer\b/i,
  /\bis an equal opportunity\b/i,
  /\bwithout regard to (race|age|sex|color|colour|religion)\b/i,
  /\bE-Verify\b/,
  /\bredact information that identifies their age\b/i,
  /^we follow all federal, state,? and local laws\b/i,
  /^minors hired into this position\b/i,
  /^the expected pay range is\b/i,
  /^(please note,? )?this job description is (not designed|a general overview|not intended)\b/i,
  /^functions, duties, responsibilities,? and activities may change\b/i,
  /^please note that all official communications\b/i,
  /\bdrug[- ]free workplace\b/i,
  /\b"?at[- ]will"? relationship\b/i,
  /^(all|any) offers? of employment (is|are) (contingent|conditional)\b/i,
  /^(we|the company) (is|are) committed to (providing )?reasonable accommodations?\b/i,
  /^applicants (with disabilities )?(may|who) (request|require) (a )?reasonable accommodations?\b/i,
  /\b(pursuant to|in accordance with) [^.]{0,40}\bprivacy (policy|notice)\b/i,
  /^the terms and conditions for the position are subject to a collective/i,
]

/** Headings of a notice (third-party employer, scam warning): the notice follows the role instead of leading it. */
export const NOTICE_HEADING =
  /^(important|please note|note|notice|disclaimer|attention|wichtig|hinweis|avis important|à noter)\b.{0,60}$|\bthird[- ]party employ/i

/** Headings of a company section that should follow the role, not lead it. */
export const COMPANY_HEADING =
  /^(company description|about (the )?company|about us|who we are|our company|description de l'entreprise|l'entreprise|qui sommes-nous \??|über uns|unternehmensbeschreibung|chi siamo|descrizione dell'azienda|sobre nosotros|descripción de la empresa|om oss|om företaget)$/i

// ── Per source ────────────────────────────────────────────────────────────

export const SOURCE_RULES: SourceRule[] = [
  {
    match: /^jobs\.vailresortscareers\.com$/,
    note: 'Vail: 3 paragraphs of company intro + benefits lead every job; the role ("Job Summary") starts halfway down (e.g. Snow Cat Operator 0057812a).',
    lead: /^job summary$/i,
    introHeading: 'About Vail Resorts',
  },
  {
    match: /^www\.wilsonhalligan\.com$/,
    note: 'Wilsonhalligan: contact block, registered address and a full cookie-consent banner after every job (Deckhand / Tender Driver 28afc635).',
    cutAt: [/^we['’]re here to help$/i, /^registered address$/i, /^manage consent$/i],
  },
  {
    match: /^jobs\.tuigroup\.com$/,
    note: 'TUI: "Job Segment / Apply now » / Find similar jobs / Imprint / © TUI AG" footer (TUI Sales and Excursion Rep 0c5de2ea).',
    cutAt: [/^job segment:?$/i, /^(find similar jobs|ähnliche stellen suchen|zoek soortgelijke banen|trouver des offres similaires|buscar empleos similares|cerca lavori simili|hitta liknande jobb):?$/i],
    drop: [/^workplace:?\s*(onsite|on-site)?$/i],
  },
  {
    match: /^www\.markwarner\.co\.uk/,
    note: 'Mark Warner: breadcrumb "• Home", the title twice with "ref: 40186", and an "Apply / Open Date / Closing Date" footer (Fitness Instructor 154b601f).',
    startAfter: [/^home$/i],
    drop: [/\bref:\s*\d+$/i, /^competitive seasonnaire package$/i],
    cutAt: [/^apply$/i, /^open date\s*:/i],
  },
  {
    // ReadyTech (PageUp-style) job pages: costagroup.currentjobs.co, seeka.careercentre.net.nz.
    match: /^[\w-]+\.(currentjobs\.co|careercentre\.net\.nz)$/,
    note: 'ReadyTech ATS (Costa, Seeka): the page header ("My Account / Vacancies / Login / Register" and the hidden "We have received your application from Indeed" notice) and footer (Position description / Apply now / Share / Job no / Location / Print) are part of the text (Costa Tomato Picking 194d4be8, Seeka Orchard Manager 9306c8ca).',
    startAfter: [/^to finish your application we will email you further details\.?$/i],
    cutAt: [/^position description$/i, /^apply now$/i],
    questionHeadings: true,
  },
  {
    match: /^corporate\.andermatt-swissalps\.ch$/,
    note: 'Andermatt: site navigation ("Discover / People / Company / Sustainability …") after the job (Director of Rooms 823e5e0a).',
    cutAt: [/^discover$/i],
  },
  {
    match: /\.softy\.pro$/,
    note: 'Softy (Compagnie des Alpes, Maison Bouvier): the preamble location is the page header run together ("Domaine Skiable Méribel AlpinaAgent d\'entretien … Mise en ligne le …"), plus apply-form chrome (Agent d\'entretien 36cb18be).',
    dropPreambleLocation: true,
    drop: [/^(ℹ️|ℹ)?\s*infos de l'offre$/iu, /^publiée le \d.*$/i],
    // Gouvernant(e) b4877407: "Publiée le 02/11/2026CDD - 4 moisTemps pleinDébutant acceptéPermis: BAucun diplôme exigé".
    gluedFacts: {
      line: /^publiée le \d{1,2}\/\d{1,2}\/\d{4}\s*(\S.*)$/i,
      labels: [
        [/^(cdd|cdi|contrat|saisonnier|intérim|interim|stage|apprentissage|alternance|extra|profession libérale|indépendant|freelance)\b/i, 'Contrat'],
        [/^temps (plein|partiel)$/i, 'Temps de travail'],
      ],
      dropBefore: /^(ℹ️|ℹ)?\s*infos de l'offre$/iu,
    },
  },
  {
    match: /^(vacancies\.neilson\.co\.uk|[\w-]+\.tribepad[\w-]*\.com)$/,
    note: 'Tribepad (Neilson, Ski Famille): the job\'s own "Apply" box and a "Jobs in the same category" list follow the text (Sous Chef 0a74664f, Hotel Night and Kitchen Porter 32e3b0d8).',
    cutAt: [/^apply$/i],
    dropPreambleLocation: true,
  },
  {
    match: /^hollandamericaprincess\.pinpointhq\.com$/,
    note: 'Pinpoint API concatenates description, responsibilities, requirements and benefits with no headings (Assistant Manager, Housekeeping 9aff1e8a).',
    listHeadings: {
      first: 'What you’ll do',
      byItem: [
        [/^must (pass|be|have)\b/i, 'What you’ll need'],
        [/^travel - free cruise\b/i, 'Perks'],
      ],
    },
  },
  {
    match: /^jobs\.hillrobinson\.com$/,
    note: 'Hill Robinson: a "** Please read the full job description carefully …" recruiter notice closes every job.',
    fine: [/^\*\* please read the full job description\b/i],
  },
  {
    match: /^yha\.teamtailor\.com$/,
    note: 'YHA: "YHA Job Title: …" bookkeeping line at the end; the hostel/region line in the headline block ("YHA Yorkshire, Peaks and Cities"); question headings run into the text (Kitchen Manager 1c212681).',
    drop: [/^yha job title:.*$/i, /^yha [^.!?:]{2,80}$/i],
    questionHeadings: true,
  },
  {
    match: /^setsuniseko\.com$/,
    note: 'Setsu Niseko: the site footer (address, phone numbers, real-estate galleries, nav, newsletter) follows each job (06eb1b8d).',
    cutAt: [/^\d+-\d+ \d+-jo \d+-chome\b/i, /^reservations$/i],
  },
  {
    match: /^www\.spiritoftasmania\.com\.au$/,
    note: 'Spirit of Tasmania: the site\'s sailing-schedule booking widget follows each job ("Apply Here / Select dates to view sailing schedule / … / Loading…", Customer Service Officer dd193fde).',
    cutAt: [/^apply here$/i, /^ship status$/i, /^schedule sailing$/i],
  },
  {
    match: /^www\.contiki\.com$/,
    note: 'Contiki: FAQ accordion questions whose answers load by script, then the site footer and mailing-list banner (Trip Driver 03e7e096).',
    cutAt: [/^explore (our other )?vacancies$/i, /^who we are$/i],
    drop: [/^(what are the requirements|what happens next|how do i apply|is there anything else i should know|still not sure|do i need to be fully vaccinated\b.{0,80})\?$/i, /^faqs?$/i, /^visit our team page\b.*$/i],
  },
  {
    match: /^www\.stoketravel\.com$/,
    note: 'Stoke Travel: newsletter sign-up, latest articles, social links and a Complianz cookie banner follow the job; a "returner\'s form here" link line (Festival Crew cc0aabbc).',
    cutAt: [/^join the boozeletter$/i, /^latest stokepedia articles$/i, /^connect with us$/i],
    drop: [/^\(or if you[’']ve been a part of our crew before, fill out our returner[’']s form here!?\)$/i],
  },
  {
    match: /^www\.sailionian\.com$/,
    note: 'Sail Ionian: the careers section menu ("Our Story / Our Team / Work at Sail Ionian / Contact Sail Ionian") above every job (RYA Cruising Instructor 08c7cef1).',
    drop: [/^(our story|our team|work at sail ionian|contact sail ionian)$/i],
  },
  {
    match: /^grupoibiza\.cloudodoo\.com$/,
    note: 'Ibiza Rocks (Odoo): icon tiles with no text after "What We Offer" ("Benefits & Discounts / Trainings & Progression / Wellbeing Activities / Company Culture", 528 Customer Care 0369c531).',
    drop: [/^(benefits (&|and) discounts|trainings? (&|and) progression|wellbeing activities|company culture)$/i],
  },
  {
    match: /^careers\.intrepidtravel\.com$/,
    note: 'Intrepid (SuccessFactors): the closing line is repeated hard-wrapped ("…close the role" / "early if we receive…", Albania Tour Leader).',
    drop: [/^we encourage you to apply as soon as possible as we may close the role$/i, /^early if we receive a high volume of suitable applications$/i],
  },
  {
    match: /^www\.sommets\.com$/,
    note: 'Les Sommets (Quebec, #302): breadcrumb + "Back to the list" above every job; the "Position summary" tag boxes, "Published on", "Interested in this job? / Apply for this job / To apply" and the CMS "Content/Commerce Schedule Date" stamps after it (Cook d634ccb0).',
    startAfter: [/^back to the list$/i],
    cutAtMinLines: 1,
    cutAt: [/^position summary$/i, /^interested in this job\?$/i, /^to apply$/i, /^(content|commerce) schedule date:.*$/i],
    drop: [/^see french version for full description\.?$/i, /^arrow_forward$/i, /^published on:?.{0,30}$/i],
  },
  {
    match: /^careers\.smartrecruiters\.com/,
    note: 'SmartRecruiters (Aspen, Relais & Châteaux): "Company Description" leads; handled by the generic company-section move. E-Verify poster line at the end.',
    drop: [/^e-verify & right to work poster$/i],
  },
]

export function rulesFor(source: string | null | undefined): SourceRule[] {
  if (!source) return []
  return SOURCE_RULES.filter(r => r.match.test(source))
}
