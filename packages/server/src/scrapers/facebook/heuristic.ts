/**
 * Cheap keyword pre-score for a Facebook group post (no LLM). It only
 * decides what is plainly NOT a job offer (someone looking for work, a room,
 * gear for sale, an event) so that is never stored; everything else is kept
 * as a pending candidate for the reviewer (scripts/fb-review.mjs). Errs on
 * keeping: a post with any hiring wording is kept whatever else it says.
 *
 * Languages: the groups post in English, French, German and Italian.
 */

export interface PreScore {
  /** > 0 reads like an offer, < 0 like a seeker or noise. */
  score: number
  /** Which rules fired (for the reviewer), e.g. ["offer:recrute", "seeker:je cherche un emploi"]. */
  signals: string[]
  /** Set when the post is dropped before it is stored. */
  drop?: string
}

type Rule = [name: string, re: RegExp]

const OFFER: Rule[] = [
  ['hiring', /\b(we('| a)re|is|are|now|currently|still) (hiring|recruiting)\b|\bhiring\b|\brecruiting\b|\bstaff wanted\b|\bjob (offer|opening|vacanc)|\bvacanc(y|ies)\b|\bpositions? (available|open)\b|\bopen positions?\b/i],
  ['looking for staff', /\b(we|i|company|team|chalet|restaurant|hotel|bar|shop|agency|business)\b[^.\n]{0,40}\b(are |is |am )?(looking for|seeking|searching for|in need of)\b[^.\n]{0,25}\b(a |an |two |2 |some |experienced |motivated |reliable )?(staff|people|person|chefs?|cooks?|waiters?|waitress|waiting staff|bartenders?|barista|hosts?|housekeepers?|cleaners?|butlers?|nann(y|ies)|drivers?|kp|kitchen porters?|receptionists?|managers?|instructors?|technicians?|team members?|employees?|help|someone|candidates?|seasonnaires?|seasonaires?)\b/i],
  ['join our team', /\b(join (our|the) team|come work (with|for) us|send (us )?(your )?(cv|resume|c\.v\.)|apply (now|here|via|at|by|online|today)|to apply\b|applications? (to|via|at)\b|email (your )?(cv|resume)|dm (me|us) (your )?(cv|resume))/i],
  ['fr: recrute', /\brecrut(e|ons|ement|ent)\b|\bpostes? (à|a) pourvoir\b|\boffre d'?emploi\b|\bon recherche\b|\bnous recherchons\b|\bnous cherchons\b|\b(cherchons|recherchons|recherche|cherche) (un |une |des |du |deux |2 |1 |l'|d'|quelqu'un )?(personnel|serveu|cuisinier|commis|chefs?\b|plongeu|barman|barmaid|employ[ée]|vendeu|r[ée]ceptionn|femme de chambre|valet|gouvernant|second de cuisine|aide|moniteur|livreur|chauffeur|nounou|baby|technicien|magasinier|loueur|extras?\b|renfort|personne pour)|\brejoi(gnez|ndre) (notre|l'?[ée]quipe)\b|\benvoy(ez|er) (votre |ton |vos )?(cv|candidature)\b|\bpostulez\b|\bcdd\b|\bcdi\b|\b(h|f)\/(f|h)\b/i],
  ['de: wir suchen', /\bwir suchen\b|\bsuchen (ab sofort|wir)\b|\b(m|w)\/(w|m)\/d\b|\bstellenangebot\b|\bbewerbung (an|per)\b|\bverst[äa]rkung\b/i],
  ['it: cerchiamo', /\bcerchiamo\b|\bsi cerca(no)?\b|\bofferta di lavoro\b|\bassumiamo\b/i],
  ['es: buscamos', /\bbuscamos\b|\bse busca\b|\boferta de (empleo|trabajo)\b/i],
  ['role wanted', /\b(staff|chefs?|cooks?|cleaners?|hosts?|nann(y|ies)|drivers?|waiters?|waitress(es)?|bartenders?|housekeep\w*|receptionists?|dishwashers?|kp|couple|baby ?sitters?|instructors?|servers?|helpers?|assistants?|attendants?|supervisors?|technicians?|mechanics?|baristas?|managers?|butlers?|team members?|extras?)\b[^.\n]{0,25}\b(wanted|needed|required|gesucht|recherch[ée]e?s?|demand[ée]e?s?)\b|^\W*(looking for|seeking|need(ed)?|urgently need)\b[^.\n]{0,30}\b(staff|chefs?|cooks?|cleaners?|hosts?|nann(y|ies)|drivers?|waiters?|waitress|bartenders?|housekeep\w*|receptionists?|dishwashers?|baby ?sitters?|instructors?|servers?|helpers?|baristas?|butlers?|someone)\b|\bre-?open(ing|ed)? (our )?recruitment\b|\bposition (is|ist) (now )?open\b|\b(offene|freie) stellen?\b|\bstellen? (frei|offen)\b|\bjoin (our|the)\b[^.\n]{0,25}\bteam\b/i],
  ['pay/contract', /\b(salary|wage|pay|salaire|lohn|stipendio)\b[^\n]{0,30}(€|£|\$|chf|eur|gbp|per (hour|week|month)|\/(h|hr|hour|month|mois))|\bstaff accommodation\b|\b(logement|logé|logé(e)?s?) (fourni|inclus|possible|assuré)|\baccommodation (provided|included|available)\b|\bfull[- ]time\b|\bpart[- ]time\b|\bseason contract\b|\bcontrat\b/i],
]

const SEEKER: Rule[] = [
  ['en: looking for work', /\b(i'?m|i am|we'?re|we are|me and my|my (friend|partner|boyfriend|girlfriend)( and i)?)\b[^.\n]{0,80}\b(looking|searching|hoping|seeking)\b[^.\n]{0,20}\b(for )?(a |an |some |any )?(work|job|jobs|position|employment|season|role|opportunit|extra shifts?|shifts?|placement)\b/i],
  ['en: available', /\b(i'?m|i am|we are|we'?re) (available|free) (from|for|to start|now|immediately)\b|\bmy (cv|resume|experience)\b|\b(cv|resume) attached\b|\bopen to (any|all) (work|jobs|roles|opportunit)/i],
  ['fr: je cherche', /\b(je|nous|on) (suis|sommes)? ?(à la )?(re)?cherch(e|ons)\b[^.\n]{0,40}\b(un |une |d'un |d'une |du )?(emploi|poste|travail|job|saison|extra|boulot|place|contrat|exp[ée]rience)\b|\b(je|nous) (suis|sommes) (disponibles?|dispo)\b|\bdispo (d[eè]s|à partir|imm[ée]diatement|f[ée]vrier|janvier|mars)\b|\bmon cv\b|\bnos cv\b|\b(je|nous) joins? (mon|nos|notre) cv\b|\b(recherche|cherche) (urgente? )?(d'un |un )?(emploi|poste|travail|job)\b/i],
  ['de: suche arbeit', /\bich suche\b[^.\n]{0,30}\b(arbeit|job|stelle|saisonstelle|herausforderung)\b|\bsuche (eine )?(neue )?(arbeit|job|stelle)\b|\bauf der suche nach (einer )?(neuen )?(arbeit|stelle|saisonarbeit|saisonstelle|job)\b|\bsucht (einen |eine )?(job|arbeit|stelle)\b/i],
  ['intro/available', /\bmy name('?s| is)\b|\bje m'?appelle\b|\bmein name ist\b|\b(i'?m|i am) (a |an )?\d{2}[- ]?(years?[- ]old|yo|y\/o)\b|\bwe are (a |two |2 )?(motivated |experienced |reliable |hardworking |friendly )*(couple|friends|duo)\b|\bnous sommes (deux|un couple|2|un duo|toutes? les deux)\b|\b(couple|duo|binôme|binome) (available|disponibles?)\b|^\W*(available|disponibles?)\b|\bavailable (immediately|now|from|for)\b|\b(looking for|seeking)\b[^.\n]{0,15}\b(a |an )?(new )?(winter |summer |seasonal |ski )?(season(al)? )?(job|work|position|opportunit\w*|employment)\b|[àa] la recherche d['’ ]?(un |une )?(nouvel(le)? )?(emploi|poste|travail|job|saison|opportunit\w*|[ée]tablissement)|\b(recherche|cherche|chercher) (une |la |ma |d'une )?saison\b|\bpour (terminer|finir) la saison\b/i],
  ['it: cerco lavoro', /\bcerco (lavoro|un lavoro|impiego|una stagione)\b|\bsono disponibile\b/i],
]

const NOISE: Rule[] = [
  ['room/flat', /\b(room|flat|apartment|studio|bed|chambre|appart(ement)?|logement|colocation|coloc|sous-location|wohnung|zimmer|stanza|sistemazione)\b[^.\n]{0,40}\b(for rent|to rent|available|à louer|a louer|dispo(nible)?|libre|zu vermieten|cherche|recherche|wanted|needed|cerco)\b|\b(looking for|need|cherche|recherche|je cherche|cerco|suche)\b[^.\n]{0,25}\b(a )?(room|flat|apartment|accommodation|housing|place to stay|chambre|appart(ement)?|logement|colocation|coloc|wohnung|zimmer|sistemazione|stanza)\b/i],
  ['for sale', /\b(for sale|selling|à vendre|a vendre|je vends|vends|zu verkaufen|vendo|second[- ]hand|d'occasion)\b|\b(looking for|cherche|recherche)\b[^.\n]{0,20}\b(snowboard|snow|skis?|boots?|bottes|chaussures|helmet|casque|board|jacket|veste|forfait|lift pass)\b/i],
  ['event/promo', /\b(party|soir[ée]e|concert|festival|giveaway|promo code|discount code|code promo|newsletter|webinar|podcast|what to do in|que faire)\b|\bbon plan\b/i],
  ['other', /\b(i sell|we sell|selling my|covoit\w*|carpool|lift share|mise en location|prix|price:?\s*\d|beware of|scam alert|arnaque|photo (that|i took|que j'ai)|presentarme|tutvustada)\b/i],
  ['question', /^[^.\n]{0,160}\?\s*$/],
]

/** Things the reviewer should look at twice (never a drop on their own). */
const FLAGS: Rule[] = [
  ['flag:upfront fee', /\b(pay|fee|deposit|frais)\b[^.\n]{0,30}\b(to apply|registration|d'inscription|upfront|in advance|before (you )?start)\b|\bpay to apply\b/i],
  ['flag:crypto', /\b(crypto|bitcoin|forex|trading|binary options|nft)\b/i],
  ['flag:whatsapp-only', /\b(whatsapp|telegram)\b/i],
  ['flag:big pay', /\b(earn|make|gagnez|gagner)\b[^.\n]{0,20}(€|£|\$)\s?\d{3,}[^.\n]{0,20}\b(day|week|jour|semaine)\b/i],
  ['flag:filled', /\b(position|role|poste|job) (has been |is |now )?(filled|taken|pourvu)\b|\b(no longer|plus) (available|disponible|hiring)\b|\bfully (staffed|recruited|booked)\b|\bcomplet\b/i],
  ['flag:past season', /\b(2023|2024|2025)\s*[/-]\s*(24|25|26|2024|2025|2026)\b|\bsummer 2026\b|\b(été|ete|sommer|estate) 2026\b/i],
  ['flag:agency', /\b(agency|agence|int[ée]rim|recruitment company|placement fee)\b/i],
]

function hits(rules: Rule[], text: string): string[] {
  return rules.filter(([, re]) => re.test(text)).map(([n]) => n)
}

export function preScore(raw: string): PreScore {
  const text = raw.replace(/\s+/g, ' ').trim()
  if (text.length < 40) return { score: -10, signals: ['too short'], drop: 'too short' }
  const offer = hits(OFFER, text)
  const seeker = hits(SEEKER, text)
  const noise = hits(NOISE, text)
  const flags = hits(FLAGS, text)
  const score = offer.length * 2 - seeker.length * 3 - noise.length * 2
  const signals = [...offer.map(s => `offer:${s}`), ...seeker.map(s => `seeker:${s}`), ...noise.map(s => `noise:${s}`), ...flags]
  // Drop only what is plainly not an offer: no hiring wording at all, and
  // reads as a seeker or as noise. An employer post that mentions housing
  // ("logement possible") has offer wording, so it is kept.
  const strong = offer.filter(o => o !== 'pay/contract').length
  // Someone looking for work: as many seeker phrases as hiring ones ("we
  // are two friends looking for work … if you're hiring").
  // An intro ("my name is…", "available from…") alone only counts when
  // there is no hiring wording at all: employers write it too.
  const seekers = seeker.filter(x => x !== 'intro/available').length || (seeker.length && !strong ? 1 : 0)
  if (seekers && strong <= seekers) return { score, signals, drop: 'seeking work' }
  const strongOffer = strong > 0
  if (!strongOffer && noise.length) return { score, signals, drop: `not a job (${noise[0]})` }
  return { score, signals }
}

/** Fold a post's text for cross-post detection: case, accents, links, emoji and spacing dropped. */
export function foldPostText(text: string): string {
  return text.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/https?:\/\/\S+/g, ' ').replace(/[^a-z0-9@.]+/g, ' ').replace(/\s+/g, ' ').trim()
    .slice(0, 600)
}

/**
 * The canonical link of a group post: https://www.facebook.com/groups/<group>/posts/<id>/
 * (permalink/ links and query strings folded in), or null when it isn't one.
 */
export function canonicalPostUrl(url: string | undefined | null): string | null {
  if (!url) return null
  const m = /^https?:\/\/(?:www\.|m\.|web\.)?facebook\.com\/groups\/([^/?#]+)\/(?:posts|permalink)\/(\d+)/i.exec(url.trim())
  return m ? `https://www.facebook.com/groups/${m[1]}/posts/${m[2]}/` : null
}
