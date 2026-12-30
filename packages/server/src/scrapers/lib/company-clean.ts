/**
 * Clean-up rules for scraped/imported employer records (company_profile):
 * names, websites, industry, taglines. Pure functions shared by the scraper
 * (ensureCompany) and the one-off data clean-up. Companies an employer owns
 * are never passed through these (callers check user_id / role first).
 */
import { fold } from './geo.js'
import { stripPictographs } from './clean.js'
import { emailDomain, isFreeMail } from '../../lib/companyDomain.js'

/** Job boards, ATS and social hosts: never a company's own homepage. */
export const NOT_A_HOMEPAGE = /(^|\.)(francetravail\.fr|pole-emploi\.fr|ski-jobs\.com|coolworks\.com|taleo\.net|dayforcehcm\.com|bamboohr\.com|breezy\.hr|tribepad[-a-z]*\.com|myworkdayjobs\.com|workday\.com|successfactors\.(com|eu)|smartrecruiters\.com|teamtailor\.com|pinpointhq\.com|mountaincareers\.com|vailresortscareers\.com|alterramtnco\.com|chairliftcareers\.com|workaseason\.com|seasonworkers\.com|natives\.co\.uk|indeed\.[a-z.]+|linkedin\.com|facebook\.com|instagram\.com|google\.[a-z.]+|greenhouse\.io|lever\.co|recruitee\.com|jobvite\.com|icims\.com|applytojob\.com|personio\.(de|com)|softy\.pro|refline\.ch|talosats-careers\.com|careers-page\.com|workable\.com|hiringthing\.com|jazzhr\.com|peoplehr\.net)$/i

export function hostOf(url: string | null | undefined): string | undefined {
  if (!url) return undefined
  try { return new URL(/^https?:\/\//i.test(url) ? url : `https://${url}`).hostname.toLowerCase().replace(/^www\./, '') } catch { return undefined }
}

/** A job board / ATS / social host stored as a company's website. */
export function isJobBoardWebsite(url: string | null | undefined): boolean {
  const host = hostOf(url)
  return !!host && NOT_A_HOMEPAGE.test(host)
}

/**
 * The employer's own homepage from the work e-mail a job ad gives
 * (rh@higalik-hotel.com -> https://higalik-hotel.com), for boards that list
 * many employers and carry no website (Les Belleville, Dec 2026 logo pass).
 * Free-mail (gmail, orange.fr...), job-board and the board's own domains are
 * never a homepage. Only a lead: the enricher reads the page and keeps it
 * only when its title or host names the company (pageMatchesCompany), so a
 * group domain (belambra.fr for one of its hotels) gives no wrong logo.
 */
export function websiteFromEmails(text: string | null | undefined, exclude: string[] = []): string | undefined {
  if (!text) return undefined
  for (const m of text.matchAll(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g)) {
    const d = emailDomain(m[0])
    if (!d || isFreeMail(d) || NOT_A_HOMEPAGE.test(d)) continue
    if (exclude.some(x => d === x || d.endsWith(`.${x}`))) continue
    return `https://${d}`
  }
  return undefined
}

/**
 * ski-jobs.com imports glued the employer and its resort into one name
 * before title-casing ("Club Medhokkaido"). Folded glued name -> real name +
 * the resort (stored in city when that is empty).
 */
export const GLUED_NAME_FIXES: Record<string, { name: string; city: string }> = {
  'family ski companyreberty': { name: 'Family Ski Company', city: 'Reberty' },
  'family ski companyportes du soleil': { name: 'Family Ski Company', city: 'Portes du Soleil' },
  'family ski companyles coches': { name: 'Family Ski Company', city: 'Les Coches' },
  'skischule tuxertalhintertux': { name: 'Skischule Tuxertal', city: 'Hintertux' },
  'sport schifferinnerkrems': { name: 'Sport Schiffer', city: 'Innerkrems' },
  'freeride lodgeniseko': { name: 'Freeride Lodge', city: 'Niseko' },
  'active lifemadarao': { name: 'Active Life', city: 'Madarao' },
  'follow mekuhtai': { name: 'Follow Me', city: 'Kühtai' },
  'club medhokkaido': { name: 'Club Med', city: 'Hokkaido' },
  'oxygene ski schoolval disere': { name: 'Oxygène Ski School', city: "Val d'Isère" },
  'skischule neustift olympianeustift im stubaital': { name: 'Skischule Neustift Olympia', city: 'Neustift im Stubaital' },
  'sportshop skirent lachtal gmboberwolz': { name: 'Sportshop Skirent Lachtal GmbH', city: 'Oberwölz' },
  'esi devoluydevoluy': { name: 'ESI Dévoluy', city: 'Dévoluy' },
  'skischule hochhaderichhochhaderich': { name: 'Skischule Hochhäderich', city: 'Hochhäderich' },
}

/**
 * Display-safe company name: no "(Via France Travail)" source suffix, no
 * title-casing artefacts ("Alta'S" -> "Alta's"), glued ski-jobs.com names
 * split. Returns the name unchanged when nothing applies.
 */
export function cleanCompanyName(name: string): string {
  const glued = GLUED_NAME_FIXES[fold(name)]
  if (glued) return glued.name
  let n = name.replace(/\s*\((?:via|source|from)\s*:?\s+[^)]*\)\s*$/i, '')
  n = n.replace(/(\p{L})['’]S\b/gu, (_m, l: string) => `${l}'s`)
  n = stripPictographs(n).replace(/\s+/g, ' ').trim()
  return n || name.trim()
}

// ── Industry ─────────────────────────────────────────────────────────────

/** The one industry vocabulary (company_profile.industry); NULL = unknown. */
export const INDUSTRIES = ['ski resort', 'ski school', 'chalet company', 'hotel', 'tour operator', 'hospitality', 'ski shop', 'activities'] as const
export type Industry = (typeof INDUSTRIES)[number]

/** Known employers by folded (cleaned) name. */
const KNOWN_INDUSTRY: Record<string, Industry> = {
  // ski resorts / lift companies
  'vail resorts': 'ski resort', 'vail resorts breckenridge': 'ski resort', 'vail resorts vail': 'ski resort',
  'arapahoe basin': 'ski resort', 'aspen snowmass': 'ski resort', 'big bear mountain resort': 'ski resort',
  'blue mountain resort': 'ski resort', 'boreal': 'ski resort', 'branas': 'ski resort', 'brimacombe': 'ski resort',
  'copper mountain resort': 'ski resort', 'copper mountain ski resort': 'ski resort', 'crystal mountain': 'ski resort',
  'deer valley resort': 'ski resort', 'eldora mountain resort': 'ski resort', 'grandvalira resorts andorra': 'ski resort',
  'idre himmelfjall': 'ski resort', 'june mountain': 'ski resort', 'mammoth mountain': 'ski resort', 'mt bachelor': 'ski resort',
  'palisades tahoe': 'ski resort', 'saariselka ski sport resort': 'ski resort', 'schweitzer': 'ski resort', 'skistar': 'ski resort',
  'snowbird': 'ski resort', 'snowshoe mountain': 'ski resort', 'soda springs resort': 'ski resort', 'solitude mountain resort': 'ski resort',
  'steamboat': 'ski resort', 'stratton mountain': 'ski resort', 'sugarbush resort': 'ski resort', 'tremblant': 'ski resort',
  'tanndalen': 'ski resort', 'tanndalens fjallanlaggning': 'ski resort', 'televerbier': 'ski resort', 'winter park resort': 'ski resort',
  'woodward park city': 'ski resort', 'andermatt swiss alps': 'ski resort', 'big white ski resort': 'ski resort',
  'revelstoke mountain resort': 'ski resort', 'alyeska resort': 'ski resort', 'grand targhee resort': 'ski resort',
  'loveland ski area': 'ski resort', 'lutsen mountains': 'ski resort', 'sun valley resort': 'ski resort', 'yellowstone club': 'ski resort',
  'perisher': 'ski resort', 'mt hotham': 'ski resort', 'thredbo': 'ski resort', 'cardrona treble cone': 'ski resort', 'nzski': 'ski resort',
  'black crows': 'ski shop', 'leitmotiv': 'hotel', 'thon gruppen': 'hotel',
  // ski schools
  'evergreen outdoor center': 'ski school', 'canyons snowsports': 'ski school', 'pro neige ski school': 'ski school',
  'skischule tuxertal': 'ski school', 'skischule neustift olympia': 'ski school', 'skischule hochhaderich': 'ski school',
  'oxygene ski school': 'ski school', 'esi devoluy': 'ski school', 'follow me': 'ski school', 'active life': 'ski school',
  'active life madarao': 'ski school', 'snopro': 'ski school',
  // chalet companies
  'alikats chalets': 'chalet company', 'chalets les gets': 'chalet company', 'consensio chalets': 'chalet company',
  'f p ski chalets': 'chalet company', 'family ski company': 'chalet company', 'hip hideouts': 'chalet company',
  'kaluma ski': 'chalet company', 'le ski': 'chalet company', 'ski armadillo': 'chalet company', 'ski beat': 'chalet company',
  'ski dazzle': 'chalet company', 'ski famille': 'chalet company', 'the boutique chalet company': 'chalet company',
  'verbier exclusive': 'chalet company', 'vip ski': 'chalet company', 'ski cuisine': 'chalet company',
  'performance verbier': 'chalet company', 'elysian collection': 'chalet company',
  // tour operators
  'inghams': 'tour operator', 'inghams ski': 'tour operator', 'alpine elements': 'tour operator', 'ski japan': 'tour operator',
  'nozawa holidays': 'tour operator', 'mark warner': 'tour operator', 'ski miquel': 'tour operator', 'whiteroom tours': 'tour operator',
  'ucpa': 'tour operator', 'familysphere': 'tour operator',
  // hotels
  'airelles': 'hotel', 'alpazur hotels': 'hotel', 'badrutt s palace hotel': 'hotel', 'badrutts palace hotel': 'hotel',
  'hotel unterschwarzachhof': 'hotel', 'kempinski hotels': 'hotel', 'la maison pinturault': 'hotel', 'relais chateaux': 'hotel',
  'six senses crans montana': 'hotel', 'santa s hotels': 'hotel', 'santas hotels': 'hotel', 'northern lights village': 'hotel',
  'holiday club are': 'hotel', 'yak yeti': 'hotel', 'vendom': 'hotel', 'valtur cervinia cristallo ski resort': 'hotel',
  'hakuba hotel group': 'hotel', 'htm niseko': 'hotel', 'ki niseko': 'hotel', 'skye niseko': 'hotel', 'niseko central': 'hotel',
  'niseko alpine developments': 'hotel', 'alta s rustler lodge': 'hotel', 'altas rustler lodge': 'hotel', 'hotel la chaumiere': 'hotel',
  'stovepipe wells': 'hotel', 'trailhead lodge': 'hotel', 'maison bouvier': 'hotel', 'freeride lodge': 'hotel', 'hangl': 'hotel',
  'planotel': 'hotel', 'maisons pariente': 'hotel', 'alpine lodges alpine residences': 'hotel', 'experimental group': 'hotel',
  'club med': 'hotel', 'les balcons du savoy': 'hotel', 'les versants d aime': 'hotel', 'les versants daime': 'hotel',
  // bars, restaurants, cafés
  'european pubs': 'hospitality', 'zist': 'hospitality', 'lodgen spiseri hemsedal': 'hospitality', 'la folie douce saint gervais': 'hospitality',
  'le white': 'hospitality', 'o garde manger': 'hospitality', 'restaurant snack 3842 m': 'hospitality', 'la table des saveurs': 'hospitality',
  'o comptoir des tontons': 'hospitality', 'la cantine thones': 'hospitality', 'eric jacquier patisserie': 'hospitality',
  'le petit savoyard': 'hospitality', 'l armailly': 'hospitality', 'larmailly': 'hospitality', 'le chalet du friolin': 'hospitality',
  'societe du telebar du verdon': 'hospitality', 'les planches': 'hospitality',
  // shops and rental
  'rhythm japan': 'ski shop', 'ski butlers': 'ski shop', 'sportshop skirent lachtal gmbh': 'ski shop', 'sport schiffer': 'ski shop',
  'tignes spirit rentals': 'ski shop',
  // heli-skiing, trams, racing
  'cmh heli skiing': 'activities', 'mike wiegele helicopter skiing': 'activities', 'powderbird': 'activities', 'goldbelt tram': 'activities',
  'ski racing employer': 'activities',
}

/**
 * The industry for an employer: a known name, else what the name says
 * ("… Ski School", "Hotel …", "… Chalets"), else a stored value that already
 * means one of them. NULL when nothing is clear (better blank than wrong).
 */
export function inferIndustry(name: string, current?: string | null): Industry | null {
  const key = fold(cleanCompanyName(name))
  const known = KNOWN_INDUSTRY[key]
  if (known) return known
  if (/\b(ski school|skischule|ecole de ski|esf|esi|snowsports school|ski academy)\b/.test(key)) return 'ski school'
  if (/\b(chalets?)\b/.test(key)) return 'chalet company'
  if (/\b(hotels?|hotel|lodge|inn|suites|residences?|palace)\b/.test(key)) return 'hotel'
  if (/\b(ski resort|ski area|mountain resort|bergbahnen?|remontees|telepherique)\b/.test(key)) return 'ski resort'
  if (/\b(restaurant|bar|pub|bistro|brasserie|cafe|patisserie|boulangerie|snack|cantine)\b/.test(key)) return 'hospitality'
  if (/\b(ski rental|skirent|rentals?|sport shop|sportshop|ski shop)\b/.test(key)) return 'ski shop'
  const c = fold(stripPictographs(current ?? ''))
  // 'hospitality' was also the old import's blanket default, so only the name
  // (above) can confirm it; the other values are only ever set deliberately.
  if (c !== 'hospitality' && (INDUSTRIES as readonly string[]).includes(c)) return c as Industry
  if (c === 'travel') return 'tour operator'
  // 'skiing' was a blanket default too (a town hall or a staffing agency got
  // it): unknown rather than wrong.
  if (c.startsWith('summer camps')) return 'activities'
  return null
}

/** Tagline without emoji/pictographs; NULL when nothing is left. */
export function cleanTagline(tagline: string | null | undefined): string | null {
  if (tagline == null) return null
  const t = stripPictographs(tagline).replace(/\s+/g, ' ').trim()
  return t || null
}
