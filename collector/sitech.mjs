// "Watch on their site" (2026-12-11): free national channels whose live stream only plays in their own player (account and/or
// copy protection). Vigie lists them with a link to the official live page. RULE: a channel that plays inside Vigie (official
// YouTube live in LIVE_CH, or a working open stream in tv/open.json) is never listed here. Shared with the app (joined by
// tools/build.mjs without `export`). The collector checks every address about once a month into tv/sites.json.
export const SITE_CH = [
  // France
  { id: 'tf1', name: 'TF1', cc: 'FR', url: 'https://www.tf1.fr/tf1/direct' },
  { id: 'fr2', name: 'France 2', cc: 'FR', url: 'https://www.france.tv/france-2/direct.html' },
  { id: 'fr3', name: 'France 3', cc: 'FR', url: 'https://www.france.tv/france-3/direct.html' },
  { id: 'fr4', name: 'France 4', cc: 'FR', url: 'https://www.france.tv/france-4/direct.html' },
  { id: 'fr5', name: 'France 5', cc: 'FR', url: 'https://www.france.tv/france-5/direct.html' },
  { id: 'm6', name: 'M6', cc: 'FR', url: 'https://www.m6.fr/m6/direct' },
  { id: 'arte', name: 'Arte', cc: 'FR', url: 'https://www.arte.tv/fr/direct/' },
  { id: 'lci', name: 'LCI', cc: 'FR', url: 'https://www.tf1.fr/lci/direct' },
  { id: 'cnews', name: 'CNews', cc: 'FR', url: 'https://www.cnews.fr/le-direct' },
  { id: 'tmc', name: 'TMC', cc: 'FR', url: 'https://www.tf1.fr/tmc/direct' },
  { id: 'w9', name: 'W9', cc: 'FR', url: 'https://www.m6.fr/w9/direct' },
  { id: '6ter', name: '6ter', cc: 'FR', url: 'https://www.m6.fr/6ter/direct' },
  { id: 'gulli', name: 'Gulli', cc: 'FR', url: 'https://www.gulli.fr/direct' },
  // United Kingdom
  { id: 'bbc1', name: 'BBC One', cc: 'GB', url: 'https://www.bbc.co.uk/iplayer/live/bbcone' },
  { id: 'bbc2', name: 'BBC Two', cc: 'GB', url: 'https://www.bbc.co.uk/iplayer/live/bbctwo' },
  { id: 'itv1', name: 'ITV1', cc: 'GB', url: 'https://www.itv.com/watch/channel/itv' },
  { id: 'ch4', name: 'Channel 4', cc: 'GB', url: 'https://www.channel4.com/now/c4' },
  { id: 'ch5', name: 'Channel 5', cc: 'GB', url: 'https://www.channel5.com/' },
  // Nigeria
  { id: 'nta', name: 'NTA', cc: 'NG', url: 'https://www.nta.ng/' },
  // United States
  { id: 'nbcnow', name: 'NBC News NOW', cc: 'US', url: 'https://www.nbcnews.com/now' },
  { id: 'cbs247', name: 'CBS News 24/7', cc: 'US', url: 'https://www.cbsnews.com/live/' },
  // Belgium
  { id: 'rtbf', name: 'RTBF Auvio (La Une)', cc: 'BE', url: 'https://auvio.rtbf.be/direct' },
  // Switzerland
  { id: 'rts', name: 'RTS Un', cc: 'CH', url: 'https://www.rts.ch/play/tv/direct' },
  { id: 'srf', name: 'SRF 1', cc: 'CH', url: 'https://www.srf.ch/play/tv/live' },
  // Canada
  { id: 'cbcgem', name: 'CBC Gem live', cc: 'CA', url: 'https://gem.cbc.ca/live' },
  { id: 'ctv', name: 'CTV', cc: 'CA', url: 'https://www.ctv.ca/live' },
  // Ivory Coast, Senegal
  { id: 'rti', name: 'RTI 1', cc: 'CI', url: 'https://www.rti.ci/' },
  { id: 'rtsn', name: 'RTS 1 (Sénégal)', cc: 'SN', url: 'https://www.rts.sn/' },
];

// Does the official page still answer? Returns { checkedAt, bad: [id] }. A refusal to automated readers (403) is not "broken".
export async function checkSiteChannels(list = SITE_CH, now = Date.now(), fetcher = fetch) {
  const bad = [];
  await Promise.all(list.map(async c => {
    try {
      const r = await fetcher(c.url, { redirect: 'follow', signal: AbortSignal.timeout(10000), headers: { 'user-agent': 'Mozilla/5.0 (compatible; VigieLinkCheck)' } });
      if (r.status === 404 || r.status === 410 || r.status >= 500) bad.push(c.id);
    } catch { bad.push(c.id); }
  }));
  return { checkedAt: new Date(now).toISOString(), bad: bad.sort() };
}
