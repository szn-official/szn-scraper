/**
 * Role category mapping, season detection and the "is this a ski-season job?"
 * quality gate. Pure functions, shared by the scrapers and the post importer.
 */
import { fold, findResort } from './geo.js'
import type { World } from '../../lib/worlds.js'

/**
 * SZN role categories. `id`/`label` are the job_category row the key maps to
 * (sznapp.job_category, ids are slugs). Terms are matched on folded text
 * (accents stripped, lower case, punctuation as spaces) as whole words, so
 * French, German, Italian, Spanish and Nordic titles share one list.
 */
export const CATEGORIES = [
  { key: 'chalet', id: 'chalet-hosting', label: 'Chalet & Hosting', terms: ['chalet host', 'chalet hostess', 'chalet manager', 'chalet couple', 'chalet assistant', 'chalet chef', 'chalet cook', 'chalet', 'host pair', 'flexi host', 'hosting', 'chalet girl', 'chalet staff'] },
  { key: 'chef', id: 'chef---kitchen', label: 'Chef / Kitchen', terms: ['chef', 'cook', 'commis', 'sous chef', 'chef de partie', 'chef de cuisine', 'pastry', 'patissier', 'patissiere', 'patisserie', 'tourier', 'kitchen', 'culinary', 'kock', 'kokki', 'cuisinier', 'cuisiniere', 'cuisine', 'pizzaiolo', 'baker', 'boulanger', 'dishwasher', 'kitchen porter', 'plongeur', 'plonge', 'diskare', 'steward', 'kp', 'koch', 'kochin', 'jungkoch', 'kuchenhilfe', 'gardemanger', 'garde manger', 'cocina', 'cocinero', 'ayudante de cocina', 'ayudantes de cocina', 'cuoco', 'aiuto cuoco', 'lavapiatti', 'expediter', 'back of house', 'boh', 'prep cook', 'line cook', 'chefs', 'cooks', 'capo partita', 'kok', 'kokk'] },
  { key: 'bar', id: 'bar-staff', label: 'Bar Staff', terms: ['bartender', 'barista', 'bar staff', 'bar', 'barman', 'barmaid', 'barback', 'bar back', 'barkeeper', 'mixologist', 'baarimestari', 'baarityontekija', 'bar tender'] },
  { key: 'fnb', id: 'hospitality---f-b', label: 'Hospitality & F&B', terms: ['waiter', 'waitress', 'server', 'servers', 'food runner', 'runner', 'busser', 'bus person', 'chef de rang', 'chef fe de rang', 'cheffe de rang', 'demi chef de rang', 'commis sommelier', 'waiters', 'commis de salle', 'commis de rang', 'serveur', 'serveuse', 'servis', 'servitor', 'tarjoilija', 'restaurant', 'restauration', 'front of house', 'foh', 'f b', 'food beverage', 'food and beverage', 'host busser', 'host', 'hostess', 'host hostess', 'sommelier', 'maitre d', 'maitre d hotel', 'maitre dhotel', 'maitre', 'banquet', 'banquets', 'catering', 'room service', 'in room dining', 'breakfast attendant', 'food service', 'food services', 'lounge attendant', 'cafeteria', 'cafe', 'kellner', 'kellnerin', 'servicemitarbeiter', 'servicekraft', 'cameriere', 'cameriera', 'camarero', 'camarera', 'personal de sala', 'sala', 'mesero', 'service repas', 'alcohol compliance', 'gourmandie', 'concessions', 'dining', 'hospitality services', 'hospitality'] },
  { key: 'instructor', id: 'ski-instructor', label: 'Ski Instructor', terms: ['ski instructor', 'ski snowboard instructor', 'ski and snowboard instructor', 'ski teacher', 'instructor', 'instructors', 'monitor esqui', 'monitora', 'moniteur', 'monitrice', 'moniteur de ski', 'skilehrer', 'skilehrerin', 'maestro di sci', 'maestra di sci', 'hiihdonopettaja', 'skischule', 'ecole de ski', 'snow school', 'ski school', 'ski ride school', 'ski and ride school', 'snowsports school', 'snowsports', 'coach', 'race coach', 'ski guide', 'mountain guide', 'heli guide', 'backcountry guide', 'tail guide', 'guide', 'opas', 'trainer evaluator', 'csia', 'casi', 'alpine academy', 'ski pro', 'snowsports pro'] },
  { key: 'snowboard', id: 'snowboard-instructor', label: 'Snowboard Instructor', terms: ['snowboard instructor', 'snowboard teacher', 'snowboard coach', 'snowboardlehrer', 'snowboardlehrerin', 'moniteur de snowboard'] },
  { key: 'lift', id: 'lift-operator', label: 'Lift Operator', terms: ['lift operator', 'lift attendant', 'base area operator', 'lift experience', 'ticket checker', 'liftie', 'lift op', 'lift', 'lifts', 'liftvard', 'liftvarden', 'remontee', 'remontees', 'remontees mecaniques', 'remontes', 'telesilla', 'telesiege', 'perchman', 'tram operator', 'gondola', 'chairlift', 'skilift', 'seilbahn', 'bergbahn', 'impianti', 'tubing', 'snowtubing', 'tube park', 'ride operator', 'hissi', 'heis'] },
  { key: 'patrol', id: 'ski-patrol', label: 'Ski Patrol', terms: ['ski patrol', 'patroller', 'patrol', 'pisteur', 'pisteur secouriste', 'secouriste', 'first aid', 'injury specialist', 'mountain safety', 'avalanche', 'pistenrettung', 'bergwacht'] },
  { key: 'mountain-ops', id: 'mountain-operations', label: 'Mountain Operations', terms: ['snowmaker', 'snowmaking', 'snow maker', 'snow making', 'groomer', 'grooming', 'snowcat', 'snow cat', 'park cat', 'terrain park', 'parks crew', 'park crew', 'parcs a neige', 'snow placement', 'snow removal', 'mountain operations', 'mountain ops', 'lift mechanic', 'lift maintenance', 'lift technician', 'lift tech', 'heisteknikk', 'race crew', 'race department', 'race and competitions', 'competition services', 'equipment operator', 'equipment operations', 'dameur', 'dameuse', 'pistenbully', 'pistenraupe', 'beschneiung', 'trail crew', 'mountain crew', 'snow surfacing'] },
  { key: 'rental', id: 'retail', label: 'Retail', terms: ['rental', 'rentals', 'ski rental', 'ski technician', 'ski tech', 'boot fitter', 'bootfitter', 'skiman', 'ski shop', 'retail', 'store associate', 'sales assistant', 'sales advisor', 'sales associate', 'product sales', 'skiduthyrning', 'ski valet', 'ski butler', 'ski check', 'repair shop', 'tuning', 'vendeur', 'vendeuse', 'conseiller en vente', 'conseillere de vente', 'verkaufer', 'verkauferin', 'verkaufsberater', 'verkaufsberaterin', 'boutique', 'boutiques', 'store', 'general store', 'souvenir', 'cashier', 'caissier', 'caissiere', 'vuokraamo', 'vuokraamotyontekija', 'alquiler', 'noleggio', 'skiverleih', 'verleih', 'uhrmacher', 'seamster', 'demo center', 'shop', 'boot valet', 'gear movement', 'ski storage'] },
  { key: 'guest', id: 'guest-services', label: 'Guest Services', terms: ['receptionist', 'reception', 'receptionniste', 'rezeptionist', 'rezeptionistin', 'rezeption', 'recepcionista', 'receptionist e', 'chef de reception', 'front desk', 'front office', 'night porter', 'porter', 'concierge', 'bell staff', 'bellstaff', 'bell person', 'bellperson', 'bellman', 'bagagiste', 'security', 'securite', 'agent de securite', 'public safety', 'guest services', 'guest service', 'guest relations', 'guest experience', 'skier services', 'night audit', 'night auditor', 'reservations', 'reservation', 'reservations agent', 'central reservations', 'group rooms', 'resort rep', 'ski rep', 'rep', 'reps', 'transfer rep', 'airport representative', 'resort assistant', 'ticket', 'tickets', 'ticketing', 'ticket office', 'sales agent', 'lost and found', 'mountain host', 'nordic host', 'mountain ambassador', 'ambassador', 'hote', 'hotesse', 'accueil', 'owner liaison', 'resepsjonist', 'vastaanotto', 'valet', 'car valet', 'bell hop', 'bellhop', 'doorman', 'doormen', 'customer care', 'customer service officer', 'passenger service officer'] },
  { key: 'housekeeping', id: 'housekeeping', label: 'Housekeeping', terms: ['housekeeper', 'housekeepers', 'housekeeping', 'attendant room', 'housing attendant', 'cleaner', 'cleaning', 'room attendant', 'public area attendant', 'public areas attendant', 'public areas', 'public spaces', 'public attendant', 'lobby attendant', 'femme de chambre', 'valet de chambre', 'siivooja', 'laundry', 'linger', 'lingere', 'service employee', 'houseman', 'houseperson', 'custodian', 'janitor', 'lodge attendant', 'gouvernant', 'gouvernante', 'etages', 'confort', 'entretien nourriture', 'limpieza', 'personal de limpieza', 'hauswirtschaft', 'zimmermadchen', 'reinigung', 'pulizie', 'cameriera ai piani', 'stadare', 'renhold', 'amenities attendant', 'amenities cleaner', 'amenities host', 'amenities', 'resort attendant', 'resort attendants'] },
  { key: 'childcare', id: 'childcare', label: 'Childcare', terms: ['nanny', 'nannies', 'childcare', 'child care', 'childcarer', 'kids club', 'kids centre', 'kids center', 'childrens center', 'children s center', 'daycare', 'creche', 'nursery', 'early years', 'children', 'early childhood', 'infant teacher', 'teacher', 'caregiver', 'guarderia', 'jardin de infancia', 'kinderbetreuung', 'kinderclub', 'garderie', 'animateur enfants', 'babysitter'] },
  { key: 'events', id: 'events---entertainment', label: 'Events & Entertainment', terms: ['events', 'event', 'special events', 'entertainment', 'entertainer', 'animation', 'animateur', 'animatrice', 'dj', 'santa claus', 'joulupukki', 'elf', 'wilderness guide', 'eraopas', 'husky', 'snowmobile', 'safari', 'activities', 'activity', 'stable', 'conference services', 'activities attendant', 'recreation services', 'recreation', 'festival crew', 'event crew', 'events crew', 'beach sports'] },
  { key: 'driver', id: 'transport---driver', label: 'Transport / Driver', terms: ['driver', 'drivers', 'chauffeur', 'shuttle', 'bus driver', 'coach driver', 'bussikuski', 'kuljettaja', 'cdl', 'autista', 'livreur', 'delivery', 'dispatcher', 'dispatch', 'repartiteur', 'parking', 'parking attendant', 'stationnement', 'voiturier', 'valet parking', 'transport', 'transportation', 'fleet', 'airport transfer', 'fahrer', 'conductor'] },
  { key: 'maintenance', id: 'maintenance---facilities', label: 'Maintenance & Facilities', terms: ['maintenance', 'handyman', 'handyperson', 'gardener', 'landscaper', 'engineer', 'hotel engineer', 'electrician', 'electricien', 'mechanic', 'mecanicien', 'mecanique', 'mecatronicien', 'technician', 'technicien', 'techniker', 'repairs', 'facilities', 'plumber', 'plombier', 'carpenter', 'menuisier', 'hvac', 'engineering', 'water plant', 'wastewater', 'water operator', 'warehouse', 'storekeeper', 'storekeeping', 'receiving', 'shipping', 'logistics', 'uniforms', 'uniform', 'materials', 'inventaires', 'constructeur metallique', 'batiment', 'entretien', 'hausmeister', 'haustechnik', 'ecocentre', 'environmental', 'gardien', 'fleet maintenance', 'vehicle maintenance', 'fleet vehicle maintenance', 'groundskeeper', 'grounds', 'vaktmester', 'kiinteisto', 'distribution center', 'distribution centre'] },
  { key: 'spa', id: 'spa-wellness', label: 'Spa & Wellness', terms: ['spa', 'massage', 'masseur', 'masseuse', 'masseurin', 'massor', 'therapist', 'wellness', 'fitness', 'beauty', 'esthetician', 'estheticienne', 'kosmetikerin', 'lifeguard', 'pool attendant', 'hammam', 'coiffeur', 'coiffeuse', 'hairdresser', 'hair stylist'] },
  { key: 'admin', id: 'administration', label: 'Administration', terms: ['admin', 'administrative', 'administrator', 'administrativo', 'administrativa', 'administration', 'office', 'back office', 'backoffice', 'office assistant', 'contabilidad', 'financial', 'finance', 'invoice', 'accounts', 'hr', 'human resources', 'ressources humaines', 'p c administrator', 'people culture', 'talent acquisition', 'acquisition de talents', 'recruiter', 'recruitment', 'housing coordinator', 'employee housing', 'logements saisonniers', 'risk', 'health and safety', 'health safety', 'translator', 'money counter', 'secretary', 'secretaire', 'supply chain', 'registervardsadministrator', 'property admin', 'data entry'] },
  { key: 'it', id: 'it---tech', label: 'IT & Tech', terms: ['it', 'information systems', 'network administrator', 'system administrator', 'systems administrator', 'it support', 'helpdesk', 'it technician'] },
  { key: 'marketing', id: 'marketing', label: 'Marketing', terms: ['marketing', 'content', 'content specialist', 'content creator', 'crm', 'communications', 'social media', 'graphic designer', 'designer', 'design', 'creative', 'signage', 'photographer', 'videographer'] },
  // Worlds beyond snow (00033, 27 Dec 2026)
  { key: 'crew', id: 'deck-crew', label: 'Deck & Crew', terms: ['deckhand', 'deck hand', 'deckhands', 'deck crew', 'bosun', 'mate', 'first mate', 'second mate', 'skipper', 'skippers', 'stewardess', 'steward ess', 'stew', 'stewards', 'yacht crew', 'yacht', 'crew member', 'boat crew', 'boat captain', 'boat driver', 'deck officer', 'officer of the watch', 'engineer officer', 'eto', 'flotilla', 'marina', 'base host', 'boat handler', 'sailor', 'able seaman', 'ordinary seaman', 'shipboard', 'cruise staff', 'coxswain', 'general purpose hand', 'general purpose hands', 'gp hand', 'cruise attendant', 'integrated rating', 'boat host', 'vessel master'] },
  { key: 'watersports', id: 'watersports', label: 'Watersports & Diving', terms: ['watersports', 'water sports', 'waterfront', 'dinghy', 'windsurf', 'windsurfing', 'wingfoil', 'wing foil', 'wingsurf', 'kitesurf', 'kitesurfing', 'surf instructor', 'surf coach', 'paddleboard', 'waterski', 'wakeboard', 'sailing instructor', 'yacht instructor', 'dive instructor', 'diving instructor', 'divemaster', 'dive master', 'dive guide', 'dive centre', 'dive center', 'scuba', 'tauchlehrer', 'snorkel', 'beach instructor', 'kayak', 'rafting', 'raft guide', 'canyoning'] },
  { key: 'farm', id: 'farm-harvest', label: 'Farm & Harvest', terms: ['picker', 'pickers', 'picking', 'crop work', 'fruit picker', 'harvest', 'harvester', 'packhouse', 'pack house', 'packer', 'packers', 'farm hand', 'farmhand', 'farm worker', 'station hand', 'station hands', 'jackaroo', 'jillaroo', 'stockman', 'stock person', 'vineyard', 'vintage', 'cellar hand', 'cellarhand', 'winery', 'grader', 'pruner', 'pruning', 'thinning', 'orchard', 'glasshouse', 'nursery hand', 'tractor driver', 'tractor operator', 'irrigation', 'irrigator', 'line worker', 'line workers', 'machine operator', 'forklift', 'cattle', 'mustering', 'shearer', 'shed hand', 'tree planter', 'tree planters', 'tree planting', 'reforestation'] },
  { key: 'tours', id: 'tours-guiding', label: 'Tours & Guiding', terms: ['tour leader', 'tour director', 'tour guide', 'tour manager', 'trip leader', 'expedition leader', 'expedition guide', 'naturalist', 'park ranger', 'hiking guide', 'trek leader', 'walking guide', 'cycling guide', 'bike guide', 'adventure guide', 'outdoor instructor', 'activity instructor', 'activity leader', 'camp counselor', 'camp counsellor', 'holiday rep', 'holiday representative', 'overseas rep', 'campsite rep', 'campsite courier', 'resort representative', 'host guide', 'interpretive guide'] },
  // Seasonal wildland firefighting (30 Dec 2026): provincial and state fire services
  // (Alberta Wildfire, SOPFEU, Manitoba Wildfire Service) and fire crews. Land world.
  { key: 'wildfire', id: 'wildland-firefighting', label: 'Wildland Firefighting', terms: ['wildland firefighter', 'wildland firefighters', 'wildland fire fighter', 'wildland fire', 'wildfire', 'wildfire crew', 'firefighter', 'firefighters', 'fire fighter', 'fire fighters', 'fire ranger', 'fire rangers', 'fireranger', 'firerangers', 'fire crew', 'fire crews', 'fire crew member', 'helitack', 'helitac', 'rapattack', 'parattack', 'initial attack', 'hotshot', 'hotshots', 'smokejumper', 'smokejumpers', 'hand crew', 'engine crew', 'fire lookout', 'lookout observer', 'detection aide', 'airtanker', 'air tanker', 'airtanker base', 'pompier forestier', 'pompiere forestiere', 'pompiers forestiers', 'aeropointeur', 'combattant feux de foret'] },
  { key: 'management', id: 'management', label: 'Management', terms: ['manager', 'managers', 'supervisor', 'team leader', 'head of', 'director', 'lead', 'responsable', 'chef d equipe', 'chef dequipe', 'gerant', 'gerante', 'leiter', 'leiterin', 'leitung', 'arbeidsleder', 'superviseur', 'superviseure', 'mgr', 'direttore', 'jefe', 'esimies'] },
] as const

export type CategoryKey = (typeof CATEGORIES)[number]['key'] | 'other'

const CAT_MATCHERS = CATEGORIES.flatMap(c =>
  c.terms.map(t => ({ key: c.key as CategoryKey, re: new RegExp(`(?:^| )${fold(t)}(?: |$)`), len: fold(t).length })),
)

/**
 * Phrases that decide the category whatever else the title says (checked on
 * the whole folded title, first match wins): "Children's Ski Instructor" is an
 * instructor, not childcare; "Snowmaking Supervisor" is mountain ops.
 */
const STRONG_RULES: Array<[RegExp, CategoryKey]> = [
  // Software / QA / data roles are IT, not Maintenance: "engineer" alone is a
  // maintenance term (1 Jan 2027: HTM Niseko "HTM - QA Engineer" was filed
  // under Maintenance & Facilities). Hotel, lift and marine engineers unchanged.
  [/\b(qa|quality assurance|software|dev ?ops|data|cloud|network|web|front ?end|back ?end|full ?stack|test automation|site reliability|machine learning|platform|it) (engineer|developer|tester|architect)s?\b|\b(software|web|app|ios|android) (developer|programmer)s?\b|\bdevops\b|\bqa (tester|analyst|lead|specialist)s?\b/, 'it'],
  // Not ski teaching (28 Dec 2026: Holland America's "Instructor, Driver
  // Safety and Training", TUI/Neilson tennis and swim coaches were Ski Instructor).
  [/\binstructor driver\b|\bdriv(er|ing) (safety|training|trainer|instructor)s?\b|\bcdl (trainer|instructor|training)\b/, 'driver'],
  [/\b(kids |children s |childrens |junior |baby )?swim(ming)? (instructor|coach|teacher|host|tutor)s?\b|\bschwimmlehrer\w*|\bswim school\b/, 'watersports'],
  // Sport coaches at beach clubs and holiday resorts (29 Dec 2026: TUI/Robinson
  // "Tennishost", "Sport & Game Entertainer", football and riding coaches).
  // SZN has no sport category: Events & Entertainment holds resort activities.
  [/\b(tennis|padel|squash|badminton|table tennis|racket sports?|golf|archery|climbing|mountain bike|mtb|cycling|multi ?sports?|multi ?activit\w*|sports? and games?|sport game|football|soccer|basketball|volleyball|beach volleyball|netball|cricket|rugby|hockey|horse ?riding|riding|equestrian|dance|zumba|aerobics|aqua ?aerobics|aqua ?fit\w*|gymnastics|trampolin\w*|martial arts|karate|judo|boxing|kids sports?|junior sports?)\b.*\b(instructor|coach|teacher|host|trainer|pro|entertainer)s?\b|\btennis ?t?host\b|\btennis\w*\b|(?<!action )\bsports? (coach|instructor|teacher|trainer|host|entertainer)s?\b|\bsportlehrer\w*|\btennislehrer\w*/, 'events'],
  [/\b(fitness|yoga|pilates|gym) (instructor|coach|teacher|host|trainer)s?\b/, 'spa'],
  // German club titles (TUI ROBINSON): Tauchbasisleiter, Tauchhost, Wassersporthost.
  [/\btauch\w*|\bwassersport\w*/, 'watersports'],
  // Worlds beyond snow: these instructors and guides are not ski staff.
  [/\b(watersports?|water sports|dinghy|windsurf\w*|wing ?foil|wing ?surf|kite ?surf\w*|surf|sup|paddle ?board\w*|water ?ski|wakeboard\w*|sailing|yacht|cruising|dive|diving|scuba|kayak\w*|raft\w*|beach) (instructor|coach|teacher|guide|host|assistant|manager|supervisor)s?\b|\bdive ?masters?\b|\btauchlehrer|\bwaterfront\b/, 'watersports'],
  [/\b(deck ?hands?|bosun|stew(ardess)?s?|deck crew|yacht crew|boat crew|skippers?|first mate|deck officer|able seaman|ordinary seaman|coxswains?|general purpose hands?|gp hands?|cruise attendants?|boat hosts?|vessel masters?|integrated ratings?)\b/, 'crew'],
  [/\b(tour|trip|expedition|trek|hiking|walking|cycling|adventure|interpretive) (leader|director|guide|manager)s?\b|\b(holiday|overseas|campsite|resort|hotel) rep(resentative)?s?\b|\bcampsite courier\b|\bnaturalist\b/, 'tours'],
  // Wildland fire crews: "Fire Ranger 2 - Initial Attack Crew Member", "Helitac Officer",
  // "Airtanker Base Loader", "Pompier forestier" (not a ski resort's fire safety officer).
  [/\b(wildland|wildfire|wild fire|forest fire|fire ?rangers?|fire ?fighters?|fire crews?|helitac?k|rapattack|parattack|initial attack|hotshots?|smoke ?jumpers?|fire lookout|lookout observer|detection aide|patrol ?person|air ?tanker|pompiers? forestiers?|pompieres? forestieres?|aeropointeur)\b/, 'wildfire'],
  [/\b(fruit |berry |apple |kiwifruit |cherry |blueberry )?pickers?\b|\bpack ?house\b|\bstation hands?\b|\bfarm ?hands?\b|\bcellar ?hands?\b|\bvineyard (operator|hand|worker)s?\b|\bharvest (worker|hand|crew)s?\b|\bvintage (cellar|lab|winery|casual|crew|worker)/, 'farm'],
  [/\bski (and )?snowboard (team |race |freestyle |park |club )?(instructor|teacher|coach)/, 'instructor'],
  [/\bsnowboard (team |race |freestyle |park |club )?(instructor|teacher|coach)|\bsnowboardlehrer|\bmoniteur de snowboard/, 'snowboard'],
  // "Moniteurs/trices de ski", "Moniteur(trice)", "Monitrices" (plural and
  // inclusive French forms fold to "moniteurs trices"; 27 Dec 2026, CDA).
  [/\b(ski|snowsports?|alpine|kids ski|childrens? ski|children s ski|telemark|adaptive) (instructor|teacher|coach|pro)s?\b|\bmoniteurs?\b|\bmonitrices?\b|\bskilehrer|\bmaestr[oa] di sci\b|\bhiihdonopettaja/, 'instructor'],
  [/\binformation systems\b|\b(network|systems?) administrator\b|\bit (support|technician|manager)\b|\bhelpdesk\b/, 'it'],
  [/\bsnow ?mak|\bgroom(er|ers|ing)\b|\bsnow ?cat\b|\bpark cat\b|\bterrain park\b|\bsnow placement\b|\bdameu(r|se)\b|\blift (maintenance|mechanics?|electrical|electrician|technician|tech)\b/, 'mountain-ops'],
  [/\bski patrol|\bpatroller|\bpisteur/, 'patrol'],
  // French ski-area titles: a pistes sector head is ski patrol, "engin de damage" is a groomer (not a chef)
  [/\b(adjoint )?chef de secteur pistes?\b|\bchef des pistes\b/, 'patrol'],
  [/\bengins? de damage\b/, 'mountain-ops'],
  [/\bsnow (clearing|clearance|shovel(l)?ing|shovel(l)?er|removal)\b|\bmountain features\b/, 'mountain-ops'],
  // French: "location" is rental ("Chargé(e) de location", "Agent de location skis").
  [/\b(charge e?|chargee|agent|conseiller e?|conseillere|responsable) (de |d )?location\b|\blocation (de )?skis?\b|\bloueur\b/, 'rental'],
  [/\b(zone|espace|parc) ludique\b/, 'events'],
  [/\beconome\b/, 'chef'],
  [/\b(sous chef|chef de cuisine|chef de partie|executive chef|head chef|pastry chef|line cook|prep cook)\b/, 'chef'],
]

/**
 * Map a job title (and optionally department) to a category, title first.
 * Phrase rules (STRONG_RULES) decide outright. Otherwise the role part of the
 * title (before " - Venue") is tried, then the whole title, then the
 * department; within each the keyword that appears earliest wins (longer
 * keyword on a tie), so "Chalet Manager" is chalet, "Restaurant Manager" is
 * F&B and "Housekeeping Runner" is housekeeping. Seniority words (manager,
 * lead, supervisor) only count when no role keyword matches anywhere.
 */
/**
 * Japanese titles fold to nothing (fold keeps a-z0-9 only), so they are
 * matched on the raw title (27 Dec 2026: Ski Japan / HTM Niseko titles such
 * as ハウスキーピング, 経理・総務スタッフ were uncategorised).
 */
const JA_RULES: Array<[RegExp, CategoryKey]> = [
  [/スキー.?(インストラクター|講師)|スノーボード.?(インストラクター|講師)|インストラクター/, 'instructor'],
  [/パトロール/, 'patrol'],
  [/リフト/, 'lift'],
  [/除雪|圧雪|造雪/, 'mountain-ops'],
  [/ハウスキーピング|ハウスキーパー|客室清掃|清掃|ベッドメイク/, 'housekeeping'],
  [/調理|キッチン|シェフ|料理人|コック|洗い場/, 'chef'],
  [/バーテンダー|バリスタ/, 'bar'],
  [/ホール|配膳|レストラン|飲食|カフェ/, 'fnb'],
  [/フロント|受付|コンシェルジュ|ゲストサービス/, 'guest'],
  [/レンタル|販売|ショップ/, 'rental'],
  [/ドライバー|運転手|送迎/, 'driver'],
  [/経理|総務|人事|事務|宅地建物|会計|予約/, 'admin'],
  [/保育|託児|ベビーシッター/, 'childcare'],
  [/マーケティング|広報/, 'marketing'],
  [/メンテナンス|設備|営繕/, 'maintenance'],
  [/マネージャー|支配人|店長/, 'management'],
]

/**
 * Rules that only hold in one world: on a yacht or ship, a captain, an
 * officer or an engineer is crew (at a ski hotel a "Chief Engineer" is
 * maintenance, a "Bell Captain" guest services).
 */
const WORLD_RULES: Partial<Record<World, Array<[RegExp, CategoryKey]>>> = {
  sea: [
    [/(?<!bell )\bcaptains?\b|\b(chief|first|second|third|2nd|3rd|1st|junior|relief) (officer|engineer|mate)s?\b|\bsole engineers?\b|\b(marine|yacht|catamaran|deck|engine room) (engineer|officer|technician|captain|crew)s?\b|\bcatamaran\b|\bcrewing\b|\boiler\b|\bmotorman\b|(?<!\b(bar|quiz|dungeon|wine|head|post|station) )\b(vessel |ship s |ships )?masters?\b(?! (of|chef|class|degree))/, 'crew'],
  ],
}

/** Greek titles (Neilson beach clubs) fold to nothing: matched on the raw title. */
const EL_RULES: Array<[RegExp, CategoryKey]> = [
  [/Συντηρ/i, 'maintenance'],
  [/Λάντζα|Λαντζ|Μάγειρ|Κουζίν|Ζαχαροπλάστ/i, 'chef'],
  [/Σερβιτ|Εστιατ/i, 'fnb'],
  [/Μπάρ|Barman/i, 'bar'],
  [/Καμαριέρ|Καθαρ|Οροφοκόμ/i, 'housekeeping'],
  [/Υποδοχ|Ρεσεψιόν/i, 'guest'],
  [/Ναυαγοσώστ/i, 'spa'],
]

/**
 * When nothing in the title places it, the world can: every unplaced role at
 * a farm, orchard or packhouse source is harvest work (Mr Apple "Quality Team
 * Member - Season 2027", Costa "Tomato Picking, Packing and Crop Work").
 */
const WORLD_FALLBACK: Partial<Record<World, CategoryKey>> = { land: 'farm' }

/** Words that make a coach or instructor a snow-sports one. */
const SNOW_WORDS = /\b(ski|skis|skiing|skier|snow\w*|freeski\w*|freeride|freestyle|piste\w*|telemark|alpine|nordic|biathlon|moniteur\w*|monitrice\w*|skilehrer\w*|maestr[oa] di sci|hiihdon\w*|race (team|coach|department)|csia|casi|psia|aasi|basi|isia)\b/
const WATER_WORDS = /\b(swim\w*|pool|aqua\w*|water\w*|beach|sea|sail\w*|surf\w*|dive|diving|kayak\w*|paddle\w*|boat\w*|yacht\w*|rya|cruising)\b/

/**
 * The ski-instructor category ("instructor", "coach", "guide" are its terms)
 * only holds for snow sports. Outside the snow world a coach or instructor
 * with no snow word in the title teaches something else: water work is
 * Watersports, anything else a resort activity (Events & Entertainment).
 */
function notSnowSport(key: CategoryKey, whole: string, world?: World | null): CategoryKey {
  if ((key !== 'instructor' && key !== 'snowboard') || !world || world === 'snow' || SNOW_WORDS.test(whole)) return key
  if (/\bguides?\b/.test(whole) && !/\b(instructor|coach|teacher|trainer)s?\b/.test(whole)) return 'tours'
  return WATER_WORDS.test(whole) ? 'watersports' : 'events'
}

export function categorise(title: string, department?: string | null, world?: World | null): CategoryKey {
  return notSnowSport(categoriseTitle(title, department, world), ` ${fold(title)} `, world)
}

function categoriseTitle(title: string, department?: string | null, world?: World | null): CategoryKey {
  const whole = ` ${fold(title)} `
  for (const [re, key] of (world && WORLD_RULES[world]) || []) if (re.test(whole)) return key
  for (const [re, key] of STRONG_RULES) if (re.test(whole)) return key
  const role = title.split(/\s[-–|@:]\s|\s\(|,\s|:\s/)[0] ?? title
  let isManager = false
  for (const src of [role, title, department ?? '']) {
    const f = ` ${fold(src)} `
    let best: { key: CategoryKey; pos: number; len: number } | null = null
    for (const m of CAT_MATCHERS) {
      const hit = m.re.exec(f)
      if (!hit) continue
      // "Lead Bartender" is a bartender job: seniority words only decide
      // the category when nothing else matches.
      if (m.key === 'management') { isManager = true; continue }
      const pos = hit.index
      if (!best || pos < best.pos || (pos === best.pos && m.len > best.len)) best = { key: m.key, pos, len: m.len }
    }
    if (best) return best.key
  }
  if (isManager) return 'management'
  for (const src of [title, department ?? '']) {
    for (const [re, key] of JA_RULES) if (re.test(src)) return key
    for (const [re, key] of EL_RULES) if (re.test(src)) return key
  }
  return (world && WORLD_FALLBACK[world]) || 'other'
}

export function categoryLabel(key: CategoryKey): string {
  return CATEGORIES.find(c => c.key === key)?.label ?? 'Other'
}

/** job_category.id for a key (null for 'other'). */
export function categoryDbId(key: CategoryKey): string | null {
  return CATEGORIES.find(c => c.key === key)?.id ?? null
}

/** Candidate job_category.name values for a key (matched folded). */
export function categoryDbNames(key: CategoryKey): readonly string[] {
  const c = CATEGORIES.find(x => x.key === key)
  return c ? [c.label] : []
}

/**
 * The job_category id the classifier wrote for each key before 27 Dec 2026
 * (keys were matched to rows by name). A scraped job whose category is still
 * this value was set by the scraper, not by an admin, so it may be replaced.
 */
export const LEGACY_AUTO_CATEGORY: Record<string, string> = {
  'mountain-ops': 'ski-patrol',
  'front-of-house': 'bar-staff',
  chef: 'chef---kitchen',
  rental: 'retail',
  management: 'management',
  instructor: 'ski-instructor',
  housekeeping: 'housekeeping',
  lift: 'lift-operator',
  childcare: 'childcare',
}

/**
 * Whether a scraped job's current category was set automatically (so a
 * better classification may replace it): none yet, the id the scraper last
 * wrote (meta.scraper.categoryId), or the id the old name-matching wrote.
 */
export function categoryIsAuto(currentId: string | null | undefined, scraperMeta: { category?: unknown; categoryId?: unknown } | null | undefined): boolean {
  if (!currentId) return true
  if (!scraperMeta) return false
  if (typeof scraperMeta.categoryId === 'string') return scraperMeta.categoryId === currentId
  return typeof scraperMeta.category === 'string' && LEGACY_AUTO_CATEGORY[scraperMeta.category] === currentId
}

// ── Season ───────────────────────────────────────────────────────────────

const WINTER_RE = /\b(winter|ski|snow|saison d hiver|hiver|hivern|invierno|vinter|vintersasong|vintersesong|talvi|wintersaison|skisaison|seasonal|season|saisonnier|saisonnier e|saisonniere|temporada|sesong|sasong|cdd saisonnier|26 27|2026 27|2026 2027|26 2027|w2627|winter 26)\b/
const STRICT_WINTER_RE = /\b(winter|hiver|hivern|invierno|vinter|vintersasong|vintersesong|talvi|talvikausi|wintersaison|skisaison|ski season|saison d hiver|w2627|26 27|2026 27|2026 2027)\b/
const SUMMER_ONLY_RE = /\b(summer|ete|sommar|sommer|kesa|golf|bike park|beach|sailing|watersports|waterfront|yacht|lifeguard|camp counselor|mtb|mountain bike|mountain biking|bike shop|bike (instructor|patrol|patroller|coach|guide|technician|mechanic)s?|zipline|summer 2027|summer 27)\b/
const CORPORATE_RE = /\b(remote|hybrid|headquarters|hq|corporate|fp a|analyst|software|developer|data engineer|engineering manager|accountant|accounting|payroll|controller|treasury|legal|counsel|paralegal|recruiter|talent acquisition|marketing manager|brand manager|product manager|it support|sap|cyber|devops|investor|procurement|actuarial)\b/

export interface SeasonInfo {
  season?: 'winter' | 'summer' | 'year-round'
  label?: string
  startDate?: Date
  endDate?: Date
}

const MONTHS: Record<string, number> = {
  jan: 0, january: 0, janvier: 0, feb: 1, february: 1, fevrier: 1, mar: 2, march: 2, mars: 2,
  apr: 3, april: 3, avril: 3, may: 4, mai: 4, jun: 5, june: 5, juin: 5, jul: 6, july: 6, juillet: 6,
  aug: 7, august: 7, aout: 7, sep: 8, sept: 8, september: 8, septembre: 8, oct: 9, october: 9, octobre: 9,
  nov: 10, november: 10, novembre: 10, dec: 11, december: 11, decembre: 11,
}

/** Detect "Winter 26/27"-style season labels and rough start/end dates. */
export function detectSeason(text: string, now = new Date()): SeasonInfo {
  const f = fold(text)
  const out: SeasonInfo = {}
  const m = f.match(/\b(?:winter|season|saison|hiver|ski season|vintersasong|vintersesong)?\s*(20)?(\d{2})\s(?:20)?(\d{2})\b/)
  if (m) {
    const a = Number(m[2]); const b = Number(m[3])
    if (b === (a + 1) % 100 && a >= 20 && a <= 40) {
      out.season = 'winter'
      out.label = `Winter ${a}/${b}`
    }
  }
  if (!out.season) {
    if (/\b(winter|hiver|vinter|talvi|ski season)\b/.test(f)) out.season = 'winter'
    else if (/\b(year round|permanent|full year)\b/.test(f)) out.season = 'year-round'
    else if (/\bsummer\b/.test(f) && !/\bwinter\b/.test(f)) out.season = 'summer'
  }
  // Numeric date range: 11/23/2026 - 4/18/2027 or 23/11/2026 - 18/04/2027
  const dr = text.match(/(\d{1,2})[/.](\d{1,2})[/.](20\d{2})\s*(?:-|–|to|au|until)\s*(\d{1,2})[/.](\d{1,2})[/.](20\d{2})/)
  if (dr) {
    const d1 = toDate(dr[1], dr[2], dr[3])
    const d2 = toDate(dr[4], dr[5], dr[6])
    if (d1 && d2 && d2 > d1) { out.startDate = d1; out.endDate = d2 }
  }
  // "December 2026 to April 2027" / "from mid-November until end of April"
  if (!out.startDate) {
    const mr = f.match(/\b(?:(\d{1,2})(?:st|nd|rd|th)? |early |mid |end of |late |beginning of )?(jan|january|feb|february|mar|march|apr|april|may|jun|june|jul|july|aug|august|sep|sept|september|oct|october|nov|november|dec|december|janvier|fevrier|avril|juin|juillet|aout|septembre|octobre|novembre|decembre)\s?(20\d{2})?(?:\s(?:to|until|till|through|au|a))?\s(?:(\d{1,2})(?:st|nd|rd|th)? |early |mid |end of |late |the end of )?(jan|january|feb|february|mar|march|apr|april|may|jun|june|jul|july|aug|august|sep|sept|september|oct|october|nov|november|dec|december|janvier|fevrier|avril|juin|juillet|aout|septembre|octobre|novembre|decembre)\s?(20\d{2})?\b/)
    if (mr) {
      const d1 = mr[1] ? Number(mr[1]) : undefined
      const m1 = MONTHS[mr[2]]; const m2 = MONTHS[mr[5]]
      const d2 = mr[4] ? Number(mr[4]) : undefined
      let y1 = mr[3] ? Number(mr[3]) : undefined
      let y2 = mr[6] ? Number(mr[6]) : undefined
      if (y1 === undefined && y2 !== undefined) y1 = m1 > m2 ? y2 - 1 : y2
      if (y2 === undefined && y1 !== undefined) y2 = m2 < m1 ? y1 + 1 : y1
      if (y1 === undefined || y2 === undefined) {
        // No years: assume the next occurrence of the start month
        const base = now.getUTCMonth() > m1 + 2 ? now.getUTCFullYear() + 1 : now.getUTCFullYear()
        y1 = base; y2 = m2 < m1 ? base + 1 : base
      }
      if (m1 !== undefined && m2 !== undefined) {
        out.startDate = new Date(Date.UTC(y1, m1, d1 && d1 <= 31 ? d1 : 1))
        out.endDate = d2 && d2 <= 31 ? new Date(Date.UTC(y2, m2, d2)) : new Date(Date.UTC(y2, m2 + 1, 0))
      }
    }
  }
  if (!out.season && out.startDate && out.endDate) {
    const sm = out.startDate.getUTCMonth()
    if (sm >= 9 || sm <= 1) out.season = 'winter'
  }
  return out
}

function toDate(a: string, b: string, y: string): Date | undefined {
  let mo = Number(a) - 1; let d = Number(b)
  if (mo > 11) { mo = Number(b) - 1; d = Number(a) } // dd/mm
  if (mo < 0 || mo > 11 || d < 1 || d > 31) return undefined
  return new Date(Date.UTC(Number(y), mo, d))
}

// ── Relevance gate ───────────────────────────────────────────────────────

export type SourceScope =
  /** Every posting is at a ski operation (resort, chalet operator, ski school) */
  | 'ski-employer'
  /** Hospitality/retail group with both ski and non-ski sites */
  | 'mixed'
  /**
   * Beyond snow: every posting is season work open to travellers (a beach
   * club, a flotilla operator, Alaska lodges). Only office, local-only and
   * permanent roles are dropped.
   */
  | 'seasonal-employer'
  /**
   * Beyond snow: a group with season AND year-round roles (a hostel chain, a
   * farm company, a tour operator): a posting needs a season signal (seasonal,
   * temporary, summer 2027, harvest, vintage...) in its title or contract.
   */
  | 'seasonal-mixed'

export interface RelevanceInput {
  title: string
  locationText?: string
  department?: string
  description?: string
  scope: SourceScope
}

export interface RelevanceResult {
  relevant: boolean
  reason: string
}

/**
 * Keyword + location quality gate. Keeps ski/snow-season roles, drops
 * corporate/remote and summer-only roles.
 */
export function isSkiSeasonJob(input: RelevanceInput): RelevanceResult {
  const title = ` ${fold(input.title)} `
  const loc = input.locationText ?? ''
  const head = ` ${fold(`${input.title} ${input.department ?? ''}`)} `
  const winterInTitle = WINTER_RE.test(head)

  if (SUMMER_ONLY_RE.test(title) && !/\b(winter|ski|snow|hiver|vinter)\b/.test(title)) {
    return { relevant: false, reason: 'summer-only role' }
  }
  if (CORPORATE_RE.test(` ${fold(`${input.title} ${loc}`)} `) && !winterInTitle) {
    return { relevant: false, reason: 'corporate/remote role' }
  }
  const resort = findResort(loc) ?? findResort(input.title)
  if (input.scope === 'ski-employer') {
    return { relevant: true, reason: resort ? `ski employer @ ${resort.name}` : 'ski employer' }
  }
  if (resort) return { relevant: true, reason: `resort ${resort.name}` }
  // Mixed employers (hotel groups, retailers): a resort location or an
  // explicit winter-season title. Company boilerplate in descriptions often
  // mentions ski chalets, so descriptions alone don't qualify.
  if (STRICT_WINTER_RE.test(head)) return { relevant: true, reason: 'winter season in title' }
  return { relevant: false, reason: 'no ski resort or winter-season signal' }
}


// ── Worlds beyond snow (27 Dec 2026) ─────────────────────────────────────

/** A posting only open to people already living there. */
const LOCAL_ONLY_RE = /\b(local residents?( only)?|only (open to )?local (residents?|applicants|candidates)|locals only|for locals|must (already )?(live|reside|be (based|resident)) (locally|in the (local )?area|nearby|on the island)|residents? of [a-z ]{2,30} only|local applicants only|(right to (live|work) in|resident in) (the country|cyprus|greece|spain|turkey|portugal|italy|egypt|tunisia|morocco|bulgaria|croatia) (is )?(required|essential|only)|residente en la zona|ortsansassig\w*|nur fur einheimische)\b/
/** The same in a description: only phrases that restrict who may apply. */
const LOCAL_ONLY_DESC_RE = /\b(local residents only|(only )?open to (local|locally based) (residents|applicants|candidates)|(role|position|job|vacancy) is (only )?(for|open to) (local|locally based) (residents|applicants|candidates|people)|(applicants|candidates) must (already )?(live|reside|be resident) (locally|in the area|on the island|in [a-z]+)|local (applicants|candidates) only|we (can )?only (consider|accept) (local|locally based) (applicants|candidates))\b/
/** A contract that says it is not season work. */
const PERMANENT_RE = /\b(permanent|unbefristet\w*|cdi|indefinido|vast contract|year round|full year|all year)\b/
/** A season signal in a title or contract (seasonal-mixed sources need one). */
const SEASON_SIGNAL_RE = /\b(seasonal|seasonals|season|saison\w*|saisonnier\w*|temporada|temporary|temp|fixed term|befristet\w*|aushilfe\w*|casual|summer|sommer|ete|winter|vintage|harvest|picking|pickers?|packhouse|working holiday|whv|20(2[6-9]|3[0-9])( season)?|s2[6-9]|w2[6-9]|\d+ months?( contract)?|contract role|short term)\b/
/** Season phrases a description may carry (title says nothing). */
const SEASON_DESC_RE = /\b(seasonal (position|role|contract|job|staff|team)|(for|during) the (20\d\d )?(summer|winter|harvest|vintage|ski) season|summer season 20\d\d|season 20\d\d|fixed term contract|temporary (position|contract|role)|(\d|three|four|five|six) ?months? (contract|season|position)|working holiday visa)\b/
/** Water-world roles in an otherwise land or mountain source. */
const SEA_TITLE_RE = /\b(beach|sailing|yacht|flotilla|watersports?|water sports|waterfront|dinghy|windsurf\w*|kite ?surf\w*|wing ?foil|surf|dive|diving|scuba|marina|catamaran|skipper|deck ?hand|boat|cruise|ship)\b/
const WORLD_ROLE_RE: Partial<Record<World, RegExp>> = {
  sea: /\b(dive|diving|dive ?master|scuba|snorkel\w*|watersports?|water sports|surf\w*|sailing|kite\w*|wind ?surf\w*|deck ?hands?|boat (crew|captain|driver)|marine biologist|kids? club|lifeguard|beach)\b/,
  land: /\b(pickers?|picking|pack ?house|packers?|station hands?|farm ?hands?|harvest|vintage|cellar ?hands?|vineyard|line workers?|graders?|orchard|glasshouse|irrigation|tree planters?|wildland|wildfire|fire ?rangers?|fire ?fighters?|fire crews?|helitac?k|initial attack|lookout observer|detection aide|air ?tanker|pompiers? forestiers?)\b/,
  on_the_road: /\b(rep|reps|representative|kids? club|entertainment|entertainer|animat\w*|tour (leader|guide|director)|campsite|courier)\b/,
}
/** Office and head-office work at a season employer (not the season job itself). */
const OFFICE_TITLE_RE = /\b(office|head office|hq|support centre|support center|area manager|regional manager|general manager|district manager|operations director|country manager|marketing|salesforce|web|digital|e ?commerce|seo|crm|finance|financial|accountant|accounts|payroll|legal|counsel|hr|human resources|people partner|people (and|&) culture|people coordinator|people advisor|business partner|workplace trainer|recruit\w*|talent|software|developer|analyst|sales (team )?manager|sales advisor|sales executive|travel sales|customer service executive|call cent(re|er)|contact cent(re|er)|head of|vice president|vp|director)\b/
/** Season roles whose titles can look like office ones ("Tour Director", "Sales and Excursion Rep"). */
const KEEP_ROLE_RE = /\b(tour (leader|guide|director)|driver guide|guide|host|rep|reps|representative|skipper|instructor|crew)\b/
const SNOW_TITLE_RE = /\b(ski|skiing|snow|snowboard|winter|hiver|vinter|lift operator|ski patrol)\b/

export interface GateInput extends RelevanceInput {
  /** The source's world (snow for the original ski sources). */
  world?: World
  employmentType?: string
}

/**
 * The quality gate for every world. Snow sources keep the ski gate, but a
 * summer role at a ski employer (Grand Teton Lodge Co., bike parks, Zion
 * lodges at a resort-matched POWDR site) is now kept as mountain summer
 * instead of dropped. Sources beyond snow drop office/remote, local-only and
 * permanent roles; 'seasonal-mixed' sources also need a season signal.
 */
export function isSeasonJob(input: GateInput): RelevanceResult {
  const world = input.world ?? 'snow'
  const title = ` ${fold(input.title)} `
  const contract = ` ${fold(`${input.employmentType ?? ''} ${input.department ?? ''}`)} `
  const desc = ` ${fold((input.description ?? '').slice(0, 4000))} `
  if (world === 'snow' && (input.scope === 'ski-employer' || input.scope === 'mixed')) {
    const ski = isSkiSeasonJob(input)
    if (ski.relevant || ski.reason !== 'summer-only role') return ski
    // Summer roles: kept at ski employers, and at mixed groups' resort sites.
    if (CORPORATE_RE.test(` ${fold(`${input.title} ${input.locationText ?? ''}`)} `)) return { relevant: false, reason: 'corporate/remote role' }
    const resort = findResort(input.locationText) ?? findResort(input.title)
    if (input.scope === 'ski-employer') return { relevant: true, reason: 'summer role at ski employer' }
    if (resort) return { relevant: true, reason: `summer role @ ${resort.name}` }
    return { relevant: false, reason: 'summer role away from a resort' }
  }
  // Snow sources never had this rule (Vail's "discounts for local residents").
  if (LOCAL_ONLY_RE.test(title) || LOCAL_ONLY_DESC_RE.test(desc)) return { relevant: false, reason: 'local residents only' }
  // At a mixed source the world's own roles count as the season signal: a
  // dive instructor at a Maldives resort group, a picker at a farm company.
  const signal = SEASON_SIGNAL_RE.test(title) || SEASON_SIGNAL_RE.test(contract) || (WORLD_ROLE_RE[world]?.test(title) ?? false)
  if (CORPORATE_RE.test(` ${fold(`${input.title} ${input.locationText ?? ''}`)} `) && !signal) return { relevant: false, reason: 'corporate/remote role' }
  if (OFFICE_TITLE_RE.test(title) && !signal && !KEEP_ROLE_RE.test(title)) {
    return { relevant: false, reason: 'office role' }
  }
  // Permanent contracts: crew on yachts and ships is rotational work, not an
  // office job, so the sea keeps them; elsewhere a permanent role is not a season.
  if (world !== 'sea' && (PERMANENT_RE.test(title) || PERMANENT_RE.test(contract)) && !SEASON_SIGNAL_RE.test(title)) {
    return { relevant: false, reason: 'permanent role' }
  }
  if (input.scope === 'seasonal-mixed' && !signal && !SEASON_DESC_RE.test(desc)) return { relevant: false, reason: 'no season signal' }
  return { relevant: true, reason: `${world} season role` }
}

export interface WorldSeason {
  world: World
  season: SeasonKindDb
  /** Months the role runs (1-12), null for year-round or unknown. */
  start: number | null
  end: number | null
}

type SeasonKindDb = 'winter_north' | 'summer_north' | 'winter_south' | 'summer_south' | 'year_round'

const SOUTH = new Set(['australia', 'new zealand', 'chile', 'argentina', 'south africa', 'lesotho'])
const DEFAULT_MONTHS: Record<SeasonKindDb, [number, number] | null> = {
  winter_north: [12, 4], summer_north: [5, 9], winter_south: [6, 10], summer_south: [10, 4], year_round: null,
}

export interface WorldSeasonInput {
  title: string
  description?: string
  employmentType?: string
  country?: string
  startDate?: Date
  endDate?: Date
  /** Source defaults (sources.ts). */
  world?: World
  season?: SeasonKindDb
  months?: [number, number]
  now?: Date
}

/**
 * Which world and season a posting belongs to. The source decides the world
 * (snow for the ski sources), the title can move it (a summer role at a ski
 * resort is mountain summer; a sailing role at a tour operator is sea; a ski
 * rep at a tour operator is snow). The season follows the hemisphere, the
 * title's winter/summer words and the role's own dates.
 */
export function classifyWorldSeason(i: WorldSeasonInput): WorldSeason {
  const t = ` ${fold(i.title)} `
  const text = `${i.title}\n${i.employmentType ?? ''}\n${(i.description ?? '').slice(0, 4000)}`
  const south = !!i.country && SOUTH.has(i.country.trim().toLowerCase())
  const summerTitle = SUMMER_ONLY_RE.test(t) || /\b(summer|ete|sommer|summer 20\d\d)\b/.test(t)
  const winterTitle = SNOW_TITLE_RE.test(t)
  let world: World = i.world ?? 'snow'
  if (world === 'snow') {
    if (summerTitle && !winterTitle) world = SEA_TITLE_RE.test(t) ? 'sea' : 'mountain_summer'
  } else if (winterTitle && /\b(ski|snow|snowboard|lift|ski patrol)\b/.test(t) && world !== 'sea') {
    world = 'snow'
  } else if (world !== 'sea' && world !== 'land' && SEA_TITLE_RE.test(t)) {
    world = 'sea'
  }

  const det = detectSeason(text, i.now)
  const start = validMonth(i.startDate) ?? det.startDate
  const end = validMonth(i.endDate) ?? det.endDate
  let season: SeasonKindDb
  if (south) {
    // Southern hemisphere (30 Dec 2026): snow is the southern winter (Jun–Oct);
    // everything else (islands, holiday parks, harvests, vintage) is the
    // southern summer (Oct–Apr) unless its dates, or the source's months,
    // centre on May–Sep (cattle-station dry season, winter vegetables).
    if (world === 'snow' || (winterTitle && /\b(ski|snow|snowboard|lift|ski patrol)\b/.test(t))) {
      season = 'winter_south'
    } else if (start) {
      const mid = end && end > start ? new Date((start.getTime() + end.getTime()) / 2) : start
      season = southSeasonOfMonth(mid.getUTCMonth() + 1)
    } else if (i.months && (i.season === 'winter_south' || i.season === 'summer_south')) {
      season = southSeasonOfMonth(midMonth(i.months))
    } else {
      season = 'summer_south'
    }
  } else if (world === 'snow') {
    season = 'winter_north'
  } else if (winterTitle) {
    season = 'winter_north'
  } else if (summerTitle || world === 'mountain_summer') {
    season = 'summer_north'
  } else if (start) {
    // The middle of the stated stay decides (YHA: Feb–Nov is a summer season).
    const mid = end && end > start ? new Date((start.getTime() + end.getTime()) / 2) : start
    const m = mid.getUTCMonth() + 1
    season = m >= 4 && m <= 9 ? 'summer_north' : 'winter_north'
  } else {
    season = i.season ?? 'summer_north'
  }
  if (season === 'year_round' && (summerTitle || winterTitle)) season = winterTitle ? 'winter_north' : 'summer_north'

  let months: [number, number] | null
  const span = start && end ? end.getTime() - start.getTime() : 0
  if (start && end && span >= 45 * 86_400_000 && span < 366 * 86_400_000) {
    months = [start.getUTCMonth() + 1, end.getUTCMonth() + 1]
  } else if (i.months && (i.season === undefined || i.season === season || southSourceMonths(i, season, world))) {
    // The source's own months (Neilson Apr–Oct) hold for its default season.
    months = i.months
  } else {
    months = DEFAULT_MONTHS[season]
  }
  if (season === 'year_round') months = null
  return { world, season, start: months?.[0] ?? null, end: months?.[1] ?? null }
}

/** A southern source's months (vintage Feb–May) hold when they gave the job its southern season. */
function southSourceMonths(i: WorldSeasonInput, season: SeasonKindDb, world: World): boolean {
  if (!i.months || world === 'snow' || (i.season !== 'winter_south' && i.season !== 'summer_south')) return false
  return (season === 'winter_south' || season === 'summer_south') && season === southSeasonOfMonth(midMonth(i.months))
}

/** Oct–Apr is the southern summer, May–Sep the southern winter. */
function southSeasonOfMonth(m: number): SeasonKindDb {
  return m >= 5 && m <= 9 ? 'winter_south' : 'summer_south'
}

/** Middle month of a (possibly wrapping) month span: [10, 4] -> 1, [3, 11] -> 7, [2, 5] -> 3. */
export function midMonth([s, e]: [number, number]): number {
  const len = (e - s + 12) % 12
  return ((s - 1 + Math.floor(len / 2)) % 12) + 1
}

function validMonth(d?: Date): Date | undefined {
  return d && !Number.isNaN(d.getTime()) && d.getUTCFullYear() > 2000 ? d : undefined
}
