/**
 * Lightweight keyword tables for ski resorts, countries and regions.
 *
 * Shared by the job scrapers (to tag resort/country on a scraped job and to
 * decide whether a mixed employer's role is at a ski resort) and by the admin
 * "Import from post" parser. Pure data + string matching, no I/O, so it is
 * cheap enough to run inside a Worker request.
 */

export interface ResortInfo {
  /** Canonical display name, e.g. "Val d'Isère" */
  name: string
  /** Country display name, e.g. "France" */
  country: string
  /** Extra lowercase aliases matched as whole words (accents stripped) */
  aliases?: string[]
}

/** ~180 resorts seasonaires actually work in. Order doesn't matter. */
export const RESORTS: ResortInfo[] = [
  // France
  { name: 'Val d\'Isère', country: 'France', aliases: ['val disere', 'val d isere', 'val-d\'isere', 'val-disere'] },
  { name: 'Tignes', country: 'France' },
  { name: 'Courchevel', country: 'France', aliases: ['courchevel 1850', 'courchevel 1650', 'moriond'] },
  { name: 'Méribel', country: 'France', aliases: ['meribel', 'les allues'] },
  { name: 'Val Thorens', country: 'France', aliases: ['val thorens les belleville'] },
  { name: 'Les Menuires', country: 'France', aliases: ['les belleville'] },
  { name: 'La Tania', country: 'France' },
  { name: 'Saint-Martin-de-Belleville', country: 'France', aliases: ['st martin de belleville'] },
  { name: 'Morzine', country: 'France' },
  { name: 'Les Gets', country: 'France' },
  { name: 'Avoriaz', country: 'France' },
  { name: 'Châtel', country: 'France', aliases: ['chatel'] },
  { name: 'Chamonix', country: 'France', aliases: ['chamonix mont blanc', 'chamonix-mont-blanc'] },
  { name: 'Argentière', country: 'France', aliases: ['argentiere'] },
  { name: 'Megève', country: 'France', aliases: ['megeve'] },
  { name: 'Saint-Gervais', country: 'France', aliases: ['st gervais'] },
  { name: 'Les Arcs', country: 'France', aliases: ['arc 1800', 'arc 1950', 'arc 2000', 'arc 1600'] },
  { name: 'La Plagne', country: 'France', aliases: ['plagne'] },
  { name: 'Peisey-Vallandry', country: 'France', aliases: ['peisey', 'vallandry'] },
  { name: 'Sainte-Foy-Tarentaise', country: 'France', aliases: ['sainte foy', 'ste foy'] },
  { name: 'La Rosière', country: 'France', aliases: ['la rosiere', 'montvalezan'] },
  { name: 'Bourg-Saint-Maurice', country: 'France', aliases: ['bourg st maurice'] },
  { name: 'Alpe d\'Huez', country: 'France', aliases: ['alpe dhuez', 'alpe d huez', 'huez'] },
  { name: 'Les Deux Alpes', country: 'France', aliases: ['les 2 alpes', 'deux alpes', '2 alpes'] },
  { name: 'Serre Chevalier', country: 'France' },
  { name: 'Montgenèvre', country: 'France', aliases: ['montgenevre'] },
  { name: 'La Clusaz', country: 'France' },
  { name: 'Le Grand-Bornand', country: 'France', aliases: ['grand bornand'] },
  { name: 'Flaine', country: 'France' },
  { name: 'Samoëns', country: 'France', aliases: ['samoens'] },
  { name: 'Les Contamines', country: 'France', aliases: ['contamines montjoie'] },
  { name: 'Valmorel', country: 'France' },
  { name: 'Vars', country: 'France' },
  { name: 'Risoul', country: 'France' },
  { name: 'Valloire', country: 'France' },
  { name: 'Les Houches', country: 'France' },
  { name: 'Font-Romeu', country: 'France', aliases: ['font romeu'] },
  { name: 'La Mongie', country: 'France' },
  { name: 'Superdévoluy', country: 'France', aliases: ['superdevoluy'] },
  { name: 'Isola 2000', country: 'France' },
  { name: 'Les Saisies', country: 'France' },
  { name: 'Val Cenis', country: 'France' },
  { name: 'Pralognan-la-Vanoise', country: 'France', aliases: ['pralognan'] },
  { name: 'Saint-Lary-Soulan', country: 'France', aliases: ['saint lary', 'st lary'] },
  { name: 'Combloux', country: 'France' },
  { name: 'Praz-sur-Arly', country: 'France', aliases: ['praz sur arly'] },
  { name: 'Morillon', country: 'France' },
  { name: 'La Toussuire', country: 'France', aliases: ['fontcouverte la toussuire'] },
  // Switzerland
  { name: 'Verbier', country: 'Switzerland' },
  { name: 'Thyon', country: 'Switzerland', aliases: ['thyon 2000', 'thyon les collons', 'les collons'] },
  { name: 'Zermatt', country: 'Switzerland' },
  { name: 'St. Moritz', country: 'Switzerland', aliases: ['st moritz', 'saint moritz', 'sankt moritz'] },
  { name: 'Davos', country: 'Switzerland' },
  { name: 'Klosters', country: 'Switzerland' },
  { name: 'Crans-Montana', country: 'Switzerland', aliases: ['crans montana'] },
  { name: 'Saas-Fee', country: 'Switzerland', aliases: ['saas fee'] },
  { name: 'Gstaad', country: 'Switzerland' },
  { name: 'Wengen', country: 'Switzerland' },
  { name: 'Grindelwald', country: 'Switzerland' },
  { name: 'Mürren', country: 'Switzerland', aliases: ['murren'] },
  { name: 'Villars', country: 'Switzerland', aliases: ['villars-sur-ollon', 'villars sur ollon'] },
  { name: 'Champéry', country: 'Switzerland', aliases: ['champery'] },
  { name: 'Laax', country: 'Switzerland', aliases: ['flims laax'] },
  { name: 'Engelberg', country: 'Switzerland' },
  { name: 'Andermatt', country: 'Switzerland' },
  { name: 'Arosa', country: 'Switzerland' },
  { name: 'Nendaz', country: 'Switzerland' },
  { name: 'Pontresina', country: 'Switzerland' },
  { name: 'Lenzerheide', country: 'Switzerland' },
  { name: 'Flumserberg', country: 'Switzerland' },
  { name: 'Val de Bagnes', country: 'Switzerland' },
  { name: 'Samnaun', country: 'Switzerland' },
  { name: 'Lauterbrunnen', country: 'Switzerland' },
  { name: 'Adelboden', country: 'Switzerland' },
  { name: 'Lenk', country: 'Switzerland', aliases: ['lenk im simmental'] },
  { name: 'Leukerbad', country: 'Switzerland' },
  { name: 'Scuol', country: 'Switzerland' },
  { name: 'Savognin', country: 'Switzerland' },
  { name: 'Disentis', country: 'Switzerland', aliases: ['sedrun'] },
  { name: 'Silvaplana', country: 'Switzerland', aliases: ['sils maria', 'celerina'] },
  { name: 'Saanen', country: 'Switzerland', aliases: ['schonried', 'schoenried', 'saanenmoser'] },
  // Austria
  { name: 'St. Anton', country: 'Austria', aliases: ['st anton', 'st anton am arlberg', 'sankt anton'] },
  { name: 'Lech', country: 'Austria', aliases: ['lech am arlberg', 'lech zurs'] },
  { name: 'Ischgl', country: 'Austria' },
  { name: 'Sölden', country: 'Austria', aliases: ['solden', 'soelden'] },
  { name: 'Obergurgl', country: 'Austria' },
  { name: 'Mayrhofen', country: 'Austria' },
  { name: 'Kitzbühel', country: 'Austria', aliases: ['kitzbuhel', 'kitzbuehel'] },
  { name: 'Saalbach', country: 'Austria', aliases: ['saalbach hinterglemm', 'hinterglemm'] },
  { name: 'Zell am See', country: 'Austria' },
  { name: 'Kaprun', country: 'Austria' },
  { name: 'Bad Gastein', country: 'Austria', aliases: ['gastein'] },
  { name: 'Obertauern', country: 'Austria' },
  { name: 'Hintertux', country: 'Austria' },
  { name: 'Söll', country: 'Austria', aliases: ['soll', 'hopfgarten', 'hopfgarten im brixental', 'hohe salve', 'itter'] },
  { name: 'Ellmau', country: 'Austria' },
  { name: 'Alpbach', country: 'Austria' },
  { name: 'Serfaus', country: 'Austria' },
  { name: 'Neustift', country: 'Austria', aliases: ['stubaital', 'stubai'] },
  { name: 'Kühtai', country: 'Austria', aliases: ['kuhtai'] },
  { name: 'Großarl', country: 'Austria', aliases: ['grossarl'] },
  { name: 'Oetz', country: 'Austria', aliases: ['hochoetz', 'otztal', 'oetztal'] },
  { name: 'Schladming', country: 'Austria', aliases: ['ramsau am dachstein'] },
  { name: 'Seefeld', country: 'Austria', aliases: ['seefeld in tirol'] },
  { name: 'Fieberbrunn', country: 'Austria' },
  { name: 'St. Johann in Tirol', country: 'Austria', aliases: ['st johann in tirol', 'sankt johann in tirol', 'st johanner bergbahnen'] },
  { name: 'Leogang', country: 'Austria' },
  { name: 'Flachau', country: 'Austria', aliases: ['wagrain', 'zauchensee'] },
  { name: 'Montafon', country: 'Austria', aliases: ['schruns', 'gaschurn', 'tschagguns', 'silvretta montafon'] },
  { name: 'Galtür', country: 'Austria', aliases: ['galtur', 'paznaun', 'kappl', 'see im paznaun'] },
  { name: 'Nauders', country: 'Austria' },
  { name: 'Fiss', country: 'Austria', aliases: ['ladis'] },
  { name: 'Pitztal', country: 'Austria', aliases: ['kaunertal'] },
  { name: 'Zürs', country: 'Austria', aliases: ['zurs', 'warth'] },
  { name: 'Katschberg', country: 'Austria' },
  { name: 'Bad Kleinkirchheim', country: 'Austria' },
  { name: 'Nassfeld', country: 'Austria' },
  { name: 'Hochgurgl', country: 'Austria' },
  { name: 'Hochkönig', country: 'Austria', aliases: ['hochkonig', 'maria alm', 'dienten', 'muhlbach am hochkonig'] },
  { name: 'Westendorf', country: 'Austria', aliases: ['brixen im thale', 'kirchberg in tirol'] },
  { name: 'Gerlos', country: 'Austria', aliases: ['konigsleiten', 'zell am ziller'] },
  { name: 'Fügen', country: 'Austria', aliases: ['fugen', 'hochfugen', 'kaltenbach'] },
  { name: 'Finkenberg', country: 'Austria', aliases: ['lanersbach', 'tux'] },
  // Italy
  { name: 'Cervinia', country: 'Italy', aliases: ['breuil cervinia', 'breuil-cervinia'] },
  { name: 'Courmayeur', country: 'Italy' },
  { name: 'La Thuile', country: 'Italy' },
  { name: 'Sauze d\'Oulx', country: 'Italy', aliases: ['sauze doulx', 'sauze'] },
  { name: 'Sestriere', country: 'Italy' },
  { name: 'Livigno', country: 'Italy' },
  { name: 'Bormio', country: 'Italy' },
  { name: 'Madonna di Campiglio', country: 'Italy', aliases: ['campiglio'] },
  { name: 'Cortina d\'Ampezzo', country: 'Italy', aliases: ['cortina'] },
  { name: 'Selva', country: 'Italy', aliases: ['selva val gardena', 'val gardena', 'wolkenstein'] },
  { name: 'Canazei', country: 'Italy' },
  { name: 'Alta Badia', country: 'Italy', aliases: ['corvara'] },
  { name: 'Passo Tonale', country: 'Italy', aliases: ['tonale'] },
  { name: 'Champoluc', country: 'Italy', aliases: ['monterosa', 'gressoney', 'alagna'] },
  { name: 'Val di Fassa', country: 'Italy', aliases: ['fassa', 'moena', 'campitello di fassa'] },
  { name: 'Arabba', country: 'Italy' },
  { name: 'San Cassiano', country: 'Italy', aliases: ['st kassian', 'colfosco', 'corvara in badia'] },
  { name: 'Ortisei', country: 'Italy', aliases: ['santa cristina val gardena', 'st ulrich'] },
  { name: 'Kronplatz', country: 'Italy', aliases: ['plan de corones', 'brunico'] },
  { name: 'Folgarida', country: 'Italy', aliases: ['marilleva'] },
  { name: 'Pila', country: 'Italy' },
  { name: 'Bardonecchia', country: 'Italy' },
  { name: 'Valtournenche', country: 'Italy' },
  { name: 'Aprica', country: 'Italy' },
  { name: 'Santa Caterina Valfurva', country: 'Italy', aliases: ['santa caterina', 'valfurva'] },
  { name: 'Ponte di Legno', country: 'Italy' },
  { name: 'Val di Zoldo', country: 'Italy', aliases: ['zoldo alto'] },
  // Andorra / Spain
  { name: 'Soldeu', country: 'Andorra', aliases: ['el tarter', 'grandvalira'] },
  { name: 'Pas de la Casa', country: 'Andorra' },
  { name: 'Arinsal', country: 'Andorra', aliases: ['pal arinsal', 'vallnord'] },
  { name: 'Ordino Arcalís', country: 'Andorra', aliases: ['arcalis', 'ordino arcalis', 'ordino'] },
  { name: 'Canillo', country: 'Andorra', aliases: ['encamp'] },
  { name: 'Baqueira-Beret', country: 'Spain', aliases: ['baqueira'] },
  { name: 'Sierra Nevada', country: 'Spain' },
  { name: 'Formigal', country: 'Spain', aliases: ['panticosa'] },
  { name: 'La Molina', country: 'Spain', aliases: ['masella'] },
  // Scandinavia / Finland
  { name: 'Åre', country: 'Sweden', aliases: ['are sweden', 'duved', 'are bjornen'] },
  { name: 'Sälen', country: 'Sweden', aliases: ['salen', 'lindvallen', 'hundfjallet', 'tandadalen', 'hogfjallet'] },
  { name: 'Vemdalen', country: 'Sweden' },
  { name: 'Tänndalen', country: 'Sweden', aliases: ['tanndalen'] },
  { name: 'Idre', country: 'Sweden', aliases: ['idre fjall', 'idre himmelfjall'] },
  { name: 'Riksgränsen', country: 'Sweden', aliases: ['riksgransen', 'bjorkliden'] },
  { name: 'Branäs', country: 'Sweden', aliases: ['branas'] },
  { name: 'Funäsdalen', country: 'Sweden', aliases: ['funasdalen', 'ramundberget', 'bruksvallarna'] },
  { name: 'Romme Alpin', country: 'Sweden', aliases: ['romme'] },
  { name: 'Kläppen', country: 'Sweden', aliases: ['klappen'] },
  { name: 'Trysil', country: 'Norway' },
  { name: 'Hemsedal', country: 'Norway' },
  { name: 'Geilo', country: 'Norway' },
  { name: 'Hafjell', country: 'Norway' },
  { name: 'Skeikampen', country: 'Norway' },
  { name: 'Beitostølen', country: 'Norway', aliases: ['beitostolen'] },
  { name: 'Kvitfjell', country: 'Norway' },
  { name: 'Norefjell', country: 'Norway' },
  { name: 'Oppdal', country: 'Norway' },
  { name: 'Levi', country: 'Finland', aliases: ['levi fell', 'kittila', 'sirkka'] },
  { name: 'Ruka', country: 'Finland' },
  { name: 'Ylläs', country: 'Finland', aliases: ['yllas', 'akaslompolo', 'yllasjarvi', 'kolari'] },
  { name: 'Saariselkä', country: 'Finland', aliases: ['saariselka', 'kakslauttanen'] },
  { name: 'Pyhä', country: 'Finland', aliases: ['pyha', 'pyhatunturi', 'luosto'] },
  { name: 'Rovaniemi', country: 'Finland' },
  { name: 'Kilpisjärvi', country: 'Finland', aliases: ['kilpisjarvi'] },
  // Bulgaria / Eastern Europe
  { name: 'Bansko', country: 'Bulgaria' },
  { name: 'Borovets', country: 'Bulgaria' },
  { name: 'Pamporovo', country: 'Bulgaria' },
  // Germany (Bavarian Alps)
  { name: 'Garmisch-Partenkirchen', country: 'Germany', aliases: ['garmisch', 'garmisch partenkirchen'] },
  { name: 'Oberstdorf', country: 'Germany' },
  // Canada
  { name: 'Whistler', country: 'Canada', aliases: ['whistler blackcomb'] },
  { name: 'Banff', country: 'Canada', aliases: ['sunshine village', 'banff sunshine', 'mt norquay', 'norquay'] },
  { name: 'Lake Louise', country: 'Canada' },
  { name: 'Revelstoke', country: 'Canada' },
  { name: 'Big White', country: 'Canada' },
  { name: 'Sun Peaks', country: 'Canada' },
  { name: 'SilverStar', country: 'Canada', aliases: ['silver star'] },
  { name: 'Fernie', country: 'Canada' },
  { name: 'Kicking Horse', country: 'Canada', aliases: ['golden bc'] },
  { name: 'Red Mountain', country: 'Canada', aliases: ['rossland'] },
  { name: 'Panorama', country: 'Canada', aliases: ['panorama mountain'] },
  { name: 'Mont-Tremblant', country: 'Canada', aliases: ['mont tremblant', 'tremblant'] },
  { name: 'Blue Mountain', country: 'Canada', aliases: ['blue mountains', 'collingwood'] },
  { name: 'Grouse Mountain', country: 'Canada' },
  { name: 'Mt Seymour', country: 'Canada', aliases: ['mount seymour'] },
  { name: 'Sasquatch Mountain', country: 'Canada' },
  { name: 'Marmot Basin', country: 'Canada', aliases: ['jasper'] },
  { name: 'Nakiska', country: 'Canada' },
  { name: 'Manning Park', country: 'Canada', aliases: ['manning park resort'] },
  // Quebec (30 Dec 2026, Canada sourcing). Sutton only as "Mont Sutton": The Sutton Place Hotels run Revelstoke's.
  { name: 'Bromont', country: 'Canada', aliases: ['bromont montagne', 'bromont montagne d experiences'] },
  { name: "Owl's Head", country: 'Canada', aliases: ['owls head', 'owl s head'] },
  { name: 'Mont Sutton', country: 'Canada', aliases: ['sutton quebec', 'sutton qc'] },
  { name: 'Saint-Sauveur', country: 'Canada', aliases: ['sommet saint sauveur', 'st sauveur', 'saint sauveur', 'les sommets', 'sommet morin heights', 'sommet olympia', 'sommet gabriel', 'sommet edelweiss'] },
  // USA
  { name: 'Vail', country: 'United States', aliases: ['vail co'] },
  { name: 'Beaver Creek', country: 'United States' },
  { name: 'Breckenridge', country: 'United States' },
  { name: 'Keystone', country: 'United States' },
  { name: 'Aspen', country: 'United States', aliases: ['snowmass', 'snowmass village', 'aspen snowmass', 'buttermilk', 'aspen highlands'] },
  { name: 'Steamboat', country: 'United States', aliases: ['steamboat springs'] },
  { name: 'Winter Park', country: 'United States' },
  { name: 'Copper Mountain', country: 'United States' },
  { name: 'Crested Butte', country: 'United States' },
  { name: 'Telluride', country: 'United States' },
  { name: 'Arapahoe Basin', country: 'United States', aliases: ['a-basin', 'dillon co'] },
  { name: 'Eldora', country: 'United States', aliases: ['nederland co'] },
  { name: 'Park City', country: 'United States' },
  { name: 'Deer Valley', country: 'United States' },
  { name: 'Snowbird', country: 'United States' },
  { name: 'Alta', country: 'United States' },
  { name: 'Solitude', country: 'United States', aliases: ['solitude mountain'] },
  { name: 'Brighton Resort', country: 'United States', aliases: ['brighton ut', 'brighton utah'] },
  { name: 'Jackson Hole', country: 'United States', aliases: ['teton village'] },
  { name: 'Big Sky', country: 'United States' },
  { name: 'Sun Valley', country: 'United States', aliases: ['ketchum'] },
  { name: 'Schweitzer', country: 'United States', aliases: ['sandpoint'] },
  { name: 'Mammoth Mountain', country: 'United States', aliases: ['mammoth lakes', 'mammoth'] },
  { name: 'June Mountain', country: 'United States', aliases: ['june lake'] },
  { name: 'Palisades Tahoe', country: 'United States', aliases: ['palisades', 'olympic valley', 'squaw valley', 'alpine meadows'] },
  { name: 'Heavenly', country: 'United States', aliases: ['south lake tahoe', 'stateline'] },
  { name: 'Northstar', country: 'United States', aliases: ['northstar california'] },
  { name: 'Lake Tahoe', country: 'United States', aliases: ['truckee', 'tahoe city', 'kings beach', 'incline village'] },
  { name: 'Boreal', country: 'United States', aliases: ['woodward tahoe', 'soda springs'] },
  { name: 'Lee Canyon', country: 'United States' },
  { name: 'Kirkwood', country: 'United States' },
  { name: 'Big Bear', country: 'United States', aliases: ['big bear lake', 'snow summit', 'snow valley'] },
  { name: 'Crystal Mountain', country: 'United States', aliases: ['enumclaw'] },
  { name: 'Stevens Pass', country: 'United States', aliases: ['leavenworth wa', 'skykomish'] },
  { name: 'Mt. Bachelor', country: 'United States', aliases: ['mt bachelor', 'mount bachelor', 'bend or'] },
  { name: 'Stowe', country: 'United States' },
  { name: 'Stratton', country: 'United States' },
  { name: 'Sugarbush', country: 'United States', aliases: ['warren vt'] },
  { name: 'Killington', country: 'United States' },
  { name: 'Okemo', country: 'United States', aliases: ['ludlow vt'] },
  { name: 'Mount Snow', country: 'United States', aliases: ['west dover'] },
  { name: 'Hunter Mountain', country: 'United States', aliases: ['hunter ny'] },
  { name: 'Mount Sunapee', country: 'United States', aliases: ['newbury nh', 'sunapee'] },
  { name: 'Seven Springs', country: 'United States', aliases: ['champion pa'] },
  { name: 'Jack Frost Big Boulder', country: 'United States', aliases: ['white haven pa', 'jack frost', 'big boulder', 'blakeslee pa'] },
  { name: 'Liberty Mountain', country: 'United States', aliases: ['fairfield pa'] },
  { name: 'Wildcat Mountain', country: 'United States', aliases: ['gorham nh', 'jackson nh'] },
  { name: 'Attitash', country: 'United States', aliases: ['bartlett nh'] },
  { name: 'Afton Alps', country: 'United States', aliases: ['hastings mn'] },
  { name: 'Mt. Brighton', country: 'United States', aliases: ['brighton mi'] },
  { name: 'Loon Mountain', country: 'United States', aliases: ['lincoln nh'] },
  // Vail Resorts' smaller mountains; Vail lists them by town ("Bennington, NH, US")
  { name: 'Crotched Mountain', country: 'United States', aliases: ['bennington nh'] },
  { name: 'Wilmot Mountain', country: 'United States', aliases: ['wilmot wi'] },
  { name: 'Laurel Mountain', country: 'United States', aliases: ['boswell pa'] },
  { name: 'Hidden Valley Resort', country: 'United States', aliases: ['hidden valley pa'] },
  { name: 'Hidden Valley Ski Area', country: 'United States', aliases: ['eureka mo'] },
  { name: 'Mad River Mountain', country: 'United States', aliases: ['zanesfield oh'] },
  { name: 'Snow Creek', country: 'United States', aliases: ['weston mo', 'kansas city mo'] },
  { name: 'Whitetail', country: 'United States', aliases: ['mercersburg pa'] },
  { name: 'Roundtop', country: 'United States', aliases: ['lewisberry pa'] },
  { name: 'Paoli Peaks', country: 'United States', aliases: ['paoli in'] },
  { name: 'Boston Mills', country: 'United States', aliases: ['peninsula oh'] },
  { name: 'Brandywine', country: 'United States', aliases: ['northfield oh', 'sagamore hills oh'] },
  { name: 'Sugarloaf', country: 'United States' },
  { name: 'Sunday River', country: 'United States' },
  { name: 'Snowshoe', country: 'United States' },
  { name: 'Boyne Mountain', country: 'United States', aliases: ['boyne falls', 'boyne highlands', 'the highlands'] },
  { name: 'Alyeska', country: 'United States', aliases: ['girdwood'] },
  { name: 'Hilltop Ski Area', country: 'United States', aliases: ['hilltop anchorage'] },
  { name: 'Granby Ranch', country: 'United States', aliases: ['granby co'] },
  { name: 'Taos', country: 'United States', aliases: ['taos ski valley'] },
  // Japan
  { name: 'Niseko', country: 'Japan', aliases: ['hirafu', 'kutchan', 'annupuri', 'hanazono', 'niseko cho', 'abuta gun'] },
  { name: 'Hakuba', country: 'Japan', aliases: ['happo one', 'hakuba valley'] },
  { name: 'Furano', country: 'Japan' },
  { name: 'Rusutsu', country: 'Japan' },
  { name: 'Nozawa Onsen', country: 'Japan', aliases: ['nozawa'] },
  { name: 'Madarao', country: 'Japan' },
  { name: 'Myoko', country: 'Japan' },
  { name: 'Shiga Kogen', country: 'Japan' },
  { name: 'Kiroro', country: 'Japan' },
  // Southern hemisphere
  { name: 'Thredbo', country: 'Australia' },
  { name: 'Perisher', country: 'Australia' },
  { name: 'Falls Creek', country: 'Australia' },
  { name: 'Mt Hotham', country: 'Australia', aliases: ['hotham', 'mount hotham'] },
  { name: 'Mt Buller', country: 'Australia', aliases: ['mount buller'] },
  { name: 'Queenstown', country: 'New Zealand', aliases: ['coronet peak', 'the remarkables', 'remarkables'] },
  { name: 'Wanaka', country: 'New Zealand', aliases: ['cardrona', 'treble cone'] },
  { name: 'Mt Hutt', country: 'New Zealand', aliases: ['mount hutt', 'methven'] },
  { name: 'Ruapehu', country: 'New Zealand', aliases: ['whakapapa', 'turoa'] },
]

export interface CountryInfo {
  name: string
  aliases: string[]
}

export const COUNTRIES: CountryInfo[] = [
  { name: 'France', aliases: ['france', 'french alps', 'fr', 'savoie', 'haute-savoie', 'haute savoie', 'auvergne-rhone-alpes', 'pyrenees'] },
  { name: 'Switzerland', aliases: ['switzerland', 'swiss', 'suisse', 'schweiz', 'ch', 'valais', 'graubunden'] },
  { name: 'Austria', aliases: ['austria', 'osterreich', 'oesterreich', 'tyrol', 'tirol', 'at', 'salzburgerland'] },
  { name: 'Italy', aliases: ['italy', 'italia', 'it', 'dolomites', 'aosta valley', 'valle d aosta'] },
  { name: 'Andorra', aliases: ['andorra', 'ad'] },
  { name: 'Spain', aliases: ['spain', 'espana', 'es'] },
  { name: 'Sweden', aliases: ['sweden', 'sverige', 'se'] },
  { name: 'Norway', aliases: ['norway', 'norge', 'no'] },
  { name: 'Finland', aliases: ['finland', 'suomi', 'lapland', 'fi'] },
  { name: 'Bulgaria', aliases: ['bulgaria', 'bg'] },
  { name: 'Canada', aliases: ['canada', 'ca', 'bc', 'british columbia', 'alberta', 'ab', 'quebec', 'qc', 'ontario', 'on', 'yukon', 'yukon territory', 'yt', 'northwest territories', 'manitoba', 'saskatchewan', 'nova scotia', 'new brunswick'] },
  { name: 'United States', aliases: ['united states', 'united states of america', 'usa', 'us', 'colorado', 'co', 'utah', 'ut', 'california', 'vermont', 'vt', 'new hampshire', 'nh', 'wyoming', 'montana', 'mt', 'idaho', 'washington', 'wa', 'oregon', 'maine', 'west virginia', 'wv', 'michigan', 'mi', 'alaska', 'new mexico', 'nevada', 'nv', 'missouri', 'mo', 'indiana', 'ohio', 'pennsylvania', 'minnesota', 'wisconsin'] },
  { name: 'Japan', aliases: ['japan', 'jp', 'hokkaido', 'nagano'] },
  // States and territories (30 Dec 2026: island, outback and holiday-park employers). 'wa' stays US.
  { name: 'Australia', aliases: ['australia', 'au', 'nsw', 'victoria', 'vic', 'new south wales', 'queensland', 'qld', 'tasmania', 'tas', 'south australia', 'western australia', 'northern territory', 'nt', 'sa'] },
  { name: 'New Zealand', aliases: ['new zealand', 'nz', 'aotearoa'] },
  { name: 'Germany', aliases: ['germany', 'deutschland', 'de', 'bavaria', 'bayern'] },
  { name: 'United Kingdom', aliases: ['united kingdom', 'uk', 'england', 'scotland', 'gb', 'great britain'] },
]

/** Lowercase, strip accents and punctuation (keeps letters, digits, spaces). */
export function fold(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[’'`]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

interface Matcher<T> { re: RegExp; value: T; len: number }

function buildMatchers<T>(entries: Array<{ terms: string[]; value: T }>): Matcher<T>[] {
  const out: Matcher<T>[] = []
  for (const e of entries) {
    for (const t of e.terms) {
      const f = fold(t)
      if (!f) continue
      out.push({ re: new RegExp(`(?:^| )${f.replace(/ /g, ' ')}(?: |$)`), value: e.value, len: f.length })
    }
  }
  // Longest first so "les gets" wins over a shorter alias
  return out.sort((a, b) => b.len - a.len)
}

const RESORT_MATCHERS = buildMatchers(
  RESORTS.map(r => ({ terms: [r.name, ...(r.aliases ?? [])], value: r })),
)

// Two-letter codes are too ambiguous in free text; only use them for
// structured location strings (e.g. "Vail, CO, US").
const COUNTRY_WORD_MATCHERS = buildMatchers(
  COUNTRIES.map(c => ({ terms: c.aliases.filter(a => a.length > 2), value: c.name })),
)
const COUNTRY_ALL_MATCHERS = buildMatchers(
  COUNTRIES.map(c => ({ terms: [c.name, ...c.aliases], value: c.name })),
)

/**
 * Find the ski resort mentioned first in the text (the longest name wins when
 * two start at the same place, so "Les Deux Alpes" beats "Alpes").
 */
export function findResort(text: string | undefined | null): ResortInfo | undefined {
  if (!text) return undefined
  const f = ` ${fold(text)} `
  let best: { pos: number; len: number; value: ResortInfo } | undefined
  for (const m of RESORT_MATCHERS) {
    const hit = m.re.exec(f)
    if (hit && (!best || hit.index < best.pos || (hit.index === best.pos && m.len > best.len))) {
      best = { pos: hit.index, len: m.len, value: m.value }
    }
  }
  return best?.value
}

// Big Canadian towns that are not ski resorts, so "Vancouver, CA" stays Canada.
const CANADIAN_CITIES = new Set(['vancouver', 'toronto', 'montreal', 'calgary', 'edmonton', 'ottawa', 'quebec city', 'victoria bc', 'kelowna', 'kamloops', 'canmore', 'golden', 'nelson', 'squamish', 'halifax', 'winnipeg', 'whitehorse', 'dawson city', 'yellowknife'])

/**
 * "CA" in a structured location is Canada's ISO code or California's postal
 * code. "Death Valley, CA" (a town, then CA) is California; "CA" alone, a
 * Canadian province or town beside it ("Banff, AB, CA", "Vancouver, CA") or a
 * Canadian resort is Canada. Another country part wins ("Tahoe, CA, US").
 */
function caMeans(text: string, parts: string[]): string | undefined {
  const others = parts.filter(p => p !== 'ca')
  for (const p of others) {
    for (const m of COUNTRY_ALL_MATCHERS) {
      if (m.re.test(` ${p} `) && m.len === p.length) return m.value
    }
  }
  if (others.length === 0) return 'Canada'
  if (others.some(p => CANADIAN_CITIES.has(p))) return 'Canada'
  const resort = findResort(text)
  if (resort) return resort.country
  return 'United States'
}

/**
 * Find a country. `structured` = a short location string like
 * "Beaver Creek, CO, US" where 2-letter codes are meaningful.
 */
export function findCountry(text: string | undefined | null, structured = false): string | undefined {
  if (!text) return undefined
  if (structured) {
    // Check the comma-separated parts from the end: "City, Region, Country"
    const parts = text.split(/[,|/]/).map(p => fold(p)).filter(Boolean).reverse()
    for (const p of parts) {
      if (p === 'ca') {
        const ca = caMeans(text, parts)
        if (ca) return ca
        continue
      }
      for (const m of COUNTRY_ALL_MATCHERS) {
        if (m.re.test(` ${p} `) && m.len === p.length) return m.value
      }
    }
  }
  const f = ` ${fold(text)} `
  for (const m of COUNTRY_WORD_MATCHERS) {
    if (m.re.test(f)) return m.value
  }
  return undefined
}
