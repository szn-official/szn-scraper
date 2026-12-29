/**
 * European seasonal employer directory (29 Dec 2026): chalet companies, tour
 * operators, ski schools, hotels, bars/restaurants/clubs, ski shops and lift
 * companies, resort by resort (Val d'Isère first, then Courchevel, Méribel,
 * Val Thorens, Tignes, Morzine/Avoriaz/Les Gets, Chamonix, Verbier, St Anton,
 * Austria and Switzerland). Each record was checked by hand: the website
 * answered and names the business; descriptions state only what the
 * employer's site or a resort guide says.
 *
 * Used twice:
 *   - scripts/eu-employers.mjs writes them to company_profile (+ resort links
 *     in company_location_link), deduped against existing rows; claimed
 *     profiles are never touched.
 *   - sources.ts turns every record with `scrape` into a careers-page reader
 *     (directorySource), so their jobs flow in when they post them.
 *
 * The array below is plain JSON (the script reads it from this file).
 */
export interface DirectoryEmployer {
  id: string
  name: string
  type: 'chalet company' | 'tour operator' | 'ski school' | 'hotel' | 'hospitality' | 'ski shop' | 'ski resort' | 'activities'
  website: string
  careersUrl: string
  resorts: string[]
  country: string
  description: string
  socials: Record<string, string>
  scrape: null | {
    mode: 'auto' | 'pages'
    scope?: string
    listUrls?: string[]
    linkPattern?: string
    excludePattern?: string
    sections?: boolean
    detail?: 'page' | 'none'
    titleFrom?: 'link' | 'page' | 'context'
    maxJobs?: number
  }
}

// EU_EMPLOYERS_JSON_START
export const EU_EMPLOYERS: DirectoryEmployer[] = [
 {
  "id": "yse",
  "name": "YSE",
  "type": "chalet company",
  "website": "https://www.yseski.co.uk",
  "careersUrl": "https://www.yseski.co.uk/recruitment-overview/",
  "resorts": [
   "Val d'Isère"
  ],
  "country": "France",
  "description": "Val d'Isère chalet specialist running eighteen catered chalets, including the chalet-hotel Les Chardons, with around 50 years in the resort.",
  "socials": {},
  "scrape": {
   "mode": "auto"
  }
 },
 {
  "id": "le-chardon-mountain-lodges",
  "name": "Le Chardon Mountain Lodges",
  "type": "chalet company",
  "website": "https://www.lechardonvaldisere.com",
  "careersUrl": "https://www.lechardonvaldisere.com/recruitment/",
  "resorts": [
   "Val d'Isère"
  ],
  "country": "France",
  "description": "Independent operator of four ski-in/ski-out luxury catered chalets in a private enclave in Val d'Isère, built and run by the owners for three decades.",
  "socials": {},
  "scrape": {
   "mode": "auto"
  }
 },
 {
  "id": "hip-hideouts",
  "name": "Hip Hideouts",
  "type": "chalet company",
  "website": "https://www.hiphideouts.com",
  "careersUrl": "https://www.hiphideouts.com/recruitment",
  "resorts": [
   "Val d'Isère"
  ],
  "country": "France",
  "description": "Independent luxury chalet and apartment company working exclusively in Val d'Isère, with a range of chalets for groups from four people upwards.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "alpine-culture",
  "name": "Alpine Culture",
  "type": "chalet company",
  "website": "https://www.alpineculture.com",
  "careersUrl": "https://www.alpineculture.com/careers/",
  "resorts": [
   "Val d'Isère",
   "Tignes"
  ],
  "country": "France",
  "description": "Luxury chalet company offering catered and self-catered chalets in Val d'Isère and Tignes.",
  "socials": {},
  "scrape": {
   "mode": "auto"
  }
 },
 {
  "id": "scott-dunn",
  "name": "Scott Dunn",
  "type": "tour operator",
  "website": "https://www.scottdunn.com",
  "careersUrl": "",
  "resorts": [
   "Val d'Isère",
   "Courchevel",
   "Méribel",
   "Verbier",
   "St Anton"
  ],
  "country": "United Kingdom",
  "description": "UK luxury tour operator whose ski programme includes staffed chalets in resorts such as Val d'Isère.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "ski-france",
  "name": "Ski France",
  "type": "tour operator",
  "website": "https://www.skifrance.co.uk",
  "careersUrl": "",
  "resorts": [
   "Val d'Isère",
   "Tignes"
  ],
  "country": "France",
  "description": "UK tour operator selling ski chalets and apartments in French resorts including Val d'Isère.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "bramble-ski",
  "name": "Bramble Ski",
  "type": "chalet company",
  "website": "https://www.brambleski.com",
  "careersUrl": "",
  "resorts": [
   "Val d'Isère",
   "Verbier",
   "Courchevel",
   "Méribel",
   "Chamonix"
  ],
  "country": "France",
  "description": "Luxury chalet company with staffed chalets in Alpine resorts including Val d'Isère, Verbier and Courchevel.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "le-samovar",
  "name": "Le Samovar",
  "type": "hotel",
  "website": "https://www.lesamovar.com",
  "careersUrl": "",
  "resorts": [
   "Val d'Isère"
  ],
  "country": "France",
  "description": "Four-star hotel and restaurant in La Daille, Val d'Isère.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "la-folie-douce",
  "name": "La Folie Douce",
  "type": "hospitality",
  "website": "https://www.lafoliedouce.com",
  "careersUrl": "",
  "resorts": [
   "Val d'Isère",
   "Méribel",
   "Val Thorens",
   "Courchevel",
   "Chamonix",
   "Avoriaz",
   "Les Arcs",
   "Alpe d'Huez"
  ],
  "country": "France",
  "description": "Mountain restaurant and après-ski cabaret brand that began in Val d'Isère in 1969, with high-altitude restaurants, live cabaret and open-air clubbing in several French resorts.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "cocorico",
  "name": "Cocorico",
  "type": "hospitality",
  "website": "https://cocoricovaldisere.com",
  "careersUrl": "",
  "resorts": [
   "Val d'Isère",
   "Tignes"
  ],
  "country": "France",
  "description": "Open-air après-ski bar at the Rond-Point des Pistes in Val d'Isère since 2014, with live music and DJ sets daily; also runs a venue in Tignes.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "doudoune-club",
  "name": "Doudoune Club",
  "type": "hospitality",
  "website": "https://doudouneclub.com",
  "careersUrl": "",
  "resorts": [
   "Val d'Isère"
  ],
  "country": "France",
  "description": "Nightclub at the Rond-Point des Pistes in Val d'Isère, under Cocorico, open from midnight four nights a week with DJ sets and themed parties.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "saloon-bar-val-d-isere",
  "name": "Saloon Bar Val d'Isère",
  "type": "hospitality",
  "website": "",
  "careersUrl": "",
  "resorts": [
   "Val d'Isère"
  ],
  "country": "France",
  "description": "Western-themed après-ski and late bar at the foot of the beginners' slopes on Avenue des Téléphériques, Val d'Isère, with themed parties and live music.",
  "socials": {
   "facebook": "https://www.facebook.com/SaloonValdisere"
  },
  "scrape": null
 },
 {
  "id": "dick-s-tea-bar",
  "name": "Dick's Tea Bar",
  "type": "hospitality",
  "website": "https://www.dicksteabar.com",
  "careersUrl": "",
  "resorts": [
   "Val d'Isère"
  ],
  "country": "France",
  "description": "Late-night bar and club in the centre of Val d'Isère, founded in 1979, open seven nights a week from 11pm.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "le-petit-danois",
  "name": "Le Petit Danois",
  "type": "hospitality",
  "website": "https://www.lepetitdanois.com",
  "careersUrl": "",
  "resorts": [
   "Val d'Isère"
  ],
  "country": "France",
  "description": "Scandinavian bar, restaurant and live music venue in the centre of Val d'Isère, open daily from late morning to 2am since 1995.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "la-baraque",
  "name": "La Baraque",
  "type": "hospitality",
  "website": "https://www.restolabaraque.com",
  "careersUrl": "",
  "resorts": [
   "Val d'Isère"
  ],
  "country": "France",
  "description": "Restaurant and bar in the heart of Val d'Isère serving French and Savoyard food with live music every night and a DJ until 2am.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "les-tontons",
  "name": "Les Tontons",
  "type": "hospitality",
  "website": "https://bar-lestontons.com",
  "careersUrl": "",
  "resorts": [
   "Val d'Isère"
  ],
  "country": "France",
  "description": "Bar in La Daille, Val d'Isère, with a daily happy hour and live music on Fridays.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "b-bar-val-d-isere",
  "name": "B'Bar Val d'Isère",
  "type": "hospitality",
  "website": "",
  "careersUrl": "",
  "resorts": [
   "Val d'Isère"
  ],
  "country": "France",
  "description": "Bar at 17 Route de la Balme, Val d'Isère, run by three brothers, with happy hour, food, live music and DJ sets.",
  "socials": {
   "facebook": "https://facebook.com/LeBBarValdIsere",
   "instagram": "https://instagram.com/lebbarvaldisere/"
  },
  "scrape": null
 },
 {
  "id": "blue-note-val-d-isere",
  "name": "Blue Note Val d'Isère",
  "type": "hospitality",
  "website": "",
  "careersUrl": "",
  "resorts": [
   "Val d'Isère"
  ],
  "country": "France",
  "description": "Bar next to the Hotel Ormelune in Val d'Isère, popular with ski instructors and seasonaires, with an afternoon happy hour.",
  "socials": {
   "instagram": "https://instagram.com/bluenote_valdisere/"
  },
  "scrape": null
 },
 {
  "id": "les-barmes-de-l-ours",
  "name": "Les Barmes de l'Ours",
  "type": "hotel",
  "website": "https://www.hotellesbarmes.com",
  "careersUrl": "",
  "resorts": [
   "Val d'Isère"
  ],
  "country": "France",
  "description": "Five-star Relais & Châteaux hotel with 76 rooms and suites at the foot of the Olympic Face de Bellevarde in Val d'Isère.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "le-blizzard",
  "name": "Le Blizzard",
  "type": "hotel",
  "website": "https://www.hotelblizzard.com",
  "careersUrl": "",
  "resorts": [
   "Val d'Isère"
  ],
  "country": "France",
  "description": "Five-star hotel with around 70 rooms, a pool and spa on Avenue Olympique in the centre of Val d'Isère, near the slopes.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "avenue-lodge",
  "name": "Avenue Lodge",
  "type": "hotel",
  "website": "https://www.hotelavenuelodge.com",
  "careersUrl": "",
  "resorts": [
   "Val d'Isère"
  ],
  "country": "France",
  "description": "Hotel with 54 rooms and suites on Avenue Olympique in the centre of Val d'Isère.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "hotel-christiania",
  "name": "Hôtel Christiania",
  "type": "hotel",
  "website": "https://www.hotel-christiania.com",
  "careersUrl": "",
  "resorts": [
   "Val d'Isère"
  ],
  "country": "France",
  "description": "Family-run five-star hotel with 67 rooms on Rue du Parc des Sports in Val d'Isère, founded in 1950.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "le-yule",
  "name": "Le Yule",
  "type": "hotel",
  "website": "https://leyule.fr",
  "careersUrl": "https://leyule.fr/fr/recrutement/rejoignez-nous",
  "resorts": [
   "Val d'Isère"
  ],
  "country": "France",
  "description": "Family-owned five-star hotel and spa with 39 rooms on the front de neige in Val d'Isère, opened in 2015/16.",
  "socials": {},
  "scrape": {
   "mode": "auto"
  }
 },
 {
  "id": "le-k2-chogori",
  "name": "Le K2 Chogori",
  "type": "hotel",
  "website": "https://lek2chogori.com",
  "careersUrl": "",
  "resorts": [
   "Val d'Isère"
  ],
  "country": "France",
  "description": "Five-star boutique hotel with 21 rooms on Avenue du Prariond in Val d'Isère's old village, sister to the K2 hotels in Courchevel.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "la-mourra",
  "name": "La Mourra",
  "type": "hotel",
  "website": "https://hotellamourra.com",
  "careersUrl": "",
  "resorts": [
   "Val d'Isère"
  ],
  "country": "France",
  "description": "Five-star boutique hotel with 13 rooms on Avenue du Prariond, Val d'Isère.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "tsanteleina",
  "name": "Tsanteleina",
  "type": "hotel",
  "website": "https://www.tsanteleina.com",
  "careersUrl": "",
  "resorts": [
   "Val d'Isère"
  ],
  "country": "France",
  "description": "Family-run four-star hotel on Avenue Olympique in Val d'Isère, open since 1948, with a 600 m² spa and the Brasserie M restaurant.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "hotel-bellier",
  "name": "Hôtel Bellier",
  "type": "hotel",
  "website": "https://hotelbellier.com",
  "careersUrl": "",
  "resorts": [
   "Val d'Isère"
  ],
  "country": "France",
  "description": "Three-star hotel on Rue du Coin in Val d'Isère.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "hotel-aigle-des-neiges",
  "name": "Hôtel Aigle des Neiges",
  "type": "hotel",
  "website": "https://www.hotelaigledesneiges.com",
  "careersUrl": "",
  "resorts": [
   "Val d'Isère"
  ],
  "country": "France",
  "description": "Hotel in the centre of Val d'Isère.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "hotel-altitude",
  "name": "Hôtel Altitude",
  "type": "hotel",
  "website": "https://www.hotelaltitude.com",
  "careersUrl": "",
  "resorts": [
   "Val d'Isère"
  ],
  "country": "France",
  "description": "Three-star hotel on Rue de la Face in Val d'Isère.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "ormelune",
  "name": "Ormelune",
  "type": "hotel",
  "website": "https://www.hotelormelune.com",
  "careersUrl": "",
  "resorts": [
   "Val d'Isère"
  ],
  "country": "France",
  "description": "Four-star hotel on the front de neige in Val d'Isère.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "silverstone-lodge",
  "name": "Silverstone Lodge",
  "type": "hotel",
  "website": "https://silverstone-lodge.com",
  "careersUrl": "https://www.alpine-collection.fr/fr/offres-emplois/",
  "resorts": [
   "Val d'Isère"
  ],
  "country": "France",
  "description": "Small hotel with six rooms on Rue de la Legettaz, Val d'Isère.",
  "socials": {},
  "scrape": {
   "mode": "auto"
  }
 },
 {
  "id": "hotel-la-savoyarde",
  "name": "Hôtel La Savoyarde",
  "type": "hotel",
  "website": "http://la-savoyarde.com",
  "careersUrl": "",
  "resorts": [
   "Val d'Isère"
  ],
  "country": "France",
  "description": "Three-star hotel on Rue Noël Machet in Val d'Isère.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "hotel-la-galise",
  "name": "Hôtel La Galise",
  "type": "hotel",
  "website": "http://lagalise.com",
  "careersUrl": "",
  "resorts": [
   "Val d'Isère"
  ],
  "country": "France",
  "description": "Hotel on Rue de la Poste in Val d'Isère, home of the Alex Bar.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "hotel-avancher",
  "name": "Hôtel Avancher",
  "type": "hotel",
  "website": "https://www.hotel-avancher-valdisere.com",
  "careersUrl": "",
  "resorts": [
   "Val d'Isère"
  ],
  "country": "France",
  "description": "Three-star hotel on Route du Prariond, Val d'Isère.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "esf-val-d-isere",
  "name": "ESF Val d'Isère",
  "type": "ski school",
  "website": "https://www.esfvaldisere.com",
  "careersUrl": "",
  "resorts": [
   "Val d'Isère"
  ],
  "country": "France",
  "description": "Val d'Isère branch of the École du Ski Français, France's first ski school and the resort's biggest, with around 400 instructors.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "evolution-2-val-d-isere",
  "name": "Evolution 2 Val d'Isère",
  "type": "ski school",
  "website": "https://evolution2.com/en/ski-school-val-disere",
  "careersUrl": "",
  "resorts": [
   "Val d'Isère"
  ],
  "country": "France",
  "description": "Val d'Isère school of the Evolution 2 ski and outdoor network (founded 1987), with small groups and private lessons.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "progression-ski",
  "name": "Progression Ski",
  "type": "ski school",
  "website": "https://www.progressionski.com",
  "careersUrl": "",
  "resorts": [
   "Val d'Isère"
  ],
  "country": "France",
  "description": "British-run ski and snowboard school in Val d'Isère known for beginner and intermediate coaching.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "new-generation-ski-school",
  "name": "New Generation Ski School",
  "type": "ski school",
  "website": "https://www.skinewgen.com",
  "careersUrl": "https://www.skinewgen.com/careers/",
  "resorts": [
   "Val d'Isère",
   "Courchevel",
   "Méribel",
   "Morzine",
   "Les Gets",
   "Verbier",
   "St Anton",
   "Chamonix"
  ],
  "country": "France",
  "description": "British-run ski and snowboard school with an international team, operating in Alpine resorts since 1998 and in Val d'Isère since 2004.",
  "socials": {},
  "scrape": {
   "mode": "auto"
  }
 },
 {
  "id": "tdc-ski",
  "name": "TDC Ski",
  "type": "ski school",
  "website": "https://www.tdcski.com",
  "careersUrl": "",
  "resorts": [
   "Val d'Isère"
  ],
  "country": "France",
  "description": "Ski school with English-speaking instructors in Val d'Isère, based at the Snowberry shop.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "mountain-masters",
  "name": "Mountain Masters",
  "type": "ski school",
  "website": "https://www.mmskischool-valdisere.com",
  "careersUrl": "",
  "resorts": [
   "Val d'Isère"
  ],
  "country": "France",
  "description": "Ski and snowboard school in Val d'Isère since 1988, with French and British instructors and a kids' race club.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "alpine-experience",
  "name": "Alpine Experience",
  "type": "ski school",
  "website": "https://alpineexperience.com",
  "careersUrl": "",
  "resorts": [
   "Val d'Isère"
  ],
  "country": "France",
  "description": "Off-piste and freeride specialists in the Espace Killy and Haute-Tarentaise for over 35 years.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "top-ski",
  "name": "Top Ski",
  "type": "ski school",
  "website": "https://www.topski.fr",
  "careersUrl": "",
  "resorts": [
   "Val d'Isère"
  ],
  "country": "France",
  "description": "Independent ski school in Val d'Isère.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "val-d-isere-ski-instructors",
  "name": "Val d'Isère Ski Instructors",
  "type": "ski school",
  "website": "https://valdisereskiinstructors.com",
  "careersUrl": "",
  "resorts": [
   "Val d'Isère"
  ],
  "country": "France",
  "description": "Group of private ski instructors in Val d'Isère based at Killy Sport.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "snowboard-school-val-d-isere",
  "name": "Snowboard School Val d'Isère",
  "type": "ski school",
  "website": "http://snowboardvaldisere.com",
  "careersUrl": "",
  "resorts": [
   "Val d'Isère"
  ],
  "country": "France",
  "description": "Snowboard school on Rue du Val Village, Val d'Isère.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "killy-sport",
  "name": "Killy Sport",
  "type": "ski shop",
  "website": "https://killy-sport.com",
  "careersUrl": "",
  "resorts": [
   "Val d'Isère"
  ],
  "country": "France",
  "description": "Family ski shop in the centre of Val d'Isère since 1946, selling and renting ski and snowboard equipment, with several brand stores.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "snowberry",
  "name": "Snowberry",
  "type": "ski shop",
  "website": "https://snowberry-valdisere.com",
  "careersUrl": "",
  "resorts": [
   "Val d'Isère"
  ],
  "country": "France",
  "description": "Premium ski rental with two shops in Val d'Isère, Snowberry Streetside on the high street and Snowberry Slopeside at the Rond-Point des Pistes.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "danisports",
  "name": "Danisports",
  "type": "ski shop",
  "website": "https://www.danisports.fr",
  "careersUrl": "https://www.danisports.fr/recrutement/",
  "resorts": [
   "Val d'Isère",
   "Tignes",
   "Les Arcs",
   "La Plagne",
   "Méribel",
   "Courchevel",
   "Val Thorens"
  ],
  "country": "France",
  "description": "Ski shop group with stores in Tarentaise resorts including Tignes, Val d'Isère, Méribel, Courchevel and Val Thorens.",
  "socials": {},
  "scrape": {
   "mode": "auto"
  }
 },
 {
  "id": "ski-republic",
  "name": "Ski Republic",
  "type": "ski shop",
  "website": "https://www.ski-republic.com",
  "careersUrl": "",
  "resorts": [
   "Val d'Isère",
   "Tignes",
   "Val Thorens",
   "Morzine",
   "Chamonix"
  ],
  "country": "France",
  "description": "Ski rental chain with shops in French resorts including Val d'Isère.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "consensio-chalets",
  "name": "Consensio Chalets",
  "type": "chalet company",
  "website": "https://www.consensiochalets.co.uk",
  "careersUrl": "",
  "resorts": [
   "Val d'Isère",
   "Méribel",
   "Courchevel"
  ],
  "country": "France",
  "description": "",
  "socials": {},
  "scrape": null
 },
 {
  "id": "vip-ski",
  "name": "VIP SKI",
  "type": "chalet company",
  "website": "https://www.vip-chalets.com",
  "careersUrl": "",
  "resorts": [
   "Val d'Isère",
   "Méribel",
   "Courchevel",
   "Alpe d'Huez",
   "La Plagne",
   "Les Gets",
   "Morzine",
   "Avoriaz",
   "St Anton",
   "Lech"
  ],
  "country": "France",
  "description": "",
  "socials": {},
  "scrape": null
 },
 {
  "id": "le-ski",
  "name": "Le Ski",
  "type": "chalet company",
  "website": "https://www.leski.com",
  "careersUrl": "",
  "resorts": [
   "Val d'Isère",
   "Tignes",
   "Courchevel",
   "La Tania"
  ],
  "country": "France",
  "description": "",
  "socials": {},
  "scrape": null
 },
 {
  "id": "ski-beat",
  "name": "Ski Beat",
  "type": "chalet company",
  "website": "https://www.skibeat.co.uk",
  "careersUrl": "",
  "resorts": [
   "Val d'Isère",
   "Tignes",
   "La Plagne",
   "Les Arcs",
   "Méribel",
   "La Tania",
   "La Rosière"
  ],
  "country": "France",
  "description": "",
  "socials": {},
  "scrape": null
 },
 {
  "id": "skiworld",
  "name": "Skiworld",
  "type": "tour operator",
  "website": "https://www.skiworld.co.uk",
  "careersUrl": "https://www.skiworld.co.uk/recruitment/ski-season-jobs",
  "resorts": [
   "Val d'Isère",
   "Tignes",
   "Courchevel",
   "Méribel",
   "Val Thorens",
   "Les Arcs",
   "La Plagne",
   "Les Deux Alpes",
   "Alpe d'Huez",
   "St Anton"
  ],
  "country": "France",
  "description": "",
  "socials": {},
  "scrape": null
 },
 {
  "id": "ski-vertigo",
  "name": "Ski Vertigo",
  "type": "chalet company",
  "website": "",
  "careersUrl": "",
  "resorts": [
   "Val d'Isère",
   "Tignes",
   "La Plagne",
   "Val Thorens"
  ],
  "country": "France",
  "description": "",
  "socials": {},
  "scrape": null
 },
 {
  "id": "airelles",
  "name": "Airelles",
  "type": "hotel",
  "website": "https://airelles.com",
  "careersUrl": "",
  "resorts": [
   "Val d'Isère",
   "Courchevel"
  ],
  "country": "France",
  "description": "",
  "socials": {},
  "scrape": null
 },
 {
  "id": "experimental-group",
  "name": "Experimental Group",
  "type": "hotel",
  "website": "https://www.experimentalgroup.com",
  "careersUrl": "",
  "resorts": [
   "Val d'Isère",
   "Verbier"
  ],
  "country": "France",
  "description": "",
  "socials": {},
  "scrape": null
 },
 {
  "id": "vendom",
  "name": "Vendôm",
  "type": "hotel",
  "website": "",
  "careersUrl": "",
  "resorts": [
   "Val d'Isère",
   "Tignes",
   "Les Arcs",
   "Courchevel",
   "Megève",
   "Chamonix"
  ],
  "country": "France",
  "description": "",
  "socials": {},
  "scrape": null
 },
 {
  "id": "club-med",
  "name": "Club Med",
  "type": "hotel",
  "website": "https://www.clubmed.co.uk",
  "careersUrl": "https://www.clubmedjobs.com/en/seasonal-mountain-jobs",
  "resorts": [
   "Val d'Isère",
   "Tignes",
   "Val Thorens",
   "Les Arcs",
   "Alpe d'Huez",
   "La Plagne",
   "Les Deux Alpes",
   "La Rosière",
   "Serre Chevalier",
   "St. Moritz"
  ],
  "country": "France",
  "description": "All-inclusive resort group running more than a dozen mountain resorts in the Alps, including Les Arcs Panorama, La Plagne 2100, Tignes, Val Thorens and Alpe d'Huez; it hires over 1,400 seasonal staff each winter, most housed and fed on site.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "oxygene-ski-school",
  "name": "Oxygène Ski School",
  "type": "ski school",
  "website": "",
  "careersUrl": "",
  "resorts": [
   "Val d'Isère",
   "Tignes",
   "Val Thorens",
   "Courchevel",
   "Méribel",
   "La Plagne",
   "Les Arcs",
   "Les Menuires"
  ],
  "country": "France",
  "description": "",
  "socials": {},
  "scrape": null
 },
 {
  "id": "pro-neige-ski-school",
  "name": "Pro Neige Ski School",
  "type": "ski school",
  "website": "",
  "careersUrl": "",
  "resorts": [
   "Val d'Isère"
  ],
  "country": "France",
  "description": "",
  "socials": {},
  "scrape": null
 },
 {
  "id": "compagnie-des-alpes",
  "name": "Compagnie des Alpes",
  "type": "ski resort",
  "website": "",
  "careersUrl": "",
  "resorts": [
   "Val d'Isère",
   "Tignes",
   "Les Arcs",
   "La Plagne",
   "Méribel",
   "Les Menuires",
   "Serre Chevalier"
  ],
  "country": "France",
  "description": "",
  "socials": {},
  "scrape": null
 },
 {
  "id": "tignes-spirit-rentals",
  "name": "Tignes Spirit Rentals",
  "type": "ski shop",
  "website": "",
  "careersUrl": "",
  "resorts": [
   "Tignes",
   "Val d'Isère"
  ],
  "country": "France",
  "description": "",
  "socials": {},
  "scrape": null
 },
 {
  "id": "kaluma-ski",
  "name": "Kaluma Ski",
  "type": "chalet company",
  "website": "https://kalumaski.com",
  "careersUrl": "https://kalumaski.com/ski-season-jobs/",
  "resorts": [
   "Courchevel",
   "St Anton"
  ],
  "country": "France",
  "description": "Owner-managed boutique luxury chalet operator working only in St Anton am Arlberg and Courchevel 1850.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "alpine-escape",
  "name": "Alpine Escape",
  "type": "chalet company",
  "website": "https://www.alpine-escape.co.uk",
  "careersUrl": "https://www.alpine-escape.co.uk/jobs/",
  "resorts": [
   "La Tania",
   "Courchevel"
  ],
  "country": "France",
  "description": "Catered chalet company with properties largely in La Tania, in the Courchevel valley of the Three Valleys.",
  "socials": {},
  "scrape": {
   "mode": "auto"
  }
 },
 {
  "id": "cheval-blanc-courchevel",
  "name": "Cheval Blanc Courchevel",
  "type": "hotel",
  "website": "https://www.chevalblanc.com/en/maison/courchevel/",
  "careersUrl": "",
  "resorts": [
   "Courchevel"
  ],
  "country": "France",
  "description": "LVMH palace hotel on the slopes of Courchevel 1850.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "k2-collections",
  "name": "K2 Collections",
  "type": "hotel",
  "website": "https://www.lek2collections.com",
  "careersUrl": "https://carrieres.lek2collections.com/fr",
  "resorts": [
   "Courchevel",
   "Val d'Isère"
  ],
  "country": "France",
  "description": "Family hotel group behind Le K2 Palace, K2 Altitude and K2 Djola in Courchevel 1850 and Le K2 Chogori in Val d'Isère.",
  "socials": {},
  "scrape": {
   "mode": "auto"
  }
 },
 {
  "id": "le-strato",
  "name": "Le Strato",
  "type": "hotel",
  "website": "https://www.hotelstrato.com",
  "careersUrl": "",
  "resorts": [
   "Courchevel"
  ],
  "country": "France",
  "description": "Five-star hotel in the Bellecôte area of Courchevel 1850.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "annapurna-courchevel",
  "name": "Annapurna Courchevel",
  "type": "hotel",
  "website": "https://www.annapurna-courchevel.com",
  "careersUrl": "",
  "resorts": [
   "Courchevel"
  ],
  "country": "France",
  "description": "Hotel in Courchevel 1850 whose bar has hosted families and regulars for over 40 years, with live music evenings.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "le-lana",
  "name": "Le Lana",
  "type": "hotel",
  "website": "https://www.lelana.com",
  "careersUrl": "",
  "resorts": [
   "Courchevel"
  ],
  "country": "France",
  "description": "Five-star hotel in Courchevel 1850.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "six-senses-courchevel",
  "name": "Six Senses Courchevel",
  "type": "hotel",
  "website": "https://www.sixsenses.com/en/hotels-resorts/europe/france/courchevel",
  "careersUrl": "",
  "resorts": [
   "Courchevel"
  ],
  "country": "France",
  "description": "Six Senses hotel and spa in Courchevel 1850.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "le-portetta",
  "name": "Le Portetta",
  "type": "hotel",
  "website": "https://www.portetta.com",
  "careersUrl": "https://www.portetta.com/en/careers/",
  "resorts": [
   "Courchevel"
  ],
  "country": "France",
  "description": "Hotel at the foot of the main piste in Courchevel Moriond (1650), with the Fire & Ice outdoor terrace bar.",
  "socials": {},
  "scrape": {
   "mode": "auto"
  }
 },
 {
  "id": "le-chabichou",
  "name": "Le Chabichou",
  "type": "hotel",
  "website": "https://www.chabichou-courchevel.com",
  "careersUrl": "https://www.lavorelhotels.com/fr/recrutement/",
  "resorts": [
   "Courchevel"
  ],
  "country": "France",
  "description": "Hotel in Courchevel 1850 that houses La Ferme Saint-Amour restaurant-club.",
  "socials": {},
  "scrape": {
   "mode": "auto"
  }
 },
 {
  "id": "la-sivoliere",
  "name": "La Sivolière",
  "type": "hotel",
  "website": "https://www.hotel-la-sivoliere.com",
  "careersUrl": "",
  "resorts": [
   "Courchevel"
  ],
  "country": "France",
  "description": "Hotel in Courchevel 1850 with the Bar de Madame lounge bar.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "fouquet-s-courchevel",
  "name": "Fouquet's Courchevel",
  "type": "hotel",
  "website": "https://www.hotelsbarriere.com/collection-fouquet-s/courchevel/fouquets.html",
  "careersUrl": "",
  "resorts": [
   "Courchevel"
  ],
  "country": "France",
  "description": "Barrière group five-star hotel (formerly Les Neiges) on the slopes of Courchevel 1850.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "les-caves-de-courchevel",
  "name": "Les Caves de Courchevel",
  "type": "hospitality",
  "website": "https://lescavesdecourchevel.com",
  "careersUrl": "",
  "resorts": [
   "Courchevel"
  ],
  "country": "France",
  "description": "Nightclub on Rue des Tovets in Courchevel 1850 with guest DJs and table service.",
  "socials": {
   "instagram": "https://instagram.com/lescavesdecourchevel/"
  },
  "scrape": null
 },
 {
  "id": "la-ferme-saint-amour",
  "name": "La Ferme Saint-Amour",
  "type": "hospitality",
  "website": "https://lafermesaintamour.com/en/courchevel",
  "careersUrl": "https://www.afgroupe.com/carrieres",
  "resorts": [
   "Courchevel"
  ],
  "country": "France",
  "description": "Restaurant-club inside the Hôtel Le Chabichou in Courchevel 1850, combining dinner with shows, live music and DJ sets.",
  "socials": {},
  "scrape": {
   "mode": "auto"
  }
 },
 {
  "id": "bagatelle-courchevel",
  "name": "Bagatelle Courchevel",
  "type": "hospitality",
  "website": "https://bagatelle.com/venues/courchevel",
  "careersUrl": "https://bagatelle.com/career",
  "resorts": [
   "Courchevel"
  ],
  "country": "France",
  "description": "Slope-side restaurant at the top of the Chenus gondola in Courchevel 1850, with a 500 m² terrace and daily DJs.",
  "socials": {},
  "scrape": {
   "mode": "auto"
  }
 },
 {
  "id": "l-elephant-courchevel",
  "name": "L'Eléphant Courchevel",
  "type": "hospitality",
  "website": "",
  "careersUrl": "",
  "resorts": [
   "Courchevel"
  ],
  "country": "France",
  "description": "Late-night sports bar and restaurant with live music in Le Praz (Courchevel 1300), popular with seasonal workers.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "copina",
  "name": "Copiña",
  "type": "hospitality",
  "website": "https://copina.fr",
  "careersUrl": "",
  "resorts": [
   "Courchevel",
   "Méribel"
  ],
  "country": "France",
  "description": "Galician-inspired tapas and cocktail bar in Courchevel Moriond, with a sister bar in Méribel.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "funky-fox-courchevel",
  "name": "Funky Fox Courchevel",
  "type": "hospitality",
  "website": "",
  "careersUrl": "",
  "resorts": [
   "Courchevel"
  ],
  "country": "France",
  "description": "Pub on Rue Sainte Blandine in Courchevel Moriond (1650) with draught beers, billiards, live music and live sport, popular with seasonaires and instructors.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "le-tremplin-courchevel",
  "name": "Le Tremplin Courchevel",
  "type": "hospitality",
  "website": "",
  "careersUrl": "",
  "resorts": [
   "Courchevel"
  ],
  "country": "France",
  "description": "Bar and restaurant at the foot of the slopes on Place du Tremplin, Courchevel 1850.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "cap-horn-courchevel",
  "name": "Cap Horn Courchevel",
  "type": "hospitality",
  "website": "https://maisontournier.com/en/page/restaurant-cap-horn-courchevel-maison-tournier.9486.html",
  "careersUrl": "https://www.maisontournier.com/en/page/recruiting-home-tournier-courchevel.4161.html",
  "resorts": [
   "Courchevel"
  ],
  "country": "France",
  "description": "Mountain restaurant by the Courchevel altiport, opened in 1954, with a large south-facing terrace; part of Maison Tournier.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "esf-courchevel-1850",
  "name": "ESF Courchevel 1850",
  "type": "ski school",
  "website": "https://www.esfcourchevel.com",
  "careersUrl": "https://www.esfcourchevel.com/esf-1850/nous-recrutons-des-moniteurs/",
  "resorts": [
   "Courchevel"
  ],
  "country": "France",
  "description": "Courchevel 1850 branch of the École du Ski Français.",
  "socials": {},
  "scrape": {
   "mode": "auto"
  }
 },
 {
  "id": "jean-blanc-sports",
  "name": "Jean Blanc Sports",
  "type": "ski shop",
  "website": "",
  "careersUrl": "",
  "resorts": [
   "Courchevel"
  ],
  "country": "France",
  "description": "Ski shop in Courchevel 1850.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "societe-des-3-vallees-s3v",
  "name": "Société des 3 Vallées (S3V)",
  "type": "ski resort",
  "website": "https://www.s3v.com",
  "careersUrl": "",
  "resorts": [
   "Courchevel",
   "Méribel",
   "La Tania"
  ],
  "country": "France",
  "description": "Lift company operating the Courchevel and Méribel ski areas in the Three Valleys.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "alp-azur-hotels",
  "name": "Alp'Azur Hotels",
  "type": "hotel",
  "website": "",
  "careersUrl": "",
  "resorts": [
   "Courchevel"
  ],
  "country": "France",
  "description": "",
  "socials": {},
  "scrape": null
 },
 {
  "id": "la-maison-pinturault",
  "name": "La Maison Pinturault",
  "type": "hotel",
  "website": "",
  "careersUrl": "",
  "resorts": [
   "Courchevel"
  ],
  "country": "France",
  "description": "",
  "socials": {},
  "scrape": null
 },
 {
  "id": "le-rond-point-meribel",
  "name": "Le Rond Point Méribel",
  "type": "hospitality",
  "website": "https://lerondpointmeribel.com",
  "careersUrl": "https://lerondpointmeribel.com/jobs-meribel/",
  "resorts": [
   "Méribel"
  ],
  "country": "France",
  "description": "\"The Ronnie\", the ski-in/ski-out bar and restaurant on the Doron piste in Méribel, with daily live music and après-ski parties.",
  "socials": {},
  "scrape": {
   "mode": "auto"
  }
 },
 {
  "id": "jacks-bar",
  "name": "Jacks Bar",
  "type": "hospitality",
  "website": "http://www.jacksbar.fr",
  "careersUrl": "",
  "resorts": [
   "Méribel",
   "Les Menuires"
  ],
  "country": "France",
  "description": "Bar and restaurant with venues at La Chaudanne in Méribel (open year-round) and in Les Menuires, with live music and homemade food.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "barometer-meribel",
  "name": "Barometer Méribel",
  "type": "hospitality",
  "website": "https://meribelbarometer.com",
  "careersUrl": "",
  "resorts": [
   "Méribel"
  ],
  "country": "France",
  "description": "Bar, pizzeria and restaurant in the centre of Méribel, open daily until late.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "le-doron-pub",
  "name": "Le Doron Pub",
  "type": "hospitality",
  "website": "",
  "careersUrl": "",
  "resorts": [
   "Méribel"
  ],
  "country": "France",
  "description": "British-run pub below the Doron hotel opposite the Méribel tourist office, with live music and sport on big screens.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "tipi-meribel",
  "name": "Tipi Méribel",
  "type": "hospitality",
  "website": "",
  "careersUrl": "",
  "resorts": [
   "Méribel"
  ],
  "country": "France",
  "description": "Slope-side terrace restaurant and bar on the Piste de l'Aigle above Méribel-Mottaret.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "le-rambler",
  "name": "Le Rambler",
  "type": "hospitality",
  "website": "",
  "careersUrl": "",
  "resorts": [
   "Méribel"
  ],
  "country": "France",
  "description": "Rock bar in the Ruitor shopping centre, Méribel-Mottaret, open from mid-afternoon until late.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "meriski",
  "name": "Meriski",
  "type": "chalet company",
  "website": "https://www.meriski.co.uk",
  "careersUrl": "",
  "resorts": [
   "Méribel"
  ],
  "country": "France",
  "description": "Chalet company with catered chalets in Méribel.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "ski-cuisine",
  "name": "Ski Cuisine",
  "type": "chalet company",
  "website": "https://www.skicuisine.co.uk",
  "careersUrl": "",
  "resorts": [
   "Méribel"
  ],
  "country": "France",
  "description": "Méribel chalet company known for its food.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "purple-ski",
  "name": "Purple Ski",
  "type": "chalet company",
  "website": "https://www.purpleski.com",
  "careersUrl": "https://www.purpleski.com/jobs/appform.aspx",
  "resorts": [
   "Méribel",
   "Val d'Isère"
  ],
  "country": "France",
  "description": "Luxury chalet company with staffed chalets in Méribel and Val d'Isère.",
  "socials": {},
  "scrape": {
   "mode": "pages",
   "linkPattern": "jobaffinity\\.fr/apply/[a-z0-9]+",
   "titleFrom": "page",
   "scope": "ski-employer"
  }
 },
 {
  "id": "oxford-ski-company",
  "name": "Oxford Ski Company",
  "type": "tour operator",
  "website": "https://www.oxfordski.com",
  "careersUrl": "",
  "resorts": [
   "Méribel",
   "Courchevel",
   "Verbier",
   "Val d'Isère"
  ],
  "country": "United Kingdom",
  "description": "UK luxury ski chalet specialist.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "hotel-le-kaila",
  "name": "Hôtel Le Kaïla",
  "type": "hotel",
  "website": "",
  "careersUrl": "",
  "resorts": [
   "Méribel"
  ],
  "country": "France",
  "description": "Five-star hotel and spa in Méribel.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "le-coucou-meribel",
  "name": "Le Coucou Méribel",
  "type": "hotel",
  "website": "https://www.lecoucoumeribel.com",
  "careersUrl": "",
  "resorts": [
   "Méribel"
  ],
  "country": "France",
  "description": "Maisons Pariente hotel in Méribel.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "le-grand-coeur",
  "name": "Le Grand Coeur",
  "type": "hotel",
  "website": "https://www.legrandcoeur.com",
  "careersUrl": "https://www.legrandcoeur.com/recrutement/",
  "resorts": [
   "Méribel"
  ],
  "country": "France",
  "description": "Hotel and spa in the centre of Méribel.",
  "socials": {},
  "scrape": {
   "mode": "auto"
  }
 },
 {
  "id": "hotel-l-helios",
  "name": "Hôtel L'Hélios",
  "type": "hotel",
  "website": "",
  "careersUrl": "",
  "resorts": [
   "Méribel"
  ],
  "country": "France",
  "description": "Hotel in Méribel.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "telebar-hotel",
  "name": "Télébar Hôtel",
  "type": "hotel",
  "website": "https://telebar-hotel.com",
  "careersUrl": "https://telebar-hotel.com/recrutement",
  "resorts": [
   "Méribel"
  ],
  "country": "France",
  "description": "Hotel and restaurant on the slopes of Méribel, with the En Bord de Piste bar.",
  "socials": {},
  "scrape": {
   "mode": "auto"
  }
 },
 {
  "id": "hotel-le-mottaret",
  "name": "Hôtel Le Mottaret",
  "type": "hotel",
  "website": "https://hotellemottaret.com",
  "careersUrl": "",
  "resorts": [
   "Méribel"
  ],
  "country": "France",
  "description": "Hotel in Méribel-Mottaret.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "esf-meribel",
  "name": "ESF Méribel",
  "type": "ski school",
  "website": "https://www.esf-meribel.com",
  "careersUrl": "https://www.esf-meribel.com/ecole-de-ski/recrutement-moniteurs/",
  "resorts": [
   "Méribel"
  ],
  "country": "France",
  "description": "Méribel branch of the École du Ski Français.",
  "socials": {},
  "scrape": {
   "mode": "auto"
  }
 },
 {
  "id": "parallel-lines",
  "name": "Parallel Lines",
  "type": "ski school",
  "website": "https://www.parallel-lines.com",
  "careersUrl": "https://www.parallel-lines.com/careers/",
  "resorts": [
   "Méribel"
  ],
  "country": "France",
  "description": "Ski school in Méribel.",
  "socials": {},
  "scrape": {
   "mode": "auto"
  }
 },
 {
  "id": "ski-higher",
  "name": "Ski Higher",
  "type": "ski shop",
  "website": "https://www.skihigher.com",
  "careersUrl": "",
  "resorts": [
   "Méribel"
  ],
  "country": "France",
  "description": "Ski rental shop in Méribel.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "hotel-grangettes",
  "name": "Hotel Grangettes",
  "type": "hotel",
  "website": "",
  "careersUrl": "",
  "resorts": [
   "Méribel"
  ],
  "country": "France",
  "description": "",
  "socials": {},
  "scrape": null
 },
 {
  "id": "european-pubs",
  "name": "European Pubs",
  "type": "hospitality",
  "website": "",
  "careersUrl": "",
  "resorts": [
   "Méribel"
  ],
  "country": "France",
  "description": "",
  "socials": {},
  "scrape": null
 },
 {
  "id": "f-p-travel",
  "name": "F&P Travel",
  "type": "chalet company",
  "website": "",
  "careersUrl": "",
  "resorts": [
   "Méribel"
  ],
  "country": "France",
  "description": "",
  "socials": {},
  "scrape": null
 },
 {
  "id": "merinannies",
  "name": "Merinannies",
  "type": "activities",
  "website": "",
  "careersUrl": "",
  "resorts": [
   "Méribel"
  ],
  "country": "France",
  "description": "",
  "socials": {},
  "scrape": null
 },
 {
  "id": "saloon-bar-val-thorens",
  "name": "Saloon Bar Val Thorens",
  "type": "hospitality",
  "website": "https://saloonbar.com",
  "careersUrl": "",
  "resorts": [
   "Val Thorens"
  ],
  "country": "France",
  "description": "Live-music après-ski and late-night party bar on the bar street (Rue de Gébroulaz) in Val Thorens, part of the Saloon Group.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "saloon-group",
  "name": "Saloon Group",
  "type": "hospitality",
  "website": "https://saloon-group.com",
  "careersUrl": "",
  "resorts": [
   "Val Thorens"
  ],
  "country": "France",
  "description": "Group operating several bars and venues on Val Thorens' bar street, including Saloon Bar and the Downunder sports bar.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "the-frog-val-thorens",
  "name": "The Frog Val Thorens",
  "type": "hospitality",
  "website": "https://thefrogvt.com",
  "careersUrl": "",
  "resorts": [
   "Val Thorens"
  ],
  "country": "France",
  "description": "British pub on Rue de Gébroulaz in Val Thorens, billed as the highest pub in Europe, with live music, sport and pub food since 2007.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "le-malaysia",
  "name": "Le Malaysia",
  "type": "hospitality",
  "website": "https://malaysia-valthorens.com",
  "careersUrl": "",
  "resorts": [
   "Val Thorens"
  ],
  "country": "France",
  "description": "Large underground nightclub under Place Caron in Val Thorens, with live concerts every evening followed by DJ sets.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "bar-360-val-thorens",
  "name": "Bar 360 Val Thorens",
  "type": "hospitality",
  "website": "",
  "careersUrl": "",
  "resorts": [
   "Val Thorens"
  ],
  "country": "France",
  "description": "Open-air bar on the slopes at 2,368 m in Val Thorens with live DJs.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "le-shamrock-val-thorens",
  "name": "Le Shamrock Val Thorens",
  "type": "hospitality",
  "website": "",
  "careersUrl": "",
  "resorts": [
   "Val Thorens"
  ],
  "country": "France",
  "description": "Irish pub in Val Thorens with live music.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "yak-yeti",
  "name": "Yak & Yéti",
  "type": "hotel",
  "website": "",
  "careersUrl": "",
  "resorts": [
   "Val Thorens"
  ],
  "country": "France",
  "description": "",
  "socials": {},
  "scrape": null
 },
 {
  "id": "hotel-altapura",
  "name": "Hôtel Altapura",
  "type": "hotel",
  "website": "https://www.altapura.fr",
  "careersUrl": "",
  "resorts": [
   "Val Thorens"
  ],
  "country": "France",
  "description": "Five-star ski-in/ski-out hotel in Val Thorens.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "fitz-roy-val-thorens",
  "name": "Fitz Roy Val Thorens",
  "type": "hotel",
  "website": "https://www.beaumier.com/en/properties/le-fitz-roy-hotel/",
  "careersUrl": "",
  "resorts": [
   "Val Thorens"
  ],
  "country": "France",
  "description": "Five-star hotel in Val Thorens.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "le-koh-i-nor",
  "name": "Le Koh-I Nor",
  "type": "hotel",
  "website": "https://www.hotel-kohinor.com",
  "careersUrl": "",
  "resorts": [
   "Val Thorens"
  ],
  "country": "France",
  "description": "Five-star hotel in Val Thorens.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "club-med-val-thorens-sensations",
  "name": "Club Med Val Thorens Sensations",
  "type": "hotel",
  "website": "",
  "careersUrl": "",
  "resorts": [
   "Val Thorens"
  ],
  "country": "France",
  "description": "",
  "socials": {},
  "scrape": null
 },
 {
  "id": "pashmina-le-refuge",
  "name": "Pashmina Le Refuge",
  "type": "hotel",
  "website": "https://www.hotelpashmina.com",
  "careersUrl": "",
  "resorts": [
   "Val Thorens"
  ],
  "country": "France",
  "description": "Hotel in Val Thorens run by Yak & Yéti.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "hotel-le-val-thorens",
  "name": "Hôtel Le Val Thorens",
  "type": "hotel",
  "website": "https://www.beaumier.com/en/properties/le-val-thorens-hotel/",
  "careersUrl": "",
  "resorts": [
   "Val Thorens"
  ],
  "country": "France",
  "description": "Hotel in the centre of Val Thorens.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "esf-val-thorens",
  "name": "ESF Val Thorens",
  "type": "ski school",
  "website": "https://www.esf-valthorens.com",
  "careersUrl": "https://recrutement.esf-valthorens.com/",
  "resorts": [
   "Val Thorens"
  ],
  "country": "France",
  "description": "Val Thorens branch of the École du Ski Français.",
  "socials": {},
  "scrape": {
   "mode": "auto"
  }
 },
 {
  "id": "goitschel-sport",
  "name": "Goitschel Sport",
  "type": "ski shop",
  "website": "https://www.goitschelsport.com",
  "careersUrl": "https://www.goitschelsport.com/en/nous-rejoindre",
  "resorts": [
   "Val Thorens"
  ],
  "country": "France",
  "description": "Ski shop and rental in Val Thorens that recruits skimen, bootfitters and sales staff each winter, with staff accommodation in the resort.",
  "socials": {},
  "scrape": {
   "mode": "auto"
  }
 },
 {
  "id": "setam-val-thorens",
  "name": "SETAM Val Thorens",
  "type": "ski resort",
  "website": "https://www.valthorens.com",
  "careersUrl": "",
  "resorts": [
   "Val Thorens"
  ],
  "country": "France",
  "description": "Lift company (SETAM) operating the Val Thorens ski area.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "chalet-chardons",
  "name": "Chalet Chardons",
  "type": "chalet company",
  "website": "https://www.chaletchardons.com",
  "careersUrl": "https://www.chaletchardons.com/recruitment/",
  "resorts": [
   "Tignes"
  ],
  "country": "France",
  "description": "Independent chalet company headquartered in Tignes Les Brévières, with 11 catered chalets in the Espace Killy and a team of around 40.",
  "socials": {},
  "scrape": {
   "mode": "auto"
  }
 },
 {
  "id": "white-horizon-chalets",
  "name": "White Horizon Chalets",
  "type": "chalet company",
  "website": "https://whitehorizonchalets.co.uk",
  "careersUrl": "https://www.whitehorizonchalets.co.uk/about-us/recruitment/",
  "resorts": [
   "Tignes"
  ],
  "country": "France",
  "description": "Catered chalet company in Tignes Les Brévières (Espace Killy) since 2005.",
  "socials": {},
  "scrape": {
   "mode": "auto"
  }
 },
 {
  "id": "tignes-spirit",
  "name": "Tignes Spirit",
  "type": "chalet company",
  "website": "https://www.tignes-spirit.com",
  "careersUrl": "",
  "resorts": [
   "Tignes",
   "Val d'Isère"
  ],
  "country": "France",
  "description": "Tignes company offering mobile ski and snowboard hire plus self-catered, chalet and seasonal accommodation in the Espace Killy.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "le-lavachet-bar-loop-bar",
  "name": "Le Lavachet Bar (Loop Bar)",
  "type": "hospitality",
  "website": "",
  "careersUrl": "",
  "resorts": [
   "Tignes"
  ],
  "country": "France",
  "description": "Après-ski bar in Tignes Le Lavachet.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "le-panoramic-tignes",
  "name": "Le Panoramic Tignes",
  "type": "hospitality",
  "website": "",
  "careersUrl": "",
  "resorts": [
   "Tignes"
  ],
  "country": "France",
  "description": "Mountain restaurant at the top of the Grande Motte funicular in Tignes.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "hotel-le-levanna",
  "name": "Hôtel Le Lévanna",
  "type": "hotel",
  "website": "https://www.levanna.com",
  "careersUrl": "https://etincelles.com/postes-a-pourvoir/",
  "resorts": [
   "Tignes"
  ],
  "country": "France",
  "description": "Hotel in Tignes.",
  "socials": {},
  "scrape": {
   "mode": "auto"
  }
 },
 {
  "id": "hotel-les-suites-du-nevada",
  "name": "Hôtel Les Suites du Nevada",
  "type": "hotel",
  "website": "",
  "careersUrl": "",
  "resorts": [
   "Tignes"
  ],
  "country": "France",
  "description": "Five-star hotel in Tignes Val Claret.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "hotel-taj-i-mah",
  "name": "Hôtel Taj-I Mah",
  "type": "hotel",
  "website": "",
  "careersUrl": "",
  "resorts": [
   "Tignes"
  ],
  "country": "France",
  "description": "Five-star hotel in Tignes Le Lac.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "esf-tignes",
  "name": "ESF Tignes",
  "type": "ski school",
  "website": "https://www.esftignes.com",
  "careersUrl": "https://www.esftignes.com/recrutement/moniteur-monitrice/",
  "resorts": [
   "Tignes"
  ],
  "country": "France",
  "description": "Tignes branch of the École du Ski Français.",
  "socials": {},
  "scrape": {
   "mode": "auto"
  }
 },
 {
  "id": "evolution-2-tignes",
  "name": "Evolution 2 Tignes",
  "type": "ski school",
  "website": "https://evolution2.com/en/ski-school-tignes",
  "careersUrl": "",
  "resorts": [
   "Tignes"
  ],
  "country": "France",
  "description": "Tignes school of the Evolution 2 network, which started in Tignes.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "precision-ski",
  "name": "Precision Ski",
  "type": "ski shop",
  "website": "",
  "careersUrl": "",
  "resorts": [
   "Tignes",
   "Val d'Isère",
   "La Rosière"
  ],
  "country": "France",
  "description": "Ski rental and shop company with stores in Tignes, Val d'Isère and La Rosière.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "tignes-developpement-stgm",
  "name": "Tignes Développement / STGM",
  "type": "ski resort",
  "website": "https://www.tignes.net",
  "careersUrl": "",
  "resorts": [
   "Tignes"
  ],
  "country": "France",
  "description": "Tignes resort and lift area.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "ski-famille",
  "name": "Ski Famille",
  "type": "chalet company",
  "website": "",
  "careersUrl": "",
  "resorts": [
   "Tignes",
   "Val Thorens",
   "La Plagne",
   "Les Menuires"
  ],
  "country": "France",
  "description": "",
  "socials": {},
  "scrape": null
 },
 {
  "id": "lo-terrachu",
  "name": "Lo Terrachu",
  "type": "hospitality",
  "website": "",
  "careersUrl": "",
  "resorts": [
   "Tignes"
  ],
  "country": "France",
  "description": "",
  "socials": {},
  "scrape": null
 },
 {
  "id": "happy-hours-bar",
  "name": "Happy Hours Bar",
  "type": "hospitality",
  "website": "https://happysbar.fr",
  "careersUrl": "",
  "resorts": [
   "Morzine",
   "Avoriaz"
  ],
  "country": "France",
  "description": "Après-ski bar next to the Ardent cable car below Avoriaz (Montriond), founded in 2010 as a small crêperie, known for its weekly We Are The Après parties.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "le-tremplin-morzine",
  "name": "Le Tremplin Morzine",
  "type": "hospitality",
  "website": "",
  "careersUrl": "",
  "resorts": [
   "Morzine"
  ],
  "country": "France",
  "description": "Bar at the foot of the Pleney slopes in Morzine.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "the-cavern-morzine",
  "name": "The Cavern Morzine",
  "type": "hospitality",
  "website": "",
  "careersUrl": "",
  "resorts": [
   "Morzine"
  ],
  "country": "France",
  "description": "Late bar in Morzine.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "bec-jaune",
  "name": "Bec Jaune",
  "type": "hospitality",
  "website": "",
  "careersUrl": "",
  "resorts": [
   "Morzine"
  ],
  "country": "France",
  "description": "Microbrewery and restaurant in Morzine.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "la-chaudanne",
  "name": "La Chaudanne",
  "type": "hospitality",
  "website": "",
  "careersUrl": "",
  "resorts": [
   "Morzine"
  ],
  "country": "France",
  "description": "Bar and restaurant in the centre of Morzine.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "mountain-mavericks",
  "name": "Mountain Mavericks",
  "type": "tour operator",
  "website": "https://mountainmavericks.co.uk",
  "careersUrl": "",
  "resorts": [
   "Morzine",
   "Les Gets"
  ],
  "country": "France",
  "description": "Independent ski travel company specialising in the Portes du Soleil.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "rude-chalets",
  "name": "Rude Chalets",
  "type": "chalet company",
  "website": "",
  "careersUrl": "",
  "resorts": [
   "Morzine"
  ],
  "country": "France",
  "description": "Catered chalet company in Morzine.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "treeline-chalets",
  "name": "Treeline Chalets",
  "type": "chalet company",
  "website": "https://treelinechalets.com",
  "careersUrl": "",
  "resorts": [
   "Morzine"
  ],
  "country": "France",
  "description": "Catered and self-catered chalet company in Morzine.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "chalet-morzine",
  "name": "Chalet Morzine",
  "type": "chalet company",
  "website": "https://www.chaletmorzine.com",
  "careersUrl": "",
  "resorts": [
   "Morzine"
  ],
  "country": "France",
  "description": "Chalet company in Morzine.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "pure-morzine",
  "name": "Pure Morzine",
  "type": "chalet company",
  "website": "https://www.puremorzine.com",
  "careersUrl": "https://www.puremorzine.com/jobs",
  "resorts": [
   "Morzine"
  ],
  "country": "France",
  "description": "Self-catered chalet and apartment accommodation company in Morzine.",
  "socials": {},
  "scrape": {
   "mode": "auto"
  }
 },
 {
  "id": "mountain-and-tradition",
  "name": "Mountain and Tradition",
  "type": "chalet company",
  "website": "https://www.chalets-lesgets.com",
  "careersUrl": "https://www.chalets-lesgets.com/jobs/index.php",
  "resorts": [
   "Les Gets"
  ],
  "country": "France",
  "description": "Les Gets chalet company recruiting English-speaking chalet hosts each winter for its catered chalets and central kitchen.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "firefly-collection",
  "name": "Firefly Collection",
  "type": "chalet company",
  "website": "https://www.firefly-collection.com",
  "careersUrl": "https://www.firefly-collection.com/about-us/careers/",
  "resorts": [
   "Les Gets"
  ],
  "country": "France",
  "description": "Luxury chalet collection in Les Gets.",
  "socials": {},
  "scrape": {
   "mode": "auto"
  }
 },
 {
  "id": "ski-basics",
  "name": "Ski Basics",
  "type": "chalet company",
  "website": "https://www.skibasics.com",
  "careersUrl": "",
  "resorts": [
   "Méribel"
  ],
  "country": "France",
  "description": "Chalet company with catered and self-catered chalets in Méribel.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "alpine-elements",
  "name": "Alpine Elements",
  "type": "tour operator",
  "website": "",
  "careersUrl": "",
  "resorts": [
   "Morzine",
   "Avoriaz",
   "Les Gets"
  ],
  "country": "France",
  "description": "",
  "socials": {},
  "scrape": null
 },
 {
  "id": "hotel-le-samoyede",
  "name": "Hôtel Le Samoyède",
  "type": "hotel",
  "website": "https://hotel-lesamoyede.com",
  "careersUrl": "https://hotel-lesamoyede.com/recrutement/",
  "resorts": [
   "Morzine"
  ],
  "country": "France",
  "description": "Hotel at the foot of the Pleney in Morzine.",
  "socials": {},
  "scrape": {
   "mode": "auto"
  }
 },
 {
  "id": "hotel-la-bergerie",
  "name": "Hôtel La Bergerie",
  "type": "hotel",
  "website": "https://www.hotel-bergerie.com",
  "careersUrl": "",
  "resorts": [
   "Morzine"
  ],
  "country": "France",
  "description": "Hotel in Morzine.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "les-gets-hotel-le-labrador",
  "name": "Les Gets Hôtel Le Labrador",
  "type": "hotel",
  "website": "https://www.labrador-hotel.com",
  "careersUrl": "",
  "resorts": [
   "Les Gets"
  ],
  "country": "France",
  "description": "Hotel in Les Gets.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "bass-morzine",
  "name": "BASS Morzine",
  "type": "ski school",
  "website": "https://www.bassmorzine.com",
  "careersUrl": "",
  "resorts": [
   "Morzine"
  ],
  "country": "France",
  "description": "British Alpine Ski & Snowboard School in Morzine.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "esf-morzine",
  "name": "ESF Morzine",
  "type": "ski school",
  "website": "",
  "careersUrl": "",
  "resorts": [
   "Morzine"
  ],
  "country": "France",
  "description": "Morzine branch of the École du Ski Français.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "esf-avoriaz",
  "name": "ESF Avoriaz",
  "type": "ski school",
  "website": "https://www.esf-avoriaz.com",
  "careersUrl": "",
  "resorts": [
   "Avoriaz"
  ],
  "country": "France",
  "description": "Avoriaz branch of the École du Ski Français.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "mint-snowboarding",
  "name": "Mint Snowboarding",
  "type": "ski school",
  "website": "",
  "careersUrl": "",
  "resorts": [
   "Morzine"
  ],
  "country": "France",
  "description": "",
  "socials": {},
  "scrape": null
 },
 {
  "id": "avoriaz-snowsports-alpine-elements",
  "name": "Avoriaz Snowsports / Alpine Elements",
  "type": "ski school",
  "website": "",
  "careersUrl": "",
  "resorts": [
   "Avoriaz"
  ],
  "country": "France",
  "description": "",
  "socials": {},
  "scrape": null
 },
 {
  "id": "serma-avoriaz-lifts",
  "name": "SERMA (Avoriaz lifts)",
  "type": "ski resort",
  "website": "",
  "careersUrl": "",
  "resorts": [
   "Avoriaz"
  ],
  "country": "France",
  "description": "Lift company operating the Avoriaz ski area.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "sagets-les-gets",
  "name": "SAGETS Les Gets",
  "type": "ski resort",
  "website": "https://www.lesgets.com",
  "careersUrl": "",
  "resorts": [
   "Les Gets"
  ],
  "country": "France",
  "description": "Lift company of Les Gets.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "alikats",
  "name": "AliKats",
  "type": "chalet company",
  "website": "",
  "careersUrl": "",
  "resorts": [
   "Morzine"
  ],
  "country": "France",
  "description": "",
  "socials": {},
  "scrape": null
 },
 {
  "id": "hunter-chalets",
  "name": "Hunter Chalets",
  "type": "chalet company",
  "website": "",
  "careersUrl": "",
  "resorts": [
   "Morzine",
   "Les Gets"
  ],
  "country": "France",
  "description": "",
  "socials": {},
  "scrape": null
 },
 {
  "id": "chilly-powder",
  "name": "Chilly Powder",
  "type": "chalet company",
  "website": "",
  "careersUrl": "",
  "resorts": [
   "Morzine"
  ],
  "country": "France",
  "description": "",
  "socials": {},
  "scrape": null
 },
 {
  "id": "more-mountain",
  "name": "More Mountain",
  "type": "chalet company",
  "website": "",
  "careersUrl": "",
  "resorts": [
   "Morzine"
  ],
  "country": "France",
  "description": "",
  "socials": {},
  "scrape": null
 },
 {
  "id": "skiology",
  "name": "Skiology",
  "type": "chalet company",
  "website": "",
  "careersUrl": "",
  "resorts": [
   "Morzine"
  ],
  "country": "France",
  "description": "",
  "socials": {},
  "scrape": null
 },
 {
  "id": "the-boutique-chalet-company",
  "name": "The Boutique Chalet Company",
  "type": "chalet company",
  "website": "",
  "careersUrl": "",
  "resorts": [
   "Morzine",
   "Les Gets",
   "Méribel"
  ],
  "country": "France",
  "description": "",
  "socials": {},
  "scrape": null
 },
 {
  "id": "fat-fox-lodge",
  "name": "Fat Fox Lodge",
  "type": "hotel",
  "website": "",
  "careersUrl": "",
  "resorts": [
   "Morzine"
  ],
  "country": "France",
  "description": "",
  "socials": {},
  "scrape": null
 },
 {
  "id": "the-nant-savoy",
  "name": "The Nant & Savoy",
  "type": "chalet company",
  "website": "",
  "careersUrl": "",
  "resorts": [
   "Morzine"
  ],
  "country": "France",
  "description": "",
  "socials": {},
  "scrape": null
 },
 {
  "id": "chamonix-all-year",
  "name": "Chamonix All Year",
  "type": "chalet company",
  "website": "https://chamonixallyear.com",
  "careersUrl": "https://chamonixallyear.com/about-us/chamonix-all-year-details/job-opportunities/",
  "resorts": [
   "Chamonix"
  ],
  "country": "France",
  "description": "Chalet and apartment company in Chamonix.",
  "socials": {},
  "scrape": {
   "mode": "auto"
  }
 },
 {
  "id": "collineige",
  "name": "Collineige",
  "type": "chalet company",
  "website": "https://www.collineige.com",
  "careersUrl": "",
  "resorts": [
   "Chamonix"
  ],
  "country": "France",
  "description": "Luxury chalet company in Chamonix.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "compagnie-du-mont-blanc",
  "name": "Compagnie du Mont-Blanc",
  "type": "ski resort",
  "website": "https://www.montblancnaturalresort.com",
  "careersUrl": "",
  "resorts": [
   "Chamonix"
  ],
  "country": "France",
  "description": "Lift company operating Chamonix Mont-Blanc's ski areas and the Aiguille du Midi.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "hotel-mont-blanc-chamonix",
  "name": "Hôtel Mont-Blanc Chamonix",
  "type": "hotel",
  "website": "https://www.hotelmontblancchamonix.com",
  "careersUrl": "",
  "resorts": [
   "Chamonix"
  ],
  "country": "France",
  "description": "Five-star hotel in the centre of Chamonix.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "le-hameau-albert-1er",
  "name": "Le Hameau Albert 1er",
  "type": "hotel",
  "website": "https://www.hameaualbert.fr",
  "careersUrl": "",
  "resorts": [
   "Chamonix"
  ],
  "country": "France",
  "description": "Hotel and Michelin-starred restaurant in Chamonix.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "hotel-les-aiglons",
  "name": "Hôtel Les Aiglons",
  "type": "hotel",
  "website": "https://www.aiglons.com",
  "careersUrl": "",
  "resorts": [
   "Chamonix"
  ],
  "country": "France",
  "description": "Hotel in Chamonix.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "grand-hotel-des-alpes",
  "name": "Grand Hôtel des Alpes",
  "type": "hotel",
  "website": "https://www.grandhoteldesalpes.com",
  "careersUrl": "",
  "resorts": [
   "Chamonix"
  ],
  "country": "France",
  "description": "Hotel in the centre of Chamonix.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "chambre-neuf",
  "name": "Chambre Neuf",
  "type": "hospitality",
  "website": "",
  "careersUrl": "",
  "resorts": [
   "Chamonix"
  ],
  "country": "France",
  "description": "Après-ski bar in Chamonix.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "elevation-1904",
  "name": "Elevation 1904",
  "type": "hospitality",
  "website": "",
  "careersUrl": "",
  "resorts": [
   "Chamonix"
  ],
  "country": "France",
  "description": "Bar opposite Chamonix railway station.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "mbc-micro-brasserie-de-chamonix",
  "name": "MBC (Micro Brasserie de Chamonix)",
  "type": "hospitality",
  "website": "https://www.mbchx.com",
  "careersUrl": "",
  "resorts": [
   "Chamonix"
  ],
  "country": "France",
  "description": "Micro-brewery, bar and restaurant in Chamonix.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "esf-chamonix",
  "name": "ESF Chamonix",
  "type": "ski school",
  "website": "https://www.esf-chamonix.com",
  "careersUrl": "",
  "resorts": [
   "Chamonix"
  ],
  "country": "France",
  "description": "Chamonix branch of the École du Ski Français.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "compagnie-des-guides-de-chamonix",
  "name": "Compagnie des Guides de Chamonix",
  "type": "activities",
  "website": "https://www.chamonix-guides.com",
  "careersUrl": "",
  "resorts": [
   "Chamonix"
  ],
  "country": "France",
  "description": "Mountain guides' company in Chamonix.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "snell-sports",
  "name": "Snell Sports",
  "type": "ski shop",
  "website": "https://www.snellsports.com",
  "careersUrl": "",
  "resorts": [
   "Chamonix"
  ],
  "country": "France",
  "description": "Ski shop in Chamonix.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "the-lodge-verbier",
  "name": "The Lodge Verbier",
  "type": "chalet company",
  "website": "https://www.virginlimitededition.com/the-lodge/",
  "careersUrl": "https://www.virginlimitededition.com/careers/",
  "resorts": [
   "Verbier"
  ],
  "country": "Switzerland",
  "description": "Virgin Limited Edition's staffed luxury chalet in Verbier.",
  "socials": {},
  "scrape": {
   "mode": "auto"
  }
 },
 {
  "id": "european-snowsport",
  "name": "European Snowsport",
  "type": "ski school",
  "website": "https://europeansnowsport.com",
  "careersUrl": "https://europeansnowsport.com/work-for-european-snowsport/",
  "resorts": [
   "Verbier",
   "Morzine"
  ],
  "country": "Switzerland",
  "description": "Ski and snowboard school in Verbier with British, Swiss and other instructors.",
  "socials": {},
  "scrape": {
   "mode": "auto"
  }
 },
 {
  "id": "altitude-ski-school",
  "name": "Altitude Ski School",
  "type": "ski school",
  "website": "https://www.altitudeskischool.com",
  "careersUrl": "https://www.altitudeskischool.com/recruitment/",
  "resorts": [
   "Verbier"
  ],
  "country": "Switzerland",
  "description": "Ski and snowboard school in Verbier.",
  "socials": {},
  "scrape": {
   "mode": "auto"
  }
 },
 {
  "id": "la-fantastique",
  "name": "La Fantastique",
  "type": "ski school",
  "website": "",
  "careersUrl": "",
  "resorts": [
   "Verbier"
  ],
  "country": "Switzerland",
  "description": "Ski school in Verbier.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "hotel-nevai",
  "name": "Hôtel Nevaï",
  "type": "hotel",
  "website": "",
  "careersUrl": "",
  "resorts": [
   "Verbier"
  ],
  "country": "Switzerland",
  "description": "Hotel in Verbier.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "farinet-verbier",
  "name": "Farinet Verbier",
  "type": "hotel",
  "website": "https://www.hotelfarinet.com",
  "careersUrl": "",
  "resorts": [
   "Verbier"
  ],
  "country": "Switzerland",
  "description": "Hotel and après-ski bar in the centre of Verbier.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "hotel-cordee-des-alpes",
  "name": "Hôtel Cordée des Alpes",
  "type": "hotel",
  "website": "https://www.kvhotels.com/fr/hotel-la-cordee-des-alpes/",
  "careersUrl": "",
  "resorts": [
   "Verbier"
  ],
  "country": "Switzerland",
  "description": "Hotel in Verbier.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "w-verbier",
  "name": "W Verbier",
  "type": "hotel",
  "website": "",
  "careersUrl": "",
  "resorts": [
   "Verbier"
  ],
  "country": "Switzerland",
  "description": "Marriott W hotel in Verbier.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "le-rouge-verbier",
  "name": "Le Rouge Verbier",
  "type": "hospitality",
  "website": "",
  "careersUrl": "",
  "resorts": [
   "Verbier"
  ],
  "country": "Switzerland",
  "description": "Restaurant and bar on the slopes of Verbier.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "coco-club-verbier",
  "name": "Coco Club Verbier",
  "type": "hospitality",
  "website": "",
  "careersUrl": "",
  "resorts": [
   "Verbier"
  ],
  "country": "Switzerland",
  "description": "Nightclub in Verbier.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "pub-mont-fort",
  "name": "Pub Mont Fort",
  "type": "hospitality",
  "website": "https://www.pubmontfort.com",
  "careersUrl": "",
  "resorts": [
   "Verbier"
  ],
  "country": "Switzerland",
  "description": "Pub in Verbier.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "powder-byrne",
  "name": "Powder Byrne",
  "type": "tour operator",
  "website": "",
  "careersUrl": "",
  "resorts": [
   "Verbier"
  ],
  "country": "Switzerland",
  "description": "",
  "socials": {},
  "scrape": null
 },
 {
  "id": "verbier-exclusive",
  "name": "Verbier Exclusive",
  "type": "chalet company",
  "website": "",
  "careersUrl": "",
  "resorts": [
   "Verbier"
  ],
  "country": "Switzerland",
  "description": "",
  "socials": {},
  "scrape": null
 },
 {
  "id": "televerbier",
  "name": "Téléverbier",
  "type": "ski resort",
  "website": "",
  "careersUrl": "",
  "resorts": [
   "Verbier"
  ],
  "country": "Switzerland",
  "description": "",
  "socials": {},
  "scrape": null
 },
 {
  "id": "performance-verbier",
  "name": "Performance Verbier",
  "type": "chalet company",
  "website": "",
  "careersUrl": "",
  "resorts": [
   "Verbier"
  ],
  "country": "Switzerland",
  "description": "",
  "socials": {},
  "scrape": null
 },
 {
  "id": "petit-verbier",
  "name": "Petit Verbier",
  "type": "chalet company",
  "website": "",
  "careersUrl": "",
  "resorts": [
   "Verbier"
  ],
  "country": "Switzerland",
  "description": "",
  "socials": {},
  "scrape": null
 },
 {
  "id": "arlberger-bergbahnen",
  "name": "Arlberger Bergbahnen",
  "type": "ski resort",
  "website": "https://www.arlbergerbergbahnen.com",
  "careersUrl": "https://www.arlbergerbergbahnen.com/de/jobs/",
  "resorts": [
   "St Anton"
  ],
  "country": "Austria",
  "description": "Lift company of St. Anton am Arlberg, recruiting lift, piste and other seasonal staff.",
  "socials": {},
  "scrape": {
   "mode": "auto"
  }
 },
 {
  "id": "mooserwirt",
  "name": "Mooserwirt",
  "type": "hospitality",
  "website": "https://www.mooserwirt.at",
  "careersUrl": "",
  "resorts": [
   "St Anton"
  ],
  "country": "Austria",
  "description": "Après-ski bar and hut on the slopes above St. Anton am Arlberg.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "krazy-kanguruh",
  "name": "Krazy Kanguruh",
  "type": "hospitality",
  "website": "https://www.krazykanguruh.com",
  "careersUrl": "https://www.krazykanguruh.com/jobs/",
  "resorts": [
   "St Anton"
  ],
  "country": "Austria",
  "description": "Après-ski bar on the home run above St. Anton am Arlberg.",
  "socials": {},
  "scrape": {
   "mode": "auto"
  }
 },
 {
  "id": "hotel-ullrhaus",
  "name": "Hotel Ullrhaus",
  "type": "hotel",
  "website": "https://www.ullrhaus.at",
  "careersUrl": "https://www.ullrhaus.at/de/jobs/",
  "resorts": [
   "St Anton"
  ],
  "country": "Austria",
  "description": "Four-star superior hotel in the centre of St. Anton am Arlberg with the Michelin-starred Ullrs Wine & Dine restaurant.",
  "socials": {},
  "scrape": {
   "mode": "auto"
  }
 },
 {
  "id": "das-bergschlossl",
  "name": "Das Bergschlössl",
  "type": "hotel",
  "website": "https://www.bergschloessl.at",
  "careersUrl": "",
  "resorts": [
   "St Anton"
  ],
  "country": "Austria",
  "description": "Boutique hotel in the centre of St. Anton am Arlberg, on the piste, with the Basecamp bar.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "hotel-schwarzer-adler-st-anton",
  "name": "Hotel Schwarzer Adler St. Anton",
  "type": "hotel",
  "website": "https://www.schwarzeradler.com",
  "careersUrl": "",
  "resorts": [
   "St Anton"
  ],
  "country": "Austria",
  "description": "Hotel in the heart of St. Anton am Arlberg, built in 1570, with around 70 staff across summer and winter seasons.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "hotel-tannenhof-st-anton",
  "name": "Hotel Tannenhof St. Anton",
  "type": "hotel",
  "website": "https://www.hoteltannenhof.net",
  "careersUrl": "https://www.hoteltannenhof.net/information/karriere/",
  "resorts": [
   "St Anton"
  ],
  "country": "Austria",
  "description": "Hotel in St. Anton am Arlberg.",
  "socials": {},
  "scrape": {
   "mode": "auto"
  }
 },
 {
  "id": "hotel-raffl-s-st-antoner-hof",
  "name": "Hotel Raffl's St. Antoner Hof",
  "type": "hotel",
  "website": "https://www.antonerhof.at",
  "careersUrl": "",
  "resorts": [
   "St Anton"
  ],
  "country": "Austria",
  "description": "Hotel in St. Anton am Arlberg.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "arlberg-hospiz-hotel",
  "name": "Arlberg Hospiz Hotel",
  "type": "hotel",
  "website": "https://www.arlberghospiz.at",
  "careersUrl": "",
  "resorts": [
   "St Anton"
  ],
  "country": "Austria",
  "description": "Hotel in St. Christoph am Arlberg.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "skischule-arlberg",
  "name": "Skischule Arlberg",
  "type": "ski school",
  "website": "",
  "careersUrl": "",
  "resorts": [
   "St Anton"
  ],
  "country": "Austria",
  "description": "Ski school in St. Anton am Arlberg, founded by Hannes Schneider.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "sport-alber",
  "name": "Sport Alber",
  "type": "ski shop",
  "website": "https://www.albersport.com",
  "careersUrl": "",
  "resorts": [
   "St Anton"
  ],
  "country": "Austria",
  "description": "Sports shop and rental chain in St. Anton am Arlberg.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "intersport-arlberg",
  "name": "Intersport Arlberg",
  "type": "ski shop",
  "website": "https://www.intersport-arlberg.com",
  "careersUrl": "https://www.intersport-arlberg.com/de/work-life/jobs-karriere/",
  "resorts": [
   "St Anton"
  ],
  "country": "Austria",
  "description": "Sport and rental shops in St. Anton am Arlberg.",
  "socials": {},
  "scrape": {
   "mode": "auto"
  }
 },
 {
  "id": "vaya-st-anton",
  "name": "VAYA St. Anton",
  "type": "hotel",
  "website": "",
  "careersUrl": "",
  "resorts": [
   "St Anton"
  ],
  "country": "Austria",
  "description": "VAYA Group apartment hotel in St. Anton am Arlberg.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "seiblishof",
  "name": "Seiblishof",
  "type": "hotel",
  "website": "https://jobs.seiblishof.com",
  "careersUrl": "https://jobs.seiblishof.com/",
  "resorts": [
   "Ischgl"
  ],
  "country": "Austria",
  "description": "Four-star superior hotel in the Paznaun (Ischgl) recruiting reception, service and kitchen staff for the winter season, with staff rooms and Ischgl crew card benefits.",
  "socials": {},
  "scrape": {
   "mode": "auto"
  }
 },
 {
  "id": "hotel-seespitz-ischgl",
  "name": "Hotel Seespitz Ischgl",
  "type": "hotel",
  "website": "https://www.seespitz-ischgl.com",
  "careersUrl": "https://www.seespitz-ischgl.com/jobs-ischgl",
  "resorts": [
   "Ischgl"
  ],
  "country": "Austria",
  "description": "Hotel in Ischgl with winter-season roles in housekeeping, kitchen, restaurant, bar and reception.",
  "socials": {},
  "scrape": {
   "mode": "auto"
  }
 },
 {
  "id": "hotel-solaria-ischgl",
  "name": "Hotel Solaria Ischgl",
  "type": "hotel",
  "website": "https://www.solaria.at",
  "careersUrl": "https://www.solaria.at/de/job-ischgl/",
  "resorts": [
   "Ischgl"
  ],
  "country": "Austria",
  "description": "Four-star superior hotel in Ischgl recruiting kitchen and service staff from mid-November.",
  "socials": {},
  "scrape": {
   "mode": "auto"
  }
 },
 {
  "id": "trofana-royal",
  "name": "Trofana Royal",
  "type": "hotel",
  "website": "https://www.trofana-royal.at",
  "careersUrl": "",
  "resorts": [
   "Ischgl"
  ],
  "country": "Austria",
  "description": "Five-star hotel in Ischgl.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "hotel-tirol-ischgl",
  "name": "Hotel Tirol Ischgl",
  "type": "hotel",
  "website": "https://www.tirol-ischgl.at",
  "careersUrl": "https://tirol-ischgl-team.at/offene-stellen/",
  "resorts": [
   "Ischgl"
  ],
  "country": "Austria",
  "description": "Four-star alpin spa hotel in Ischgl running winter (late November to early May) and summer seasons.",
  "socials": {},
  "scrape": {
   "mode": "auto"
  }
 },
 {
  "id": "bergbahn-ag-kitzbuhel-kitzski",
  "name": "Bergbahn AG Kitzbühel (KitzSki)",
  "type": "ski resort",
  "website": "https://www.kitzski.at",
  "careersUrl": "",
  "resorts": [
   "Kitzbühel"
  ],
  "country": "Austria",
  "description": "Lift company of Kitzbühel, recruiting lift staff and other roles for the winter season.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "stock-resort",
  "name": "Stock Resort",
  "type": "hotel",
  "website": "https://www.stock.at",
  "careersUrl": "https://www.stock.at/en/stock-team/job-market/",
  "resorts": [
   "Mayrhofen"
  ],
  "country": "Austria",
  "description": "Five-star hotel in Finkenberg in the Zillertal, near Mayrhofen.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "das-central-solden",
  "name": "Das Central Sölden",
  "type": "hotel",
  "website": "https://www.central-soelden.com",
  "careersUrl": "https://central.onboard.org/de/jobs",
  "resorts": [
   "Sölden"
  ],
  "country": "Austria",
  "description": "Five-star hotel in the centre of Sölden in the Ötztal, run by Skiliftgesellschaft Sölden-Hochsölden, with several restaurants including a wine bar, a fondue cellar and a traditional Wirtshaus.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "hotel-alpenfriede-hochsolden",
  "name": "Hotel Alpenfriede Hochsölden",
  "type": "hotel",
  "website": "https://www.hotel-alpenfriede.at",
  "careersUrl": "https://www.hotel-alpenfriede.at/karriere/",
  "resorts": [
   "Sölden"
  ],
  "country": "Austria",
  "description": "Family-run four-star ski hotel at 2,000 m above Sölden, run by the same family for three generations.",
  "socials": {},
  "scrape": {
   "mode": "auto"
  }
 },
 {
  "id": "hotel-edelweiss-gurgl",
  "name": "Hotel Edelweiss & Gurgl",
  "type": "hotel",
  "website": "https://www.edelweiss-gurgl.com",
  "careersUrl": "https://www.edelweiss-gurgl.com/en/staff-vacancies",
  "resorts": [
   "Obergurgl"
  ],
  "country": "Austria",
  "description": "Hotel in Obergurgl.",
  "socials": {},
  "scrape": {
   "mode": "auto"
  }
 },
 {
  "id": "stubaier-gletscher",
  "name": "Stubaier Gletscher",
  "type": "ski resort",
  "website": "https://www.stubaier-gletscher.com",
  "careersUrl": "https://www.stubaier-gletscher.com/jobboerse/",
  "resorts": [
   "Stubai"
  ],
  "country": "Austria",
  "description": "Lift company of the Stubai Glacier ski area.",
  "socials": {},
  "scrape": {
   "mode": "auto"
  }
 },
 {
  "id": "pitztaler-gletscherbahn",
  "name": "Pitztaler Gletscherbahn",
  "type": "ski resort",
  "website": "https://www.pitztaler-gletscher.at",
  "careersUrl": "https://www.pitztaler-gletscher.at/jobs",
  "resorts": [
   "Pitztal"
  ],
  "country": "Austria",
  "description": "Lift company of the Pitztal Glacier ski area.",
  "socials": {},
  "scrape": {
   "mode": "auto"
  }
 },
 {
  "id": "serfaus-fiss-ladis",
  "name": "Serfaus-Fiss-Ladis",
  "type": "ski resort",
  "website": "https://www.serfaus-fiss-ladis.at",
  "careersUrl": "https://www.serfaus-fiss-ladis.at/en/service/working-in-sfl/jobs",
  "resorts": [
   "Serfaus"
  ],
  "country": "Austria",
  "description": "Ski area and lift company of Serfaus-Fiss-Ladis.",
  "socials": {},
  "scrape": {
   "mode": "auto"
  }
 },
 {
  "id": "hochzeiger-bergbahnen",
  "name": "Hochzeiger Bergbahnen",
  "type": "ski resort",
  "website": "https://www.hochzeiger.com",
  "careersUrl": "https://www.hochzeiger.com/de/stellenabgebote-hochzeiger-bergbahnen.html",
  "resorts": [
   "Pitztal"
  ],
  "country": "Austria",
  "description": "Lift company of the Hochzeiger ski area in the Pitztal.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "hotel-gotthard-lech",
  "name": "Hotel Gotthard Lech",
  "type": "hotel",
  "website": "https://www.gotthard.at",
  "careersUrl": "https://www.gotthard.at/info-service/jobs-freie-stelle-gastronomie/",
  "resorts": [
   "Lech"
  ],
  "country": "Austria",
  "description": "Hotel in Lech am Arlberg.",
  "socials": {},
  "scrape": {
   "mode": "auto"
  }
 },
 {
  "id": "burg-hotel-oberlech",
  "name": "Burg Hotel Oberlech",
  "type": "hotel",
  "website": "https://www.burghotel-lech.com",
  "careersUrl": "https://www.burghotel-lech.com/de/karriere/",
  "resorts": [
   "Lech"
  ],
  "country": "Austria",
  "description": "Hotel in Oberlech above Lech am Arlberg.",
  "socials": {},
  "scrape": {
   "mode": "auto"
  }
 },
 {
  "id": "krallerhof",
  "name": "Krallerhof",
  "type": "hotel",
  "website": "https://www.krallerhof.com",
  "careersUrl": "https://jobs-krallerhofbetriebe.com/",
  "resorts": [
   "Leogang"
  ],
  "country": "Austria",
  "description": "Hotel in Leogang with its own jobs site.",
  "socials": {},
  "scrape": {
   "mode": "auto"
  }
 },
 {
  "id": "puradies-leogang",
  "name": "Puradies Leogang",
  "type": "hotel",
  "website": "https://www.puradies.com",
  "careersUrl": "https://www.puradies.com/team/offene-stellen.html",
  "resorts": [
   "Leogang"
  ],
  "country": "Austria",
  "description": "Hotel and chalets in Leogang.",
  "socials": {},
  "scrape": {
   "mode": "auto"
  }
 },
 {
  "id": "explorer-hotels",
  "name": "Explorer Hotels",
  "type": "hotel",
  "website": "https://www.explorer-hotels.com",
  "careersUrl": "https://www.explorer-hotels.com/jobs/",
  "resorts": [
   "Austria"
  ],
  "country": "Austria",
  "description": "Hotel group with sport hotels in Austrian and German mountain resorts.",
  "socials": {},
  "scrape": {
   "mode": "auto"
  }
 },
 {
  "id": "alpenresort-schwarz",
  "name": "Alpenresort Schwarz",
  "type": "hotel",
  "website": "https://www.schwarz.at",
  "careersUrl": "https://www.schwarz.at/das-alpenresort/jobs",
  "resorts": [
   "Mieming"
  ],
  "country": "Austria",
  "description": "Five-star resort hotel in Mieming, Tyrol.",
  "socials": {},
  "scrape": {
   "mode": "auto"
  }
 },
 {
  "id": "aqua-dome",
  "name": "Aqua Dome",
  "type": "hotel",
  "website": "https://www.aqua-dome.at",
  "careersUrl": "https://www.aqua-dome.at/de/jobs/",
  "resorts": [
   "Längenfeld"
  ],
  "country": "Austria",
  "description": "Thermal spa hotel in Längenfeld, Ötztal.",
  "socials": {},
  "scrape": {
   "mode": "auto"
  }
 },
 {
  "id": "follow-me-kuhtai",
  "name": "Follow me Kühtai",
  "type": "ski school",
  "website": "https://www.follow-me.at",
  "careersUrl": "https://www.follow-me.at/informationen/unser-team-dein-job/",
  "resorts": [
   "Kühtai"
  ],
  "country": "Austria",
  "description": "Ski school in Kühtai recruiting ski and snowboard instructors and office staff for the winter season.",
  "socials": {},
  "scrape": {
   "mode": "auto"
  }
 },
 {
  "id": "hotel-zentrum-solden",
  "name": "Hotel Zentrum Sölden",
  "type": "hotel",
  "website": "https://www.hotel-zentrum-soelden.at",
  "careersUrl": "",
  "resorts": [
   "Sölden"
  ],
  "country": "Austria",
  "description": "Hotel in Sölden.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "hotel-unterschwarzachhof",
  "name": "Hotel Unterschwarzachhof",
  "type": "hotel",
  "website": "",
  "careersUrl": "",
  "resorts": [
   "Saalbach"
  ],
  "country": "Austria",
  "description": "",
  "socials": {},
  "scrape": null
 },
 {
  "id": "kronenhof-pontresina",
  "name": "Kronenhof Pontresina",
  "type": "hotel",
  "website": "https://www.kronenhof.com",
  "careersUrl": "https://careers.kronenhof.com/en/vacancies",
  "resorts": [
   "St. Moritz"
  ],
  "country": "Switzerland",
  "description": "Five-star grand hotel in Pontresina near St. Moritz, with its own careers portal.",
  "socials": {},
  "scrape": {
   "mode": "auto"
  }
 },
 {
  "id": "tschuggen-collection",
  "name": "Tschuggen Collection",
  "type": "hotel",
  "website": "https://tschuggencollection.ch",
  "careersUrl": "https://tschuggencollection.ch/en/careers",
  "resorts": [
   "Arosa",
   "St. Moritz"
  ],
  "country": "Switzerland",
  "description": "Swiss hotel group including the Tschuggen Grand Hotel and Valsana in Arosa and the Carlton in St. Moritz.",
  "socials": {},
  "scrape": {
   "mode": "auto"
  }
 },
 {
  "id": "riffelalp-resort",
  "name": "Riffelalp Resort",
  "type": "hotel",
  "website": "https://www.riffelalp.com",
  "careersUrl": "https://www.riffelalp.com/en/careers/",
  "resorts": [
   "Zermatt"
  ],
  "country": "Switzerland",
  "description": "Resort hotel at 2,222 m above Zermatt.",
  "socials": {},
  "scrape": {
   "mode": "auto"
  }
 },
 {
  "id": "grand-hotel-zermatterhof",
  "name": "Grand Hotel Zermatterhof",
  "type": "hotel",
  "website": "https://www.zermatterhof.ch",
  "careersUrl": "https://www.zermatterhof.ch/careers/?lang=de",
  "resorts": [
   "Zermatt"
  ],
  "country": "Switzerland",
  "description": "Five-star hotel in the heart of Zermatt that has welcomed guests since 1879, part of Zermatt Hospitality Group; hires reception, service, kitchen and spa staff for the winter season.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "elysian-collection",
  "name": "Elysian Collection",
  "type": "chalet company",
  "website": "",
  "careersUrl": "https://elysiancollection.com/employment",
  "resorts": [
   "Zermatt"
  ],
  "country": "Switzerland",
  "description": "",
  "socials": {},
  "scrape": null
 },
 {
  "id": "bergbahnen-adelboden-lenk",
  "name": "Bergbahnen Adelboden-Lenk",
  "type": "ski resort",
  "website": "https://www.adelboden-lenk.ch",
  "careersUrl": "https://www.adelboden-lenk.ch/jobs",
  "resorts": [
   "Adelboden"
  ],
  "country": "Switzerland",
  "description": "Ski area and lift companies of Adelboden and Lenk.",
  "socials": {},
  "scrape": {
   "mode": "auto"
  }
 },
 {
  "id": "nv-remontees-mecaniques",
  "name": "NV Remontées Mécaniques",
  "type": "ski resort",
  "website": "https://nvrm.ch",
  "careersUrl": "https://nvrm.ch/offres-demploi/",
  "resorts": [
   "Nendaz"
  ],
  "country": "Switzerland",
  "description": "Lift company of Nendaz and Veysonnaz in the 4 Vallées.",
  "socials": {},
  "scrape": {
   "mode": "auto"
  }
 },
 {
  "id": "chalet-royalp",
  "name": "Chalet RoyAlp",
  "type": "hotel",
  "website": "https://www.royalp.ch",
  "careersUrl": "https://www.royalp.ch/hiver/recrutement",
  "resorts": [
   "Villars"
  ],
  "country": "Switzerland",
  "description": "Hotel and spa in Villars-sur-Ollon.",
  "socials": {},
  "scrape": {
   "mode": "auto"
  }
 },
 {
  "id": "le-grand-bellevue",
  "name": "Le Grand Bellevue",
  "type": "hotel",
  "website": "https://bellevue-gstaad.ch",
  "careersUrl": "https://bellevue-gstaad.ch/careers/",
  "resorts": [
   "Gstaad"
  ],
  "country": "Switzerland",
  "description": "Five-star hotel in Gstaad.",
  "socials": {},
  "scrape": {
   "mode": "auto"
  }
 },
 {
  "id": "huus-gstaad",
  "name": "Huus Gstaad",
  "type": "hotel",
  "website": "https://www.huusgstaad.com",
  "careersUrl": "",
  "resorts": [
   "Gstaad"
  ],
  "country": "Switzerland",
  "description": "Hotel in Saanen-Gstaad.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "ultima-collection",
  "name": "Ultima Collection",
  "type": "hotel",
  "website": "https://www.ultimacollection.com",
  "careersUrl": "https://www.ultimacollection.com/careers",
  "resorts": [
   "Gstaad",
   "Crans-Montana",
   "Courchevel"
  ],
  "country": "Switzerland",
  "description": "Luxury hotel and residence group with properties in Gstaad, Crans-Montana and Courchevel.",
  "socials": {},
  "scrape": {
   "mode": "auto"
  }
 },
 {
  "id": "park-gstaad",
  "name": "Park Gstaad",
  "type": "hotel",
  "website": "https://www.parkgstaad.ch",
  "careersUrl": "",
  "resorts": [
   "Gstaad"
  ],
  "country": "Switzerland",
  "description": "Five-star hotel in Gstaad.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "crystal-ski",
  "name": "Crystal Ski",
  "type": "tour operator",
  "website": "https://www.crystalski.co.uk",
  "careersUrl": "",
  "resorts": [],
  "country": "United Kingdom",
  "description": "TUI's UK ski holiday brand.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "inghams",
  "name": "Inghams",
  "type": "tour operator",
  "website": "",
  "careersUrl": "",
  "resorts": [
   "Val d'Isère",
   "Méribel",
   "Courchevel",
   "Tignes",
   "St Anton",
   "Morzine",
   "Zermatt"
  ],
  "country": "United Kingdom",
  "description": "",
  "socials": {},
  "scrape": null
 },
 {
  "id": "le-collectionist",
  "name": "Le Collectionist",
  "type": "chalet company",
  "website": "https://www.lecollectionist.com",
  "careersUrl": "",
  "resorts": [
   "Courchevel",
   "Méribel",
   "Val d'Isère",
   "Megève",
   "Verbier"
  ],
  "country": "France",
  "description": "Luxury villa and chalet rental company with staffed chalets in Alpine resorts.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "ski-weekender",
  "name": "Ski Weekender",
  "type": "chalet company",
  "website": "https://www.skiweekender.com",
  "careersUrl": "https://www.skiweekender.com/about-us/ski-jobs-seasonal",
  "resorts": [],
  "country": "France",
  "description": "Ski weekend company recruiting chalet staff for its French Alps chalets.",
  "socials": {},
  "scrape": {
   "mode": "auto"
  }
 },
 {
  "id": "mercury-alpine-chalets",
  "name": "Mercury Alpine Chalets",
  "type": "chalet company",
  "website": "https://www.mercuryalpinechalets.com",
  "careersUrl": "https://www.mercuryalpinechalets.com/work-for-us",
  "resorts": [
   "Les Menuires"
  ],
  "country": "France",
  "description": "Luxury chalet company in Saint-Martin-de-Belleville (Three Valleys) recruiting chalet chefs, hosts and resort assistants for the winter season.",
  "socials": {},
  "scrape": {
   "mode": "auto"
  }
 },
 {
  "id": "ski-floralie",
  "name": "Ski Floralie",
  "type": "chalet company",
  "website": "https://www.skifloralie.com",
  "careersUrl": "https://www.skifloralie.com/work-for-us/",
  "resorts": [
   "Les Menuires"
  ],
  "country": "France",
  "description": "Luxury catered chalet in St Martin de Belleville with access to the Three Valleys.",
  "socials": {},
  "scrape": {
   "mode": "auto"
  }
 },
 {
  "id": "interski",
  "name": "Interski",
  "type": "tour operator",
  "website": "",
  "careersUrl": "",
  "resorts": [
   "Pila",
   "La Thuile"
  ],
  "country": "Italy",
  "description": "",
  "socials": {},
  "scrape": null
 },
 {
  "id": "neilson",
  "name": "Neilson",
  "type": "tour operator",
  "website": "",
  "careersUrl": "",
  "resorts": [],
  "country": "United Kingdom",
  "description": "",
  "socials": {},
  "scrape": null
 },
 {
  "id": "mark-warner",
  "name": "Mark Warner",
  "type": "tour operator",
  "website": "",
  "careersUrl": "",
  "resorts": [
   "Tignes"
  ],
  "country": "United Kingdom",
  "description": "",
  "socials": {},
  "scrape": null
 },
 {
  "id": "ucpa",
  "name": "Ucpa",
  "type": "tour operator",
  "website": "",
  "careersUrl": "",
  "resorts": [],
  "country": "France",
  "description": "",
  "socials": {},
  "scrape": null
 },
 {
  "id": "ski-miquel",
  "name": "Ski Miquel",
  "type": "tour operator",
  "website": "",
  "careersUrl": "",
  "resorts": [],
  "country": "Spain",
  "description": "",
  "socials": {},
  "scrape": null
 },
 {
  "id": "554-family",
  "name": "554 Family",
  "type": "hospitality",
  "website": "https://554family.com",
  "careersUrl": "https://554family.com/recrutement/",
  "resorts": [
   "Val d'Isère"
  ],
  "country": "France",
  "description": "Val d'Isère hospitality group whose recruitment page covers the bar Les Tontons in La Daille, L'Avancher hotel and lodge, and Jami Delivery, with seasonal kitchen, bar, service and hotel roles.",
  "socials": {},
  "scrape": {
   "mode": "pages",
   "titleFrom": "page",
   "scope": "ski-employer"
  }
 },
 {
  "id": "bergbahnen-solden",
  "name": "Bergbahnen Sölden",
  "type": "ski resort",
  "website": "https://bergbahnen.soelden.com",
  "careersUrl": "https://bergbahnen.soelden.com/jobs",
  "resorts": [
   "Sölden"
  ],
  "country": "Austria",
  "description": "Lift company of the Sölden ski area in the Ötztal, including the Rettenbach and Tiefenbach glaciers, with partner area Hochoetz; hires lift, piste, ticket-office and mountain-restaurant staff each winter.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "vaya",
  "name": "VAYA",
  "type": "hotel",
  "website": "",
  "careersUrl": "https://vaya.onboard.org/jobs",
  "resorts": [
   "Kühtai",
   "Obergurgl",
   "Nauders",
   "Galtür",
   "Fieberbrunn",
   "Saalbach",
   "St Anton",
   "Seefeld"
  ],
  "country": "Austria",
  "description": "Austrian hotel group with apartment and resort hotels in ski villages including Kühtai, Nauders, Obergurgl (The Crystal), Galtür, Fieberbrunn, Saalbach, St. Anton and Seefeld; offers free staff accommodation.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "hotel-goldener-berg",
  "name": "Hotel Goldener Berg",
  "type": "hotel",
  "website": "https://goldenerberg.at",
  "careersUrl": "https://goldenerberg.onboard.org/en/career",
  "resorts": [
   "Lech"
  ],
  "country": "Austria",
  "description": "Four-star superior hotel on the sunny Oberlech plateau above Lech am Arlberg, describing itself as a holistic selfcare hotel; recruits service, reception and kitchen staff on season or year contracts.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "snow-space-salzburg",
  "name": "Snow Space Salzburg",
  "type": "ski resort",
  "website": "https://www.snow-space.com",
  "careersUrl": "https://snow-space.onboard.org/en/career",
  "resorts": [
   "Flachau"
  ],
  "country": "Austria",
  "description": "Lift company of the Snow Space Salzburg ski area linking Flachau, Wagrain and St. Johann-Alpendorf in Ski amadé, with about 120 km of pistes and 45 lifts; hires lift staff each winter.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "schlosshotel-kitzbuhel",
  "name": "Schlosshotel Kitzbühel",
  "type": "hotel",
  "website": "https://www.schlosshotel-kitzbuehel.com",
  "careersUrl": "https://schlosshotelkitzbuehel.onboard.org/jobs",
  "resorts": [
   "Kitzbühel"
  ],
  "country": "Austria",
  "description": "Luxury hotel at Ried Kaps in Kitzbühel looking onto the Hahnenkamm, recruiting reception, service, kitchen and housekeeping staff for its winter and summer seasons.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "zermatt-hospitality-group",
  "name": "Zermatt Hospitality Group",
  "type": "hotel",
  "website": "https://www.zermattjobs.ch",
  "careersUrl": "https://www.zermattjobs.ch/find-your-job/",
  "resorts": [
   "Zermatt"
  ],
  "country": "Switzerland",
  "description": "Zermatt hotel and restaurant group behind the Grand Hotel Zermatterhof, Hotel Simi, Restaurant Riffelhaus and the Gornergrat mountain restaurants and shops; recruits through zermattjobs.ch.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "sunweb",
  "name": "Sunweb",
  "type": "tour operator",
  "website": "https://www.sunweb.co.uk",
  "careersUrl": "https://jobs.sunwebgroup.com",
  "resorts": [
   "Val Thorens"
  ],
  "country": "France",
  "description": "Rotterdam-based ski and sun holiday operator (Sunweb Group) that recruits winter guides across the Alps and hotel crew such as receptionists for its own hotel in Val Thorens.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "belambra",
  "name": "Belambra",
  "type": "hotel",
  "website": "https://www.belambra.fr",
  "careersUrl": "https://recrute.belambra.fr/jobs",
  "resorts": [
   "Les Deux Alpes",
   "Morzine",
   "Les Menuires",
   "Les Arcs"
  ],
  "country": "France",
  "description": "French holiday-club operator with mountain clubs in ski resorts such as Les Deux Alpes, Morzine, Les Menuires and Flaine/Les Carroz, hiring cooks, waiters, housekeeping and maintenance staff each winter.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "mmv",
  "name": "MMV",
  "type": "hotel",
  "website": "https://www.mmv.fr",
  "careersUrl": "https://recrutement.mmv.fr/fr/annonces",
  "resorts": [
   "La Plagne",
   "Val Thorens"
  ],
  "country": "France",
  "description": "French operator of club hotels and holiday residences in Alpine ski resorts such as La Plagne and Val Thorens, recruiting cooks, bar, housekeeping and reception staff for the winter season.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "berghotel-schatzalp",
  "name": "Berghotel Schatzalp",
  "type": "hotel",
  "website": "https://www.schatzalp.ch",
  "careersUrl": "https://cvmanager.ch/career/berghotel_schatzalp",
  "resorts": [
   "Davos"
  ],
  "country": "Switzerland",
  "description": "Historic ski hotel 300 m above Davos on a sunny terrace, reached by its own funicular, with its own Slow Mountain ski area, terrace and panorama restaurants; hires seasonal service and kitchen staff.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "waldhotel-arosa",
  "name": "Waldhotel Arosa",
  "type": "hotel",
  "website": "https://www.waldhotel.ch",
  "careersUrl": "https://cvmanager.ch/career/waldhotel_ag",
  "resorts": [
   "Arosa"
  ],
  "country": "Switzerland",
  "description": "Four-star superior hotel at 1,800 m directly on the ski slope in Arosa, recruiting front office, service and kitchen staff for the winter season.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "hotel-lenzerhorn",
  "name": "Hotel Lenzerhorn",
  "type": "hotel",
  "website": "https://hotel-lenzerhorn.ch",
  "careersUrl": "https://cvmanager.ch/career/hotel_lenzerhorn_spa_wellness8",
  "resorts": [
   "Lenzerheide"
  ],
  "country": "Switzerland",
  "description": "Hotel in the centre of Lenzerheide with its annex Hotel Spescha, four restaurants, three bars and a spa; offers staff accommodation for winter season roles in kitchen, service, reception and housekeeping.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "silvretta-montafon",
  "name": "Silvretta Montafon",
  "type": "ski resort",
  "website": "https://www.silvretta-montafon.at",
  "careersUrl": "https://www.silvretta-montafon.at/en/careers",
  "resorts": [
   "Montafon"
  ],
  "country": "Austria",
  "description": "Lift company of the Silvretta Montafon ski area above Schruns and Gaschurn in Vorarlberg, hiring lift operators and other seasonal staff for the winter.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "bergbahnen-fieberbrunn",
  "name": "Bergbahnen Fieberbrunn",
  "type": "ski resort",
  "website": "https://www.fieberbrunn.com",
  "careersUrl": "https://www.fieberbrunn.com/jobs",
  "resorts": [
   "Fieberbrunn"
  ],
  "country": "Austria",
  "description": "Lift company of Fieberbrunn, part of the Skicircus Saalbach Hinterglemm Leogang Fieberbrunn, recruiting lift and car-park staff for the winter season (early December to early April).",
  "socials": {},
  "scrape": null
 },
 {
  "id": "pierre-et-vacances",
  "name": "Pierre & Vacances",
  "type": "hotel",
  "website": "https://www.pierreetvacances.com",
  "careersUrl": "https://careers.groupepvcp.com/fr/annonces",
  "resorts": [
   "Avoriaz",
   "Les Arcs",
   "Méribel",
   "Les Deux Alpes",
   "Alpe d'Huez"
  ],
  "country": "France",
  "description": "French holiday-residence group with self-catering apartment residences in Alpine ski resorts such as Avoriaz, Les Arcs, Méribel and Les Deux Alpes, recruiting housekeeping, maintenance and reception staff for the winter season.",
  "socials": {},
  "scrape": null
 },
 {
  "id": "groupe-skishop",
  "name": "Groupe Skishop",
  "type": "ski shop",
  "website": "https://skishop.fr",
  "careersUrl": "https://skishop.fr/offres-emploi",
  "resorts": [
   "Tignes",
   "Val d'Isère",
   "La Plagne",
   "Les Arcs",
   "Les Menuires"
  ],
  "country": "France",
  "description": "Ski rental and sports shop group in Tignes, Val d'Isère, La Plagne, Les Arcs and Les Menuires, recruiting seasonal sales staff, ski technicians (skimen) and shop managers for the winter season.",
  "socials": {},
  "scrape": null
 }
]
// EU_EMPLOYERS_JSON_END
