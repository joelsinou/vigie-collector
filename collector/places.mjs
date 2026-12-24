// Places of a story, from its headlines (EN and FR): country names, capitals, big cities, peoples ("Nigerian").
// Case matters in the original text ("US" is a country, "us" is not); accents and dots do not.
export const REGION_CC = {
  africa: 'DZ AO BJ BW BF BI CM CV CF TD KM CG CD CI DJ EG GQ ER SZ ET GA GM GH GN GW KE LS LR LY MG MW ML MR MU MA MZ NA NE NG RW ST SN SC SL SO ZA SS SD TZ TG TN UG ZM ZW RE YT EH',
  americas: 'US CA MX GT BZ HN SV NI CR PA CU JM HT DO PR BS BB TT GY SR GF CO VE EC PE BO BR PY UY AR CL GP MQ BM KY AG DM GD KN LC VC GL AW CW FK',
  asia: 'AF BD BT BN KH CN HK MO IN ID JP KZ KG LA MY MV MN MM NP KP KR PK PH SG LK TW TJ TH TL TM UZ VN AU NZ FJ PG SB VU NC PF WS TO KI FM MH PW NR TV GU',
  mideast: 'AE BH IL IQ IR JO KW LB OM PS QA SA SY TR YE',
  europe: 'AL AD AM AT AZ BY BE BA BG HR CY CZ DK EE FI FR GE DE GR HU IS IE IT XK LV LI LT LU MT MD MC ME NL MK NO PL PT RO RU SM RS SK SI ES SE CH UA GB VA GI GG JE IM FO',
};
export const REGION_OF = new Map(Object.entries(REGION_CC).flatMap(([r, l]) => l.split(' ').map(c => [c, r])));
const fold = w => String(w).normalize('NFD').replace(/\p{M}/gu, '').replace(/[’‘]/g, "'").replace(/\./g, '');
const tidy = t => ' ' + fold(t).replace(/[^\p{L}\p{N}'-]+/gu, ' ').replace(/'s(?= |$)/g, ' ').replace(/(^| )[dlDL]'/g, '$1 ').replace(/'/g, ' ').replace(/ +/g, ' ').trim() + ' ';
const en = new Intl.DisplayNames(['en'], { type: 'region' }), fr = new Intl.DisplayNames(['fr'], { type: 'region' });
export const placeName = cc => en.of(cc).replace(/\s*\(.*\)/, '').replace('Türkiye', 'Turkey');
// words that are also something else: found only by the safer names listed below
const NO_NAME = new Set(['GE', 'JE', 'RE', 'YT', 'GG']);
const NAMES = {
  US: 'US,USA,U S,America,Etats-Unis,Washington,White House,Maison-Blanche,Maison Blanche,Pentagon,Pentagone,New York,Los Angeles,Chicago,Texas,California,Californie,Florida,Floride,Minneapolis,San Francisco,Houston,Boston,Seattle,Philadelphia,Trump',
  GB: 'UK,Britain,England,Scotland,Wales,London,Londres,Royaume-Uni,Grande-Bretagne,Angleterre,Ecosse,Downing Street,Manchester,Northern Ireland,Birmingham,Edinburgh,Glasgow,Westminster',
  FR: 'Paris,Elysee,Marseille,Lyon,Toulouse,Bordeaux,Lille,Strasbourg,Nantes,Bretagne,Corse,Matignon,Rennes,Montpellier,Mayotte,Guadeloupe,La Reunion,Macron',
  RU: 'Moscow,Moscou,Kremlin,Saint-Petersbourg,St Petersburg,Putin,Poutine', UA: 'Kyiv,Kiev,Odesa,Odessa,Kharkiv,Donbas,Donetsk,Zelensky,Zelenskyy',
  CN: 'Beijing,Pekin,Shanghai,Shenzhen,Xinjiang', IL: 'Tel Aviv,Jerusalem,Netanyahu', PS: 'Gaza,West Bank,Cisjordanie,Palestine,Hamas', JP: 'Tokyo,Osaka,Hiroshima,Fukushima',
  IN: 'New Delhi,Delhi,Mumbai,Kolkata,Chennai,Bengaluru,Kerala,Kashmir,Modi', DE: 'Berlin,Munich,Hamburg,Bundestag,Francfort,Frankfurt', IT: 'Rome,Milan,Naples,Venice,Venise,Sicily,Sicile',
  ES: 'Madrid,Barcelona,Barcelone,Catalonia,Catalogne,Valencia,Seville', BE: 'Brussels,Bruxelles,Antwerp,Anvers,Wallonie', IR: 'Tehran,Teheran,Khamenei', TR: 'Turkey,Turkiye,Turquie,Ankara,Istanbul,Erdogan',
  EG: 'Cairo,Le Caire', SY: 'Damascus,Damas,Aleppo,Alep', LB: 'Beirut,Beyrouth,Hezbollah', SA: 'Riyadh,Riyad,Jeddah,Mecca,Saudi', ID: 'Jakarta,Bali,Java,Sumatra', AU: 'Canberra,Sydney,Melbourne,Brisbane,Queensland,Perth,Adelaide',
  BR: 'Brasilia,Rio de Janeiro,Sao Paulo,Lula,Bolsonaro', KR: 'Seoul,South Korea,Coree du Sud', KP: 'Pyongyang,North Korea,Coree du Nord,Kim Jong Un', TW: 'Taipei', VE: 'Caracas,Maduro', SD: 'Khartoum,Darfur,El Fasher,El-Fasher',
  MX: 'Mexico City,Mexique', AF: 'Kabul,Kaboul,Taliban,Talibans', PK: 'Islamabad,Karachi,Lahore,Peshawar', NG: 'Abuja,Lagos,Kano,Tinubu,Borno,Port Harcourt,Kaduna,Ibadan,Plateau State,Rivers State,Ogun,Enugu,Niger State,Niger Delta,Anambra,Nollywood,EFCC,INEC',
  PL: 'Warsaw,Varsovie', GR: 'Athens,Athenes', CH: 'Bern,Berne,Geneva,Geneve,Zurich,Lausanne', NL: 'Amsterdam,The Hague,La Haye,Rotterdam', CD: 'DRC,RDC,DR Congo,RD Congo,Kinshasa,Goma,Kivu,Tshisekedi', CG: 'Brazzaville,Congo-Brazzaville',
  HT: 'Port-au-Prince', GE: 'Tbilisi,Tbilissi,Georgie', CM: 'Yaounde,Douala,Biya,Garoua,Bamenda,Lions indomptables,Kamto', SN: 'Dakar,Sonko,Diomaye Faye', CI: 'Abidjan,Ivory Coast,Cote d Ivoire,Ouattara,Yamoussoukro', ML: 'Bamako', BF: 'Ouagadougou', NE: 'Niamey',
  TD: 'N Djamena', BJ: 'Cotonou,Porto-Novo', TG: 'Lome', GH: 'Accra,Kumasi', KE: 'Nairobi,Mombasa,Ruto', ET: 'Addis Ababa,Addis-Abeba,Tigray', ZA: 'Pretoria,Johannesburg,Cape Town,Durban,Ramaphosa,Soweto', RW: 'Kigali,Kagame', UG: 'Kampala,Museveni', TZ: 'Dar es Salaam,Dodoma,Zanzibar',
  MA: 'Rabat,Casablanca,Marrakech', DZ: 'Alger,Algiers,Tebboune', TN: 'Tunis', LY: 'Tripoli,Benghazi', GA: 'Libreville', GN: 'Conakry', SO: 'Mogadishu,Mogadiscio', ZW: 'Harare', ZM: 'Lusaka', MZ: 'Maputo', AO: 'Luanda', MG: 'Antananarivo', SL: 'Freetown', LR: 'Monrovia',
  CA: 'Ottawa,Toronto,Montreal,Vancouver,Quebec,Ontario,Alberta,Calgary', AR: 'Buenos Aires,Milei', CL: 'Santiago', CO: 'Bogota', PE: 'Lima', CU: 'Havana,La Havane', IQ: 'Baghdad,Bagdad,Mosul,Erbil', YE: 'Sanaa,Houthi,Houthis', AE: 'UAE,Emirats,Dubai,Abu Dhabi', QA: 'Doha', OM: 'Muscat', JO: 'Amman',
  NP: 'Kathmandu,Katmandou', BD: 'Dhaka,Dacca', LK: 'Colombo', MM: 'Burma,Birmanie,Myanmar,Yangon,Naypyidaw', TH: 'Bangkok', VN: 'Hanoi,Ho Chi Minh City', PH: 'Manila,Manille', MY: 'Kuala Lumpur', KH: 'Phnom Penh', NZ: 'Wellington,Auckland', HK: 'Hong Kong', AT: 'Vienna,Vienne', HU: 'Budapest,Orban', CZ: 'Prague,Czech Republic', RO: 'Bucharest,Bucarest', BG: 'Sofia', RS: 'Belgrade',
  SE: 'Stockholm', NO: 'Oslo', DK: 'Copenhagen,Copenhague', FI: 'Helsinki', IE: 'Dublin', PT: 'Lisbon,Lisbonne', BY: 'Minsk', AM: 'Yerevan,Erevan', AZ: 'Baku,Bakou', KZ: 'Astana,Almaty', VA: 'Vatican,Pope,Pape', GL: 'Nuuk', BO: 'La Paz', EC: 'Quito', MN: 'Oulan-Bator', MO: 'Macao,Macau', BA: 'Bosnia,Bosnie', TT: 'Trinidad',
};
// peoples: English with a capital, French in any case
const PEOPLE = {
  US: 'American,Americans,americain,americaine,americains,americaines', GB: 'British,Briton,Britons,Scottish,Welsh,britannique,britanniques', FR: 'French,francais,francaise,francaises', RU: 'Russian,Russians,russe,russes', UA: 'Ukrainian,Ukrainians,ukrainien,ukrainienne,ukrainiens,ukrainiennes', CN: 'Chinese,chinois,chinoise,chinoises', IL: 'Israeli,Israelis,israelien,israelienne,israeliens', PS: 'Palestinian,Palestinians,palestinien,palestinienne,palestiniens', JP: 'Japanese,japonais,japonaise', IN: 'Indian,Indians,indien,indienne,indiens', DE: 'German,Germans,allemand,allemande,allemands', IT: 'Italian,Italians,italien,italienne,italiens', ES: 'Spanish,espagnol,espagnole', BE: 'Belgian,belge,belges', IR: 'Iranian,Iranians,iranien,iranienne,iraniens', TR: 'Turkish,turc,turque,turcs', EG: 'Egyptian,egyptien,egyptienne', SY: 'Syrian,Syrians,syrien,syrienne,syriens', LB: 'Lebanese,libanais,libanaise', SA: 'saoudien,saoudienne,saoudiens', ID: 'Indonesian,indonesien,indonesienne', AU: 'Australian,Australians,australien,australienne', BR: 'Brazilian,bresilien,bresilienne', KR: 'South Korean,sud-coreen,sud-coreenne', KP: 'North Korean,nord-coreen,nord-coreenne', TW: 'Taiwanese,taiwanais', VE: 'Venezuelan,venezuelien,venezuelienne', SD: 'Sudanese,soudanais,soudanaise', MX: 'Mexican,mexicain,mexicaine', AF: 'Afghan,Afghans,afghan,afghane,afghans', PK: 'Pakistani,pakistanais,pakistanaise', NG: 'Nigerian,Nigerians,nigerian,nigeriane,nigerians', PL: 'Polish,polonais,polonaise', GR: 'Greek,grec,grecque', CH: 'Swiss,suisse,suisses', NL: 'Dutch,neerlandais,neerlandaise', CD: 'Congolese,congolais,congolaise', HT: 'Haitian,haitien,haitienne,haitiens', CM: 'Cameroonian,Cameroonians,camerounais,camerounaise', SN: 'Senegalese,senegalais,senegalaise', CI: 'Ivorian,ivoirien,ivoirienne', ML: 'Malian,malien,malienne', NE: 'Nigerien,nigerien,nigerienne', GH: 'Ghanaian,ghaneen,ghaneenne', KE: 'Kenyan,Kenyans,kenyan,kenyane', ET: 'Ethiopian,ethiopien,ethiopienne', ZA: 'South African,South Africans,sud-africain,sud-africaine', RW: 'Rwandan,rwandais,rwandaise', UG: 'Ugandan,ougandais', TZ: 'Tanzanian,tanzanien', MA: 'Moroccan,marocain,marocaine', DZ: 'Algerian,algerien,algerienne,algeriens', TN: 'Tunisian,tunisien,tunisienne', LY: 'Libyan,libyen,libyenne', ZW: 'Zimbabwean,zimbabween', BJ: 'Beninese,beninois,beninoise', TG: 'Togolese,togolais,togolaise', GA: 'Gabonese,gabonais,gabonaise', CA: 'Canadian,Canadians,canadien,canadienne', AR: 'Argentine,Argentinian,argentin,argentins', CL: 'Chilean,chilien,chilienne', CO: 'Colombian,colombien,colombienne', PE: 'Peruvian,peruvien,peruvienne', CU: 'Cuban,cubain,cubaine', IQ: 'Iraqi,irakien,irakienne', YE: 'Yemeni,yemenite', NP: 'Nepali,Nepalis,Nepalese,nepalais,nepalaise', BD: 'Bangladeshi,bangladais', LK: 'Sri Lankan,sri-lankais', TH: 'Thai,thailandais', VN: 'Vietnamese,vietnamien', PH: 'Filipino,Philippine,philippin', MY: 'Malaysian,malaisien', AT: 'Austrian,autrichien,autrichienne', HU: 'Hungarian,hongrois,hongroise', RO: 'Romanian,roumain,roumaine', RS: 'Serbian,serbe,serbes', SE: 'Swedish,suedois,suedoise', NO: 'Norwegian,norvegien,norvegienne', DK: 'Danish,danois,danoise', FI: 'Finnish,finlandais,finlandaise', IE: 'Irish,irlandais,irlandaise', PT: 'Portuguese,portugais,portugaise', SO: 'Somali,somalien',
};
// phrases that name something else: taken out before looking (some stand for a country all the same)
const NOT = 'South America,Latin America,Central America,North America,Amerique du Sud,Amerique latine,Amerique centrale,South American,Latin American,African American,African Americans,Native American,Native Americans,New England,New Mexico,New Jersey,Guinea pig,Guinea pigs,guinea pig,Michael Jordan,Jordan Bardella,Paris Hilton,Indian Ocean,Washington Post,New York Times,French Open,South China Sea,South China Morning Post,Wall Street Journal,Le Monde,Panama hat'.split(',');
const KEEP_FOR = { 'Tour de France': 'FR', 'Equipe de France': 'FR', 'Jordan Bardella': 'FR', 'New Mexico': 'US', 'New Jersey': 'US', 'New England': 'US', 'Native American': 'US', 'Native Americans': 'US', 'African American': 'US', 'African Americans': 'US' };

const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
let T = null;
function table() {
  if (T) return T;
  const names = new Map();
  for (const cc of REGION_OF.keys()) {
    if (!NO_NAME.has(cc)) for (const d of [en, fr]) { const n = tidy(d.of(cc).replace(/\s*\(.*\)/, '')).trim(); if (n && n !== cc) names.set(n, cc); }
    for (const n of (NAMES[cc] || '').split(',')) if (n) names.set(tidy(n).trim(), cc);
  }
  const all = new Map(names);
  for (const [cc, l] of Object.entries(PEOPLE)) for (const n of l.split(',')) all.set(tidy(n).trim(), cc);
  const alt = l => l.sort((a, b) => b.length - a.length).map(esc).join('|'); // longest name first: "Papua New Guinea" before "Guinea"
  const rx = l => new RegExp('(?<=[ -])(' + alt(l) + ')(?=[ -])', 'g');
  T = { names, all, rxN: rx([...names.keys()]), rxA: rx([...all.keys()]), not: rx([...NOT, ...Object.keys(KEEP_FOR)].map(n => tidy(n).trim())) };
  return T;
}
// the single words of place names and peoples ("los", "angeles", "californie", "nigerian"), for storycore: a shared place
// alone never makes two headlines one story. People and institutions in NAMES (Trump, Kremlin, Hamas…) are actors, not places.
const ACTORS = new Set('Trump,Macron,Putin,Poutine,Zelensky,Zelenskyy,Netanyahu,Hamas,Hezbollah,Khamenei,Erdogan,Modi,Lula,Bolsonaro,Kim Jong Un,Maduro,Taliban,Talibans,Tinubu,EFCC,INEC,Nollywood,Biya,Kamto,Sonko,Diomaye Faye,Ouattara,Ruto,Ramaphosa,Kagame,Museveni,Tebboune,Milei,Orban,Houthi,Houthis,Pope,Pape,Vatican,Kremlin,White House,Maison-Blanche,Maison Blanche,Pentagon,Pentagone,Downing Street,Elysee,Matignon,Bundestag,Westminster,Lions indomptables,Tshisekedi,EFCC'.split(','));
export function placeWords() {
  const out = new Set(), add = n => { for (const w of tidy(n).toLowerCase().split(/[ -]+/)) if (w.length >= 3) out.add(w); };
  for (const cc of REGION_OF.keys()) for (const d of [en, fr]) { try { add(d.of(cc).replace(/\s*\(.*\)/, '')); } catch { /* unknown code */ } }
  for (const l of Object.values(NAMES)) for (const n of l.split(',')) if (n && !ACTORS.has(n)) add(n);
  for (const l of Object.values(PEOPLE)) for (const n of l.split(',')) add(n);
  for (const n of 'Alaska,Alaskan,Hawaii,Europe,Africa,Afrique,Asia,Asie,Middle East,Moyen-Orient,Bering Sea,Pacific,Pacifique,Atlantic,Atlantique,Mediterranean,Mediterranee,Caribbean,Caraibes,Southern California,Sahel'.split(',')) add(n);
  return out;
}
function find(title, people) {
  const k = table(), hit = new Set();
  const text = tidy(title).replace(k.not, m => { const cc = KEEP_FOR[m]; if (cc) hit.add(cc); return '_'; });
  for (const m of text.matchAll(people ? k.rxA : k.rxN)) hit.add((people ? k.all : k.names).get(m[1]));
  return hit;
}
function tally(titles, people) { const c = new Map(); for (const t of titles) for (const cc of find(t, people)) c.set(cc, (c.get(cc) || 0) + 1); return [...c].sort((a, b) => b[1] - a[1]); }

// The kicker: the place named in most of the story's headlines; null when none is named or two places tie.
export function placeOf(titles) {
  const top = tally(titles, false);
  if (!top.length || (top.length > 1 && top[1][1] === top[0][1])) return null;
  return placeName(top[0][0]);
}
// Every country the story is about, the most named first (in at least a quarter of the headlines, at most 4).
// When none is named that often: the outlets' own country, if they are all national outlets of the same country.
export function placesOf(titles, home = null) {
  const list = [...new Set(titles)], top = tally(list, true), min = Math.max(1, Math.ceil(list.length * 0.25));
  const out = top.filter(([, n]) => n >= min).slice(0, 4).map(([cc]) => cc);
  if (out.length) return out;
  return home ? [home] : [];
}
const REGION_WORDS = { africa: /(?<= )(Africa|Afrique|African|Africans|africain|africaine|africains|Sahel|CAN 20\d\d|AFCON)(?= )/, europe: /(?<= )(Europe|European|Europeans|europeen|europeenne|europeens|EU|UE|Eurozone)(?= )/, mideast: /(?<= )(Middle East|Moyen-Orient|Proche-Orient)(?= )/, americas: /(?<= )(Latin America|South America|Amerique latine|Caribbean|Caraibes)(?= )/, asia: /(?<= )(Asia|Asie|Asian|Asia-Pacific|Pacific|Pacifique|ASEAN)(?= )/ };
export function regionsOf(places, titles) {
  const out = new Set(places.map(c => REGION_OF.get(c)).filter(Boolean)), list = [...new Set(titles)].map(tidy), min = Math.max(1, Math.ceil(list.length * 0.25));
  for (const [r, re] of Object.entries(REGION_WORDS)) if (list.filter(t => re.test(t)).length >= min) out.add(r);
  return [...out];
}
// outlets that write about the whole world (or only one trade): their country says nothing about the story
const WIDE = new Set('aje f24en f24fr dw reuters ap euronews rfi bbcafrique jeuneafrique lemondeafrique financialafrik allafrica artemis insuranceerm theactuary africanews politicoeu lemondediplo conversationfr conversationen forbesafrique latribuneafrique mondafrique actuarialeye solvency2wire economist mee mercopress africareport moscowtimes ft bloomberg reinsurancene insurancejournal naturenews mittr arstechnica theverge techcrunch unnews who googlenewsus frenchmorning nikkei bbc guardian konbini lequipe bbcsport spiegel scmp'.split(' '));
export function homeOf(articles, pubs) {
  const real = articles.filter(a => !a.signal && !a.official), cs = new Set();
  for (const a of real) { const p = pubs.get(a.publisherId); if (!p || WIDE.has(p.id) || !REGION_OF.has(p.country)) return null; cs.add(p.country); }
  return cs.size === 1 ? [...cs][0] : null;
}
