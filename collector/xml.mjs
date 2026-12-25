// The one XML reader for feeds (news, videos, trends).
// fast-xml-parser 4.5.4+ stops after 1,000 entities (&lt; &quot; …) in a file, a guard against booby-trapped files. Feeds whose
// articles are written with entities pass that easily (Fox News, Dawn, El País, the Guardian's front page), so the count is
// raised; a hostile file is still stopped by the size its own entities may grow to.
import { XMLParser } from 'fast-xml-parser';
const LIMITS = { enabled: true, maxTotalExpansions: 500000, maxExpandedLength: 2000000, maxEntityCount: 100, maxEntitySize: 10000 };
export const feedParser = (opts = {}) => new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@_', textNodeName: '#text', trimValues: true, ...opts, processEntities: LIMITS });
