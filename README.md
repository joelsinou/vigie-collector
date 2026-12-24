# vigie-collector

Reads public news feeds, groups the articles about the same event into stories, ranks them by how many independent outlets cover them, and saves the result as small JSON files in a private Cloudflare R2 bucket.

It stores headlines, the publisher's own teaser, the link and the time. Full text is kept only when the publisher's feed gives it.

- `collector/collect.mjs`: one run, from feeds to files
- `collector/sources.json`: the starter list of outlets and their public feeds
- `.github/workflows/collect.yml`: the timer; `heartbeat.yml` keeps the schedule alive

Without credentials it writes to `collector/out/` instead: `npm ci && node collector/collect.mjs`.

This is a copy: the files are maintained elsewhere and overwritten here, so pull requests are not taken.
Open TV channel data comes from [iptv-org](https://github.com/iptv-org/api). Outlet names belong to their owners.
