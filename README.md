# SZN job scraper

Reads seasonal jobs (ski resorts, summer resorts, hospitality, sailing and more) from employers' own career pages and feeds, and keeps the job board at [sznofficial.com](https://sznofficial.com) up to date.

- Runs on GitHub Actions, Monday, Wednesday and Friday at ~05:00 UTC (`.github/workflows/scraper.yml`), and on demand from the Actions tab (Run workflow: pick sources, dry run, enrich-only, perks or description backfills).
- Respects robots.txt and `Crawl-delay`, throttles requests, and caps detail pages per source. Aggregators are excluded on purpose: only employers' own listings.
- Sources: `packages/server/src/scrapers/sources.ts` and `eu-employers.ts`. Adapters (ATS APIs, Workday, feeds, plain pages): `packages/server/src/scrapers/adapters/`.

## Layout

This code is copied from the private SZN monorepo (`szn-official/szn-new`), which stays the source of truth: change the scraper there, then run `scripts/sync-from-szn-new.sh /path/to/szn-new` and commit here. `scripts/list-files.py` works out every file to copy (the CLI and everything it imports) into `scripts/files.txt`.

- `packages/server`: the scraper (`src/scrapers/cli.ts`) and the shared text/description helpers it uses.
- `packages/database`: the Prisma schema and client (`@szn/database`).

## Social posts (Instagram + Facebook Page)

`.github/workflows/social.yml` turns the jobs feed into SZN's Instagram (@sznxofficial) and Facebook Page posts with `scripts/social-review.ts` (copied from szn-new with the scraper; docs: `docs/social.md` in szn-new).

- After each scheduled scraper run it generates up to 3 posts and renders their slides (Playwright Chromium; place photos are fetched from sznofficial.com).
- At 12:30 and 18:00 London it publishes what is due, one post per run.
- **The switch:** `config/social-switch.txt`. `SOCIAL_AUTOPUBLISH=0` (now) = drafts only, nothing is posted; `SOCIAL_AUTOPUBLISH=1` = posts go out. Edit that one line to turn posting on or off.
- Run workflow → `check` verifies the switch and the Meta token (read-only) without posting.

## Run locally

```bash
npm ci
npm run generate -w @szn/database && npm run build -w @szn/database
cd packages/server
DATABASE_URL='postgresql://…?schema=sznapp' npx tsx --import ./scripts/register-wasm.mjs src/scrapers/cli.ts --dry-run --source <id>
```

`--dry-run` fetches and normalises without writing to the database.
