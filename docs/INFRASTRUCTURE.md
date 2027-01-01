# Infrastructure, Hosting Tiers & Platform Guardrails — Bookarium

Canonical reference for **deployment environments**, **free vs. paid provider tiers and quotas**, and **hard platform coding guardrails** that human maintainers and AI coding agents must respect when modifying database queries, Edge caching, asset pipelines, or CI workflows.

> [!IMPORTANT]
> **Reader Experience vs. Operator Hosting**: Bookarium's reader experience is **100% free with zero registration and zero end-user API keys**. Infrastructure accounts, environment secrets, and storage quotas apply strictly to **developers and self-hosters** operating live online deployments.
>
> **Quota Verification Note**: External SaaS provider quotas and pricing numbers below are **approximate vendor benchmarks (verified December 2026)** and can change without notice—always verify live vendor pricing pages before scaling. Every **Repo Enforcement / Code Guardrail** cites verified active implementation files in this repository.

> **Related Documentation**:
> - Environment variable placement & OAuth / R2 setup steps: [**`DEVELOPMENT.md`**](../DEVELOPMENT.md) and [**`.env.example`**](../.env.example)
> - GitHub Actions triggers, schedules, secrets & `catalog-cache` snapshots: [**`docs/GITHUB_ACTIONS.md`**](GITHUB_ACTIONS.md)
> - 7-Gateway Quality Engine & ingestion pipeline telemetry: [**`docs/PIPELINE_GUIDE.md`**](PIPELINE_GUIDE.md)
> - System topology diagrams, cache hierarchy & security boundaries: [**`docs/ARCHITECTURE.md`**](ARCHITECTURE.md) (hub + `docs/architecture/` subsystem slices) and [**`SECURITY.md`**](../SECURITY.md)

---

## 1. Deployment Profiles at a Glance (`$0` Local Dev to Full `78,000+` Corpus)

| Deployment Profile | Target Audience | Required External Accounts | Approx. Monthly Cost | What Works & Key Constraints |
| :--- | :--- | :--- | :--- | :--- |
| **Mode 0 — Local Keyless Dev & Test Runner** | Contributors, UI reviewers, CI verification | **None** | **`$0`** | Runs `npm run dev` / `npm run dev:open`, bundled curated classics ([`src/lib/catalog/curated-fallback.ts`](../src/lib/catalog/curated-fallback.ts)), IndexedDB offline books ([`src/lib/offline-storage.ts`](../src/lib/offline-storage.ts)), all MSW v3 Vitest suites, and `npm run verify`. Uncached online `/api/books/content` text/cover calls fail closed cleanly (`503` / `404`). |
| **Mode 1 — Partial / Starter Self-Hosting** | Personal forks, staging demos, curated libraries | Vercel Hobby + Supabase Free + Cloudflare R2 Free + Public GitHub Repo *(Turnstile optional)* | **`$0`** *(strictly personal / non-commercial)* | Hosts the **complete `78,000+` metadata catalog** in Supabase PostgreSQL (`< 500 MB`, because full book texts & rich archives live outside PostgreSQL) **plus** a curated or top-popular subset of `covers/<id>.jpg`, `books/<id>.txt.gz`, and fallback `.epub`/`.html.zip` archives seeded into R2 via `npm run r2:sync -- --limit=...` or `--ids=...` within R2's **`10 GB-month`** free storage cap. Subject to Supabase Free's **7-day inactivity pause**. |
| **Mode 2 — Full `78,000+` Corpus Production** | Full self-hosted public library | Vercel Hobby/Pro + Supabase Free/Pro + Cloudflare R2 Paid Standard + Public GitHub Repo *(Turnstile optional)* | **`~$0.25–$0.50/mo`** (R2 storage only on low-traffic personal hosts) up to **`~$45+/mo`** with Vercel Pro + Supabase Pro | Pre-seeding all **`78,000+`** gzipped texts, fallback `.epub`/`.html.zip` archives, and covers (`~12–25+ GB` total depending on archive & JPEG cover footprint) crosses R2's **`10 GB`** free storage quota (`~$0.015/GB-month` overage with **`$0` egress fees**). Upgrade to **Vercel Pro** for commercial/team hosting or higher transfer/compute budgets, and **Supabase Pro** for zero-pause SLA, automatic backups, `> 500 MB` DB, or `> 5 GB` DB egress. |

---

## 2. End-to-End Infrastructure-to-User Communication Topology

The diagram below traces how external public-domain sources, GitHub Actions background runners, persistent cloud origins (`Cloudflare R2` & `Supabase`), `Vercel` Edge/Serverless compute, and the user's `Browser PWA` communicate — including **where credentials live**, **which traffic bypasses origin compute via Edge CDN**, and **which requests flow directly from the browser**:

```mermaid
flowchart TD
    subgraph UpstreamFeeds ["1. External Public Domain Sources (Background CLI Only)"]
        PGMirrors["🌐 Official PG Feeds & rsync Mirrors\n(https://www.gutenberg.org/cache/epub/feeds/ • ftp.ibiblio.org • aleph.gutenberg.org)"]
        Wikidata["🌍 Wikidata SPARQL (CC0 1.0)\n(query.wikidata.org • P2034 / P407 FRBR Clusters)"]
    end

    subgraph AutomationTier ["2. GitHub Actions & Permanent Snapshot Release (CI / Cron)"]
        GHActions["⚙️ GitHub Actions Runners (ubuntu-latest • cron + workflow_dispatch)\n(Tokens: SUPABASE_SERVICE_ROLE_KEY • R2 Read/Write • Optional VERCEL_API_TOKEN)"]
        GHRelease[("📦 GitHub Releases (catalog-cache)\ngutenberg-catalog-cache.json.gz + .sha256 (under 2 GiB cap)")]
    end

    subgraph OriginServices ["3. Persistent Origins, Database & Bot Protection"]
        R2Bucket[("☁️ Private Cloudflare R2 Bucket (Standard)\ncovers/{id}.jpg • books/{id}.txt.gz • .epub • .html.zip\nFree <= 10 GB-month • $0 Egress Forever")]
        SupaCloud[("🗄️ Supabase Cloud (PostgreSQL + Auth + RLS)\n16 RLS Tables • 500 MB Free / 8 GB Pro • anon 3s / auth 8s Timeout")]
        Turnstile["🛡️ Cloudflare Turnstile (Optional)\n(challenges.cloudflare.com • Free Unlimited Checks)"]
    end

    subgraph VercelPlane ["4. Application Delivery & Compute (Vercel Platform)"]
        EdgeCDN["⚡ Vercel Global Edge CDN PoPs\ns-maxage: 12h quotes / 24h catalog, text/archives & OG / 7d translations & /og/site.png / 30d covers\nsrc/proxy.ts excludes /covers/*, /og/*, /api/books*, /api/profiles/* & skips session refresh on prefetch/rsc"]
        VercelOrigin["⚙️ Vercel Serverless Runtime (Pinned dub1 • maxDuration: 30s)\n/api/books/** & /auth/callback • Curated Fallback when DB Unset\n(Tokens: R2 Read-Only + Public Supabase Anon Key)"]
        VercelObs["📊 Vercel Web Analytics & Speed Insights\n(Cookie-Less Aggregate RUM Telemetry)"]
    end

    subgraph UserDevicePlane ["5. User Device, Offline PWA & Reader ($0 / Zero API Keys)"]
        BrowserPWA["📱 Browser SPA, Service Worker (sw.js v12) & IndexedDB\n(Mode 0 Curated & Downloaded Offline Books: .txt + archiveBlob, 250 MiB default • 7-Store Outbox)"]
        EndUser(["👤 Reader / End User\n($0 • Zero Keys • Zero Account Required)"])
    end

    PGMirrors -->|"Weekly HTTPS/rsync Feeds & CLI Bulk rsync"| GHActions
    Wikidata -->|"Weekly / Manual SPARQL Sync"| GHActions
    GHActions <-->|"Restore & Clobber Snapshot (Avoids 7d Actions Cache Eviction)"| GHRelease
    GHActions -->|"AWS SigV4 Read/Write (books/ covers/ _meta/)"| R2Bucket
    GHActions -->|"Service-Role Delta Upserts (Catalog, Quotes, FRBR)"| SupaCloud
    GHActions -.->|"Post-Sync Tag Purge (POST invalidate-by-tags SWR)"| EdgeCDN

    VercelOrigin -->|"AWS SigV4 Read-Only (404/503 Fail-Closed)"| R2Bucket
    VercelOrigin -->|"Anon + RLS Queries / PKCE Auth Exchange"| SupaCloud
    EdgeCDN -->|"CDN Cache Miss / SWR Revalidate"| VercelOrigin

    BrowserPWA -->|"GET /api/books, /content, /translations (CDN Shielded)"| EdgeCDN
    BrowserPWA <-->|"Direct Auth, OAuth & 7-Store RLS Outbox Sync (Optional)"| SupaCloud
    BrowserPWA <-->|"Single-Use Bot Challenge (Optional)"| Turnstile
    BrowserPWA -.->|"Cookie-Less Web Vitals"| VercelObs
    EndUser <-->|"Read, Annotate & Save Offline (Online Edge/R2 or Mode 0 Local/IDB)"| BrowserPWA
```

> [!NOTE]
> **Key Isolation Boundaries Shown Above**:
> - **Zero Runtime Project Gutenberg Traffic**: `VercelOrigin` and `BrowserPWA` **never** contact `PGMirrors` or `www.gutenberg.org` — only `GHActions` / local maintainer CLI runs read external mirrors.
> - **Dual-Token Least Privilege**: `VercelOrigin` holds a **Read-Only** Cloudflare R2 token and never holds `SUPABASE_SERVICE_ROLE_KEY`; only `GHActions` holds Read/Write R2 and `service_role` admin credentials.
> - **Direct vs. Edge-Proxied Browser Flows**: Anonymous catalog browsing, covers, plain-text/archive streams, and FRBR translations flow through `EdgeCDN` (`12h`–`30d` `s-maxage`), whereas optional user sign-in and 7-store cloud synchronization connect directly from `BrowserPWA` to `SupaCloud` under strict Row Level Security (`(select auth.uid())`).

---

## 3. Provider Tiers, Quotas & Cost Drivers (Free vs. Paid)

### 3.1 Cloudflare R2 Object Storage (Primary Paid Threshold for Full Corpus)

Bookarium stores gzipped public-domain book texts (`books/<id>.txt.gz`), fallback original archives (`books/<id>.epub`, `books/<id>.html.zip`), cover artwork (`covers/<id>.jpg`), and delta sync cooldown state (`_meta/r2-sync-state.json.gz`) in a **private Cloudflare R2 bucket** proxied exclusively through [`src/app/api/books/content/route.ts`](../src/app/api/books/content/route.ts), [`src/app/covers/[file]/route.ts`](../src/app/covers/[file]/route.ts), and [`src/lib/r2-client.ts`](../src/lib/r2-client.ts) (`r2.dev` public URLs disabled, zero runtime Project Gutenberg fallback).

| Metric | R2 Free Tier (Standard Storage) | R2 Paid Standard Overages *(Approx.)* | Primary Bookarium Cost Driver & Mitigation |
| :--- | :--- | :--- | :--- |
| **Storage Capacity** | **`10 GB-month` / month** | `~$0.015 / GB-month` | **#1 Paid Threshold**: Full `78,000+` corpus (`~12–25+ GB` combined across `.txt.gz`, `.epub`/`.html.zip`, & covers) exceeds `10 GB`; partial `--limit` seeding fits Free Tier. |
| **Internet Egress Bandwidth** | **`$0` (Unlimited)** | **`$0` (Unlimited)** | Serving texts, archives, and covers from R2 to Vercel serverless routes or browsers incurs **zero egress fees**. |
| **Class A Operations** *(Writes, Lists, `PutObject`, `ListObjectsV2`)* | **`1,000,000` / month** | `~$4.50 / million` | Full bucket scan via `ListObjectsV2` (`scripts/sync-r2-assets.js`) consumes `~157` calls across `~156,000+` R2 keys (`books/` + `covers/` across 78k volumes); missing-asset cooldown (`90 days`) prevents weekly repeat probes. |
| **Class B Operations** *(Reads, `GetObject`)* | **`10,000,000` / month** | `~$0.36 / million` | Shielded upstream by Vercel Edge CDN (`s-maxage=2592000` `30d` for covers, `s-maxage=86400` for plain text & rich archives) + 24h `unstable_cache` R2 `HEAD` probes + server 20-book plain-text LRU + client IndexedDB cache; manual `npm run r2:scan` content audits read `1` op per stored text (`< 0.8%` across 78k books; `0` under `--dry-run`). |
| **Deletes** | **Free** | **Free** | Pruning withdrawn/copyrighted objects via `DeleteObject` adds zero operation charges. |

> [!NOTE]
> **Storage Class Selection**: Keep the bucket on **Standard Storage** rather than Infrequent Access (Infrequent Access has **no free tier**, charges `$0.01/GB` retrieval fees on reads, imposes higher Class A/B rates, and enforces a 30-day minimum storage duration).

---

### 3.2 Supabase (PostgreSQL Database, Auth & Row Level Security)

Bookarium keeps PostgreSQL lean by storing structured catalog metadata (`public.books`), pre-aggregated taxonomy counts (`public.catalog_taxonomies`), compact FRBR mappings (`public.book_translations`, `< 2.5 MB`), bounded literary quote spreads (`<= 564` active rows), and user library/social state (`supabase/schema.sql` across `16` RLS tables: `15` `public.*` + `supabase_migrations.schema_migrations`).

| Metric | Supabase Free (`$0/mo` Approx.) | Supabase Pro (`~$25/mo` per Org Approx.) | Operational Impact on Bookarium |
| :--- | :--- | :--- | :--- |
| **PostgreSQL Disk Size** | **`500 MB`** | **`8 GB` included** *(`~$0.125/GB` overage)* | Full `78k+` metadata + GIN indexes + translations fits inside `500 MB` **only** because unabridged book `.txt` files live in R2 and `public.books.quotes` is bounded to Top 500 + Rolling 64. |
| **Database Egress** | **`5 GB` uncached** + `5 GB` cached / mo | **`250 GB` included** *(`~$0.09/GB` overage)* | Protected by Vercel Edge CDN `s-maxage`, PostgREST `QUOTE_POOL_COLUMNS` 2-spread slicing (`~22 KB`/request), and weekly RAM snapshot diffing (`gutenberg-catalog-cache.json.gz` saving `~39 MB/week`). |
| **Compute & Memory** | Shared nano-class (~`500 MB` RAM); role-scoped SQL `statement_timeout` (**`anon: 3s`**, **`authenticated: 8s`**) | `$10/mo` compute credit included (covers Micro `1 GB` shared RAM baseline; dedicated/larger scales extra) | Heavy full-table sorts across `77,500+` tied zero-download rows time out at **`3s`** (`anon`) / **`8s`** (`authenticated`) if queries violate Bookarium's B-Tree index rules. |
| **Inactivity Auto-Pause** | **Pauses after `7 days` inactivity** *(manual dashboard restore required)* | **Never pauses** | Scheduled Sunday `catalog-sync.yml` (`cron: 17 2 * * 0`) executes every `7 days`; completely idle personal Free instances risk pausing and require manual unpausing in Supabase Dashboard. |
| **Backups & Logs** | No automatic daily backups; `1-day` logs | Daily automatic backups; `7-day` logs | Production community sites with irreplaceable user annotations/fellowships should run Pro for backups. |
| **Auth MAUs & Storage** | `50,000` MAUs; `1 GB` file storage | `100,000` MAUs; `100 GB` file storage | Account deletion (`public.delete_current_user()`) also purges any user objects from `storage.objects`. |

---

### 3.3 Vercel (Next.js App Router, Edge CDN & Serverless Functions)

Bookarium pins serverless API functions to `dub1` (`eu-west-1`, co-located with EU-West Supabase) in [`vercel.json`](../vercel.json), configures `ignoreCommand` to skip redundant preview builds on `dependabot/*` branches, and relies heavily on multi-tier `Cache-Control: ... s-maxage=...` headers to serve catalog and cover traffic directly from Edge PoPs.

| Metric | Vercel Hobby (`$0` Approx.) | Vercel Pro (`~$20/mo/seat` Approx.) | Operational Impact on Bookarium |
| :--- | :--- | :--- | :--- |
| **License / ToS** | **Strictly personal, non-commercial use** | **Commercial, team & SaaS projects permitted** | Any commercial, monetized, or team-owned Bookarium instance must use Pro or self-host elsewhere. |
| **Fast Data Transfer (CDN Egress)** | **`100 GB` / month** | **`1 TB` / month** *(metered overages)* | Cover JPEGs (`<= 2 MB` cap), gzipped plain texts (`<= 15 MB`), and fallback rich archives (`MAX_R2_ARCHIVE_BYTES = 25 MiB`) stream through `/api/books/content`; high traffic volumes scale directly against CDN egress. |
| **Fast Origin Transfer (Compute -> CDN)** | **`10 GB` / month** | Included Pro allowance *(higher)* | Edge cache hits (`s-maxage`) and short `Vary` headers are mandatory to avoid burning Origin Transfer on repeated misses. |
| **Serverless Duration & Memory** | Modern Fluid Compute **`2 GB / 1 vCPU`** default allocation (non-customizable), **`300s`** max duration | Customizable CPU/memory, **`800s`** Fluid Compute max *(beta up to `1,800s`)* | Bookarium explicitly sets `"maxDuration": 30` in [`vercel.json`](../vercel.json) (`src/app/api/books/route.ts` & `src/app/api/books/content/route.ts`: `30s`, plus `20s` `R2_ARCHIVE_STREAM_IDLE_TIMEOUT_MS`; `src/app/api/books/taxonomies/route.ts`, `src/app/api/books/translations/route.ts`, `src/app/covers/[file]/route.ts`, & `src/app/og/books/[file]/route.ts`: `15s`) so hung upstreams fail fast. |
| **Vercel Crons** | **Once per day max** *(sub-daily crons rejected at deploy)* | Minute-level crons (`100` crons/project) | Bookarium uses **zero Vercel crons**—scheduled weekly sync runs on GitHub Actions (`catalog-sync.yml`), bypassing Vercel cron limits completely. |
| **Image Optimization (`/_next/image`)** | **`5,000` transforms / mo**, `300k` reads, `100k` writes | Usage-based metered past included pool | Bookarium sets `images: { remotePatterns: [] }` in [`next.config.ts`](../next.config.ts) and serves pre-sized R2 JPEGs directly via `/covers/<id>.jpg` (`cover-asset.ts` w/ zero `next/og`/`sharp`) & `/api/books/content?type=cover` (`0` Vercel Image Optimizer usage). |

> [!TIP]
> **Optional Vercel Web Analytics & Speed Insights**: [`src/app/providers.tsx`](../src/app/providers.tsx) mounts `@vercel/analytics/next` and `@vercel/speed-insights/next` (`sampleRate={0.1}`, suppressed on `/auth/verify` and sanitized via `sanitizeVercelTelemetryEvent` to drop `/auth/*` routes & sensitive query/hash tokens), while [`src/components/layout/PublicShellClient.tsx`](../src/components/layout/PublicShellClient.tsx) mounts `@vercel/analytics/next` (skipping automated `navigator.webdriver` sessions via `beforeSend`) for cookie-less aggregate Core Web Vitals telemetry on Vercel deployments. Check your Vercel plan's included monthly events/data-points allowance before high-traffic launches.

---

### 3.4 GitHub Actions & GitHub Releases (CI/CD & Data Sync Pipelines)

All `11` automation pipelines (`.github/workflows/*.yml`, documented in full in [`docs/GITHUB_ACTIONS.md`](GITHUB_ACTIONS.md)) run on GitHub-hosted Ubuntu runners rather than consuming Vercel compute.

| Resource | Public Repository (GitHub Free) | Private Repository / Fork (GitHub Free) | Bookarium Architecture Adaptation |
| :--- | :--- | :--- | :--- |
| **GitHub-Hosted Runners (`ubuntu-latest`)** | **Free & unlimited minutes** | **`2,000` minutes / month** *(metered overages)* | Keep [`catalog-tag-sync.yml`](../.github/workflows/catalog-tag-sync.yml), [`cache-purge.yml`](../.github/workflows/cache-purge.yml), and [`r2-content-scan.yml`](../.github/workflows/r2-content-scan.yml) at zero `npm ci` (`~5s`); bound workflows (`ci.yml`/`release.yml`: `25m`, `r2-content-scan.yml`: `60m`, `catalog-sync.yml`/`r2-sync.yml`: `90m`). |
| **GitHub Actions Dependency Cache** | **`10 GB` per repo**; **7-day LRU eviction** | **`10 GB` per repo**; **7-day LRU eviction** | Never store `gutenberg-catalog-cache.json.gz` in Actions cache alone—7-day eviction could race weekly Sunday runs. Store snapshots in permanent **`catalog-cache` GitHub Releases** instead. |
| **GitHub Releases Assets** | **Under `2 GiB` per file**; `1,000` assets/release; unlimited downloads | Same per-file **`2 GiB`** & `1,000` assets cap; `500 MB` Packages/Artifacts storage | `gutenberg-catalog-cache.json.gz` (`~4.5–6.4 MB`) + `.sha256` sidecar sit orders of magnitude under the `2 GiB` Release file ceiling. |

---

### 3.5 Cloudflare Turnstile & External Public Data Feeds

| Service | Quota / Limit Summary | Repo Usage & Constraints |
| :--- | :--- | :--- |
| **Cloudflare Turnstile (Free Tier)** | `20` widgets / account, `10` hostnames / widget, **unlimited challenge verifications**, `7-day` analytics lookback *(Enterprise required past `20` widgets)* | Optional bot shield enabled only when `NEXT_PUBLIC_TURNSTILE_SITE_KEY` is configured (`AuthModal`, `EmailSentView`, `AccountDeleteModal`, `/auth/confirm-deletion`, `/account` recovery). |
| **Official Project Gutenberg Feeds & Bulk `rsync`** | Respect upstream mirror bandwidth (weekly 2-file `pg_catalog.csv.gz` & `rdf-files.tar.bz2` via official `https://www.gutenberg.org/cache/epub/feeds/` HTTPS primary with port-873 `rsync` `::gutenberg-epub/feeds/` failover; bulk book/cover R2 deltas strictly `rsync`-only across `ftp.ibiblio.org` $\leftrightarrow$ `aleph.gutenberg.org`) | Strictly confined to background CLI scripts (`sync-gutenberg-catalog.js` 2-file HTTPS primary + `rsync` failover; `sync-r2-assets.js` strictly `rsync`/`wsl-rsync` via `scripts/lib/gutenberg-rsync.js`; `sync-featured-quotes.js` private R2 only); **strictly banned** from `src/**` runtime. |
| **Wikidata SPARQL Endpoint (`CC0 1.0`)** | Public query endpoint (`query.wikidata.org`) rate/timeout etiquette | Queried weekly/manually only in CLI `npm run translations:sync` (`scripts/ingest-translations.js`) with offline snapshot fallback. |

---

## 4. Hard Platform Coding Guardrails (Maintainers & AI Agents)

Every rule below maps directly to real platform ceilings. Violating these constraints risks **`3s` (`anon`) / `8s` (`authenticated`)** PostgreSQL timeouts, monthly Supabase egress exhaustion, Vercel origin/image billing spikes, R2 Class A/B overages, or Project Gutenberg ToS blocks.

### Guardrail 1 — Supabase `500 MB` Disk & Role-Scoped SQL `statement_timeout` (`anon: 3s` / `authenticated: 8s`) Invariants
- **Never store full book texts in PostgreSQL (`public.books.content` retired under `ADR-087`)**: Route unabridged `.txt.gz` objects (`MAX_R2_BOOK_BYTES = 15 MB`) and fallback `.epub`/`.html.zip` archives (`MAX_R2_ARCHIVE_BYTES = 25 MiB`) strictly through private Cloudflare R2 (`src/lib/r2-client.ts`) and human-downloaded browser IndexedDB (`archiveBlob`, capped by device-local `offlineStorageLimitMb` at `250 MiB` default) without querying Supabase for book bodies on cold reads.
- **Keep `public.books.quotes` bounded**: `scripts/sync-featured-quotes.js` caps the JSONB spread pool at **Top `500` Popular + Rolling `64` Most Recent** (`<= 564` rows, `~2 MB` total) and prunes out-of-window surplus (`DEFAULT_MAX_PRUNE_PER_RUN = 2000`).
- **Never emit compound SQL `ORDER BY download_count DESC, id ASC`**: Across `78,000+` rows (`77,500+` tied at `download_count = 0`), chaining `.order('id')` forces PostgreSQL past its role-scoped `statement_timeout` (`anon: 3s` / `authenticated: 8s`) (`src/lib/catalog/supabase-provider.ts`). Sort ties deterministically **in JavaScript memory**.
- **Never pair `.neq('quotes', '[]')` with `download_count DESC` without PK bounds**: Either query via `books_pkey` chunks (`.in('id', chunk).neq('quotes', '[]')`) or use partial index `idx_books_with_quotes_popular` (`supabase/schema.sql`).
- **Preserve trigger, autovacuum, jitter-suppression & offset shields**: Keep `IS DISTINCT FROM` (including `NEW.translators`) inside `public.books_search_vector_trigger()` (`extensions.unaccent` `'A'`/`'B'`/`'C'` `setweight`) so `download_count`-only weekly updates do not re-index `idx_books_search_vector`, keep `hasSignificantDownloadCountChange` (`0 ↔ >0`, `>= 50` & `>= 5%`, or `>= 500` deltas) in `scripts/sync-gutenberg-catalog.js` to suppress minor weekly `download_count` jitter rewrites, keep storage parameters tuned (`autovacuum_vacuum_scale_factor = 0.05`, `autovacuum_analyze_scale_factor = 0.02` in `supabase/schema.sql`) on `public.books`, `public.reading_progress`, and `public.user_reading_habits` so MVCC dead tuples stay bounded and `n_live_tup` / `count: 'estimated'` remain accurate, and keep `MAX_CATALOG_OFFSET = 48_000` (`MAX_CATALOG_PAGE = 1500`) plus narrow column projections (`CATALOG_METADATA_COLUMNS`, `QUOTE_POOL_COLUMNS` slicing `quote0`/`quote1` at `DEFAULT_QUOTE_POOL_LIMIT = 48` `~22 KB`).
- **Avoid double-scan counts and timeout retry storms**: Keep `{ count: 'planned' }` on selective filtered searches (`search`, `topic`, `languages`, `authorYearStart`, `authorYearEnd`), route pure bookshelf and non-English language facets through the adaptive B-Tree/GIN `SECURITY INVOKER` RPC `public.query_books_by_facet(...)` (`SET statement_timeout = '2s'`, returning empty past `p_offset > 2400` / massive `> 1200` / `'en'` `>= 500`, always-native `'en'` B-Tree fast path with zero massive `COUNT(*) OVER()`, and `idx_books_readable_download_count` `reltuples` fallback; native B-Tree fast path gated on `MAX(us_book_count) >= 3,000` at `p_offset < 500` with exact `us_book_count` for single-shelf unfiltered US queries and a bounded `LIMIT 600` overlap/jurisdiction retention sample vs. `+ 0` GIN sort barrier defeating `LIMIT` startup-cost traps on rare facets, `PGRST202` fallback), omit `{ count }` on `backfillQuery` chunks (`{ includeCount: false }`), preserve `idx_books_author_birth_year` + `idx_books_author_death_year` for era filters, and fail fast with `HTTP 504` (`no-store`) without retrying `SQLSTATE 57014` (`isStatementTimeoutError` in `src/lib/catalog/catalog-mappers.ts` consumed by `src/lib/catalog/supabase-provider.ts`, `HTTP 504` handling in `src/app/api/books/route.ts`, and `shouldRetryCatalogQuery` in `src/hooks/queries/useBooks.ts`).

### Guardrail 2 — Vercel Edge CDN `s-maxage`, Cookie Bypass & Transfer Protection
- **Exclude stateless CDN/API & `(public)` ISR hub traffic and keep prefetch traffic cookie-free (`src/proxy.ts`)**: `src/proxy.ts` excludes `/covers/*`, `/og/*`, `/llms.txt`, `/api/books`, `/api/books/content`, `/api/books/taxonomies`, `/api/books/translations`, `/api/profiles/*`, `/.well-known/*`, and all `11` read-only `(public)` static/ISR prefixes (`/genres`, `/collections`, `/authors`, `/eras`, `/popular`, `/languages`, `/privacy`, `/terms`, `/copyright`, `/about`, `/contact`) directly via `config.matcher` (while keeping `allowProxyHeader` gating `x-bookarium-country` off those stateless handlers), fast-rejects missing root metadata/scanner probes (`isScannerProbePathname` -> `404` `s-maxage=86400`) and all `25` disallowed scraper UAs (`isDisallowedScraperBotUserAgent` -> `403` `private, no-store`), serves scoped RFC 9110 `Accept: text/markdown` responses via `src/lib/markdown-negotiation.ts` strictly on `GET`/`HEAD` `/` (`200`, `s-maxage=86400`, `Vary: Accept`) and unknown `404` paths (`404 no-store`, `Vary: Accept`) while appending `Accept` to `Vary` on `/` HTML responses (never `(public)` ISR hubs), skips `updateSession` on `/auth/*`, prefetch headers, or all App Router `rsc=1` navigations (`shouldSkipSessionRefresh`, with a local `90s`-margin JWT `expires_at`/`exp` fast-path and single-call `getSession()` rotation inside `src/lib/supabase/middleware.ts`), and only writes `bookarium-geo-country` cookies on changed non-prefetch, non-bot, non-callback HTML routes (`!isPrefetch && !isCrawlerBot && !isAuthCallback`). Enforce browser deeplink/cross-site hotlink isolation (`guardContentAssetRequest` -> `403 no-store` on `Sec-Fetch-Dest: document|iframe|frame|embed|object|fencedframe`, `Sec-Fetch-Mode: navigate`, or `Sec-Fetch-Site: cross-site`) directly inside `/api/books/content` and `/covers/[file]` (plus `guardScraperBotRequest` -> `403 private, no-store` for the `25` disallowed scraper UAs across `/api/books`, `/api/books/taxonomies`, `/api/books/translations`, `/og/books/[file]`, and `/api/profiles/card`; `guardContentAssetRequest` already enforces the `25`-bot `403 no-store` block on `/api/books/content` and `/covers/[file]`) **without** adding `Sec-Fetch-*`, `User-Agent`, or `Referer` to `Vary` or introducing per-user signed URL tokens so shared `s-maxage` Edge keys and R2 Class B budgets stay unfragmented.
- **Preserve tiered `Cache-Control`, tight `Vary`, `Vercel-Cache-Tag`, and fail-closed `no-store`**:
  - `GET /api/books?pool=quotes`: `s-maxage=43200` (`12h`), `Vary: Accept-Encoding`, `Vercel-Cache-Tag: quotes`.
  - `GET /api/books?include_restricted_metadata=true`: `s-maxage=604800` (`7d`), `Vary: Accept-Encoding`, `Vercel-Cache-Tag: catalog,quotes` (or `catalog` when both `has_quotes` and `include_quotes` are unset).
  - `GET /api/books/taxonomies`: `max-age=3600, s-maxage=604800, stale-while-revalidate=2592000` + `Vercel-CDN-Cache-Control: public, s-maxage=604800, stale-while-revalidate=2592000` (`7d` Edge CDN), `Vary: Accept-Encoding`, `Vercel-Cache-Tag: catalog,taxonomies` (weekly pre-aggregated categories, reading lists, top authors, `58` fixed `genre`/`language`/`era` hub count rows, `1` global `corpus`/`global` snapshot row, and on-demand `?author_slug=` / `?collection_kind=&collection_slug=` / `?corpus_stats=1` stats; nonexistent slugs are isolated in bounded `256`-entry `60s` negative-hit LRUs so misses never evict hot positive entries; pending `stats: null` rows stay `s-maxage=300`; Mode-0 curated fallback emits `no-store`).
  - `GET /api/books` (standard jurisdiction-filtered catalog, `?ids=...&has_quotes=true`, & `?ids=...&include_quotes=true`): `s-maxage=86400` (`24h`), `Vary: x-vercel-ip-country, Accept-Encoding` (or `cf-ipcountry, Accept-Encoding` when `TRUST_CLOUDFLARE_HEADERS=true` outside Vercel), `Vercel-Cache-Tag: catalog` (`catalog,quotes` when `hasQuotes` or `includeQuotes`).
  - `GET /api/books/content` plain text (validated via `fetchR2BookTextStream` + `gunzipBounded` pre-header bomb check with `R2_STREAM_IDLE_TIMEOUT_MS = 15s` slow-read/abort teardown and always streamed in `64 KiB` `ReadableStream` UTF-8 chunks with zero isolate RAM buffering, bypassing Vercel's `4.5 MB` buffered response limit without manual `Content-Encoding: gzip` passthrough) & `type=epub|html_zip` archives (legacy `type=card` retired -> `400 no-store`, decoupled from `next/og`/`sharp` via `jurisdiction-gate.ts`): `Cache-Control: public, max-age=3600, s-maxage=604800, stale-while-revalidate=2592000` + `Vercel-CDN-Cache-Control: public, s-maxage=604800, stale-while-revalidate=2592000` (`1h` browser / `7d` Edge, `maxDuration = 120`, `supportsCancellation: true`), `Vary: Accept-Encoding` on `Life+100`-cleared classics via `resolveBookAssetVaryHeader` (else `Vary: x-vercel-ip-country, Accept-Encoding` or `cf-ipcountry, Accept-Encoding` when `TRUST_CLOUDFLARE_HEADERS=true` outside Vercel), surgical `Vercel-Cache-Tag: book-content,book:<id>` (errors untagged).
  - `GET /covers/[file]` & `GET /api/books/content?type=cover`: `s-maxage=2592000` (`30d`), `Vary: Accept-Encoding`, `Vercel-Cache-Tag: covers,cover:<id>` (confirmed R2 `not_found` `404`s cached `24h` via `max-age=3600, s-maxage=86400, stale-while-revalidate=86400` + `5m` isolate negative LRU + `coalesceInFlight` with identical `covers,cover:<id>` tag; `unconfigured`/`502` stay `no-store`; crawler-allowed `/covers/<id>.jpg` via standalone `cover-asset.ts` preserves `guardContentAssetRequest` Fetch Metadata hotlink isolation with zero `next/og` / `sharp` dependencies).
  - `GET /og/books/[file]` (`s-maxage=86400` `24h`, `CORP: cross-origin`, `Vercel-Cache-Tag: book-og,book:<id>`, `Vary: Accept-Encoding` on `Life+100`-cleared classics else `x-vercel-ip-country, Accept-Encoding` or `cf-ipcountry, Accept-Encoding` outside Vercel) & static `/og/site.png` (`public/og/site.png`, `max-age=86400, s-maxage=604800` `7d`, `CORP: cross-origin`; `1200×630` fallback book & static site/hub OpenGraph cards).
  - `GET /api/profiles/card`: `maxDuration = 15`, `s-maxage=300` (`5m` Edge/browser CDN on rendered public cards and valid-syntax `private_or_missing` neutral cards, `stale-while-revalidate=3600`, `Vercel-Cache-Tag: scholar-card,scholar-card:<handle>`) vs. `max-age=3600, s-maxage=86400` (`24h` untagged shield strictly on invalid/malformed handles), backed by `15s` `serverProfileCache` + per-handle `300s` `createOptionalDataCache` (`scholar-profile:<handle>`, `scholar-card:<handle>`) in `profile-layout-utils.ts` + authenticated same-origin `POST /api/profiles/revalidate` (`maxDuration = 15`, `profileRevalidateRateLimiter`: `20 req/min`) surgical purge on profile/visibility save, `CORP: cross-origin`, `Vary: Accept-Encoding` (stateless `1200×630` Scholar Sanctuary OpenGraph card).
  - `GET /sitemap.xml` (`7d` ISR `revalidate = 604800`, `tags: ['sitemap', 'catalog']` across top `1,000` sitemap IDs + `150` authors + `>= 15`-book collections, `MAX_HUB_PAGE = 2`), the `13` cookie-free `src/app/(public)/` discovery hubs (`11` `7d` Edge ISR `revalidate = 604800` + `2` build-time static directory hubs `/genres` & `/eras` with `revalidate = false`, Edge `/page/1` `308` redirects in `next.config.ts`) + `5` build-time static info/legal routes (`/about`, `/contact`, `/privacy`, `/terms`, `/copyright`, `revalidate = false`) with zero proxy/cookies and path-scoped `publicIsrCspHeader`, single-worker build pacing via `staticGenerationMinPagesPerWorker: 250` + `5m` isolate taxonomy LRU/coalescing), `GET /` (`24h` `createOptionalDataCache` `bookarium-ssr-home-catalog-v4` SSR hydration in `seo-hub-data.ts` caching `{ count: 'estimated' }` alongside the 24-row batch and bypassing DB on `rsc=1`), & `GET /read/[id]` (`force-dynamic` SSR backed by `24h` per-ID `createOptionalDataCache` `unstable_cache` `bookarium-reader-book-v4` tagged `books-metadata,book:<id>,cover:<id>`, sibling `bookarium-translation-index-v2` + `bookarium-reader-translation-books-v1`, `fetchRelatedBooksForReader`, and `headR2CoverExists` R2 cover probe plus `5m` isolate taxonomy maps without caching transient errors).
  - `GET /api/books/translations`: `s-maxage=604800` (`7d`), `Vary: Accept-Encoding` on globally PD clusters else `x-vercel-ip-country, Accept-Encoding` (or `cf-ipcountry, Accept-Encoding` when `TRUST_CLOUDFLARE_HEADERS=true` outside Vercel), `Vercel-Cache-Tag: translations`, `maxDuration = 15` (backed alongside `/read/[id]` by the shared `24h` `bookarium-translation-index-v2` compact 4-tuple Data Cache + `5m` isolate LRU, `tags: ['translations']`, `50,000`-row / `1.8 MB` byte cap with estimated-count overflow pre-check and automatic fallback to indexed per-ID lookups).
  - Jurisdictional `HTTP 451` legal blocks (`/api/books/content` & `/og/books/[file]`): explicitly cached per country (`Cache-Control: public, s-maxage=86400`, `Vary: x-vercel-ip-country, Accept-Encoding` or `cf-ipcountry, Accept-Encoding` outside Vercel, `Vercel-Cache-Tag: book-content,book:<id>` on `/api/books/content` and `book-og,book:<id>` on `/og/books/[file]` non-geo-cookie responses).
  - Transient/validation/rate-limit error responses (`400`, `403`, `404`, `429`, `500`, `502`, `503`, `504`) and local `source: 'cache'` fallback responses MUST emit `Cache-Control: no-store, max-age=0` (`createNoStoreErrorResponse`) so Edge PoPs never cache outage payloads (except automated CMS/PHP scanner probe `404` responses in `src/proxy.ts` via `isScannerProbePathname`, which intentionally emit `Cache-Control: public, s-maxage=86400`, and confirmed R2 cover `not_found` `404` responses in `cover-asset.ts`, which emit `public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400` tagged `covers,cover:<id>`).
- **Self-hosted reverse-proxy header trust (`TRUSTED_PROXY_HOPS`)**: Both `resolveTrustedRequestOrigin` and `parseContentAssetTarget` (`src/lib/api-utils.ts`) select the **rightmost** trusted `x-forwarded-host` / `x-forwarded-proto` hop (default `1` on Vercel; explicit `TRUSTED_PROXY_HOPS` `1..10` or `TRUST_CLOUDFLARE_HEADERS=true` off Vercel) alongside canonical `NEXT_PUBLIC_SITE_URL`, ignoring client-spoofed leftmost forwarded headers.
- **Keep post-sync tag invalidation intact**: Run `scripts/purge-vercel-cache.js` cleanly (`exit 0` skip when `VERCEL_*` secrets are absent) whenever live Supabase catalog/quote/translation writes finish or `r2-sync.yml`/`catalog-sync.yml` emits conditional `covers`/`book-content` purge tags (on deletions or `--force` overwrites).

### Guardrail 3 — Serverless Memory Caps, Ephemeral Isolates & Image Bypass
- **Treat serverless RAM state as per-isolate protection, not global shared storage**: `bookMetadataCache` (`MAX_SHARED_BOOK_METADATA_ENTRIES = 1,000`, `5m` TTL in `src/app/api/books/content/metadata-cache.ts`, `bookContentLruCache` retired so texts always stream via `ReadableStream` with zero warm-RAM re-poisoning) and `InMemoryRateLimiter` (`maxKeys = 10_000` anchored on `globalThis` in `src/lib/rate-limiter.ts`) prevent isolate OOMs and single-instance floods, while CDN caching (`1h` browser / `7d` Vercel CDN on `/api/books/content`) shields origin across isolates.
- **Keep covers off Vercel Image Optimization (`/_next/image`)**: Preserve `images: { remotePatterns: [] }` in `next.config.ts` and serve bounded JPEGs (`MAX_R2_COVER_BYTES = 2 MB`, `MAX_R2_BOOK_BYTES = 15 MB`, `MAX_R2_ARCHIVE_BYTES = 25 MiB`) via `/covers/[file]` (`cover-asset.ts`) and `/api/books/content?type=cover` (`30d` CDN cache).

### Guardrail 4 — R2 Class A/B Budgets, GitHub Runner Ceilings & Custom WAF Warnings
- **Preserve `_meta/r2-sync-state.json.gz` `90-day` missing-asset cooldown & checkpoint safety**: `scripts/sync-r2-assets.js` uses ~157 `ListObjectsV2` calls to audit the entire bucket in seconds, caches confirmed-missing covers/texts/unrecoverable rich candidates (`DEFAULT_MISSING_RECHECK_DAYS = 90`) using race-safe remote union merges + `try ... finally` state flushes, Pass 3 `RICH_FALLBACK_BATCH_SIZE = 25` sub-chunking, preflight `--rsync-host=auto` `--list-only` freshness probing (`scripts/lib/gutenberg-rsync.js`), and bounded parallel R2 `PutObject` workers (`DEFAULT_R2_PUT_CONCURRENCY = 8`, keeping `rsync` single-stream per PG etiquette), and refuses to overwrite `_meta/r2-sync-state.json.gz` if the initial read fails or transport errors abort a batch. Never bypass this cooldown by default or re-probe all missing IDs on weekly cron runs.
- **Keep bulk snapshots out of Actions cache & runtime out of PG**: Maintain `gutenberg-catalog-cache.json.gz` (`~4.5–6.4 MB` vs `2 GiB` Release limit) inside the `catalog-cache` GitHub Release, enforce `MIN_ACTIVE_CATALOG_FOR_PRUNE = 50_000` before catalog/R2 pruning, keep zero-runtime PG checks active (`enforce-gutenberg-and-copyright-policy`), and preserve explicit workflow `timeout-minutes` bounds (`5m–90m`).

> [!WARNING]
> **Vercel Edge Rate Limiting, 5-Rule Firewall Recipe, Pro Spend Management & Cloudflare Proxy WAF Caution**: Because origin [`src/lib/rate-limiter.ts`](../src/lib/rate-limiter.ts) runs only on CDN cache misses, pair [`src/proxy.ts`](../src/proxy.ts) scanner fast-404s (`isScannerProbePathname`), `25`-bot scraper `403`s (`isDisallowedScraperBotUserAgent`, including `meta-webindexer`), and direct-route Fetch Metadata guards (`guardContentAssetRequest`) with **Vercel Firewall** rules: (1) a Fixed-Window IP Rate Limit rule matching `^(/api/books|/og/|/covers/|/api/profiles/card)` (`429` at a shared-NAT-safe threshold such as `120–150` req/60s covering `/api/books/content`, `/covers/[file]`, `/og/books/[file]`, and `/og/site.png`) to throttle automated bursts on warm CDN hits without altering `Vary` or `s-maxage`, (2) an immediate `Deny` (`403`) rule matching `(\.php|^/(wp-|xmlrpc|\.env|\.git))` to drop scanner probes before compute, (3) a `Deny` rule for all `25` bulk AI/SEO scraper UAs (`DISALLOWED_SCRAPER_BOT_USER_AGENTS`, including `meta-webindexer`) targeting all routes without blocking `Googlebot`, `Bingbot`, social unfurlers, or PWA Service Worker fetches, (4) on **Vercel Pro**, a Fixed-Window IP Rate Limit rule (`60` req/60s) on `/`, `/read/`, and `/compendium` to shield dynamic nonce-CSP `(app)` routes from Fluid Active CPU scraping, and (5) a polite bot-specific Fixed-Window IP Rate Limit rule (`15` req/60s) for `Amzn-SearchBot|AMZN-SearchBot|amzn-searchbot` (paired with `/covers/` disallowed in `src/app/robots.ts`) so Amazon Alexa/Rufus search stays indexed without driving cover/origin bursts. Pin Vercel Project **Node.js Version** to **`24.x`** to match GitHub Actions CI. On **Vercel Pro**, configure a **team-scoped Spend Management auto-pause budget** (`Settings -> Billing -> Spend Management`) so runaway crawlers cannot generate unexpected overages — note that team budgets track **on-demand spend beyond Pro's included monthly usage credit** (whereas project budgets count usage *before* the credit). Keep search engines, social unfurlers, and real-time AI Search bots (`OAI-SearchBot`, `ChatGPT-User`, `PerplexityBot`, `Claude-SearchBot`) unblocked across `/`, `/genres*`, `/collections*`, `/authors*`, `/eras*`, `/popular*`, `/languages*`, `/read/*`, `/og/*`, and `/covers/*` while disallowing bulk AI pre-training crawlers (`GPTBot`, `CCBot`, `ClaudeBot`, `Bytespider`, etc.) via [`src/app/robots.ts`](../src/app/robots.ts) (`/*?*s=*` disallowed). If you host Bookarium behind a custom Cloudflare-proxied domain, **do not enable Bot Fight / Under Attack / Interactive Challenge modes** on `/api/books*`, `/sw.js`, `/robots.txt`, `/sitemap.xml`, `/genres*`, `/collections*`, `/authors*`, `/eras*`, `/popular*`, `/languages*`, `/read/*`, `/og/*`, or PWA chunks. Challenge interstitials inject `200 text/html` pages that break browser JSON `fetch()` calls, crawlers, and Service Worker offline caching (checked defensively by `isHtmlPayload` in `src/lib/r2-client.ts`).
