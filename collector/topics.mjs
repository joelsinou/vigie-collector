// Topics of a story, from its headlines (EN and FR), the sections in its links, and outlets that cover one subject only.
export const TOPICS = ['politics', 'economy', 'insurance', 'disaster', 'conflict', 'sport', 'tech', 'science', 'culture'];
const W = {
  politics: 'election elections elects elected vote votes voters ballot senate senator parliament president presidency presidential minister ministers government cabinet lawmaker lawmakers governor coalition opposition impeachment referendum diplomat diplomatic embassy treaty sanctions summit mayor republican republicans democrat democrats campaign prime-minister pm immigration supreme-court politique presidentielle legislatives municipales gouvernement ministre depute deputes senateur assemblee parlement elysee matignon scrutin ambassadeur sommet motion-de-censure remaniement rn lfi sarkozy trump',
  economy: 'economy economic inflation stocks shares shareholders profit profits revenue earnings ipo bank banks bankers central-bank interest-rate rate-cut interest-rates tariff tariffs trade exports imports unemployment jobs layoffs wage wages pay-rise budget deficit debt bonds investors currency naira recession growth gdp oil-prices crude merger takeover economie bourse croissance chomage salaires dette deficit impots impot taxe taxes banque banques entreprise entreprises emplois licenciements pouvoir-d-achat cac industrie investissement fcfa cocoa commodities market markets',
  insurance: 'insurance insurer insurers reinsurance reinsurer reinsurers actuarial actuary actuaries underwriter underwriters underwriting solvency assurance assurances assureur assureurs reassurance reassureur reassureurs actuaire actuaires catastrophe-bond cat-bond mutuelle mutuelles lloyds',
  disaster: 'earthquake quake flood floods flooding hurricane cyclone typhoon wildfire wildfires landslide landslides tsunami volcano eruption storm storms drought heatwave tornado climate emissions warming disaster seisme inondation inondations ouragan tempete incendie incendies secheresse canicule eboulement climat climatique rechauffement catastrophe crue crues shipwreck capsizes capsized naufrage',
  conflict: 'war wars airstrike airstrikes drone drones missile missiles troops soldiers military army navy naval ceasefire hostage hostages attack attacks attacked rebels militants insurgents gunmen bombing bomb shelling invasion terror terrorist coup jihadist jihadists guerre frappe frappes armee soldats militaire cessez-le-feu otage otages attaque attaques rebelles djihadiste djihadistes attentat bombardement bombardements terroriste putsch',
  sport: 'football soccer match goals striker midfielder goalkeeper coach league cup championship champions tournament olympic olympics tennis rugby cricket nba nfl mlb golf boxing f1 formula-1 grand-prix world-cup afcon caf fifa uefa liverpool arsenal chelsea wicket batting quarterback ligue-1 ligue-des-champions psg ballon-d-or mondial foot entraineur joueur joueurs equipe-de-france xv-de-france selectionneur championnat jo mercato steelers real-madrid',
  tech: 'ai artificial-intelligence chip chips chipmaker semiconductor nvidia openai google apple microsoft meta amazon tesla software app apps cyberattack hackers hacked data-centre data-center smartphone iphone android chatbot algorithm robot robots tech startup spacex intelligence-artificielle ia cyberattaque numerique logiciel puces algorithme reseaux-sociaux tiktok huawei',
  science: 'study scientists researchers vaccine vaccines virus outbreak ebola cholera measles malaria cancer health hospital hospitals doctors nasa space space-station astronauts astronomers telescope species fossil physics dna drug drugs disease patients medical sante vaccin vaccins epidemie hopital hopitaux medecins chercheurs etude espace fusee maladie scientifiques mpox',
  culture: 'film films movie movies actor actress album singer song concert festival museum artist artists novel author books oscar oscars grammy netflix theatre fashion nollywood bollywood celebrity cinema musique chanteur chanteuse acteur actrice realisateur livre roman exposition musee spectacle goncourt cesar cannes',
};
const PATH = { sport: /\/(sports?|football|foot|soccer|rugby|tennis|cricket|nba|nfl|golf)\//i, politics: /\/(politics|politique|elections?|us-politics)\//i, economy: /\/(business|economy|economie|money|markets?|finance|entreprises?)\//i, tech: /\/(tech|technology|technologie|ai|pixels|high-tech)\//i, science: /\/(science|sciences|health|sante|space)\//i, culture: /\/(culture|arts?|film|films|music|musique|cinema|books|livres|entertainment|television|tv-radio|people)\//i, disaster: /\/(climate|environment|climat|environnement|planete|weather)\//i };
const OUTLET = { artemis: 'insurance', insuranceerm: 'insurance', theactuary: 'insurance', actuarialeye: 'insurance', solvency2wire: 'insurance', reinsurancene: 'insurance', insurancejournal: 'insurance', lequipe: 'sport', bbcsport: 'sport', arstechnica: 'tech', theverge: 'tech', techcrunch: 'tech', naturenews: 'science', who: 'science', mittr: 'tech', financialafrik: 'economy', latribune: 'economy', challenges: 'economy', cnbc: 'economy' };
const SECTION = { uspolitics: 'politics', politics: 'politics', business: 'economy', tech: 'tech', sport: 'sport', finance: 'economy' };
const SETS = Object.fromEntries(Object.entries(W).map(([k, v]) => [k, new Set(v.split(' '))]));
const norm = s => String(s).toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/[’‘']/g, ' ').replace(/[^\p{L}\p{N}-]+/gu, ' ').trim();
function hits(title) { // words, and groups of two or three words written with "-"
  const w = norm(title).split(' ').filter(Boolean), grams = new Set(w);
  w.forEach((x, i) => { for (const n of [2, 3, 4]) if (i + n <= w.length) grams.add(w.slice(i, i + n).join('-')); });
  const c = {}; for (const k of TOPICS) { let n = 0; for (const g of grams) if (SETS[k].has(g)) n++; if (n) c[k] = n; }
  return c;
}
// one point per matching word (2 at most), 2 for the link's section, 2 for a one-subject outlet; a topic needs an average of 0.6 a headline
export function topicsOf(articles) {
  const arts = articles.filter(a => !a.signal), signals = articles.length - arts.length;
  if (!arts.length) return signals ? ['disaster'] : [];
  const score = {};
  for (const a of arts) {
    const add = {};
    for (const [k, n] of Object.entries(hits(a.title))) add[k] = Math.min(2, n);
    for (const [k, re] of Object.entries(PATH)) if (re.test(a.url)) add[k] = (add[k] || 0) + 2;
    for (const k of [OUTLET[a.publisherId], SECTION[a.sectionId]]) if (k) add[k] = (add[k] || 0) + 2;
    for (const [k, n] of Object.entries(add)) score[k] = (score[k] || 0) + Math.min(3, n);
  }
  if (signals) score.disaster = (score.disaster || 0) + 2 * arts.length;
  const list = Object.entries(score).map(([k, n]) => [k, n / arts.length]).filter(([, n]) => n >= 0.6).sort((a, b) => b[1] - a[1]);
  return list.filter(([, n], i) => !i || n >= list[0][1] * 0.6).slice(0, 2).map(([k]) => k);
}
