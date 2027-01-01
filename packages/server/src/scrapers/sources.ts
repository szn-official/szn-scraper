/**
 * The list of employers SZN ingests jobs from. Adding a company on a
 * supported ATS = one entry here. Research notes (volumes, robots/ToS) live
 * in the PR description and docs/scraper-sources.md.
 *
 * Only employers' own career feeds are used. Competitor job boards
 * (Natives, Seasonworkers, Chairlift Careers, SkiJobs, AdventureWork...)
 * are deliberately excluded.
 */
import type { SourceScope } from './lib/classify.js'
import type { SeasonKind, World } from '../lib/worlds.js'
import type { CareerSite, WorkdaySite } from './adapters/workday.js'
import type { PagesConfig } from './adapters/pages.js'
import { EU_EMPLOYERS, type DirectoryEmployer } from './eu-employers.js'

interface Base {
  id: string
  displayName: string
  scope: SourceScope
  company: string
  website?: string
  /** Regex (case-insensitive) of locations to skip, e.g. a group's summer-only lodges. */
  excludeLocation?: string
  /** Max per-job detail requests per run (new postings only). */
  detailBudget?: number
  /** Resort to tag when a posting names none (employers in one resort). */
  defaultResort?: string
  /** Country to tag when neither the posting nor a resort gives one. */
  defaultCountry?: string
  /** Take the resort from the title first (the feed's location is the group's office). */
  preferTitleResort?: boolean
  /** What kind of season (default snow) and, beyond snow, the usual season and months (lib/worlds.ts). */
  world?: World
  season?: SeasonKind
  months?: [number, number]
  /** Pin job_post.source_site (only for sources whose stored rows predate the default). */
  sourceSite?: string
  enabled?: boolean
  /** Only titles that name a role (generic careers-page readers). */
  requireRole?: boolean
  /** A fully read source that lists no roles expires its jobs. */
  expireWhenEmpty?: boolean
  /** Jobs go to this existing (employer-owned) company profile; see ScraperPlugin.companyProfileId. */
  companyProfileId?: string
  /** Regex (case-insensitive): keep only postings whose department matches (one brand of a group feed). */
  departmentPattern?: string
  /** Regex (case-insensitive): skip postings whose department matches (a group's car-rental or office teams). */
  excludeDepartment?: string
  /** Regex (case-insensitive): keep only postings whose title matches (a transport group's marine roles). */
  titlePattern?: string
  /** Regex (case-insensitive): skip postings whose title matches (a recruiting-event post on a hotel group's board). */
  excludeTitle?: string
  /** Regex (case-insensitive): keep only postings whose location matches (a hotel group's resort hotels, not its city ones). */
  locationPattern?: string
}

export type SourceConfig =
  | (Base & { kind: 'workday'; careersUrl: string; sites: Array<Omit<WorkdaySite, 'company'> & { company?: string; brandFromBullet?: boolean }>; /** The group's own careers site, for job text Workday won't give (workday.ts fillFromCareerSite). */ careerSite?: CareerSite })
  | (Base & { kind: 'teamtailor'; host: string })
  | (Base & { kind: 'smartrecruiters'; companyId: string; /** Extra posting-API filters, e.g. 'country=ca' (Accor's ~10k postings). */ query?: string })
  | (Base & { kind: 'pinpoint'; subdomain: string })
  | (Base & { kind: 'bamboohr'; subdomain: string })
  | (Base & { kind: 'successfactors-feed'; feedUrl: string; careersUrl: string })
  | (Base & { kind: 'personio'; subdomain: string; tld?: 'de' | 'com' })
  | (Base & { kind: 'recruitee'; subdomain: string })
  | (Base & { kind: 'workable'; account: string })
  | (Base & { kind: 'breezy'; subdomain: string })
  | (Base & { kind: 'manatal'; slug: string })
  | (Base & { kind: 'adp'; cid: string; ccId?: string; /** en_US by default; Canadian career centres list under en_CA. */ lang?: string })
  | (Base & { kind: 'pages'; careersUrl: string } & PagesConfig)
  | (Base & { kind: 'greenhouse'; boards: string[] })
  | (Base & { kind: 'cvmanager'; companyId: string; careersUrl: string; seasonalOnly?: boolean })
  | (Base & { kind: 'belleville' })
  | (Base & { kind: 'taleo-tbe'; host: string; path: string; org: string; cws: number })
  | (Base & { kind: 'dayforce'; namespace: string; boards: string[]; /** en-US by default; Valcartier's board only lists under fr-CA. */ culture?: string })
  | (Base & { kind: 'clearcompany'; siteId: string; slug: string })

/** Club Med ads placed in its mountain resorts (page HTML; the site footer also says "French Alps", so the ad's own field is matched). */
const CLUB_MED_ALPS = 'Job location:\\s*(</b>)?\\s*(Resorts? in the )?(French|Swiss|Italian) Alps|Job location:\\s*(</b>)?\\s*Club Med (Serre|Les Arcs|Arcs|La Plagne|Tignes|Val Thorens|Alpe|Les Deux Alpes|Les 2 Alpes|Peisey|Valmorel|La Rosi|Grand Massif|Samo|Saint-Moritz|St\\.? Moritz|Pragelato|Sestriere)'

const ALTERRA_SITES: Array<[site: string, company: string]> = [
  ['MammothMountain', 'Mammoth Mountain'],
  ['JuneMountain', 'June Mountain'],
  ['Mont-Tremblant', 'Tremblant'],
  ['SkiButlers', 'Ski Butlers'],
  ['SnowshoeMountain', 'Snowshoe Mountain'],
  ['SteamboatSkiResort', 'Steamboat'],
  ['WinterParkResort', 'Winter Park Resort'],
  ['PalisadesTahoe', 'Palisades Tahoe'],
  ['SugarbushResort', 'Sugarbush Resort'],
  ['StrattonMountain', 'Stratton Mountain'],
  ['DeerValleyResort', 'Deer Valley Resort'],
  ['SolitudeMountainResort', 'Solitude Mountain Resort'],
  ['CrystalMountain', 'Crystal Mountain'],
  ['BigBearMountainResort', 'Big Bear Mountain Resort'],
  ['BlueMountainResort', 'Blue Mountain Resort'],
  ['schweitzer', 'Schweitzer'],
  ['ArapahoeBasin', 'Arapahoe Basin'],
  ['CMHHeli-Skiing', 'CMH Heli-Skiing'],
  ['MikeWiegeleHelicopterSkiing', 'Mike Wiegele Helicopter Skiing'],
]

const OWN_SOURCES: SourceConfig[] = [
  // ── North American resort groups ──────────────────────────────────────
  {
    id: 'vail-resorts', displayName: 'Vail Resorts', kind: 'successfactors-feed', scope: 'ski-employer',
    company: 'Vail Resorts', website: 'https://www.vailresorts.com',
    // Broomfield is HQ. Grand Teton Lodge Co. (Moran, WY) is summer-only: it
    // was excluded until 27 Dec 2026 and is now kept as mountain summer, like
    // the resorts' own summer roles (bike parks, golf). Denver Front Range cities are the distribution centre, warehouse and
    // city retail stores, and Squamish is a year-round outlet store: none of
    // them are resort jobs (first live run, 18 Dec 2026).
    excludeLocation: '\\b((Broomfield|Aurora|Denver|Littleton|Lone Tree|Englewood|Centennial|Lakewood|Golden|Boulder|Colorado Springs|Fort Collins), CO|Squamish, BC)\\b',
    feedUrl: 'https://jobs.vailresortscareers.com/sitemap.xml',
    careersUrl: 'https://jobs.vailresortscareers.com',
  },
  {
    // Run 50312357394 (18 Dec 2026): from GitHub runners Workday answers HTTP 429
    // for 7 of 19 sites and for detail requests; 12 sites listed (283 postings), so
    // a run stores listing data only and skips expiry. Left enabled: listings
    // are real, stubs get their detail on later runs (hasFullDescription), and
    // expiry stays off while a run is partial. Disable here if 429s get worse.
    id: 'alterra', displayName: 'Alterra Mountain Company', kind: 'workday', scope: 'ski-employer',
    company: 'Alterra Mountain Company', website: 'https://www.alterramtnco.com',
    careersUrl: 'https://jobs.alterramtnco.com', detailBudget: 120,
    // Stubs (Workday 429s from GitHub's runners) get their text from the careers
    // site's own job pages: up to 200 pages a run, ~4 min at the 1 s host delay (1 Jan 2027).
    careerSite: { origin: 'https://jobs.alterramtnco.com', budget: 200 },
    sites: ALTERRA_SITES.map(([site, company]) => ({ host: 'alterra.wd1.myworkdayjobs.com', tenant: 'alterra', site, company })),
  },
  {
    id: 'powdr', displayName: 'POWDR', kind: 'workday', scope: 'mixed', // also runs Zion lodges, so resort match required
    company: 'POWDR', website: 'https://www.powdr.com',
    careersUrl: 'https://powdr.wd12.myworkdayjobs.com/en-US/POWDR_Careers', detailBudget: 60,
    sites: [{ host: 'powdr.wd12.myworkdayjobs.com', tenant: 'powdr', site: 'POWDR_Careers', brandFromBullet: true }],
  },
  {
    id: 'aspen-snowmass', displayName: 'Aspen Skiing Company', kind: 'smartrecruiters', scope: 'mixed',
    company: 'Aspen Snowmass', website: 'https://www.aspensnowmass.com', companyId: 'AspenSkiingCompany', detailBudget: 60,
    sourceSite: 'careers.smartrecruiters.com', // rows stored before per-company source sites
  },
  {
    id: 'brimacombe', displayName: 'Brimacombe', kind: 'bamboohr', scope: 'ski-employer',
    company: 'Brimacombe', website: 'https://brimacombe.ca', subdomain: 'brimacombe',
  },
  // ── UK chalet operators ──────────────────────────────────────────────
  {
    id: 'le-ski', displayName: 'Le Ski', kind: 'pinpoint', scope: 'ski-employer',
    company: 'Le Ski', website: 'https://www.leski.com', subdomain: 'leski',
  },
  {
    id: 'ski-beat', displayName: 'Ski Beat', kind: 'pinpoint', scope: 'ski-employer',
    company: 'Ski Beat', website: 'https://www.skibeat.co.uk', subdomain: 'skibeat',
  },
  // ── Alps hotels, shops and resorts (Teamtailor) ───────────────────────
  {
    id: 'six-senses-crans-montana', displayName: 'Six Senses Crans-Montana', kind: 'teamtailor', scope: 'ski-employer',
    company: 'Six Senses Crans-Montana', host: 'sixsensescransmontana.teamtailor.com',
  },
  {
    id: 'maison-pinturault', displayName: 'La Maison Pinturault', kind: 'teamtailor', scope: 'ski-employer',
    company: 'La Maison Pinturault', website: 'https://www.lamaisonpinturault.com', host: 'carrieres.lamaisonpinturault.com',
  },
  {
    id: 'alpazur-hotels', displayName: 'Alp\'Azur Hotels', kind: 'teamtailor', scope: 'mixed',
    company: 'Alp\'Azur Hotels', host: 'alpazurhotels-1738160088.teamtailor.com',
  },
  {
    id: 'experimental-group', displayName: 'Experimental Group', kind: 'teamtailor', scope: 'mixed',
    company: 'Experimental Group', host: 'careers.experimentalgroup.com',
  },
  {
    id: 'leitmotiv', displayName: 'Leitmotiv', kind: 'teamtailor', scope: 'mixed',
    company: 'Leitmotiv', host: 'leitmotiv.teamtailor.com',
  },
  {
    id: 'black-crows', displayName: 'Black Crows', kind: 'teamtailor', scope: 'mixed',
    company: 'Black Crows', website: 'https://www.black-crows.com', host: 'blackcrows.teamtailor.com',
  },
  // ── Andorra ──────────────────────────────────────────────────────────
  {
    id: 'grandvalira-setap', displayName: 'Grandvalira Resorts (SETAP365)', kind: 'teamtailor', scope: 'ski-employer',
    company: 'Grandvalira Resorts Andorra', website: 'https://www.grandvalira.com', host: 'rrhhsetap365.grandvaliraresorts.com',
  },
  {
    id: 'grandvalira-nevasa', displayName: 'Grandvalira Resorts (NEVASA)', kind: 'teamtailor', scope: 'ski-employer',
    company: 'Grandvalira Resorts Andorra', website: 'https://www.grandvalira.com', host: 'grandvaliraresortsandorra-nevasa.teamtailor.com',
  },
  // ── Scandinavia & Finland ────────────────────────────────────────────
  {
    id: 'tanndalen', displayName: 'Tänndalens Fjällanläggning', kind: 'teamtailor', scope: 'ski-employer',
    company: 'Tänndalen', host: 'tanndalen.teamtailor.com',
  },
  {
    id: 'idre-himmelfjall', displayName: 'Idre Himmelfjäll', kind: 'teamtailor', scope: 'ski-employer',
    company: 'Idre Himmelfjäll', host: 'idrehimmelfjall.teamtailor.com',
  },
  {
    id: 'holiday-club-are', displayName: 'Holiday Club Åre', kind: 'teamtailor', scope: 'ski-employer',
    company: 'Holiday Club Åre', host: 'holidayclub.teamtailor.com',
  },
  {
    id: 'lodgen-hemsedal', displayName: 'Lodgen Spiseri Hemsedal', kind: 'teamtailor', scope: 'ski-employer',
    company: 'Lodgen Spiseri Hemsedal', host: 'jobbhemsedal.lodgenspiseri.no',
  },
  {
    id: 'thon-gruppen', displayName: 'Thon Gruppen', kind: 'teamtailor', scope: 'mixed',
    company: 'Thon Gruppen', host: 'thongruppen.teamtailor.com',
  },
  {
    id: 'saariselka', displayName: 'Saariselkä Ski & Sport Resort', kind: 'teamtailor', scope: 'ski-employer',
    company: 'Saariselkä Ski & Sport Resort', host: 'skisaariselka.teamtailor.com',
  },
  {
    id: 'northern-lights-village', displayName: 'Northern Lights Village', kind: 'teamtailor', scope: 'mixed',
    company: 'Northern Lights Village', host: 'northernlightsvillage.teamtailor.com',
  },
  // ── European employers added 26 Dec 2026 (work/scraper-sources.md) ──────
  // UK chalet operators and tour operators
  {
    id: 'boutique-chalet-company', displayName: 'The Boutique Chalet Company', kind: 'manatal', scope: 'ski-employer',
    company: 'The Boutique Chalet Company', website: 'https://theboutiquechalet.com', slug: 'the-boutique-chalet-company',
    defaultResort: 'Morzine',
  },
  {
    // Talos ATS: the sitemap lists every live job; job pages carry JobPosting JSON-LD
    id: 'consensio-chalets', displayName: 'Consensio Chalets', kind: 'pages', scope: 'ski-employer',
    company: 'Consensio Chalets', website: 'https://www.consensiochalets.co.uk',
    careersUrl: 'https://consensiochalets.talosats-careers.com/vacancies',
    listUrls: ['https://consensiochalets.talosats-careers.com/vacancies'],
    linkPattern: '\\.talosats-careers\\.com/job/\\d+$', defaultCountry: 'France',
  },
  {
    // Inghams, Esprit and Santa's Lapland recruit on careers.workaseason.com
    // (Hireful CMS). Its collection API needs a token, but the sitemap lists
    // the live job pages, which are server-rendered.
    id: 'inghams', displayName: 'Inghams (Workaseason)', kind: 'pages', scope: 'mixed',
    company: 'Inghams', website: 'https://www.inghams.co.uk',
    careersUrl: 'https://careers.workaseason.com/inghams-ski-season',
    listUrls: ['https://careers.workaseason.com/sitemap.xml'],
    linkPattern: 'careers\\.workaseason\\.com/job/[0-9a-f-]{36}$',
  },
  {
    // Tribepad board shared by Ski Famille and Ski Vertigo (robots Crawl-delay: 10)
    id: 'ski-famille', displayName: 'Ski Famille & Ski Vertigo', kind: 'pages', scope: 'ski-employer',
    company: 'Ski Famille', website: 'https://www.skifamille.co.uk',
    careersUrl: 'https://skifamillevertigo-jobs.tribepad-gro.com/jobs/search/-1/1',
    listUrls: ['https://skifamillevertigo-jobs.tribepad-gro.com/jobs/search/-1/1'],
    linkPattern: '/jobs/job/[^/]+/\\d+$', defaultCountry: 'France', maxJobs: 25,
  },
  {
    id: 'ski-miquel', displayName: 'Ski Miquel', kind: 'pages', scope: 'ski-employer',
    company: 'Ski Miquel', website: 'https://www.skimiquel.co.uk',
    careersUrl: 'https://www.skimiquel.co.uk/jobs/',
    listUrls: ['https://www.skimiquel.co.uk/jobs/'],
    linkPattern: 'skimiquel\\.co\\.uk/jobs/[a-z0-9-]+(/[a-z0-9-]+)?/?$',
  },
  {
    // Role pages (one per role family), recruiting each summer for the next winter
    id: 'vip-ski', displayName: 'VIP SKI', kind: 'pages', scope: 'ski-employer',
    company: 'VIP SKI', website: 'https://www.vip-chalets.com',
    careersUrl: 'https://www.vip-chalets.com/work-for-us/ski-season-jobs',
    listUrls: ['https://www.vip-chalets.com/work-for-us/ski-season-jobs'],
    linkPattern: '/ski-season-jobs/(chalet-host-jobs|ski-nanny-jobs|chef-jobs|manager|logistics)$', defaultCountry: 'France', titleFrom: 'page',
  },
  {
    id: 'ski-cuisine', displayName: 'Ski Cuisine', kind: 'pages', scope: 'ski-employer',
    company: 'Ski Cuisine', website: 'https://www.skicuisine.co.uk',
    careersUrl: 'https://www.skicuisine.co.uk/about-us/seasonal-jobs/',
    listUrls: ['https://www.skicuisine.co.uk/about-us/seasonal-jobs/'],
    linkPattern: '/about-us/seasonal-jobs/[a-z0-9-]+/?$', defaultResort: 'Méribel',
  },
  {
    id: 'mark-warner', displayName: 'Mark Warner', kind: 'pages', scope: 'mixed', // mostly summer beach resorts; winter = Tignes
    company: 'Mark Warner', website: 'https://www.markwarner.co.uk',
    careersUrl: 'https://www.markwarner.co.uk/careers/winter-season-jobs/',
    listUrls: ['https://www.markwarner.co.uk/careers/winter-season-jobs/'],
    linkPattern: '/careers/job/', excludePattern: 'summer|%20s2\\d', maxJobs: 30,
  },
  {
    id: 'european-pubs', displayName: 'European Pubs (Méribel)', kind: 'breezy', scope: 'ski-employer',
    company: 'European Pubs', subdomain: 'european-pubs', defaultResort: 'Méribel',
  },
  // French Alps hotels, restaurants and lift-side businesses
  {
    id: 'yak-yeti', displayName: 'Yak & Yéti (Hôtel Pashmina)', kind: 'teamtailor', scope: 'ski-employer',
    company: 'Yak & Yéti', website: 'https://www.hotelpashmina.com', host: 'carrieres.yakyeti.fr', defaultResort: 'Val Thorens',
  },
  {
    id: 'zist', displayName: 'ZIST', kind: 'teamtailor', scope: 'ski-employer', // La Clusaz, Alpe d'Huez, La Rosière
    company: 'ZIST', host: 'zist.teamtailor.com', defaultCountry: 'France',
  },
  {
    id: 'vendom-talents', displayName: 'Vendôm Talents', kind: 'teamtailor', scope: 'mixed', // Tignes, Les Arcs + city hotels
    company: 'Vendôm', host: 'vendom-talents.teamtailor.com',
  },
  {
    id: 'maison-bouvier', displayName: 'Maison Bouvier (Tignes)', kind: 'pages', scope: 'ski-employer',
    company: 'Maison Bouvier', careersUrl: 'https://maison-bouvier-recrutement.softy.pro/offers',
    listUrls: ['https://maison-bouvier-recrutement.softy.pro/offers'],
    linkPattern: 'softy\\.pro/offers/\\d+$', defaultResort: 'Tignes', titleFrom: 'page',
  },
  {
    id: 'airelles', displayName: 'Airelles (Courchevel, Val d\'Isère)', kind: 'pages', scope: 'mixed',
    company: 'Airelles', website: 'https://airelles.com', careersUrl: 'https://careers.airelles.com/en/jobs',
    listUrls: ['https://careers.airelles.com/en/jobs/city/courchevel', 'https://careers.airelles.com/en/jobs/city/val-disere'],
    linkPattern: 'careers\\.airelles\\.com/en/job/\\d+$',
  },
  // Switzerland
  {
    id: 'badrutts-palace', displayName: 'Badrutt\'s Palace Hotel', kind: 'teamtailor', scope: 'ski-employer',
    company: 'Badrutt\'s Palace Hotel', website: 'https://www.badruttspalace.com', host: 'jobs.badruttscareers.com', defaultResort: 'St. Moritz',
  },
  {
    id: 'verbier-exclusive', displayName: 'Verbier Exclusive', kind: 'bamboohr', scope: 'ski-employer',
    company: 'Verbier Exclusive', website: 'https://verbierexclusive.com', subdomain: 'verbierexclusive', defaultResort: 'Verbier',
  },
  {
    id: 'televerbier', displayName: 'Téléverbier', kind: 'pages', scope: 'ski-employer',
    company: 'Téléverbier', website: 'https://verbier4vallees.ch', careersUrl: 'https://apply.refline.ch/637921/search.html',
    listUrls: ['https://apply.refline.ch/637921/search.html'],
    linkPattern: 'refline\\.ch/637921/\\d{4}/pub/\\d+/index\\.html$', locationText: 'Verbier, Switzerland',
    // The board also lists group companies' jobs (Télé-Thyon, STA in Sembrancher):
    // their own location wins; anything without a resort is the Verbier group.
    defaultResort: 'Verbier',
  },
  {
    id: 'andermatt-swiss-alps', displayName: 'Andermatt Swiss Alps', kind: 'pages', scope: 'ski-employer',
    company: 'Andermatt Swiss Alps', website: 'https://www.andermatt-swissalps.ch',
    careersUrl: 'https://corporate.andermatt-swissalps.ch/en/jobs-and-career/open-positions/',
    listUrls: ['https://corporate.andermatt-swissalps.ch/en/jobs-and-career/open-positions/'],
    linkPattern: '/open-positions/[a-z0-9-]+-\\d+/?$', locationText: 'Andermatt, Switzerland', excludePattern: 'golf|greenkeeper|people-business|hr-|payroll|finance|controller|accounting|investment|executive-assistant', titleFrom: 'page',
  },
  {
    // Hotels, ski school and shops in Samnaun; the list page embeds one JobPosting per job
    id: 'hangl', displayName: 'Hangl (Samnaun)', kind: 'pages', scope: 'ski-employer',
    company: 'Hangl', website: 'https://www.hangl.ch', careersUrl: 'https://jobs.hangl.ch/',
    listUrls: ['https://jobs.hangl.ch/'], linkPattern: '^$', defaultResort: 'Samnaun',
  },
  // Austria & Germany
  {
    id: 'unterschwarzachhof', displayName: 'Hotel Unterschwarzachhof (Saalbach)', kind: 'personio', scope: 'ski-employer',
    company: 'Hotel Unterschwarzachhof', website: 'https://www.unterschwarzach.at', subdomain: 'unterschwarzach', defaultResort: 'Saalbach',
  },
  // (NTC Sports Oberstdorf's Personio board disallows all crawling in robots.txt: not added)
  // Hotel groups with some Alpine properties (resort match required)
  {
    id: 'relais-chateaux', displayName: 'Relais & Châteaux', kind: 'smartrecruiters', scope: 'mixed',
    company: 'Relais & Châteaux', website: 'https://www.relaischateaux.com', companyId: 'RelaisChateaux', detailBudget: 60,
  },
  {
    id: 'kempinski', displayName: 'Kempinski Hotels', kind: 'pinpoint', scope: 'mixed',
    company: 'Kempinski Hotels', website: 'https://www.kempinski.com', subdomain: 'kempinski',
  },
  // Italy
  {
    id: 'valtur-cervinia', displayName: 'Valtur Cervinia (Nicolaus)', kind: 'teamtailor', scope: 'mixed',
    company: 'Valtur Cervinia Cristallo Ski Resort', host: 'carriere.nicolaus.it',
  },
  // Scandinavia & Finland
  {
    // SkiStar's own vacancies page embeds its Jobylon board; job pages carry JSON-LD
    id: 'skistar', displayName: 'SkiStar', kind: 'pages', scope: 'ski-employer',
    company: 'SkiStar', website: 'https://www.skistar.com', careersUrl: 'https://www.skistar.com/en/career/job-vacancies/',
    listUrls: ['https://cdn.jobylon.com/jobs/companies/2244/embed/v2/?target=jobylon-jobs-widget&page_size=100'],
    linkPattern: 'emp\\.jobylon\\.com/jobs/\\d+-', linkBase: 'https://emp.jobylon.com',
  },
  {
    id: 'branas', displayName: 'Branäs', kind: 'teamtailor', scope: 'ski-employer',
    company: 'Branäs', host: 'branas.teamtailor.com', defaultResort: 'Branäs',
  },
  {
    id: 'kakslauttanen', displayName: 'Kakslauttanen Arctic Resort', kind: 'teamtailor', scope: 'ski-employer',
    company: 'Kakslauttanen Arctic Resort', host: 'careers.kakslauttanen.fi', defaultResort: 'Saariselkä',
  },
  {
    id: 'santas-hotels', displayName: 'Santa\'s Hotels', kind: 'teamtailor', scope: 'ski-employer',
    company: 'Santa\'s Hotels', host: 'santashotels.teamtailor.com', defaultCountry: 'Finland',
    // Every posting's location is the group's Rovaniemi office; the hotel's
    // place is the title prefix ("Kilpisjärvi | Santa's Hotel Rakka: …").
    preferTitleResort: true,
  },
  // (Harriniva and Ruka-Pyhä post on HaileyHR, whose job pages render client-side
  //  with no feed or JSON-LD: titles/descriptions unreadable, not added.)
  // Japan
  {
    id: 'htm-niseko', displayName: 'HTM Niseko', kind: 'bamboohr', scope: 'ski-employer',
    company: 'HTM Niseko', website: 'https://www.htmniseko.com', subdomain: 'htmniseko', defaultResort: 'Niseko',
  },
  {
    id: 'nisade', displayName: 'Niseko Alpine Developments (NISADE)', kind: 'bamboohr', scope: 'ski-employer',
    company: 'Niseko Alpine Developments', website: 'https://nisade.com', subdomain: 'nisade', defaultResort: 'Niseko',
  },
  {
    id: 'hakuba-hotel-group', displayName: 'Hakuba Hotel Group', kind: 'bamboohr', scope: 'ski-employer',
    company: 'Hakuba Hotel Group', subdomain: 'hakubahotelgroup', defaultResort: 'Hakuba',
  },
  {
    id: 'evergreen-hakuba', displayName: 'Evergreen Outdoor Center (Hakuba)', kind: 'bamboohr', scope: 'ski-employer',
    company: 'Evergreen Outdoor Center', website: 'https://evergreen-hakuba.com', subdomain: 'evergreenoutdoorcenter', defaultResort: 'Hakuba',
  },
  // ── Employers found via Chairlift Careers (27 Dec 2026) ──────────────
  // Chairlift Careers is a job board, so it was only used to discover who is
  // hiring; every source below is the employer's own careers site or ATS.
  // France
  {
    // Group board (Softy) for CDA's ski areas (La Plagne, Les Arcs, Tignes,
    // Val d'Isère, Grand Massif/Flaine, Les Menuires, Méribel, Serre Chevalier),
    // Evolution 2 ski schools and Mountain Collection agencies. Also Paris HQ and
    // leisure parks, so a resort match is required.
    id: 'compagnie-des-alpes', displayName: 'Compagnie des Alpes', kind: 'pages', scope: 'mixed',
    company: 'Compagnie des Alpes', website: 'https://www.compagniedesalpes.com',
    careersUrl: 'https://compagniedesalpes.softy.pro/offers',
    listUrls: [1, 2, 3, 4].map(n => `https://compagniedesalpes.softy.pro/offers?page=${n}`),
    linkPattern: 'compagniedesalpes\\.softy\\.pro/offers/\\d+$', titleFrom: 'page', locationFromLink: true, maxJobs: 60,
    // Mountain Collection's year-round estate-agency jobs (sales, syndic) are not season work
    excludeLocation: '(conseill\\w* immobilier|syndic|copropri)',
  },
  // Japan (Niseko Central, Rikka Spa and GoSnow Niseko sit behind a Cloudflare
  // bot challenge, so they are not added.)
  {
    // HiringThing board; job pages carry JobPosting JSON-LD (Niseko + Hakuba)
    id: 'ski-japan', displayName: 'Ski Japan', kind: 'pages', scope: 'ski-employer',
    company: 'Ski Japan', website: 'https://www.skijapan.com',
    careersUrl: 'https://skijapan.hiringthing.com/',
    listUrls: ['https://skijapan.hiringthing.com/'],
    linkPattern: 'skijapan\\.hiringthing\\.com/job/\\d+', defaultCountry: 'Japan', titleFrom: 'page',
  },
  {
    id: 'setsu-niseko', displayName: 'Setsu Niseko', kind: 'pages', scope: 'ski-employer',
    company: 'Setsu Niseko', website: 'https://setsuniseko.com',
    careersUrl: 'https://setsuniseko.com/en/careers/',
    listUrls: ['https://setsuniseko.com/en/careers/'],
    linkPattern: 'setsuniseko\\.com/en/careers/[a-z0-9-]+/$', excludePattern: 'working-at', defaultResort: 'Niseko', titleFrom: 'page',
  },
  {
    id: 'niseko-portfolio', displayName: 'Niseko Portfolio', kind: 'pages', scope: 'ski-employer',
    company: 'Niseko Portfolio', website: 'https://nisekoportfolio.com',
    careersUrl: 'https://nisekoportfolio.com/jobs',
    listUrls: ['https://nisekoportfolio.com/jobs'],
    linkPattern: 'nisekoportfolio\\.com/jobs/[a-z0-9-]+$', defaultResort: 'Niseko', titleFrom: 'page',
  },
  {
    // Sansui Niseko's seasonal roles are posted on its owner's site (Hirafu Capital)
    id: 'sansui-niseko', displayName: 'Sansui Niseko', kind: 'pages', scope: 'ski-employer',
    company: 'Sansui Niseko', website: 'https://www.sansuiniseko.com',
    careersUrl: 'https://hirafucapital.com/career/seasonal-employment/',
    listUrls: ['https://hirafucapital.com/career/seasonal-employment/'],
    linkPattern: 'hirafucapital\\.com/career/seasonal-employment/[a-z0-9-]+/$', defaultResort: 'Niseko', titleFrom: 'page',
  },
  // North America
  {
    // Own careers page lists its Paylocity postings (job pages carry JSON-LD)
    id: 'granby-ranch', displayName: 'Granby Ranch', kind: 'pages', scope: 'ski-employer',
    company: 'Granby Ranch', website: 'https://granbyranch.com',
    careersUrl: 'https://granbyranch.com/careers/',
    listUrls: ['https://granbyranch.com/careers/'],
    linkPattern: 'recruiting\\.paylocity\\.com/recruiting/jobs/Details/\\d+/', defaultResort: 'Granby Ranch', titleFrom: 'page',
  },
  {
    id: 'manning-park', displayName: 'Manning Park Resort', kind: 'pages', scope: 'ski-employer',
    company: 'Manning Park Resort', website: 'https://manningpark.com',
    careersUrl: 'https://manningparkresort.easyapply.co/',
    listUrls: ['https://manningparkresort.easyapply.co/'],
    linkPattern: 'easyapply\\.co/job/[a-z0-9-]+$', defaultResort: 'Manning Park', titleFrom: 'page',
  },
  {
    // Non-profit ski area in Anchorage; ADP Workforce Now career center
    id: 'hilltop-ski-area', displayName: 'Hilltop Ski Area', kind: 'adp', scope: 'ski-employer',
    company: 'Hilltop Ski Area', website: 'https://www.hilltopskiarea.org',
    cid: '8bc52315-2cc9-4295-ac65-360e4b14fa55', defaultResort: 'Hilltop Ski Area',
  },
  // ── Japan ────────────────────────────────────────────────────────────
  {
    id: 'rhythm-japan', displayName: 'Rhythm Japan', kind: 'bamboohr', scope: 'ski-employer',
    company: 'Rhythm Japan', website: 'https://www.rhythmjapan.com', subdomain: 'rhythmsnowsports',
  },

  // ── Beyond snow (27 Dec 2026, work/v5/sources) ────────────────────────
  // Season work open to travellers on other worlds. Employers' own careers
  // sites and ATS feeds only; job boards were used to discover them.
  // Mountain summer
  {
    // Alaska and Yukon lodges, rail, tours. Corporate roles sit on another ATS.
    id: 'holland-america-princess', displayName: 'Holland America Princess (Alaska & Yukon)', kind: 'pinpoint', scope: 'seasonal-employer',
    company: 'Holland America Princess', website: 'https://www.alaskatourjobs.com', subdomain: 'hollandamericaprincess',
    world: 'mountain_summer', season: 'summer_north', months: [5, 9], defaultCountry: 'United States',
  },
  {
    // Banff Gondola, Columbia Icefield, Jasper and Glacier lodges. Workday 429s: throttled budget.
    id: 'pursuit', displayName: 'Pursuit (Banff, Jasper, Glacier)', kind: 'workday', scope: 'seasonal-employer',
    company: 'Pursuit', website: 'https://www.pursuitcollection.com',
    careersUrl: 'https://pursuitcollection.wd501.myworkdayjobs.com/pursuit', detailBudget: 60,
    sites: [{ host: 'pursuitcollection.wd501.myworkdayjobs.com', tenant: 'pursuitcollection', site: 'pursuit' }],
    world: 'mountain_summer', season: 'summer_north', months: [4, 10],
  },
  // Sea
  {
    id: 'ritz-carlton-yacht-collection', displayName: 'The Ritz-Carlton Yacht Collection', kind: 'pinpoint', scope: 'seasonal-employer',
    company: 'The Ritz-Carlton Yacht Collection', website: 'https://www.ritzcarltonyachtcollection.com',
    subdomain: 'careers.ritzcarltonyachtcollection.com', world: 'sea', season: 'year_round',
  },
  {
    id: 'peligoni', displayName: 'The Peligoni Club (Zakynthos)', kind: 'teamtailor', scope: 'seasonal-employer',
    company: 'The Peligoni Club', website: 'https://www.peligoni.com', host: 'peligoni.teamtailor.com',
    world: 'sea', season: 'summer_north', months: [5, 10], defaultCountry: 'Greece',
  },
  {
    // Kandima, Nova and other Maldives resorts; the group board covers the per-resort ones.
    id: 'pulse-hotels', displayName: 'Pulse Hotels & Resorts (Maldives)', kind: 'manatal', scope: 'seasonal-mixed',
    company: 'Pulse Hotels & Resorts', slug: 'pulse-hotels-resorts', world: 'sea', season: 'year_round', defaultCountry: 'Maldives',
  },
  {
    // Summer beach resorts (Greece, Turkey, Sardinia); the winter page is the 'mark-warner' source.
    id: 'mark-warner-summer', displayName: 'Mark Warner (summer)', kind: 'pages', scope: 'seasonal-employer',
    company: 'Mark Warner', website: 'https://www.markwarner.co.uk',
    careersUrl: 'https://www.markwarner.co.uk/careers/summer-season-jobs/',
    listUrls: ['https://www.markwarner.co.uk/careers/summer-season-jobs/', 'https://www.markwarner.co.uk/careers/summer-season-jobs/waterfront-roles/'],
    linkPattern: '/careers/job/', maxJobs: 50, sourceSite: 'www.markwarner.co.uk/summer',
    world: 'sea', season: 'summer_north', months: [4, 10],
  },
  {
    // Beach clubs and flotillas (Tribepad; robots Crawl-delay: 10)
    id: 'neilson', displayName: 'Neilson Active Holidays', kind: 'pages', scope: 'seasonal-employer',
    company: 'Neilson', website: 'https://www.neilson.co.uk',
    careersUrl: 'https://vacancies.neilson.co.uk/jobs/search/-1/1',
    listUrls: [1, 2, 3, 4, 5].map(n => `https://vacancies.neilson.co.uk/jobs/search/-1/${n}`),
    linkPattern: 'vacancies\\.neilson\\.co\\.uk/jobs/job/[^/]+/\\d+$', maxJobs: 60,
    world: 'sea', season: 'summer_north', months: [4, 10],
  },
  {
    // Travelopia's group board: only the Yachts brand's jobs (Sunsail, The Moorings, Leopard). No robots rules; the
    // board throttles fast readers, so the default 1.5 s per request applies.
    id: 'sunsail-moorings', displayName: 'Sunsail & The Moorings', kind: 'pages', scope: 'seasonal-employer',
    company: 'Sunsail & The Moorings', website: 'https://www.sunsail.co.uk',
    careersUrl: 'https://globalcareers.travelopia.com/Brand/Yachts',
    listUrls: ['https://globalcareers.travelopia.com/sitemap/jobs'],
    linkPattern: 'globalcareers\\.travelopia\\.com/job/\\d+$', maxJobs: 120,
    includeText: 'brand/Yachts"',
    world: 'sea', season: 'summer_north', months: [3, 10],
  },
  {
    // Yacht crew placement (WP Job Manager RSS; job pages carry JobPosting JSON-LD)
    id: 'hill-robinson', displayName: 'Hill Robinson (yacht crew)', kind: 'pages', scope: 'seasonal-employer',
    company: 'Hill Robinson', website: 'https://www.hillrobinson.com',
    careersUrl: 'https://jobs.hillrobinson.com/',
    listUrls: [1, 2, 3, 4].map(n => `https://jobs.hillrobinson.com/jobs/feed/${n > 1 ? `?paged=${n}` : ''}`),
    linkPattern: 'jobs\\.hillrobinson\\.com/jobs/[a-z0-9-]+/?$', titleFrom: 'page', maxJobs: 50,
    world: 'sea', season: 'year_round',
  },
  {
    id: 'wilsonhalligan', displayName: 'Wilsonhalligan (yacht crew)', kind: 'pages', scope: 'seasonal-employer',
    company: 'Wilsonhalligan', website: 'https://www.wilsonhalligan.com',
    careersUrl: 'https://www.wilsonhalligan.com/our-current-roles/',
    listUrls: ['https://www.wilsonhalligan.com/our-current-roles/'],
    linkPattern: 'wilsonhalligan\\.com/job/\\d+/?$', titleFrom: 'page', maxJobs: 40,
    world: 'sea', season: 'year_round',
  },
  // Land (Australia / New Zealand harvests and stations: working-holiday visas)
  {
    // Vintage (Feb–May) and vineyard roles; Google-Base RSS sitemap like Vail's.
    id: 'vinarchy', displayName: 'Vinarchy (Hardys, Jacob\'s Creek)', kind: 'successfactors-feed', scope: 'seasonal-mixed',
    company: 'Vinarchy', website: 'https://www.vinarchy.com',
    feedUrl: 'https://careers.vinarchy.com/sitemap.xml', careersUrl: 'https://careers.vinarchy.com/go/Seasonal-jobs/1090400/',
    world: 'land', season: 'summer_south', months: [2, 5], defaultCountry: 'Australia',
  },
  {
    id: 'aaco', displayName: 'Australian Agricultural Company (AACo)', kind: 'workday', scope: 'seasonal-mixed',
    company: 'AACo', website: 'https://www.aaco.com.au', careersUrl: 'https://aaco.wd105.myworkdayjobs.com/AACo_Careers', detailBudget: 30,
    sites: [{ host: 'aaco.wd105.myworkdayjobs.com', tenant: 'aaco', site: 'AACo_Careers' }],
    world: 'land', season: 'winter_south', months: [3, 11], defaultCountry: 'Australia',
  },
  {
    id: 'tg-global', displayName: 'T&G Global', kind: 'teamtailor', scope: 'seasonal-mixed',
    company: 'T&G Global', website: 'https://www.tandg.global', host: 'jobs.tandgcareers.co.nz',
    world: 'land', season: 'summer_south', months: [2, 5], defaultCountry: 'New Zealand',
  },
  {
    id: 'mulgowie', displayName: 'Mulgowie Farming Company', kind: 'manatal', scope: 'seasonal-mixed',
    company: 'Mulgowie Farming Company', website: 'https://www.mulgowie.com.au', slug: 'mulgowie-farming-company',
    world: 'land', season: 'winter_south', months: [5, 11], defaultCountry: 'Australia',
  },
  {
    // Apple harvest and packhouse (two public Greenhouse boards; the internal one is skipped)
    id: 'mr-apple', displayName: 'Mr Apple', kind: 'greenhouse', scope: 'seasonal-mixed',
    company: 'Mr Apple', website: 'https://www.mrapple.com', boards: ['mrapple', 'mrapplecareers'],
    world: 'land', season: 'summer_south', months: [2, 6], defaultCountry: 'New Zealand',
  },
  {
    // ReadyTech job RSS (summaries) -> job pages (plain HTML)
    id: 'costa-group', displayName: 'Costa Group', kind: 'pages', scope: 'seasonal-mixed',
    company: 'Costa Group', website: 'https://costagroup.com.au', careersUrl: 'https://costagroup.currentjobs.co/Job',
    listUrls: ['https://costagroup.currentjobs.co/Job/Rss'],
    linkPattern: 'costagroup\\.currentjobs\\.co/Job/[^/]+/[^/]+/\\d+$', titleFrom: 'page', locationLabel: true, maxJobs: 30,
    world: 'land', season: 'summer_south', months: [12, 4], defaultCountry: 'Australia',
  },
  {
    id: 'seeka', displayName: 'Seeka (kiwifruit)', kind: 'pages', scope: 'seasonal-mixed',
    company: 'Seeka', website: 'https://www.seeka.co.nz', careersUrl: 'https://seeka.careercentre.net.nz/Job',
    listUrls: ['https://seeka.careercentre.net.nz/Job/Rss'],
    linkPattern: 'seeka\\.careercentre\\.net\\.nz/Job/[^/]+/[^/]+/\\d+$', titleFrom: 'page', locationLabel: true, maxJobs: 30,
    world: 'land', season: 'summer_south', months: [3, 6], defaultCountry: 'New Zealand',
  },
  // On the road (reps, hostels)
  {
    // TUI's job sitemap (565 jobs, mostly travel agents): only rep, host, kids club,
    // entertainment, sport and ski links, never "Local Residents" posts.
    id: 'tui', displayName: 'TUI (reps, kids clubs, entertainment)', kind: 'pages', scope: 'seasonal-employer',
    company: 'TUI', website: 'https://www.tuigroup.com', careersUrl: 'https://jobs.tuigroup.com/',
    listUrls: ['https://jobs.tuigroup.com/sitemap.xml'],
    linkPattern: 'jobs\\.tuigroup\\.com/job/[^/]*(rep|representative|host|kids|club|entertain|animat|skipper|deckhand|catamaran|diving|dive|tauch|instructor|crystal|ski|guide|lifeguard)[^/]*/\\d+/$',
    excludePattern: 'local-?residents?|reisadviseur|reiseb|reisbureau|ausbildung|stage-|praktikum|werkstudent|retail|travel-agent|teamleiter-reiseb',
    maxJobs: 80, world: 'on_the_road', season: 'summer_north', months: [4, 10],
  },
  {
    id: 'yha', displayName: 'YHA England & Wales', kind: 'teamtailor', scope: 'seasonal-mixed',
    company: 'YHA', website: 'https://www.yha.org.uk', host: 'yha.teamtailor.com',
    world: 'on_the_road', season: 'summer_north', months: [3, 10], defaultCountry: 'United Kingdom',
  },
  {
    id: 'ao-hostels', displayName: 'a&o Hostels', kind: 'teamtailor', scope: 'seasonal-mixed',
    company: 'a&o Hostels', website: 'https://www.aohostels.com', host: 'aohostels.teamtailor.com',
    world: 'on_the_road', season: 'summer_north', months: [4, 10],
  },
  {
    // City hostels, mostly year-round: only seasonal / temporary roles pass the gate.
    id: 'meininger', displayName: 'Meininger Hotels', kind: 'workday', scope: 'seasonal-mixed',
    company: 'Meininger Hotels', website: 'https://www.meininger-hotels.com', careersUrl: 'https://meiningerhotels.wd103.myworkdayjobs.com/meiningerhotelscareers', detailBudget: 20,
    sites: [{ host: 'meiningerhotels.wd103.myworkdayjobs.com', tenant: 'meiningerhotels', site: 'meiningerhotelscareers' }],
    world: 'on_the_road', season: 'summer_north', months: [4, 10],
  },
  // Skipped (27 Dec 2026): Cardrona & Treble Cone (employment.cardrona.com robots.txt
  // disallows all bots), Brown Family Wine Group (ELMO robots.txt disallows all).
]

/**
 * Careers pages of the European employer directory (eu-employers.ts): one
 * generic page reader per employer whose careers page was checked
 * (robots.txt allows it, no login, no bot wall). Titles must name a role
 * (requireRole) and a page that lists none expires its jobs (expireWhenEmpty).
 */
export function directorySource(e: DirectoryEmployer): SourceConfig | null {
  if (!e.scrape || !e.careersUrl) return null
  const resorts = e.resorts ?? []
  const page = new URL(e.careersUrl)
  const common = {
    id: `dir-${e.id}`,
    displayName: e.name,
    scope: (e.scrape.scope ?? 'ski-employer') as SourceScope,
    company: e.name,
    website: e.website || undefined,
    defaultResort: resorts.length === 1 ? resorts[0] : undefined,
    defaultCountry: e.country || undefined,
    requireRole: true,
    expireWhenEmpty: true,
    // Unique per careers page (several employers share a host, e.g. evolution2.com)
    sourceSite: `${page.host.replace(/^www\./, '')}${page.pathname.replace(/\/+$/, '')}`.slice(0, 100),
  }
  const s = e.scrape
  if (s.mode === 'auto') {
    return { ...common, kind: 'pages', careersUrl: e.careersUrl, listUrls: [e.careersUrl], linkPattern: '', auto: true, maxJobs: s.maxJobs ?? 15, minTitle: 4, excludePattern: s.excludePattern }
  }
  if (s.mode === 'pages') {
    return { ...common, kind: 'pages', careersUrl: e.careersUrl, listUrls: s.listUrls ?? [e.careersUrl], linkPattern: s.linkPattern ?? '', auto: !s.linkPattern, sections: s.sections, detail: s.detail, titleFrom: s.titleFrom, maxJobs: s.maxJobs ?? 15, excludePattern: s.excludePattern }
  }
  return null
}

export const DIRECTORY_SOURCES: SourceConfig[] = EU_EMPLOYERS.map(directorySource).filter((s): s is SourceConfig => !!s)

/**
 * Careers pages of employers who run their own SZN employer account (George,
 * 29 Dec 2026: scrape them and attach the jobs to their EXISTING profile, no
 * duplicate company). The profile is never written; a role the employer
 * posted on SZN themselves wins over the scraped copy (same title or link).
 * Each careers page was dry-run on 29 Dec 2026. Not added (nothing to read
 * that day): Hip Hideouts, Merinannies, Powder Byrne, Club Alpine, Stanford
 * Ski, Total Chalets (no roles listed); AliKats, Alpine Elements (HTTP 403).
 */
export const EMPLOYER_ACCOUNT_SOURCES: Array<{ profileId: string; name: string; careersUrl: string; resorts: string[]; country: string; scrape: NonNullable<DirectoryEmployer['scrape']> }> = [
  // EMPLOYER_ACCOUNT_SOURCES_START
  { profileId: '9341210f-a8db-40bd-a042-b9349daf995a', name: "Skiworld", careersUrl: 'https://www.skiworld.co.uk/recruitment/ski-season-jobs', resorts: [], country: '', scrape: { mode: 'pages', linkPattern: 'skiworld\\.co\\.uk/recruitment/(?:resort-roles/[a-z-]+|chalet-manager-jobs|resort-manager-jobs)$', titleFrom: 'page' } },
  { profileId: '423a0e00-da41-4312-b80c-55d4dccd8484', name: "Kaluma Ski", careersUrl: 'https://kalumaski.com/ski-season-jobs/', resorts: [], country: '', scrape: { mode: 'auto', excludePattern: 'role=\\d{4}' } },
  { profileId: 'cdc46d8e-6ec3-45a8-998e-c4d14bebd1f7', name: "Elysian Collection", careersUrl: 'https://elysiancollection.com/employment', resorts: [], country: '', scrape: { mode: 'auto' } },
  { profileId: '02f11b14-6582-4f97-9ed0-63e07c532f1d', name: "Chalets Les Gets", careersUrl: 'https://www.chalets-lesgets.com/jobs/index.php', resorts: ["Les Gets"], country: 'France', scrape: { mode: 'auto', excludePattern: 'role=(?:our-|guide-|seasonaires-|family-and-children|activities)' } },
  { profileId: '910f7b82-5040-4f89-98c6-9c6756348895', name: "More Mountain", careersUrl: 'https://www.moremountain.com/about-us/work-for-more-mountain/', resorts: [], country: '', scrape: { mode: 'auto', excludePattern: 'role=have-you-got' } },
  { profileId: 'd8fef277-03e3-4453-ab27-238478ac79c4', name: "Ski Famille", careersUrl: 'https://www.skifamille.co.uk/ski-jobs/', resorts: [], country: '', scrape: { mode: 'auto' } },
  // EMPLOYER_ACCOUNT_SOURCES_END
]

export const EMPLOYER_SOURCES: SourceConfig[] = EMPLOYER_ACCOUNT_SOURCES.map((a): SourceConfig | null => {
  const s = directorySource({ id: `acct-${a.profileId.slice(0, 8)}`, name: a.name, type: 'chalet company', website: '', careersUrl: a.careersUrl, resorts: a.resorts, country: a.country, description: '', socials: {}, scrape: a.scrape })
  return s ? { ...s, id: `acct-${a.name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}`, companyProfileId: a.profileId } : null
}).filter((s): s is SourceConfig => !!s)

/**
 * Destination job boards run by a resort's tourist office, listing jobs for
 * many local employers (George, 29 Dec 2026). Each job goes to the employer
 * the board names (JSON-LD hiringOrganization), never the tourist office
 * unless it is the employer; no `website`, so no employer gets the board's.
 */
export const DESTINATION_BOARDS: SourceConfig[] = [
  {
    // Paznaun-Ischgl tourism board's "Crew" job board (ischgl.com/jobs redirects here): one
    // page per job with JobPosting JSON-LD naming the hotel or business.
    id: 'board-paznaun-ischgl', displayName: 'Paznaun-Ischgl job board', kind: 'pages', scope: 'ski-employer',
    company: 'Paznaun-Ischgl employer', careersUrl: 'https://www.paznaun-ischgl.com/en/crew/jobs/jobs',
    // The board's sitemap is stale (most entries 404); its listing pages are current.
    listUrls: [1, 2, 3, 4, 5, 6, 7, 8].map(n => `https://www.paznaun-ischgl.com/en/crew/jobs/jobs?page=${n}`),
    linkPattern: '^https://www\\.paznaun-ischgl\\.com/en/crew/jobs/jobs/[^/]+_job_\\d+$',
    companyFromPage: true, maxJobs: 120,
    defaultResort: 'Ischgl', defaultCountry: 'Austria',
  },
  {
    // Lech Zürs Tourismus jobs page: the listing embeds every role as a
    // JobPosting (ItemList) with its employer; the full advert is a PDF.
    id: 'board-lech-zuers', displayName: 'Lech Zürs job board', kind: 'pages', scope: 'ski-employer',
    company: 'Lech Zürs employer', careersUrl: 'https://www.lechzuers.com/de/jobs',
    listUrls: ['https://www.lechzuers.com/de/jobs'], linkPattern: '^$', // jobs come from the embedded JSON-LD only
    companyFromPage: true,
    defaultResort: 'Lech', defaultCountry: 'Austria',
  },
]

/**
 * onboard.org (Austrian/South Tyrolean hospitality ATS): the career page lists
 * /jobs/<id> links and every job page carries JobPosting JSON-LD.
 */
function onboardSource(sub: string, o: Omit<Base, 'scope'> & { scope?: SourceScope; companyFromPage?: boolean; maxJobs?: number }): SourceConfig {
  return {
    scope: 'ski-employer', ...o, kind: 'pages',
    careersUrl: `https://${sub}.onboard.org/en/career`,
    listUrls: [`https://${sub}.onboard.org/en/career`],
    linkPattern: `^https://${sub.replace(/[-.]/g, (c) => `\\${c}`)}\\.onboard\\.org/(?:[a-z]{2}/)?jobs/[A-Za-z0-9]+(?:\\?from_career_page=true)?$`,
    maxJobs: o.maxJobs ?? 40,
  }
}

/**
 * European resort employers and groups on public ATS feeds (29 Dec 2026,
 * resort-by-resort expansion). Each was checked that day: the feed answers
 * without a login and the employer's own careers page reads it.
 */
export const EU_ATS_SOURCES: SourceConfig[] = [
  // EU_ATS_SOURCES_START
  {
    // zermattjobs.ch (Zermatt Hospitality Group: Grand Hotel Zermatterhof, Riffelhaus,
    // Hotel Simi, Gornergrat restaurants and shops) renders its roles with the
    // CVManager widget; every job is credited to the branch that hires. Season and
    // temporary contracts only (the group also lists permanent and apprentice roles).
    id: 'zermatt-hospitality-group', displayName: 'Zermatt Hospitality Group', kind: 'cvmanager', scope: 'ski-employer',
    company: 'Zermatt Hospitality Group', careersUrl: 'https://www.zermattjobs.ch/find-your-job/',
    companyId: '70cb6cde-1fcc-4684-9bf6-afc6613ba62b', seasonalOnly: true,
    defaultResort: 'Zermatt', defaultCountry: 'Switzerland',
  },
  {
    // Serfaus-Fiss-Ladis tourism board's Jobbörse (same platform as Paznaun-Ischgl):
    // one page per job with JobPosting JSON-LD naming the hotel, lift company or shop.
    id: 'board-serfaus-fiss-ladis', displayName: 'Serfaus-Fiss-Ladis job board', kind: 'pages', scope: 'ski-employer',
    company: 'Serfaus-Fiss-Ladis employer', careersUrl: 'https://www.serfaus-fiss-ladis.at/de/service/arbeiten-in-sfl/jobboerse',
    listUrls: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(n => `https://www.serfaus-fiss-ladis.at/de/service/arbeiten-in-sfl/jobboerse?page=${n}`),
    linkPattern: '^https://(?:www\\.)?serfaus-fiss-ladis\\.at/de/service/arbeiten-in-sfl/jobboerse/[^/?]+_job_\\d+$',
    companyFromPage: true, maxJobs: 150,
    defaultResort: 'Serfaus', defaultCountry: 'Austria',
  },
  // Val Gardena's shared hotel job board (valgardenajobs on onboard.org): each job names its hotel.
  onboardSource('valgardenajobs', { id: 'board-val-gardena', displayName: 'Val Gardena job board', company: 'Val Gardena employer', companyFromPage: true, maxJobs: 150, defaultResort: 'Selva', defaultCountry: 'Italy' }),
  // Bergbahnen Sölden (lifts, mountain restaurants; also Hochoetz): onboard career iframe on bergbahnen.soelden.com/jobs.
  onboardSource('bbsgroup', { id: 'bergbahnen-soelden', displayName: 'Bergbahnen Sölden', company: 'Bergbahnen Sölden', website: 'https://bergbahnen.soelden.com', defaultResort: 'Sölden', defaultCountry: 'Austria' }),
  onboardSource('central', { id: 'das-central-soelden', displayName: 'Das Central Sölden', company: 'Das Central Sölden', website: 'https://www.central-soelden.com', defaultResort: 'Sölden', defaultCountry: 'Austria' }),
  // VAYA hotels (Kühtai, Nauders, Obergurgl, Galtür, Fieberbrunn, Zell am See…): resort from each job page.
  onboardSource('vaya', { id: 'vaya-group', displayName: 'VAYA Group', company: 'VAYA', scope: 'mixed', defaultCountry: 'Austria', maxJobs: 60 }),
  onboardSource('all-suite', { id: 'all-suite-resorts', displayName: 'All-Suite Resorts', company: 'All-Suite Resorts', scope: 'mixed', defaultCountry: 'Austria' }),
  onboardSource('goldenerberg', { id: 'hotel-goldener-berg', displayName: 'Hotel Goldener Berg', company: 'Hotel Goldener Berg', website: 'https://www.goldenerberg.at', defaultResort: 'Lech', defaultCountry: 'Austria' }),
  onboardSource('snow-space', { id: 'snow-space-salzburg', displayName: 'Snow Space Salzburg', company: 'Snow Space Salzburg', website: 'https://www.snow-space.com', defaultResort: 'Flachau', defaultCountry: 'Austria' }),
  onboardSource('schlosshotelkitzbuehel', { id: 'schlosshotel-kitzbuehel', displayName: 'Schlosshotel Kitzbühel', company: 'Schlosshotel Kitzbühel', website: 'https://www.schlosshotel-kitzbuehel.com', defaultResort: 'Kitzbühel', defaultCountry: 'Austria' }),
  {
    // Sunweb (Dutch-run ski and sun operator): resort reps, guides and its Val Thorens
    // hotel crew on Recruitee (jobs.sunwebgroup.com); mixed, so office and summer roles drop.
    id: 'sunweb', displayName: 'Sunweb', kind: 'recruitee', scope: 'mixed',
    company: 'Sunweb', website: 'https://www.sunweb.co.uk', subdomain: 'sunwebgroup',
  },
  {
    // Belambra clubs (mountain and seaside): only jobs at a ski resort pass (mixed).
    id: 'belambra', displayName: 'Belambra', kind: 'teamtailor', scope: 'mixed',
    company: 'Belambra', website: 'https://www.belambra.fr', host: 'recrute.belambra.fr', defaultCountry: 'France',
  },
  {
    // MMV mountain residences and club hotels (DigitalRecruiters; listing is client-rendered,
    // its sitemap lists the live adverts; robots Crawl-delay: 10).
    id: 'mmv', displayName: 'MMV', kind: 'pages', scope: 'mixed',
    company: 'MMV', website: 'https://www.mmv.fr', careersUrl: 'https://recrutement.mmv.fr/fr/annonces',
    listUrls: ['https://recrutement.mmv.fr/fr/sitemap.xml'],
    linkPattern: '^https://recrutement\\.mmv\\.fr/fr/annonce/\\d+-[a-z0-9-]+$', maxJobs: 30, defaultCountry: 'France',
  },
  {
    // Les Belleville tourist office's seasonal job board (Les Menuires, Val Thorens,
    // Saint-Martin): each ad names its employer (hotel, restaurant, shop, ski school).
    // CDI and finished ads drop in the adapter.
    id: 'board-les-belleville', displayName: 'Les Belleville jobs board', kind: 'belleville', scope: 'ski-employer',
    company: 'Les Belleville', defaultCountry: 'France', detailBudget: 250,
  },
  {
    // Club Med (Radancy careers site over Workday): only ads placed in its Alpine resorts
    // ("Job location: French Alps" or a named mountain resort); the JSON-LD address is
    // the Lyon head office, so the place comes from the ad's own "Job location" field.
    id: 'club-med', displayName: 'Club Med', kind: 'pages', scope: 'ski-employer',
    company: 'Club Med', website: 'https://www.clubmed.co.uk', careersUrl: 'https://www.clubmedjobs.com/en/seasonal-mountain-jobs',
    listUrls: ['https://www.clubmedjobs.com/en/sitemap.xml'],
    linkPattern: '^https://www\\.clubmedjobs\\.com/en/job/(france|switzerland|italy)/[a-z0-9-]+/\\d+/\\d+$',
    includeText: CLUB_MED_ALPS, locationLabel: true, maxJobs: 80, defaultCountry: 'France',
    // Club Med has its own (claimed) SZN profile: jobs attach to it, its own posts win
    companyProfileId: 'ec19bb30-9754-48c7-97e5-c2a6613c688b',
  },
  {
    // Pierre & Vacances / Center Parcs group (DigitalRecruiters, same as MMV): sitemap of
    // live adverts; mixed, so only jobs at a ski resort pass.
    id: 'pierre-et-vacances', displayName: 'Pierre & Vacances', kind: 'pages', scope: 'mixed',
    company: 'Pierre & Vacances', website: 'https://www.pierreetvacances.com', careersUrl: 'https://careers.groupepvcp.com/fr/annonces',
    listUrls: ['https://careers.groupepvcp.com/fr/sitemap.xml'],
    linkPattern: '^https://careers\\.groupepvcp\\.com/fr/annonce/\\d+-[a-z0-9-]+$', maxJobs: 80, defaultCountry: 'France',
    excludePattern: '(negociat|immobili|syndic|agence)',
  },
  // EU_ATS_SOURCES_END
]

/**
 * Australia beyond snow, hostels and sailing / youth-travel crews (30 Dec
 * 2026, work/au/section.md). George: "find more companies outside of skiing,
 * particularly look at Australia", then "also hostels" and "yacht weeks etc".
 * Employers' own careers feeds and ATS boards only (no Seek, Indeed or harvest
 * boards); each was checked that day: robots.txt allows it, no login, no bot
 * wall. Southern-hemisphere summer work is season kind summer_south (00045,
 * Oct–Apr); cattle stations keep winter_south (their Mar–Nov dry season);
 * `months` gives the real hiring window.
 */
const READYTECH = (host: string) => ({
  careersUrl: `https://${host}/Job`,
  // ReadyTech (currentjobs.co) job RSS -> plain job pages with a Location field (as Costa Group)
  listUrls: [`https://${host}/Job/Rss`],
  linkPattern: `${host.replace(/\./g, '\\.')}/[Jj]ob/[^/]+/[^/]+/\\d+$`,
  titleFrom: 'page' as const, locationLabel: true,
})
/** Kelsian's marine roles (its board is mostly bus depots). */
const KELSIAN_MARINE = '\\b(deck ?hand|cruise attendant|vessel|master|mate|marine|coxswain|ferry|med ?[12]|passenger service)\\b'
const NRMA_GROUP = 'mynrma' // My NRMA's SmartRecruiters board: parks & resorts, Coral Expeditions, SIXT, driving school

export const AUSTRALIA_TRAVEL_SOURCES: SourceConfig[] = [
  // AUSTRALIA_TRAVEL_SOURCES_START
  // ── Islands, reef and expedition ships (sea) ──────────────────────────
  {
    // Whitsundays island resort (qualia, Beach Club, Yacht Club, marina, ferries): staff village on the island.
    id: 'hamilton-island', displayName: 'Hamilton Island', kind: 'taleo-tbe', scope: 'seasonal-employer',
    company: 'Hamilton Island', website: 'https://www.hamiltonisland.com.au',
    host: 'phh.tbe.taleo.net', path: 'phh04', org: 'HAMILTONISLAND', cws: 42,
    world: 'sea', season: 'summer_south', defaultCountry: 'Australia',
  },
  {
    // Small expedition ships (Kimberley, reef, Tasmania): deck, engine, hotel and galley crew on rotation.
    id: 'coral-expeditions', displayName: 'Coral Expeditions', kind: 'smartrecruiters', scope: 'seasonal-employer',
    company: 'Coral Expeditions', website: 'https://www.coralexpeditions.com', companyId: NRMA_GROUP,
    departmentPattern: '^(coral crew|marine crew)$', sourceSite: 'careers.smartrecruiters.com/mynrma/coral',
    world: 'sea', season: 'summer_south', defaultCountry: 'Australia',
  },
  {
    // Kelsian / SeaLink (K'gari, Magnetic and Stradbroke ferries, Captain Cook Cruises, Gladstone barges) on
    // Expr3ss. The board is mostly bus depots, so only marine roles are read.
    id: 'kelsian-sealink', displayName: 'SeaLink (Kelsian marine)', kind: 'pages', scope: 'seasonal-mixed',
    company: 'SeaLink', website: 'https://www.sealink.com.au',
    careersUrl: 'https://kelsian.expr3ss.com/homeModern', listUrls: ['https://kelsian.expr3ss.com/homeModern'],
    linkPattern: '^https://kelsian\\.expr3ss\\.com/jobDetailsModern\\?selectJob=\\d+&ppt=[0-9a-f]+&modern=1$', maxJobs: 40,
    linkTextPattern: KELSIAN_MARINE, titlePattern: KELSIAN_MARINE,
    world: 'sea', season: 'summer_south', defaultCountry: 'Australia',
  },
  {
    // Bass Strait ferries (Devonport, Geelong): casual port and onboard roles.
    id: 'spirit-of-tasmania', displayName: 'Spirit of Tasmania', kind: 'pages', scope: 'seasonal-mixed',
    company: 'Spirit of Tasmania', website: 'https://www.spiritoftasmania.com.au',
    careersUrl: 'https://www.spiritoftasmania.com.au/company-information/spirit-of-tasmania-careers/current-vacancies',
    listUrls: ['https://www.spiritoftasmania.com.au/company-information/spirit-of-tasmania-careers/current-vacancies'],
    linkPattern: 'spiritoftasmania\\.com\\.au/jobs/[a-z0-9-]+/?$', titleFrom: 'page', maxJobs: 20, locationText: 'Devonport, TAS, Australia',
    // The sailing-schedule booking widget sits after "Apply Here" inside the same page container.
    descriptionEnd: '>\\s*Apply Here\\s*<|Select dates to view sailing schedule|Select your departure location',
    world: 'sea', season: 'summer_south', defaultCountry: 'Australia',
  },
  // ── Outback and island resorts, holiday parks (on the road) ───────────
  {
    // NRMA Parks & Resorts (holiday parks and beach resorts, Freycinet and Cradle Mountain): the group's
    // car-rental, driving-school, contact-centre and Coral Expeditions teams are left out.
    id: 'nrma-parks', displayName: 'NRMA Parks and Resorts', kind: 'smartrecruiters', scope: 'seasonal-mixed',
    company: 'NRMA Parks and Resorts', website: 'https://www.nrmaparksandresorts.com.au', companyId: NRMA_GROUP,
    excludeDepartment: '(coral crew|marine crew|vehicle detailer|driver training|customer experience|customer service|customer sales|roadside|project management|sixt|washbay|operations leaders|finance)',
    excludeLocation: '(airport|sydney olympic park|mascot|hendra)',
    world: 'on_the_road', season: 'summer_south', months: [10, 4], defaultCountry: 'Australia',
  },
  {
    id: 'reflections-holiday-parks', displayName: 'Reflections Holiday Parks', kind: 'pages', scope: 'seasonal-mixed',
    company: 'Reflections Holiday Parks', website: 'https://reflectionsholidays.com.au', ...READYTECH('reflectionsholidayparks.currentjobs.co'), maxJobs: 30,
    world: 'on_the_road', season: 'summer_south', months: [10, 4], defaultCountry: 'Australia',
  },
  {
    // Saffire Freycinet (Coles Bay, Tasmania): Federal Group's own careers board, tourism lodge list.
    // robots Crawl-delay: 5 is honoured.
    id: 'saffire-freycinet', displayName: 'Saffire Freycinet', kind: 'pages', scope: 'seasonal-employer',
    company: 'Saffire Freycinet', website: 'https://www.saffire-freycinet.com.au',
    careersUrl: 'https://www.federalhospitalitycareers.com.au/jobs/search/saffire-freycinet',
    listUrls: ['https://www.federalhospitalitycareers.com.au/jobs/search/saffire-freycinet'],
    linkPattern: '^https://www\\.federalhospitalitycareers\\.com\\.au/jobs/(?!search)[a-z0-9-]+$', maxJobs: 20, locationText: 'Coles Bay, TAS, Australia',
    world: 'on_the_road', season: 'summer_south', defaultCountry: 'Australia',
  },
  // ── Farms, vineyards and cattle stations (land) ──────────────────────
  {
    // Berry farms (Tully, Tasmania, Victoria): ReadyTech board. Office roles drop.
    id: 'driscolls-australia', displayName: 'Driscoll\'s Australia', kind: 'pages', scope: 'seasonal-mixed',
    company: 'Driscoll\'s Australia', website: 'https://www.driscolls.com.au', ...READYTECH('driscolls.currentjobs.co'), maxJobs: 30,
    world: 'land', season: 'summer_south', months: [10, 5], defaultCountry: 'Australia',
  },
  {
    // Stanbroke's cattle stations (ApplyNow "properties" portal; JobPosting JSON-LD on job pages): station hands,
    // stockmen, station cooks. The group's feedlots, abattoir and offices have their own portals and are not read.
    id: 'stanbroke-stations', displayName: 'Stanbroke (cattle stations)', kind: 'pages', scope: 'seasonal-employer',
    company: 'Stanbroke', website: 'https://www.stanbroke.com',
    careersUrl: 'https://stanbroke-properties-new-portal.applynow.net.au/',
    listUrls: ['https://stanbroke-properties-new-portal.applynow.net.au/'],
    linkPattern: '^https://applynow\\.net\\.au/jobs/[A-Z]+\\d+-[a-z0-9-]+$', titleFrom: 'page', maxJobs: 30,
    world: 'land', season: 'winter_south', months: [3, 11], defaultCountry: 'Australia',
  },
  {
    // Yellow Tail's winery at Yenda (and Morris, Baileys cellar doors): vintage 2027 roles; sitemap of live jobs.
    // robots Crawl-delay: 5 is honoured.
    id: 'casella', displayName: 'Casella Family Brands', kind: 'pages', scope: 'seasonal-mixed',
    company: 'Casella Family Brands', website: 'https://www.casellafamilybrands.com',
    careersUrl: 'https://careers.casellafamilybrands.com/jobs/search',
    listUrls: ['https://careers.casellafamilybrands.com/sitemap.xml'],
    linkPattern: '^https://careers\\.casellafamilybrands\\.com/jobs/(?!search)[a-z0-9-]+$', maxJobs: 20,
    world: 'land', season: 'summer_south', months: [2, 5], defaultCountry: 'Australia',
  },
  // ── Tour leaders and youth travel (on the road) ──────────────────────
  {
    // Intrepid's own SuccessFactors career site: tour leaders, hiking guides, trip cooks and drivers worldwide
    // (Australia, USA, Europe, Africa…). Job pages use schema.org microdata. Office roles are not read.
    id: 'intrepid', displayName: 'Intrepid Travel (tour leaders & guides)', kind: 'pages', scope: 'seasonal-employer',
    company: 'Intrepid Travel', website: 'https://www.intrepidtravel.com',
    careersUrl: 'https://careers.intrepidtravel.com/go/All-Jobs/7853510/',
    listUrls: ['https://careers.intrepidtravel.com/sitemap.xml'],
    linkPattern: '^https://careers\\.intrepidtravel\\.com/job/[^/]*(Tour-Leader|Trip-Leader|Guide|Cook|Driver)[^/]*/\\d+/$',
    excludePattern: '(Manager|Executive|Intern|Coordinator|Consultant|Agent)', maxJobs: 80,
    world: 'on_the_road', season: 'summer_north', months: [3, 11],
  },
  {
    // Contiki's own crew pages (Trip Managers, Trip Drivers, On-Site team) for the European and Asian seasons.
    id: 'contiki', displayName: 'Contiki (trip managers & crew)', kind: 'pages', scope: 'seasonal-employer',
    company: 'Contiki', website: 'https://www.contiki.com',
    careersUrl: 'https://www.contiki.com/en-gb/join-the-team', listUrls: ['https://www.contiki.com/en-gb/join-the-team'],
    linkPattern: '^https://www\\.contiki\\.com/en-gb/join-the-team/jobs-[a-z0-9-]+$', titleFrom: 'page', requireRole: true, expireWhenEmpty: true, maxJobs: 10,
    // The page has no <main>/<footer>: vacancy links, the site menu and the mailing-list banner follow the job.
    descriptionEnd: 'data-item-text=["\']Explore vacancies["\']|>\\s*Explore vacancies\\s*<',
    world: 'on_the_road', season: 'summer_north', months: [3, 10],
  },
  {
    // Party-travel and festival crews (Pamplona, Oktoberfest, surf camps): paid crew pages only; volunteer and
    // intern posts and the Barcelona office roles are not read.
    id: 'stoke-travel', displayName: 'Stoke Travel (festival crew)', kind: 'pages', scope: 'seasonal-employer',
    company: 'Stoke Travel', website: 'https://www.stoketravel.com',
    careersUrl: 'https://www.stoketravel.com/who-we-are/jobs/', listUrls: ['https://www.stoketravel.com/who-we-are/jobs/'],
    linkPattern: '^https://www\\.stoketravel\\.com/job/[a-z0-9-]+/?$',
    excludePattern: '(volunteer|intern|marketing|sales|financ|controller|growth|social-media|ambassador)', titleFrom: 'page', requireRole: true, expireWhenEmpty: true, maxJobs: 10,
    // Newsletter sign-up and latest articles follow the job (the footer and cookie banner are cut generically).
    descriptionEnd: '>\\s*Join the Boozeletter|>\\s*Latest Stokepedia Articles',
    world: 'on_the_road', season: 'summer_north', months: [5, 10],
  },
  // ── Sailing, beach clubs and islands (sea) ───────────────────────────
  {
    // Flotilla skippers, yacht instructors and marine engineers (Lefkas, Ionian): own role pages.
    id: 'sail-ionian', displayName: 'Sail Ionian (flotilla crew)', kind: 'pages', scope: 'seasonal-employer',
    company: 'Sail Ionian', website: 'https://www.sailionian.com',
    careersUrl: 'https://www.sailionian.com/sailing-job/', listUrls: ['https://www.sailionian.com/sailing-job/'],
    linkPattern: '^https://www\\.sailionian\\.com/sailing-(?:job|careers)/[a-z0-9-]+/?$', titleFrom: 'page', requireRole: true, expireWhenEmpty: true, maxJobs: 10,
    world: 'sea', season: 'summer_north', months: [4, 10], defaultCountry: 'Greece',
  },
  {
    // Mykonos beach club (BambooHR); Athens, Glyfada and Berlin office roles are skipped.
    id: 'scorpios', displayName: 'Scorpios Mykonos', kind: 'bamboohr', scope: 'seasonal-employer',
    company: 'Scorpios', website: 'https://scorpios.com', subdomain: 'scorpios',
    excludeLocation: '(athens|glyfada|berlin)',
    world: 'sea', season: 'summer_north', months: [4, 10], defaultCountry: 'Greece',
  },
  {
    // Ibiza Rocks Group (Ibiza Rocks Hotel, Pikes, 528 Ibiza) on its own Odoo careers site: summer season
    // hotel, bar and venue crews; the sitemap lists the live jobs (JobPosting JSON-LD on each).
    id: 'ibiza-rocks', displayName: 'Ibiza Rocks Group (Ibiza Rocks Hotel, Pikes, 528)', kind: 'pages', scope: 'seasonal-employer',
    company: 'Ibiza Rocks Group', website: 'https://www.ibizarocks.com',
    careersUrl: 'https://grupoibiza.cloudodoo.com/jobs', listUrls: ['https://grupoibiza.cloudodoo.com/sitemap.xml'],
    linkPattern: '^https://grupoibiza\\.cloudodoo\\.com/jobs/detail/[a-z0-9-]+-\\d+$', maxJobs: 40,
    excludePattern: '(reservations|payments|admin|hr-support|head-of|sales-team)',
    world: 'sea', season: 'summer_north', months: [4, 10], defaultCountry: 'Spain',
  },
  // AUSTRALIA_TRAVEL_SOURCES_END
]

/**
 * Canada for every season, and seasonal wildland firefighting (30 Dec 2026,
 * work/canada/section.md). George: "Let's double down on Canada as well for
 * all seasons. And the firefighting stuff." Employers' own careers feeds and
 * ATS boards, and official government job feeds, only (no Indeed, Chairlift
 * or other boards); each was checked that day: robots.txt allows it, no
 * login, no bot wall. Paid roles only: volunteer posts are dropped
 * (normalize.ts). Fire crews are Land world, category Wildland Firefighting
 * (00047); northern fire seasons are summer_north.
 */
/** Resort hotels of Accor's Canadian Fairmonts (the country feed also lists city hotels). */
const FAIRMONT_RESORTS = '(lake louise|banff|jasper|whistler|la malbaie|montebello|tremblant)'
/**
 * Alberta Wildfire's own roles in the Government of Alberta job sitemap, matched on the job URL's title slug
 * (crew, lookout, airtanker base, dispatch, camp and logistics posts; not parks, forest officers or executives).
 */
const ALBERTA_WILDFIRE_ROLES = '(Wildfire|Crew-Supervisor|Lookout|Detection|Patrol-Person|Airtanker|Helitack|Camp-Supervisor|Logistics|Data-Entry|Stockkeeper|Warehouse)'

export const CANADA_FIRE_SOURCES: SourceConfig[] = [
  // CANADA_FIRE_SOURCES_START
  // ── Ski resorts, all year (their summer roles become mountain summer) ─
  {
    // Banff Sunshine Village (Dayforce): winter and summer boards; general "expression of interest" posts are skipped.
    id: 'sunshine-village', displayName: 'Banff Sunshine Village', kind: 'dayforce', scope: 'ski-employer',
    company: 'Banff Sunshine Village', website: 'https://www.skibanff.com',
    namespace: 'sunshine', boards: ['CANDIDATEPORTAL', 'CareersSummer'], defaultResort: 'Banff', defaultCountry: 'Canada',
  },
  {
    // Lake Louise Ski Resort & Summer Gondola (ADP career centre, lists only under en_CA).
    id: 'lake-louise', displayName: 'Lake Louise Ski Resort', kind: 'adp', scope: 'ski-employer',
    company: 'Lake Louise Ski Resort', website: 'https://www.skilouise.com',
    cid: 'fcb2267e-267d-4be2-8138-f6ce889a61db', lang: 'en_CA', defaultResort: 'Lake Louise', defaultCountry: 'Canada',
  },
  {
    // Revelstoke Mountain Resort (Northland Properties' Dayforce): the resort board, plus Rockford (F&B) and
    // Sutton Place (the resort hotel) boards read for their Revelstoke jobs only.
    id: 'revelstoke', displayName: 'Revelstoke Mountain Resort', kind: 'dayforce', scope: 'ski-employer',
    company: 'Revelstoke Mountain Resort', website: 'https://www.revelstokemountainresort.com',
    namespace: 'northlandproperties', boards: ['REVELSTOKE', 'ROCKFORDCANADA', 'THESUTTONPLACEHOTELS'], locationPattern: 'revelstoke',
    defaultResort: 'Revelstoke', defaultCountry: 'Canada',
  },
  {
    id: 'marmot-basin', displayName: 'Marmot Basin (Jasper)', kind: 'dayforce', scope: 'ski-employer',
    company: 'Marmot Basin', website: 'https://www.skimarmot.com',
    namespace: 'rmsijtac', boards: ['CANDIDATEPORTAL'], defaultResort: 'Marmot Basin', defaultCountry: 'Canada',
  },
  {
    // Sun Peaks Resort (ClearCompany): winter, bike park and golf seasons.
    id: 'sun-peaks', displayName: 'Sun Peaks Resort', kind: 'clearcompany', scope: 'ski-employer',
    company: 'Sun Peaks Resort', website: 'https://www.sunpeaksresort.com',
    siteId: 'f6a494bd-29f4-14b2-216a-3e5978111769', slug: 'sunpeaks', defaultResort: 'Sun Peaks', defaultCountry: 'Canada',
  },

  {
    // Owl's Head (Eastern Townships): own job pages (JobPosting JSON-LD).
    id: 'owls-head', displayName: 'Owl\'s Head', kind: 'pages', scope: 'ski-employer',
    company: 'Owl\'s Head', website: 'https://owlshead.com',
    careersUrl: 'https://owlshead.com/en/jobs/', listUrls: ['https://owlshead.com/en/jobs/'],
    linkPattern: '^https://owlshead\\.com/en/emplois/[a-z0-9-]+/$', titleFrom: 'page', maxJobs: 40,
    // A few English pages are untranslated (empty title): read the French original instead.
    untitledFallback: ['/en/emplois/', '/emplois/'],
    defaultResort: 'Owl\'s Head', defaultCountry: 'Canada',
  },
  {
    // Mont Sutton (Eastern Townships): own job pages.
    id: 'mont-sutton', displayName: 'Mont Sutton', kind: 'pages', scope: 'ski-employer',
    company: 'Mont Sutton', website: 'https://montsutton.com',
    careersUrl: 'https://montsutton.com/en/jobs/', listUrls: ['https://montsutton.com/en/jobs/'],
    linkPattern: '^https://montsutton\\.com/en/jobs/(?!apply)[a-z0-9-]+/$', titleFrom: 'page', requireRole: true, maxJobs: 40,
    defaultResort: 'Mont Sutton', defaultCountry: 'Canada',
  },
  {
    // Les Sommets (Saint-Sauveur, Morin-Heights, Olympia, Gabriel, Edelweiss): the group's own job list.
    id: 'les-sommets', displayName: 'Les Sommets (Laurentians)', kind: 'pages', scope: 'ski-employer',
    company: 'Les Sommets', website: 'https://www.sommets.com',
    careersUrl: 'https://www.sommets.com/en/jobs/list-of-job-offers/', listUrls: ['https://www.sommets.com/en/jobs/list-of-job-offers/'],
    linkPattern: '^https://www\\.sommets\\.com/en/jobs/list-of-job-offers/[a-z0-9-]+/$', titleFrom: 'page', requireRole: true, maxJobs: 100,
    defaultResort: 'Saint-Sauveur', defaultCountry: 'Canada',
  },
  // ── Rockies lodges and resort hotels (mountain summer) ───────────────
  {
    // Fairmont Banff Springs, Chateau Lake Louise, Jasper Park Lodge, Chateau Whistler, Tremblant, Montebello and
    // Le Manoir Richelieu on Accor's SmartRecruiters (country feed; city hotels left out). Seasonal postings only.
    id: 'fairmont-canada-resorts', displayName: 'Fairmont resorts (Canada)', kind: 'smartrecruiters', scope: 'seasonal-mixed',
    company: 'Fairmont Hotels & Resorts', website: 'https://www.fairmont.com', companyId: 'AccorHotel', query: 'country=ca',
    locationPattern: FAIRMONT_RESORTS, sourceSite: 'careers.smartrecruiters.com/AccorHotel/ca-resorts',
    world: 'mountain_summer', season: 'summer_north', months: [5, 10], defaultCountry: 'Canada',
  },
  {
    // Canadian Rocky Mountain Resorts (Emerald Lake Lodge, Buffalo Mountain Lodge, Deer Lodge): EasyApply board.
    id: 'crmr', displayName: 'Canadian Rocky Mountain Resorts', kind: 'pages', scope: 'seasonal-employer',
    company: 'Canadian Rocky Mountain Resorts', website: 'https://www.crmr.com',
    careersUrl: 'https://crmr.easyapply.co/', listUrls: ['https://crmr.easyapply.co/'],
    linkPattern: 'easyapply\\.co/job/[a-z0-9-]+$', titleFrom: 'page', maxJobs: 40,
    excludeLocation: '\\bCalgary\\b', // the group's laundry and head office, not a lodge
    excludeTitle: '^Hospitality Opportunities\\b', // a general "join us" post, not one role
    world: 'mountain_summer', season: 'summer_north', months: [5, 10], defaultCountry: 'Canada',
  },
  {
    id: 'post-hotel', displayName: 'Post Hotel & Spa (Lake Louise)', kind: 'pages', scope: 'seasonal-employer',
    company: 'Post Hotel & Spa', website: 'https://www.posthotel.com',
    careersUrl: 'https://posthotel.easyapply.co/', listUrls: ['https://posthotel.easyapply.co/'],
    linkPattern: 'easyapply\\.co/job/[a-z0-9-]+$', titleFrom: 'page', maxJobs: 30, defaultResort: 'Lake Louise',
    world: 'mountain_summer', season: 'summer_north', months: [5, 10], defaultCountry: 'Canada',
  },
  {
    // Banff Lodging Co. (Banff Caribou Properties: Banff and Lake Louise hotels, Good Folk): Dayforce.
    id: 'banff-lodging-co', displayName: 'Banff Lodging Co.', kind: 'dayforce', scope: 'seasonal-employer',
    company: 'Banff Lodging Co.', website: 'https://www.banfflodgingco.com',
    namespace: 'banff', boards: ['CANDIDATEPORTAL'], defaultResort: 'Banff',
    excludeTitle: '^Destination Canada\\b', // the Destination Canada Mobilité Francophone recruiting fair, not a job
    world: 'mountain_summer', season: 'summer_north', months: [5, 10], defaultCountry: 'Canada',
  },

  {
    // Sonora Resort (Discovery Islands, BC): fly-in fishing and wilderness lodge; CareerPlug job pages (JSON-LD).
    id: 'sonora-resort', displayName: 'Sonora Resort', kind: 'pages', scope: 'seasonal-employer',
    company: 'Sonora Resort', website: 'https://sonoraresort.com',
    careersUrl: 'https://sonora-resort.careerplug.com/jobs', listUrls: ['https://sonora-resort.careerplug.com/jobs'],
    linkPattern: '^https://sonora-resort\\.careerplug\\.com/jobs/\\d+$', titleFrom: 'page', maxJobs: 30,
    world: 'sea', season: 'summer_north', months: [4, 10], defaultCountry: 'Canada', locationText: 'Sonora Island, BC, Canada',
  },
  // ── Wildland firefighting (Land, summer_north) ───────────────────────
  {
    // Alberta Wildfire: the Government of Alberta job site's sitemap.xml (robots-allowed; the "wildfire" feed
    // redirects into the disallowed /services/ path). Wildfire roles by URL slug, and only pages naming the
    // Forestry and Parks ministry (Alberta Wildfire's). Job pages use schema.org microdata.
    id: 'alberta-wildfire', displayName: 'Alberta Wildfire', kind: 'pages', scope: 'seasonal-employer',
    company: 'Alberta Wildfire', website: 'https://www.alberta.ca/wildfire',
    careersUrl: 'https://www.alberta.ca/alberta-wildfire-recruitment', listUrls: ['https://jobpostings.alberta.ca/sitemap.xml'],
    linkPattern: `^https://jobpostings\\.alberta\\.ca/job/[^/]*${ALBERTA_WILDFIRE_ROLES}[^/]*/\\d+/?$`, includeText: 'Forestry and Parks',
    excludePattern: '(Deputy-Minister|Power-Generation|Forest-Officer|Park-Ranger|Junior-Forest-Ranger|Fire-Weather-Network)', titleFrom: 'page', maxJobs: 40,
    world: 'land', season: 'summer_north', months: [3, 10], defaultCountry: 'Canada',
  },
  {
    // Manitoba Wildfire Service: the Manitoba government's job feed, Fire Ranger crew, initial attack and helitack posts.
    id: 'manitoba-wildfire', displayName: 'Manitoba Wildfire Service', kind: 'pages', scope: 'seasonal-employer',
    company: 'Manitoba Wildfire Service', website: 'https://www.gov.mb.ca/wildfire/',
    careersUrl: 'https://www.gov.mb.ca/govjobs/', listUrls: ['http://jobsearch.gov.mb.ca/rss/newJobPostingsFeed.rss'],
    linkPattern: '^https?://jobsearch\\.gov\\.mb\\.ca/jow/advancedResult\\.action\\?.*\\bID=\\d+', linkTextPattern: '(fire ranger|helitac|wildfire|wildland|fire crew|initial attack)',
    maxJobs: 15, world: 'land', season: 'summer_north', months: [4, 9], defaultCountry: 'Canada', locationText: 'Manitoba, Canada',
  },
  {
    // SOPFEU (Quebec's forest fire protection agency): its own job site (glowinthecloud, JobPosting JSON-LD).
    // Fire crew and aerial detection roles only (its board also lists year-round office and IT posts).
    id: 'sopfeu', displayName: 'SOPFEU (Québec forest fire protection)', kind: 'pages', scope: 'seasonal-employer', titlePattern: '(pompier|a[ée]ropointeur)',
    company: 'SOPFEU', website: 'https://www.sopfeu.qc.ca',
    careersUrl: 'https://www.sopfeu.qc.ca/carrieres/', listUrls: ['https://jobs.glowinthecloud.com/sopfeu-emploi'],
    linkPattern: '^https://jobs\\.glowinthecloud\\.com/sopfeu-emploi/\\d+$', titleFrom: 'page', maxJobs: 20,
    world: 'land', season: 'summer_north', months: [4, 9], defaultCountry: 'Canada',
  },
  {
    // Layn Wildfire Service (Kelowna, Nanaimo): BC Wildfire Service contract crews; one page per crew type.
    id: 'layn-wildfire', displayName: 'Layn Wildfire Service', kind: 'pages', scope: 'seasonal-employer',
    company: 'Layn Wildfire Service', website: 'https://laynwildfire.ca',
    careersUrl: 'https://laynwildfire.ca/', listUrls: ['https://laynwildfire.ca/'],
    linkPattern: '^https://laynwildfire\\.ca/(type-2-fire-crews|type-3-fire-crews|structural-protection-fire-crews)/$', titleFrom: 'page',
    requireRole: true, expireWhenEmpty: true, maxJobs: 5, locationText: 'Kelowna and Nanaimo, BC, Canada',
    world: 'land', season: 'summer_north', months: [5, 9], defaultCountry: 'Canada',
  },
  // CANADA_FIRE_SOURCES_END
]

export const SOURCES: SourceConfig[] = [...OWN_SOURCES, ...DIRECTORY_SOURCES, ...EMPLOYER_SOURCES, ...DESTINATION_BOARDS, ...EU_ATS_SOURCES, ...AUSTRALIA_TRAVEL_SOURCES, ...CANADA_FIRE_SOURCES]
