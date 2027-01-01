# GitHub Actions & Automation Runbook — Bookarium

Complete operator reference for every workflow under [`.github/workflows/`](../.github/workflows), including triggers, schedules, permissions, concurrency locks, required & optional secrets, `workflow_dispatch` inputs, CI execution steps, and copy-paste local CLI / `--dry-run` equivalents.

> **Related Documentation**:
> - For the **7-Gateway Quality Engine** architecture and console telemetry reference, see [**`docs/PIPELINE_GUIDE.md`**](PIPELINE_GUIDE.md).
> - For **Free vs. Paid deployment tiers, GitHub runner/Release caps, and platform coding guardrails**, see [**`docs/INFRASTRUCTURE.md`**](INFRASTRUCTURE.md).
> - For local `.env.local` / Vercel environment variable setup, see [**`DEVELOPMENT.md`**](../DEVELOPMENT.md#-environment-variables--secrets-reference) and [**`.env.example`**](../.env.example).
> - For end-to-end architecture diagrams (`Diagram 1` in `docs/ARCHITECTURE.md`, plus `Diagram 8`, `Diagram 10`, `Diagram 12` in subsystem slices), see [**`docs/ARCHITECTURE.md`**](ARCHITECTURE.md) and [**`docs/architecture/database-and-pipelines.md`**](architecture/database-and-pipelines.md#1-github-actions--database-ingestion-topology-diagram-8).

---

## 📋 1. Workflow Matrix at a Glance

<!-- BEGIN:workflows-matrix -->
Bookarium maintains **12** GitHub Actions workflows (validated 1:1 against [`.github/workflows/`](../.github/workflows) by **Pass 5** in [`scripts/verify-build.js`](../scripts/verify-build.js)):

| Workflow Name | File | Triggers & Exact Schedule | Permissions | Concurrency Lock | Timeout | `npm ci` | Required Secrets | Optional Secrets |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Gutenberg Catalog Sync** | [`.github/workflows/catalog-sync.yml`](../.github/workflows/catalog-sync.yml) | `cron: 17 2 * * 0` (Sundays 02:17 UTC)<br>+ `workflow_dispatch` | Top: `contents: read`<br>Job: `contents: write` | `gutenberg-catalog-sync` | `90m` / `10m` | Yes | `NEXT_PUBLIC_SUPABASE_URL`<br>`SUPABASE_SERVICE_ROLE_KEY`<br>`R2_ACCOUNT_ID`<br>`R2_BUCKET_NAME`<br>`R2_ACCESS_KEY_ID`<br>`R2_SECRET_ACCESS_KEY`\*<br>+ built-in `GITHUB_TOKEN` | `GUTENBERG_CONTACT_EMAIL`<br>`VERCEL_API_TOKEN`<br>`VERCEL_PROJECT_ID`<br>`VERCEL_TEAM_ID`<br>`NEXT_PUBLIC_SUPABASE_ANON_KEY`<br>`R2_READ_ACCESS_KEY_ID`<br>`R2_READ_SECRET_ACCESS_KEY` |
| **Sync catalog-cache Tag** | [`.github/workflows/catalog-tag-sync.yml`](../.github/workflows/catalog-tag-sync.yml) | `push` on `master`<br>+ `workflow_dispatch` | Top: `contents: read`<br>Job: `contents: write` | `catalog-cache-tag-sync` | `5m` | **No** *(~5s)* | Built-in `GITHUB_TOKEN` | — |
| **R2 Asset Delta & Backfill Sync** | [`.github/workflows/r2-sync.yml`](../.github/workflows/r2-sync.yml) | `workflow_dispatch` only *(Manual Backfill)* | `contents: read` | `r2-asset-sync` | `90m` | Yes | `R2_ACCOUNT_ID`<br>`R2_BUCKET_NAME`<br>`R2_ACCESS_KEY_ID`<br>`R2_SECRET_ACCESS_KEY`\*<br>+ built-in `GITHUB_TOKEN` | `NEXT_PUBLIC_SUPABASE_URL`<br>`GUTENBERG_CONTACT_EMAIL`<br>`VERCEL_API_TOKEN`<br>`VERCEL_PROJECT_ID`<br>`VERCEL_TEAM_ID`<br>`NEXT_PUBLIC_SUPABASE_ANON_KEY` |
| **R2 Content Integrity Scan** | [`.github/workflows/r2-content-scan.yml`](../.github/workflows/r2-content-scan.yml) | `workflow_dispatch` only *(Manual Read Audit)* | `contents: read` | `r2-content-scan` | `60m` | **No** *(~5s)* | `R2_ACCOUNT_ID`<br>`R2_BUCKET_NAME`<br>`R2_ACCESS_KEY_ID`<br>`R2_SECRET_ACCESS_KEY`\* | `R2_READ_ACCESS_KEY_ID`<br>`R2_READ_SECRET_ACCESS_KEY` |
| **Gutenberg Translations Sync** | [`.github/workflows/translations-sync.yml`](../.github/workflows/translations-sync.yml) | `workflow_dispatch` only *(Manual Override)* | `contents: read` | `gutenberg-translations-sync` | `20m` | Yes | `NEXT_PUBLIC_SUPABASE_URL`<br>`SUPABASE_SERVICE_ROLE_KEY` | `GUTENBERG_CONTACT_EMAIL`<br>`VERCEL_API_TOKEN`<br>`VERCEL_PROJECT_ID`<br>`VERCEL_TEAM_ID` |
| **Featured Quotes Sync** | [`.github/workflows/quotes-sync.yml`](../.github/workflows/quotes-sync.yml) | `workflow_dispatch` only *(Manual Override)* | `contents: read` | `featured-quotes-sync` | `30m` | Yes | `NEXT_PUBLIC_SUPABASE_URL`<br>`SUPABASE_SERVICE_ROLE_KEY`<br>`R2_ACCOUNT_ID`<br>`R2_BUCKET_NAME`<br>`R2_ACCESS_KEY_ID`<br>`R2_SECRET_ACCESS_KEY` | `GUTENBERG_CONTACT_EMAIL`<br>`VERCEL_API_TOKEN`<br>`VERCEL_PROJECT_ID`<br>`VERCEL_TEAM_ID`<br>`R2_READ_ACCESS_KEY_ID`<br>`R2_READ_SECRET_ACCESS_KEY` |
| **Manual Cache Purge** | [`.github/workflows/cache-purge.yml`](../.github/workflows/cache-purge.yml) | `workflow_dispatch` only *(Selective Purge)* | `contents: read` | `cache-purge` | `5m` | **No** *(~5s)* | `VERCEL_API_TOKEN`\*<br>`VERCEL_PROJECT_ID`\* | `VERCEL_TEAM_ID` |
| **CI Pipeline** | [`.github/workflows/ci.yml`](../.github/workflows/ci.yml) | `push` & `pull_request` on `main`, `master`, `dev` | `contents: read` | `ci-${{ github.workflow }}-${{ github.ref }}` *(PR cancel)* | `25m` / `10m` | Yes | **None** *(Zero keys)* | — |
| **CodeQL SAST Analysis** | [`.github/workflows/codeql.yml`](../.github/workflows/codeql.yml) | `push` & `pull_request` on `main`, `master`, `dev`<br>+ `cron: 30 1 * * 1` (Mondays 01:30 UTC) | Top: `contents: read`<br>Job: `actions: read`, `contents: read`, `security-events: write` | `codeql-${{ github.ref }}` | `20m` | **No** *(Native CodeQL)* | **None** *(Public Repo)* | — |
| **Dependency Review** | [`.github/workflows/dependency-review.yml`](../.github/workflows/dependency-review.yml) | `pull_request` on `main`, `master`, `dev` | `contents: read` | `dependency-review-${{ github.ref }}` | `10m` | **No** *(GitHub Graph)* | **None** *(Public Repo)* | — |
| **Automated Release & Publish** | [`.github/workflows/release.yml`](../.github/workflows/release.yml) | `workflow_run` (`CI Pipeline` on `master`)<br>+ `push` tags `v*`<br>+ `workflow_dispatch` (`tag` optional) | Top: `contents: read`<br>Job: `contents: write` | `release-publish` | `5m` / `25m` / `5m` | Yes | Built-in `GITHUB_TOKEN` | — |
| **Supabase Keep-Alive & Health Probe** | [`.github/workflows/supabase-keepalive.yml`](../.github/workflows/supabase-keepalive.yml) | `cron: 13 4 * * 1,4` | `contents: read` | `supabase-keepalive` | `5m` | **No** *(~5s)* | — | `NEXT_PUBLIC_SUPABASE_URL`<br>`NEXT_PUBLIC_SUPABASE_ANON_KEY` |
<!-- END:workflows-matrix -->

\* *Safety Fallback*: `scripts/purge-vercel-cache.js` exits cleanly (`exit 0`) with a skip notice when `VERCEL_API_TOKEN` or `VERCEL_PROJECT_ID` are unset so community forks and dry-runs never fail on missing Vercel credentials (in `cache-purge.yml`, configure both secrets in GitHub Settings if you want live CDN invalidations to execute). Likewise, `r2-sync.yml`, `r2-content-scan.yml`, and `catalog-sync.yml` skip their R2 steps (`r2_sync` and R2-only `quotes_sync` inside `catalog-sync.yml`) with `exit 0` only when **all 4** `R2_*` secrets are unset—partial or malformed `R2_*` setups fail fast (`exit 1`) via `assertValidR2ConfigIfPresent`. Live online deployments require Cloudflare R2, and standalone `quotes-sync.yml` has no unset skip fallback and fails fast (`exit 1`) without all 4 `R2_*` credentials.

---

## 🔐 2. Prerequisites, Secrets & Cache Infrastructure

### 2.1 GitHub Repository Secrets Checklist
Configure repository secrets under **GitHub Repository $\to$ Settings $\to$ Secrets and variables $\to$ Actions $\to$ New repository secret**:

| Secret Name | Required By | Requirement Level | How to Obtain / Purpose |
| :--- | :--- | :--- | :--- |
| **`NEXT_PUBLIC_SUPABASE_URL`** | `catalog-sync.yml`, `quotes-sync.yml`, `translations-sync.yml`, `supabase-keepalive.yml`, `r2-sync.yml` *(fallback / `catalog_source=supabase`)* | **Required** for ingestion workflows *(fallback source for `r2-sync.yml`)* | **Supabase Dashboard $\to$ Project Settings $\to$ API $\to$ Project URL**. Target database instance for catalog, quotes, and translations upserts (and fallback ID lookup when `catalog-cache` is absent). |
| **`NEXT_PUBLIC_SUPABASE_ANON_KEY`** | `supabase-keepalive.yml`, `r2-sync.yml`, `catalog-sync.yml` *(Step 2 `r2_sync` fallback)* | *Optional* *(Fallback source for `r2-sync.yml`)* | **Supabase Dashboard $\to$ Project Settings $\to$ API $\to$ `anon` public key**. Read-only public catalog key used by `sync-r2-assets.js` when falling back to Supabase (`--catalog-source=supabase`), avoiding `service_role` exposure on R2 asset jobs. |
| **`SUPABASE_SERVICE_ROLE_KEY`** | `catalog-sync.yml`, `quotes-sync.yml`, `translations-sync.yml` | **Required** for database write ingestion workflows | **Supabase Dashboard $\to$ Project Settings $\to$ API $\to$ `service_role` secret**. Admin key bypassing RLS for CLI batch writes (never exposed to browser bundles, Vercel client env, or read-only `r2-sync.yml`). |
| **`GUTENBERG_CONTACT_EMAIL`** | `translations-sync.yml`, `catalog-sync.yml` *(Step 3 `trans_sync`; wired in `env:` on `r2-sync.yml`, `quotes-sync.yml` & `catalog-sync.yml` Steps 2–4)* | *Optional (Recommended)* | Appended to outbound HTTP `User-Agent` headers on Wikidata SPARQL (`Bookarium-Gatekeeper/1.0` in `ingest-translations.js`; cleanly falls back to the repository URL if unset). *(Not wired into Step 1 `catalog_sync`'s `env:` block, which uses its built-in `Bookarium-Gatekeeper/1.0` User-Agent on `/cache/epub/feeds/` HTTPS primary with `rsync` failover; `sync-r2-assets.js` and `sync-featured-quotes.js` make zero outbound PG HTTP requests and do not read this variable.)* |
| **`VERCEL_API_TOKEN`** | `catalog-sync.yml`, `r2-sync.yml`, `quotes-sync.yml`, `translations-sync.yml`, `cache-purge.yml` | *Optional* *(Required for live CDN purge)* | **Vercel Dashboard $\to$ Account Settings $\to$ Tokens**. Bearer token used by [`scripts/purge-vercel-cache.js`](../scripts/purge-vercel-cache.js) (`POST https://api.vercel.com/v1/edge-cache/invalidate-by-tags` default SWR; `dangerously-delete-by-tags` only with `--hard-delete`). |
| **`VERCEL_PROJECT_ID`** | `catalog-sync.yml`, `r2-sync.yml`, `quotes-sync.yml`, `translations-sync.yml`, `cache-purge.yml` | *Optional* *(Required for live CDN purge)* | **Vercel Dashboard $\to$ Project $\to$ Settings $\to$ General $\to$ Project ID** (`prj_...`). Passed as `projectIdOrName`. |
| **`VERCEL_TEAM_ID`** | `catalog-sync.yml`, `r2-sync.yml`, `quotes-sync.yml`, `translations-sync.yml`, `cache-purge.yml` | *Optional* *(Team scope only)* | **Vercel Dashboard $\to$ Team Settings $\to$ General $\to$ Team ID** (`team_...`). Appends `&teamId=...` for Vercel Team or Hobby personal team scopes. |
| **`R2_ACCOUNT_ID`** | `catalog-sync.yml`, `r2-sync.yml`, `r2-content-scan.yml`, `quotes-sync.yml` | **Required** for live deployments (`ADR-082`/`ADR-084`), R2 asset sync, content scan & R2-first quotes *(strict fail-fast in `quotes-sync.yml`; `catalog-sync.yml`, `r2-sync.yml` & `r2-content-scan.yml` skip R2 steps only if all 4 `R2_*` secrets are unset, while partial configs fail fast)* | **Cloudflare Dashboard $\to$ R2 Overview $\to$ *Account ID***. Identifies private bucket storage (`scripts/lib/r2-sigv4.js`, `scripts/sync-r2-assets.js`, `scripts/scan-r2-content.js`). |
| **`R2_BUCKET_NAME`** | `catalog-sync.yml`, `r2-sync.yml`, `r2-content-scan.yml`, `quotes-sync.yml` | **Required** for live deployments, R2 asset sync, content scan & R2-first quotes | Target private R2 bucket name (e.g. `bookarium-assets`) storing `books/<id>.txt.gz`, fallback `books/<id>.epub` / `books/<id>.html.zip`, `covers/<id>.jpg`, and `_meta/r2-sync-state.json.gz`. *(Full 78k+ catalog exceeds R2's 10 GB free-tier allowance).* |
| **`R2_ACCESS_KEY_ID`** | `catalog-sync.yml`, `r2-sync.yml`, `r2-content-scan.yml`, `quotes-sync.yml` | **Required** for live deployments, R2 asset sync, content scan & R2-first quotes *(Read-Only sufficient for Vercel & `r2-content-scan.yml`; Read & Write bucket-scoped required for `r2-sync.yml` / `catalog-sync.yml`)* | **Cloudflare Dashboard $\to$ R2 $\to$ Manage R2 API Tokens**. Keep a separate Read-Only token in Vercel and a Read & Write bucket-scoped token in GitHub Secrets. |
| **`R2_SECRET_ACCESS_KEY`** | `catalog-sync.yml`, `r2-sync.yml`, `r2-content-scan.yml`, `quotes-sync.yml` | **Required** for live deployments, R2 asset sync, content scan & R2-first quotes | HMAC-SHA256 signing secret paired with `R2_ACCESS_KEY_ID` for AWS SigV4 R2 API operations (`ListObjectsV2`, `GetObject`, `PutObject`, `DeleteObject`). |
| **`R2_READ_ACCESS_KEY_ID`** / **`R2_READ_SECRET_ACCESS_KEY`** | `quotes-sync.yml`, `r2-content-scan.yml`, `catalog-sync.yml` *(`catalog_sync` + `quotes_sync` steps)* | *Optional (Recommended)* *(Falls back to `R2_ACCESS_KEY_ID` / `R2_SECRET_ACCESS_KEY`)* | Optional bucket-scoped **Object Read only** R2 API credentials preferred by read-only CI steps so preflight R2 checks, quote extraction, and content scans never receive write/delete R2 keys. |
| **`GITHUB_TOKEN`** | `catalog-sync.yml`, `catalog-tag-sync.yml`, `r2-sync.yml`, `release.yml` | **Automatic** *(Built-in)* | Provisioned automatically by GitHub Actions; requires no manual secret creation. Must remain allowed to write releases and move tags (`contents: write`) in repository workflow permissions (used read-only in `r2-sync.yml` to download `catalog-cache` release snapshots). |

> **Branch Protection on Secret-Bearing `workflow_dispatch` Jobs**: All `6` secret-bearing manual/scheduled workflows (`catalog-sync.yml`, `r2-sync.yml`, `quotes-sync.yml`, `translations-sync.yml`, `cache-purge.yml`, and `r2-content-scan.yml`) enforce job-level `if: github.ref == 'refs/heads/master'` (verified automatically by `validateGitHubWorkflowSecurity` in [`scripts/lib/sast/supply-chain-and-workflows.js`](../scripts/lib/sast/supply-chain-and-workflows.js)), preventing production credentials from executing on non-`master` branches.

### 2.2 Permanent Release Snapshot Asset (`catalog-cache`)
- [`catalog-sync.yml`](../.github/workflows/catalog-sync.yml) persists `gutenberg-catalog-cache.json.gz` (~4.5–6.4 MB) and its companion `gutenberg-catalog-cache.json.gz.sha256` checksum sidecar inside a permanent GitHub Release tagged `catalog-cache` instead of short-lived GitHub Actions caches.
- **Zero manual bootstrap needed & fail-closed checksum verification**: on restore, `loadCatalogSnapshotCache` verifies `gutenberg-catalog-cache.json.gz` against `gutenberg-catalog-cache.json.gz.sha256` via `crypto.timingSafeEqual` (falling back safely to live Supabase diff queries if corrupt or tampered, and gracefully tolerating a missing `.sha256` sidecar on legacy pre-upgrade snapshots); on the first full non-dry-run run (`dry_run: false` with blank `limit`), `catalog-sync.yml` automatically creates or updates the `catalog-cache` release (`gh release upload ... --clobber`) with both files, guarded by a `>= 50,000`-book safety floor.
- **Snapshot vs. auto-generated Source Archives**: `gutenberg-catalog-cache.json.gz` and `.sha256` update **only** on live `catalog-sync.yml` runs, whereas GitHub auto-generates `Source code (zip)` / `(tar.gz)` from the `catalog-cache` Git tag (`.../archive/refs/tags/catalog-cache.zip`). Both [`catalog-tag-sync.yml`](../.github/workflows/catalog-tag-sync.yml) (on `push` to `master`) and live `catalog-sync.yml` uploads advance `refs/tags/catalog-cache` in place (`PATCH` API with `force: true`), keeping source archives current with `master` without touching the catalog snapshot assets.

### 2.3 Vercel Edge Cache Tag Invalidation (`Vercel-Cache-Tag`)
- Live database and asset responses attach semantic CDN tags (`catalog`, `quotes`, or `catalog,quotes` on `GET /api/books`, `translations` on `GET /api/books/translations`, `covers` on `GET /api/books/content?type=cover` and `/covers/[file]`, and `book-content` on `GET /api/books/content` plain text & `type=epub|html_zip` binary archive delivery), while fallback `"cache"` and `no-store` error responses omit tags.
- On live runs (`dry_run != true`), `catalog-sync.yml` dynamically composes SWR tags strictly from mutated step outputs + `r2-swr-purge-tags.txt` (skipping zero-diff runs) and invokes `scripts/purge-vercel-cache.js --tags="$R2_HARD_TAGS" --hard-delete` separately for `r2-purge-tags.txt`; `translations-sync.yml` and `quotes-sync.yml` purge `translations` and `quotes`; `r2-sync.yml` purges `r2-swr-purge-tags.txt` via SWR first and then `r2-purge-tags.txt` via `--hard-delete`; and [`cache-purge.yml`](../.github/workflows/cache-purge.yml) lets operators invalidate any custom subset manually (`purge_catalog`, `purge_quotes`, `purge_translations`, `purge_covers`, `purge_book_content`, `purge_book_og`) without re-syncing Supabase.

---

## ⚙️ 3. Workflow-by-Workflow Operator Reference

### 3.1 `Gutenberg Catalog Sync` ([`.github/workflows/catalog-sync.yml`](../.github/workflows/catalog-sync.yml))

Consolidates all scheduled database synchronization into a single deterministic Sunday pipeline so `translations`, `quotes`, and Edge CDN tags always update from the latest catalog state without overlapping cron contention.

- **Triggers**:
  - Scheduled: `cron: 17 2 * * 0` (Every Sunday at `02:17 UTC`)
  - Manual: `workflow_dispatch`
- **Concurrency & Permissions**: `concurrency: gutenberg-catalog-sync` (`cancel-in-progress: false`), top-level `permissions: contents: read` (`sync` job runs read-only against GitHub contents while a dedicated secret-free `refs/heads/master`-only `publish-cache` job requests `contents: write` strictly to upload verified snapshot artifacts; explicit `GH_REPO` / `--repo "${GITHUB_REPOSITORY}"` binding on `gh` calls), `timeout-minutes: 90` (`sync`) / `10` (`publish-cache`)
- **Manual Inputs (`workflow_dispatch`)**:

| Input | Type | Required | Default | Description & Behavior |
| :--- | :--- | :--- | :--- | :--- |
| `limit` | `string` | No | `""` *(blank)* | Optional max books to ingest (e.g. `100` for smoke tests). Leave blank to process all ~78,000+ books and refresh the `catalog-cache` release asset. |
| `update_existing` | `boolean` | No | `false` | Pass `--update-existing` to force full row overwrites on `sync-gutenberg-catalog.js` and `ingest-translations.js` (default diffs field-by-field and preserves existing `quotes`). |
| `dry_run` | `boolean` | No | `false` | Simulate all 4 ingestion stages without mutating Supabase, Cloudflare R2, uploading `catalog-cache`, or purging Vercel Edge cache. |
| `rsync_host` | `choice` | No | `'auto'` | `rsync` failover mirror priority for Step 1 catalog feeds (`::gutenberg-epub/feeds/` via `sync-gutenberg-catalog.js`, used when `/cache/epub/feeds/` HTTPS fails or `--feed-source=rsync`): `'auto'` (`--list-only` newest-`mtime` freshness probe with `ftp.ibiblio.org` primary $\rightarrow$ `aleph.gutenberg.org` failover), `'ibiblio'` (`ftp.ibiblio.org` $\rightarrow$ `aleph.gutenberg.org`), or `'aleph'` (`aleph.gutenberg.org` $\rightarrow$ `ftp.ibiblio.org`) via `--rsync-host=...`. *(Step 2 `r2_sync` forwards `--rsync-host=${INPUT_RSYNC_HOST:-auto}` when set.)* |
| `skip_r2` | `boolean` | No | `false` | Bypass the Cloudflare R2 delta asset sync step during catalog-only dispatches. |
| `r2_limit` | `string` | No | `""` *(blank)* | Optional max missing books to upload to R2 (defaults to `limit` when set, otherwise bounded by `--max-minutes=25`). |
| `sync_txt` | `boolean` | No | `true` | Sync plain-text volumes (`books/<id>.txt.gz`, primary format). |
| `sync_epub` | `boolean` | No | `false` | Explicitly sync/backfill EPUB volumes (`books/<id>.epub`) when `.txt` is missing/oversized. |
| `sync_html` | `boolean` | No | `false` | Explicitly sync/backfill HTML ZIP volumes (`books/<id>.html.zip`) when `.txt` is missing/oversized. |
| `auto_fallback_rich_format` | `boolean` | No | `true` | Automatically fall back to `EPUB` $\to$ `HTML ZIP` when `.txt` is missing/oversized (active on Sunday cron; ignored if `sync_epub` or `sync_html` is checked). |

- **CI Execution Sequence**:
  1. Checkout repo (`actions/checkout@v7` with `persist-credentials: false`), setup Node `24` with npm cache (`actions/setup-node@v7`), and run `npm ci --ignore-scripts`.
  2. Download `gutenberg-catalog-cache.json.gz` and companion `gutenberg-catalog-cache.json.gz.sha256` (if published) from release `catalog-cache` (`gh release download catalog-cache` with `GH_TOKEN`).
  3. Run `node scripts/sync-gutenberg-catalog.js --cache-file=gutenberg-catalog-cache.json.gz --diff-output=quote-diff.json` (+ `--formats=...`, `--auto-fallback` / `--no-auto-fallback`, `--dry-run`, `--update-existing`, `--require-checksum` when cached snapshot exists, `--rsync-host=HOST`, `--limit=N` per inputs) via official `https://www.gutenberg.org/cache/epub/feeds/` HTTPS primary (`Content-Length` truncation guard, `60s` idle timeout, HTML rejection) with automatic port-873 `rsync` (`::gutenberg-epub/feeds/`) failover (`30s` CI progress heartbeats), verifying snapshot `.sha256`, `--list-only` freshness & exact `expectedBytes` completeness, `< 64 KB/s` throttle failover past `45s`, non-zero `tar`/`rsync` fail-closed integrity, RDF `<pgterms:file>` `pg_formats` caching, RDF outage `copyright: true` preservation / new-volume deferral (`reconcileBatchWithoutRdfRights`), and `H2` PD format-breakdown integrity reporting to `$GITHUB_STEP_SUMMARY`.
  4. **Run Cloudflare R2 Delta Asset Sync** (unless `skip_r2=true` or all 4 `R2_*` secrets are unset; `continue-on-error: true`): runs `node scripts/sync-r2-assets.js --source=rsync --rsync-host=${INPUT_RSYNC_HOST:-auto} --max-minutes=25 --purge-tags-file=r2-purge-tags.txt --format-report-out=r2-format-report.json` (+ `--formats=...` or `--covers-only`, `--auto-fallback` / `--no-auto-fallback`, `--cache-file=gutenberg-catalog-cache.json.gz`, `--dry-run`, `--limit=N`), promoting strictly newer mirrors under `--rsync-host=auto` via `--list-only` freshness checks (`probeRsyncFeedMetadata` / `rankFeedHostsByFreshness`), skipping empty Pass 1 manifests, gating `.txt` & `RICH_FALLBACK_BATCH_SIZE = 25`-chunked Pass 3 `.epub`/`.html.zip` fallbacks on RDF `pg_formats` with live `rsync --progress` telemetry and per-book stdout logs, safeguarding `_meta/r2-sync-state.json.gz` via read-fail preservation + remote union merge + `try ... finally` checkpoints, writing conditional hard-delete tags (`r2-purge-tags.txt`, surgical `book:<id>`/`cover:<id>` for `<= 16` items) on deletes/`--force` overwrites and SWR tags (`r2-swr-purge-tags.txt`) for newly uploaded covers, and publishing `Readable Catalog` + `Catalog Metadata Cache` telemetry.
  5. **Reconcile R2 Fallback Formats into Catalog & Snapshot** (`if: steps.catalog_sync.outcome == 'success' && dry_run != 'true'` and `-s r2-format-report.json`; `continue-on-error: true`): runs `node scripts/sync-gutenberg-catalog.js --reconcile-formats=r2-format-report.json --cache-file=gutenberg-catalog-cache.json.gz --require-checksum` to update `public.books.content_format` and `gutenberg-catalog-cache.json.gz` and append `## 🔄 Post-R2 Format Reconciliation` (with the final patched snapshot `SHA-256`) ahead of staging the snapshot.
  6. When `github.ref == 'refs/heads/master'`, `dry_run != 'true'`, `limit == ''`, `catalog_sync.outcome == 'success'`, and both `gutenberg-catalog-cache.json.gz` and `gutenberg-catalog-cache.json.gz.sha256` exist (verified via `sha256sum -c`): upload the generated snapshot + `.sha256` sidecar as a short-lived workflow artifact (`actions/upload-artifact`) and signal the dedicated secret-free `publish-cache` job (`permissions: contents: write`, running via `if: always() && !cancelled() && github.ref == 'refs/heads/master' && needs.sync.outputs.publish_snapshot == 'true'`) to independently verify `needs.sync.outputs.snapshot_sha256` and `sha256sum -c`, upload to the `catalog-cache` release (`gh release upload --repo ... --clobber`), and advance `refs/tags/catalog-cache` in place without sharing Supabase/R2/Vercel secrets with `contents: write`.
  7. Run `node scripts/ingest-translations.js` (`continue-on-error: true`, + `--dry-run`, `--update-existing`, and `--limit=N` or `--all` when `limit` is blank) with `45,000ms` Wikidata socket timeout, strict FK pre-checks, bisected batch upsert retries, and `H2` `$GITHUB_STEP_SUMMARY` reporting.
  8. If all 4 `R2_*` secrets exist, run `node scripts/sync-featured-quotes.js --source=r2 --diff-file=quote-diff.json` (`continue-on-error: true`) reading `books/<id>.txt.gz` strictly from private Cloudflare R2 at `0s` external mirror delay (+ `--dry-run`, `--limit=N`); when all 4 `R2_*` secrets are unset, skip gracefully (`exit 0`).
  9. When `dry_run != 'true'` and at least one of `catalog_sync` / `trans_sync` / `quotes_sync` succeeded (`if: always() && !cancelled()`): compose SWR tags strictly from mutated steps (`catalog_mutated`, `reconcile_mutated`, `trans_mutated`, `quotes_mutated` + optional `r2-swr-purge-tags.txt`, skipping zero-diff runs) and run `node scripts/purge-vercel-cache.js --tags="$SWR_TAGS"` (default `invalidate-by-tags`); when `r2-purge-tags.txt` is non-empty, run `node scripts/purge-vercel-cache.js --tags="$R2_HARD_TAGS" --hard-delete`.
  10. Run `Verify Downstream Step Outcomes` to exit `1` if `r2_sync`, `reconcile_formats`, `trans_sync`, or `quotes_sync` failed after retries so transient faults never pass silently even after Edge cache purging completes.
  11. Run `Alert on Scheduled Run Failure` (`if: failure() && !cancelled() && github.event_name == 'schedule' && github.ref == 'refs/heads/master'`) to emit a `::error::` failure banner for scheduled Sunday runs.
- **Local CLI Equivalents**:
  ```bash
  # Dry-run catalog diff + inspect options (pin a specific rsync host if needed)
  npm run catalog:sync -- --dry-run --limit=100 --rsync-host=ibiblio
  node scripts/sync-gutenberg-catalog.js --help

  # Live full chain matching Sunday CI
  npm run catalog:sync -- --cache-file=gutenberg-catalog-cache.json.gz --diff-output=quote-diff.json --formats=txt --auto-fallback
  npm run r2:sync -- --cache-file=gutenberg-catalog-cache.json.gz --source=rsync --rsync-host=auto --max-minutes=25 --formats=txt --auto-fallback --purge-tags-file=r2-purge-tags.txt --format-report-out=r2-format-report.json
  node scripts/sync-gutenberg-catalog.js --reconcile-formats=r2-format-report.json --cache-file=gutenberg-catalog-cache.json.gz
  npm run translations:sync -- --all
  npm run quotes:sync -- --source=r2 --diff-file=quote-diff.json
  node scripts/purge-vercel-cache.js --tags=catalog,quotes,translations
  ```

---

### 3.2 `Featured Quotes Sync` ([`.github/workflows/quotes-sync.yml`](../.github/workflows/quotes-sync.yml))

On-demand Cloudflare R2-only quote extractor maintaining Bookarium's **Two-Tier Bounded Quote Pool (`Top 500 Popular + Rolling 64 Most Recent`)** in `public.books.quotes` with Option-A `1-for-1` out-of-window surplus pruning (`<= 2,000` per run). Reads unabridged `.txt.gz` volumes strictly from private Cloudflare R2 (`--source=r2` at `0s` external mirror delay, recording uncached items as non-sentinel `r2-miss` skips and failing fast if `R2_*` secrets are missing) and prints active `Text Source` telemetry in the pre-batch startup banner and `$GITHUB_STEP_SUMMARY`.

- **Triggers**: `workflow_dispatch` only *(automated Sunday runs are chained in `.github/workflows/catalog-sync.yml`)*
- **Concurrency & Permissions**: `concurrency: featured-quotes-sync` (`cancel-in-progress: false`), `permissions: contents: read`, `timeout-minutes: 30`
- **Manual Inputs (`workflow_dispatch`)**:

| Input | Type | Required | Default | Description & Validation Rules |
| :--- | :--- | :--- | :--- | :--- |
| `limit` | `string` | No | `'50'` | Max volumes to quote in this batch (`40 Popular + 10 Recent` slot split). |
| `target_count` | `string` | No | `'14'` | Desired quotes extracted per volume (`10–16` bounded). |
| `ids` | `string` | No | `''` | Comma-separated Gutenberg IDs for targeted backfill (blank uses automatic priority pool scanning). |
| `force_refresh` | `boolean` | No | `false` | Re-extract and overwrite quotes even for already-populated IDs (`--force`). |
| `dry_run` | `boolean` | No | `false` | Simulate extraction and generate SQL preview without writing Supabase or purging Vercel Edge cache. |

- **CI Execution Sequence**:
  1. Checkout repo (`persist-credentials: false`), setup Node `24` with npm cache, `npm ci --ignore-scripts`.
  2. Run `node scripts/sync-featured-quotes.js --source=r2` with `limit`, `target_count`, optional `--ids=...`, `--force`, and `--dry-run`.
  3. When `dry_run != 'true'`: run `node scripts/purge-vercel-cache.js --tags=quotes`.
- **Local CLI Equivalents**:
  ```bash
  # Dry-run without DB mutation (inspect --help for all flags)
  npm run quotes:sync -- --dry-run
  node scripts/sync-featured-quotes.js --help

  # Strict R2-only backfill (0s delay, non-sentinel skip on R2 misses)
  npm run quotes:sync -- --source=r2 --limit=50

  # Sync specific classics or custom prune window
  npm run quotes:sync -- --source=r2 --ids=1342,84,2701 --force
  npm run quotes:sync -- --source=r2 --limit=50 --max-prune=2000
  node scripts/purge-vercel-cache.js --tags=quotes
  ```

---

### 3.3 `Gutenberg Translations Sync` ([`.github/workflows/translations-sync.yml`](../.github/workflows/translations-sync.yml))

On-demand FRBR relational edition clusterer fetching Wikidata `P2034` / `P407` mappings (with offline cache fallback) and batch-upserting multilingual book links into `public.book_translations`.

- **Triggers**: `workflow_dispatch` only *(automated Sunday runs are chained in `.github/workflows/catalog-sync.yml`)*
- **Concurrency & Permissions**: `concurrency: gutenberg-translations-sync` (`cancel-in-progress: false`), `permissions: contents: read`, `timeout-minutes: 20`
- **Manual Inputs (`workflow_dispatch`)**:

| Input | Type | Required | Default | Description & Behavior |
| :--- | :--- | :--- | :--- | :--- |
| `limit` | `string` | No | `''` *(blank)* | Max Wikidata statements to process; blank automatically passes `--all` for full cluster ingestion. |
| `update_existing` | `boolean` | No | `false` | Pass `--update-existing` to overwrite existing translation cluster rows. |
| `dry_run` | `boolean` | No | `false` | Validate clustering without writing to Supabase or purging Vercel Edge cache. |

- **CI Execution Sequence**:
  1. Checkout repo (`persist-credentials: false`), setup Node `24` with npm cache, `npm ci --ignore-scripts`.
  2. Run `node scripts/ingest-translations.js` (+ `--dry-run`, `--update-existing`, and `--limit=N` or `--all`), publishing the `## 🌐 Relational Translations Sync — Run Report` summary to `$GITHUB_STEP_SUMMARY`; when `NEXT_PUBLIC_SUPABASE_URL` is unset, skips live DB upserts cleanly (generating `supabase/seed_translations.sql` unless `--dry-run`) and exits `0`.
  3. When `dry_run != 'true'`: run `node scripts/purge-vercel-cache.js --tags=translations`.
- **Local CLI Equivalents**:
  ```bash
  npm run translations:sync -- --dry-run
  npm run translations:sync -- --limit=200
  npm run translations:sync -- --all
  node scripts/ingest-translations.js --help
  node scripts/purge-vercel-cache.js --tags=translations
  ```

---

### 3.4 `Manual Cache Purge` ([`.github/workflows/cache-purge.yml`](../.github/workflows/cache-purge.yml))

Lightweight, standalone `workflow_dispatch`-only utility for selectively invalidating Vercel Edge `Vercel-Cache-Tag` caches without running `npm ci` or touching Supabase.

- **Triggers**: `workflow_dispatch` only
- **Concurrency & Permissions**: `concurrency: cache-purge` (`cancel-in-progress: false`), `permissions: contents: read`, `timeout-minutes: 5`
- **Dependencies**: Zero `npm ci` / zero npm cache (uses Node `24` built-in `fetch` directly; completes in seconds).
- **Manual Inputs (`workflow_dispatch`)**:

| Input | Type | Required | Default | Description & Validation Rules |
| :--- | :--- | :--- | :--- | :--- |
| `purge_catalog` | `boolean` | No | `false` | Purge `catalog` Edge tag (`/api/books` catalog listings & book metadata). |
| `purge_quotes` | `boolean` | No | `false` | Purge `quotes` Edge tag (`/api/books?pool=quotes` & `has_quotes=true`). |
| `purge_translations` | `boolean` | No | `false` | Purge `translations` Edge tag (`/api/books/translations` FRBR editions). |
| `purge_covers` | `boolean` | No | `false` | Purge `covers` Edge tag (`/api/books/content?type=cover` & `/covers/[file]` private R2 JPEG proxies). |
| `purge_book_content` | `boolean` | No | `false` | Purge `book-content` Edge tag (`/api/books/content` plain-text and `type=epub|html_zip` binary archive delivery). |
| `purge_book_og` | `boolean` | No | `false` | Purge `book-og` Edge tag (`/og/books/[file]` dynamic OpenGraph book cards). |
| `target` | `choice` (`production`, `preview`) | **Yes** | `'production'` | Target Vercel environment (`production` or `preview`). |
| `hard_delete` | `boolean` | No | `false` | Use hard deletion (`dangerously-delete-by-tags`) instead of default SWR invalidation (`invalidate-by-tags`). Reserve for urgent legal takedowns or corrupted assets. |
| `dry_run` | `boolean` | No | `false` | Build target endpoint URL, log payload, and publish `$GITHUB_STEP_SUMMARY` without calling Vercel API. |

- **Fail-Fast Safety Guard**: All six tag checkboxes start **unchecked (`false`)** intentionally so operators never trigger accidental full purges; submitting with zero checkboxes checked immediately fails (`exit 1`) with an error notice in logs and Job Summary before contacting Vercel.
- **CI Execution Sequence**:
  1. Checkout repo and setup Node `24`.
  2. Bind inputs via `env:` (no direct shell interpolation), validate at least one tag checkbox is `true` and `target` is `production` or `preview`.
  3. Execute `node scripts/purge-vercel-cache.js --tags=<selected> --target=<target> [--hard-delete] [--dry-run]`.
- **Local CLI Equivalents**:
  ```bash
  # Preview request safely without contacting Vercel API
  node scripts/purge-vercel-cache.js --tags=quotes --target=production --dry-run

  # Purge selected tags or all 6 Edge tags on production
  node scripts/purge-vercel-cache.js --tags=catalog,quotes,translations,covers,book-content,book-og --target=production
  ```

---

### 3.5 `CI Pipeline` ([`.github/workflows/ci.yml`](../.github/workflows/ci.yml))

Continuous integration quality gate verifying every branch push and pull request through the complete **7-Gateway Quality Engine** without requiring any external keys or secrets.

- **Triggers**: `push` and `pull_request` on branches `main`, `master`, `dev`
- **Concurrency & Permissions**: `concurrency: ci-${{ github.workflow }}-${{ github.ref }}` (`cancel-in-progress: ${{ github.event_name == 'pull_request' }}`), `permissions: contents: read`, `timeout-minutes: 25` (`validate`) / `10` (`schema-verify`)
- **Required Secrets**: **None** (runs hermetically with MSW v3 network mocks, bundled test fixtures, and an ephemeral `postgres:17-alpine` service)
- **CI Execution Sequence** (2 parallel jobs):
  1. **`validate` (`Lint, Test & Build`, `25m`)**: Checkout repo (`actions/checkout` with `persist-credentials: false`), setup Node `24` with npm cache (`actions/setup-node`), run `npm ci --ignore-scripts` (exact commit-SHA pins live in [Related GitHub Automation & Marketplace Actions](#-4-related-github-automation--marketplace-actions)).
  2. Execute `npm run verify:build` (Pass 0.5 secret/env/AST boundary scan $\to$ Pass 0.75 7-Pillar OWASP/SAST/License-SCA/Workflow/AST taint suite $\to$ Pass 1 TypeScript $\to$ Pass 3 Vitest with `96/96/93/86` V8 coverage $\to$ Pass 2 zero-spawn MSW verification $\to$ Pass 4 AST doc sync parity incl. `SECURITY.md` $\to$ Pass 5 ADR, 19 governance docs, circular `SECURITY.md` parity, 1:1 SQL$\leftrightarrow$TS parity, 1:1 workflow/cron parity & co-location $\to$ Pass 6 ESLint zero-warning + Knip $\to$ Pass 7 Next.js production build + compiled `.next/routes-manifest.json` & batched live `127.0.0.1` HTTP smoke probe).
  3. Execute `git diff --exit-code` across the deterministic AST/SemVer/contract living-documentation artifacts (`docs/ARCHITECTURE.md`, `7` modular specs under `docs/architecture/`, `docs/CODEBASE_MAP.md`, `docs/GUTENBERG_PARSER.md`, `docs/SYSTEM_CONTRACTS.md` (`+ 6` modular slices under `docs/contracts/`), `docs/GITHUB_ACTIONS.md`, `docs/PIPELINE_GUIDE.md`, `CHANGELOG.md`, `ROADMAP.md`, `package.json`, `package-lock.json`, and `SECURITY.md`), plus `git diff --exit-code -I '^\[!\[Code Coverage\]' -- README.md` to reject unsynchronized PR drift across `README.md` (Diagram 1, Latest Release, suite/contract telemetry) while tolerating `0.01%` V8 coverage-badge floats (and deliberately excluding `docs/QUALITY_AUDIT_REPORT.md` and `docs/quality-audit-results.json`; `next-env.d.ts` is gitignored).
  4. **`schema-verify` (`Verify Schema on Postgres 17`, `10m`, runs in parallel after `validate:`)**: Spins up `postgres:17-alpine` (`POSTGRES_HOST_AUTH_METHOD: trust`, zero hardcoded passwords), installs `postgresql-client`, applies [`supabase/verify/ci-auth-shim.sql`](../supabase/verify/ci-auth-shim.sql), double-applies [`supabase/schema.sql`](../supabase/schema.sql) with `psql -v ON_ERROR_STOP=1` (never `-1` / `--single-transaction` due to the atomic `BEGIN; ... COMMIT;` quota-trigger block), and executes the 9-group [`supabase/verify/ci-schema-assertions.sql`](../supabase/verify/ci-schema-assertions.sql) behavioral suite (`handle_new_user`, column grants/`invite_rate_limit_events`, `update_scholar_username`, bookshelf guards, `enforce_user_row_quota`, `extensions.unaccent` FTS/`query_books_by_facet`, fellowship dual-`100%` auto-complete, deletion challenge/`delete_current_user`, and public/session RPCs).
- **Local CLI Equivalents**:
  ```bash
  # Exact CI command (full 7-Gateway Quality Engine)
  npm run verify:build

  # Faster standalone security + governance check (Passes 0.5, 0.75 & 5)
  npm run security:audit
  ```

---

### 3.6 `Automated Release & Publish` ([`.github/workflows/release.yml`](../.github/workflows/release.yml))

Automated semantic release pipeline that re-verifies the entire repository, extracts matching release notes from [`CHANGELOG.md`](../CHANGELOG.md), and publishes a signed GitHub Release.

- **Triggers**:
  - `workflow_run` on `CI Pipeline` (`types: [completed]`, `branches: [master]`) *(guarded `check-release` skips failed/non-push runs and already-tagged WIP pushes in ~5s, and auto-releases whenever `package.json` advances to an untagged SemVer version — reusing CI verification with `skip_verify=true` so `verify-build.js` never runs twice on the same commit)*
  - `push` matching `tags: ['v*']`
  - `workflow_dispatch` with optional `tag` string *(defaults dynamically to `v<package.json version>` — no hardcoded patch default; skips idempotently if that release already exists)*
- **Permissions & Timeout**: Top-level `contents: read` (inherited by read-only `check-release` and `verify`); `contents: write` scoped strictly to the zero-checkout `publish` job, `timeout-minutes: 5` (`check-release`) / `25` (`verify`) / `5` (`publish`)
- **Required Secrets**: Built-in `GITHUB_TOKEN` (automatic)
- **CI Execution Sequence**:
  1. `check-release` job (`contents: read`, job-level `if:` skips fork PRs and failed/non-push `workflow_run` events via `head_repository.full_name == github.repository`, shallow checkout of `workflow_run.head_sha` or `github.sha`, zero `npm ci` / zero checked-out JS execution): Verifies `workflow_run` conclusion/event/branch/repository via `env:`, reads `package.json` version, checks `gh api` / `gh release view` to skip already-tagged/released WIP pushes (and duplicate `workflow_dispatch` runs) cleanly in ~5s, verifies matching `## [X.Y.Z]` exists in `CHANGELOG.md` for new releases, extracts `RELEASE_NOTES.md` via pure POSIX `awk` (safely ignoring any `## [Unreleased]` block above it), computes `RELEASE_NOTES.md.sha256` + `notes_sha256` output, uploads the `release-notes` artifact, and emits `should_release`, `tag`, `target_sha`, `skip_verify`, and `notes_sha256`.
  2. `verify` job (`needs: check-release`, `if: github.event_name != 'workflow_run' && needs.check-release.outputs.should_release == 'true' && needs.check-release.outputs.skip_verify != 'true'`, `contents: read`): Runs strictly on manual/tag dispatches (completely skipped on CI-verified `workflow_run` auto-releases), checking out the immutable triggering `github.sha` (no dynamic `ref:` checkout) with `fetch-depth: 0` and `persist-credentials: false`, setting up Node `24` (no `cache: 'npm'`), running `npm ci --ignore-scripts`, running `npm run verify`, and enforcing the same `git diff --exit-code` living-doc drift check as `ci.yml`.
  3. `publish` job (`needs: [check-release, verify]`, `if: always() && !cancelled() && needs.check-release.result == 'success' && needs.check-release.outputs.should_release == 'true' && ((needs.check-release.outputs.skip_verify == 'true' && needs.verify.result == 'skipped') || needs.verify.result == 'success')`, zero-checkout `contents: write`): Download `RELEASE_NOTES.md` + `.sha256`, verify integrity against both `RELEASE_NOTES.md.sha256` and the independent `needs.check-release.outputs.notes_sha256` digest, and create the tag + GitHub Release via `softprops/action-gh-release` (`target_commitish: target_sha`, `make_latest: true`, `generate_release_notes: true`; exact commit-SHA pin in [Related GitHub Automation & Marketplace Actions](#-4-related-github-automation--marketplace-actions)).
- **Local Pre-Release Checklist**:
  ```bash
  # Preview and cut pending UNRELEASED entries into the next SemVer release
  npm run release:cut -- --dry-run
  npm run release:cut -- --auto
  npm run docs:sync:fast
  npm run gate:approve
  # Commit and push to master — release.yml automatically verifies, tags, and publishes!
  ```

---

### 3.7 `CodeQL SAST Analysis` ([`.github/workflows/codeql.yml`](../.github/workflows/codeql.yml))

Continuous inter-procedural GitHub CodeQL SAST scanning both TypeScript/JavaScript source code and GitHub Actions workflow definitions, publishing SARIF findings directly to GitHub's **Security $\to$ Code scanning** tab on public repositories.

- **Run Title (`run-name`)**: `'CodeQL SAST (${{ github.event_name }} on ${{ github.ref_name }})'` (visually distinguishes CodeQL runs from commit-titled `CI Pipeline` runs in the Actions feed)
- **Triggers**:
  - `push` and `pull_request` on `main`, `master`, `dev`
  - Scheduled: `cron: 30 1 * * 1` (Every Monday at `01:30 UTC`, staggered away from Sunday `catalog-sync.yml`)
- **Permissions & Concurrency**: Top-level `contents: read`; job-level `actions: read`, `contents: read`, `security-events: write`; `concurrency: codeql-${{ github.ref }}` (`cancel-in-progress: true`)
- **Language Matrix**: `javascript-typescript`, `actions` (`fail-fast: false`, `timeout-minutes: 20`)
- **GitHub Repository Settings Note**: Because Bookarium configures CodeQL via `.github/workflows/codeql.yml` (Advanced Setup), keep GitHub UI **Settings $\to$ Code security $\to$ CodeQL analysis** *Default setup* disabled so the two modes never conflict.

---

### 3.8 `Dependency Review` ([`.github/workflows/dependency-review.yml`](../.github/workflows/dependency-review.yml))

Automated pull-request supply-chain firewall backed by GitHub's Dependency Graph, blocking newly introduced `high` or `critical` vulnerabilities and incompatible copyleft (`GPL-2.0`, `GPL-3.0`, `AGPL-3.0`) transitive dependencies before merge.

- **Run Title (`run-name`)**: `'Dependency & License Review (PR #${{ github.event.pull_request.number }})'` (visually distinguishes dependency gates from commit-titled `CI Pipeline` runs on pull requests)
- **Triggers**: `pull_request` on `main`, `master`, `dev`
- **Permissions, Concurrency & Timeout**: `contents: read`, `concurrency: dependency-review-${{ github.ref }}` (`cancel-in-progress: true`), `timeout-minutes: 10`
- **Policy Configuration**: `fail-on-severity: high`, `deny-licenses: GPL-2.0, GPL-2.0-only, GPL-2.0-or-later, GPL-3.0, GPL-3.0-only, GPL-3.0-or-later, AGPL-3.0, AGPL-3.0-only, AGPL-3.0-or-later` (powered automatically on public repositories by GitHub Dependency Graph).

---

### 3.9 `Sync catalog-cache Tag` ([`.github/workflows/catalog-tag-sync.yml`](../.github/workflows/catalog-tag-sync.yml))

Lightweight zero-checkout automation keeping the `catalog-cache` Release's auto-generated `Source code (zip)` and `Source code (tar.gz)` aligned with `master` without altering `gutenberg-catalog-cache.json.gz` or `.sha256` snapshots or modifying [`ci.yml`](../.github/workflows/ci.yml)'s read-only permissions.

- **Run Title (`run-name`)**: `'Refresh catalog-cache Source Archives (${{ github.event_name }} on ${{ github.ref_name }})'` (visually distinguishes tag/archive refreshes from commit-titled `CI Pipeline` runs in the Actions feed)
- **Triggers**:
  - `push` on `master`
  - `workflow_dispatch`
- **Concurrency & Permissions**: `concurrency: catalog-cache-tag-sync` (`cancel-in-progress: true`), top-level `permissions: contents: read` with `contents: write` scoped strictly to the `sync_tag` job, `timeout-minutes: 5`
- **Dependencies**: Zero `npm ci`, zero `actions/checkout` (runs directly with GitHub's pre-installed `gh` CLI)
- **CI Execution Sequence**:
  1. Inspect whether the `catalog-cache` Release exists via `gh release view catalog-cache --repo "${GITHUB_REPOSITORY}"` with `GH_REPO: ${{ github.repository }}` (exiting `0` cleanly only when stderr reports `release not found` / `HTTP 404` on fresh forks, and failing loudly via `::error::` on unexpected CLI/API errors).
  2. Call `gh api --method PATCH "repos/${GITHUB_REPOSITORY}/git/refs/tags/catalog-cache" -f "sha=${GITHUB_SHA}" -F "force=true"` to advance the existing tag ref in place (never deleting the tag, preserving uploaded catalog assets).

---

### 3.10 `R2 Asset Delta & Backfill Sync` ([`.github/workflows/r2-sync.yml`](../.github/workflows/r2-sync.yml))

On-demand (`workflow_dispatch`) bulk backfill and ID repair workflow keeping private Cloudflare R2 storage (`books/<id>.txt.gz`, fallback `books/<id>.epub` / `books/<id>.html.zip`, `covers/<id>.jpg`, `_meta/r2-sync-state.json.gz`) synchronized with active public-domain catalog books strictly via fast targeted `rsync` / `wsl-rsync` `--files-from` (`ftp.ibiblio.org` $\leftrightarrow$ `aleph.gutenberg.org` multi-host failover with `--list-only` freshness ranking under `'auto'`) without re-downloading `rdf-files.tar.bz2`, updating Supabase catalog tables, or re-running quotes/translations.

- **Triggers**: `workflow_dispatch` only *(weekly automated delta runs execute as Step 2 inside `.github/workflows/catalog-sync.yml`)*
- **Concurrency & Permissions**: `concurrency: r2-asset-sync` (`cancel-in-progress: false`), `permissions: contents: read`, `timeout-minutes: 90`
- **Manual Inputs (`workflow_dispatch`)**:

| Input | Type | Required | Default | Description & Validation Rules |
| :--- | :--- | :--- | :--- | :--- |
| `limit` | `string` | No | `''` *(blank)* | Max queued volumes to process (leave blank to run up to `max_minutes`, prioritizing 27 hero classics then `download_count DESC`). |
| `ids` | `string` | No | `''` | Comma-separated Gutenberg IDs for targeted repairs (blank scans active catalog vs live R2 inventory). |
| `catalog_source` | `choice` | No | `'auto'` | Catalog input source (`auto` snapshot-first with Supabase fallback, `snapshot` release asset only, or `supabase` live `public.books` PK scan). |
| `source` | `choice` | No | `'rsync'` | Transfer engine exposed in GitHub UI: `'rsync'` (`ftp.ibiblio.org` / `aleph.gutenberg.org` `::gutenberg-epub` / `::gutenberg`) or `'auto'` *(local Windows CLI additionally supports `--source=wsl-rsync`)*. |
| `rsync_host` | `choice` | No | `'auto'` | Primary `rsync` host order: `'auto'` (`--list-only` freshness ranking promoting `aleph.gutenberg.org` when strictly newer, tie-breaking to `ftp.ibiblio.org` $\rightarrow$ `aleph.gutenberg.org` failover), `'ibiblio'` (`ftp.ibiblio.org` $\rightarrow$ `aleph.gutenberg.org` failover), or `'aleph'` (`aleph.gutenberg.org` $\rightarrow$ `ftp.ibiblio.org` failover). |
| `sync_txt` | `boolean` | No | `true` | Sync missing/targeted book plain texts as gzipped `.txt.gz` objects. |
| `sync_epub` | `boolean` | No | `false` | Sync original `.epub` archives as primary format (`books/<id>.epub`). |
| `sync_html` | `boolean` | No | `false` | Sync original `.html.zip` packages as primary format (`books/<id>.html.zip`). |
| `auto_fallback_rich_format` | `boolean` | No | `true` | Automatically fall back to `.epub` then `.html.zip` (`<= 25 MiB`) when `.txt` is unavailable or `> 15 MiB`. |
| `sync_covers` | `boolean` | No | `true` | Sync missing/targeted JPEG cover artwork (`pg<id>.cover.medium.jpg` $\to$ `covers/<id>.jpg`). *(At least one of `sync_txt`, `sync_epub`, `sync_html`, or `sync_covers` must be `true`.)* |
| `force` | `boolean` | No | `false` | Overwrite existing R2 objects in targeted scope (`--force`). |
| `recheck_missing` | `boolean` | No | `false` | Bypass the `90-day` confirmed-missing cooldown cached in `_meta/r2-sync-state.json.gz`. |
| `prune_withdrawn` | `boolean` | No | `true` | Delete copyrighted (`copyright === true`) and withdrawn PG keys (`>= 50,000` catalog floor). |
| `max_minutes` | `string` | No | `'75'` | Clean cutoff time budget in minutes before saving `_meta/r2-sync-state.json.gz` cleanly. |
| `dry_run` | `boolean` | No | `false` | Audit live R2 inventory and delta plan (`$GITHUB_STEP_SUMMARY`) without uploading or deleting R2 objects. |

- **CI Execution Sequence**:
  1. Checkout repo (`persist-credentials: false`), setup Node `24` with npm cache, `npm ci --ignore-scripts`.
  2. Regardless of `catalog_source`, attempt to restore `gutenberg-catalog-cache.json.gz` + `.sha256` from release `catalog-cache` via `gh release download` with `--repo "$GITHUB_REPOSITORY"` (`|| true`, continuing cleanly to live paginated `books_pkey` Supabase queries when `catalog_source` is `'auto'` or `'supabase'`).
  3. Exit `0` gracefully only when **all 4** `R2_*` GitHub Secrets are unset; otherwise execute `node scripts/sync-r2-assets.js` (`--catalog-source`, `--rsync-host` with `--list-only` freshness ranking under `auto`, `--purge-tags-file=r2-purge-tags.txt`, `--format-report-out=r2-format-report.json` on non-dry runs logging an operator `::notice::` when rich/fallback format updates need reconciliation, `pg_formats`-gated `.txt` & `RICH_FALLBACK_BATCH_SIZE = 25`-chunked Pass 3 `.epub`/`.html.zip` uploads with live `--progress` & per-book stdout logs, bounded parallel R2 PUT concurrency `8`, multi-host `ftp.ibiblio.org` $\leftrightarrow$ `aleph.gutenberg.org` retry failover & transport-error shielding, mid-chunk budget checks, and `try ... finally` state checkpoints) and publish the **Bucket Coverage** (`Readable Catalog` + per-format deletions), **Execution Telemetry** (`Catalog Metadata Cache`, `Active Formats`), and bounded **Changed Volumes** (`Content (.txt.gz / Rich)`) tables to `$GITHUB_STEP_SUMMARY`.
  4. When `dry_run != 'true'`, first purge SWR tags from `r2-swr-purge-tags.txt` (`node scripts/purge-vercel-cache.js --tags="$SWR_TAGS"`), then — when `r2-purge-tags.txt` is non-empty (`deleted > 0` or `--force` overwrites) — invoke `node scripts/purge-vercel-cache.js --tags="$PURGE_TAGS" --hard-delete` for affected `covers`/`book-content` tags.
- **Local CLI Equivalents**:
  ```bash
  # Dry-run R2 coverage audit (respects --formats & --auto-fallback)
  npm run r2:sync -- --dry-run --limit=100 --formats=txt --auto-fallback

  # Repair specific classics from live Supabase or run local Windows WSL rsync sync
  npm run r2:sync -- --catalog-source=supabase --ids=1342,84 --force --source=rsync --rsync-host=auto
  npm run r2:sync -- --cache-file=gutenberg-catalog-cache.json.gz --source=wsl-rsync --rsync-host=aleph --max-minutes=25
  ```

---

### 3.11 `R2 Content Integrity Scan` ([`.github/workflows/r2-content-scan.yml`](../.github/workflows/r2-content-scan.yml))

Manual-only (`workflow_dispatch`), zero-`npm ci` read-only audit scanning stored `books/<id>.txt.gz` objects in private Cloudflare R2 for unwanted or injected strings (`asiafilm` default) without consuming Vercel compute, Supabase queries, or Project Gutenberg mirror traffic.

- **Triggers**: `workflow_dispatch` only *(never runs on `push` or `cron`)*
- **Concurrency & Permissions**: `concurrency: r2-content-scan` (`cancel-in-progress: false`), `permissions: contents: read`, `timeout-minutes: 60`
- **Manual Inputs (`workflow_dispatch`)**:

| Input | Type | Required | Default | Description & Validation Rules |
| :--- | :--- | :--- | :--- | :--- |
| `terms` | `string` | Yes | `'asiafilm'` | Comma-separated literal search terms (`1–20` terms, matched via ReDoS-safe `indexOf`). |
| `prefix` | `choice` | No | `'books/'` | R2 key prefix allowlist (`'books/'`). |
| `ids` | `string` | No | `''` | Optional comma-separated Gutenberg IDs (blank = enumerate stored `books/*.txt.gz` keys). |
| `concurrency` | `string` | No | `'32'` | Parallel `GetObject` workers (`1–64`). |
| `limit` | `string` | No | `''` | Optional max number of stored books to scan. |
| `max_matches` | `string` | No | `'100'` | Max matched rows rendered in console and `$GITHUB_STEP_SUMMARY` (`1–500`). |
| `max_minutes` | `string` | No | `'45'` | Clean time-budget cutoff in minutes (`1–120`). |
| `case_sensitive` | `boolean` | No | `false` | Require exact letter casing when matching terms. |
| `fail_on_match` | `boolean` | No | `false` | Exit non-zero if any book matches a term. |
| `dry_run` | `boolean` | No | `false` | Enumerate keys via `ListObjectsV2` only (`0` `GetObject` Class B reads) and print projected inventory. |

- **CI Execution Sequence**:
  1. Checkout repo and setup Node `24` (no `npm ci`, zero third-party dependencies).
  2. Exit `0` gracefully when all 4 `R2_*` secrets are unset; otherwise validate `env:`-bound inputs cleanly and run `node scripts/scan-r2-content.js "${SCAN_ARGS[@]}"`.
  3. Streams throttled CI progress heartbeats (`10s` / `5%` intervals), live `[MATCH]` alerts, and capped inline read-error warnings while running, then reports matching book IDs, hit counts, and sanitized context snippets to `$GITHUB_STEP_SUMMARY` alongside Class A / Class B / MB downloaded telemetry.
- **Local CLI Equivalents**:
  ```bash
  # Dry-run key inventory only (0 Class B GetObject reads)
  npm run r2:scan -- --dry-run

  # Full bucket scan for 'asiafilm' or targeted check across specific book IDs
  npm run r2:scan
  npm run r2:scan -- --ids=1342,84 --terms=asiafilm,asiafilms
  ```

---

### 3.12 `Supabase Keep-Alive & Health Probe` ([`.github/workflows/supabase-keepalive.yml`](../.github/workflows/supabase-keepalive.yml))

Lightweight twice-weekly scheduled workflow (`zero checkout`, `zero npm ci`, `zero service_role`) preventing Supabase Free's 7-day inactivity auto-pause between Sunday `catalog-sync.yml` runs and verifying the live `/api/books?limit=1` catalog response envelope.

- **Triggers**: `cron: 13 4 * * 1,4` (Mondays & Thursdays `04:13 UTC`) + `workflow_dispatch`
- **Concurrency & Permissions**: `concurrency: supabase-keepalive` (`cancel-in-progress: false`), `permissions: contents: read`, `timeout-minutes: 5`
- **CI Execution Sequence**:
  1. Skip cleanly (`exit 0`) when `NEXT_PUBLIC_SUPABASE_URL` or `NEXT_PUBLIC_SUPABASE_ANON_KEY` are unset on forks; otherwise run a read-only `GET /rest/v1/catalog_taxonomies?select=slug&limit=1` anon REST probe (`--max-time 15`).
  2. Probe `${NEXT_PUBLIC_SITE_URL:-https://bookarium.vercel.app}/api/books?limit=1` and assert `HTTP 200` + valid JSON `{ results: [...] }` envelope.

---

## 🛠️ 4. Related GitHub Automation & Marketplace Actions

<!-- BEGIN:actions-pins -->
| Component | Configuration / Pin | Scope & Schedule |
| :--- | :--- | :--- |
| **Dependabot** | [`.github/dependabot.yml`](../.github/dependabot.yml) | Automated `weekly` PRs targeting `master` with 3-day release `cooldown` for `npm` dependencies (`open-pull-requests-limit: 5`, `chore(deps)`) and `github-actions` commit-SHA updates (`open-pull-requests-limit: 3`, `chore(ci)`). |
| **Checkout Action** | `actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1` (`v7.0.1`) | Used across `10` workflows (`fetch-depth: 0` in `release.yml` `verify` job; omitted in `catalog-tag-sync.yml`, `supabase-keepalive.yml`). |
| **Node.js Setup** | `actions/setup-node@8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce` (`v7.2.0`) | Pins `node-version: '24'` across 8 Node.js workflows (enables `cache: 'npm'` except `r2-content-scan.yml` and `cache-purge.yml` (zero npm dependencies); `release.yml` (cache disabled for cache-poisoning mitigation)). |
| **CodeQL Action (`init` / `analyze`)** | `github/codeql-action/*@536ab0cf61cdc964bbc218ac93b5274e7c297b2c` (`v4.39.7`) | Executes multi-target `javascript-typescript` and `actions` SARIF analysis inside `codeql.yml`. |
| **Dependency Review Action** | `actions/dependency-review-action@bbc44d14a204704ccc493733616cd1e93a0321ec` (`v5.0.1`) | Enforces `high` CVE and `GPL`/`AGPL` license checks on PR dependency changes inside `dependency-review.yml`. |
| **Release Publisher** | `softprops/action-gh-release@4b16ca36ffa01f3b44351ceb81325d21f48602d5` (`v3.1.1`) | Publishes GitHub Releases from extracted `CHANGELOG.md` notes inside `release.yml`. |
| **`actions/download-artifact`** | `actions/download-artifact@9000827ccba6bdab643e8b6fd33ac0654aef8333` (`v8.0.2`) | Pinned SHA action executed inside `catalog-sync.yml`, `release.yml`. |
| **`actions/upload-artifact`** | `actions/upload-artifact@cf430e030ddbb5b0abf93d22962f4752f3646cd9` (`v7.0.2`) | Pinned SHA action executed inside `catalog-sync.yml`, `release.yml`. |

> **Workflow Security Posture (Pass 0.75 Enforced)**: All 12 workflows declare explicit least-privilege read-only top-level `permissions:` (forbidding `write-all`, scoping `contents: write` strictly per job—e.g., `release.yml` read-only `verify` vs. zero-checkout `publish` and `catalog-tag-sync.yml` `sync_tag`), pin every external `uses:` step to a 40-character immutable commit SHA (`/@[0-9a-f]{40}$/`), set `persist-credentials: false` on every `actions/checkout` step (passing `--repo` / `GH_REPO` explicitly in zero-checkout `gh` jobs and pairing `always()` conditions with `!cancelled()`), enforce a 3-day release `cooldown` in `.github/dependabot.yml`, run `npm ci --ignore-scripts` where npm dependencies are installed, forbid combining `pull_request_target` with write permissions, and bind values via `env:` instead of directly interpolating `${{ ... }}` (`github.event.*`, `inputs.*`, `needs.*.outputs`, `github.ref`) inside comment-resilient `run:` shell blocks (including YAML chomping block scalars `|-`/`>-`).
<!-- END:actions-pins -->

---

## 🩺 5. Quick Operator Troubleshooting

| Symptom | Likely Cause | Resolution |
| :--- | :--- | :--- |
| `cache-purge.yml` fails immediately with *"At least one cache tag checkbox (`purge_catalog`, `purge_quotes`, `purge_translations`, `purge_covers`, `purge_book_content`, or `purge_book_og`) must be checked."* | All 6 tag checkboxes left unchecked (`false`). | Re-run **Manual Cache Purge** with one or more of `purge_catalog`, `purge_quotes`, `purge_translations`, `purge_covers`, `purge_book_content`, or `purge_book_og` checked. |
| `sync-r2-assets.js` fails with *"Partial Cloudflare R2 configuration detected"* or *"Invalid R2_ACCOUNT_ID / R2_BUCKET_NAME"* | Only some of the 4 `R2_*` secrets were configured, or `R2_BUCKET_NAME` contains uppercase characters. | Either provide all 4 valid `R2_*` secrets (with lowercase S3-compatible bucket naming) or leave all 4 unset to allow fork-safe `exit 0` skipping. |
| `r2_sync` / `quotes_sync` logs `::warning::` and fails via `Verify Downstream Step Outcomes` | An infrastructure outage caused failed transfers (`failed > 0`) accompanied by zero successes (`updated === 0` / `succeeded === 0`) or `>= 50%` failure ratio across `>= 5` attempts (`shouldFailR2SyncRun` / `shouldFailFeaturedQuotesRun`; zero-failure no-op runs exit `0`). | Upstream catalog snapshot and unaffected sibling steps still ran and purged Edge cache cleanly; inspect Step Summary logs and re-run `r2-sync.yml` or `quotes-sync.yml` individually once the upstream mirror/service recovers. |
| `quotes-sync.yml` fails before running script | One or more `R2_*` GitHub Secrets (`R2_ACCOUNT_ID`, `R2_BUCKET_NAME`, `R2_ACCESS_KEY_ID` / `R2_READ_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` / `R2_READ_SECRET_ACCESS_KEY`) or Supabase credentials are missing/incomplete, or an unsupported legacy flag (`--source=mirrors`, `--mirrors=`) was passed. | Configure valid `R2_ACCOUNT_ID`, `R2_BUCKET_NAME`, and matching R2 keys (`R2_READ_*` or `R2_*`) plus Supabase GitHub Secrets under Repository Settings $\to$ Actions, ensure `r2-sync.yml` has seeded target `.txt.gz` volumes, and run `--source=r2`. |
| Purge step exits `0` with skip notice in logs | `VERCEL_API_TOKEN` or `VERCEL_PROJECT_ID` is unset in GitHub Secrets. | Expected safe default for forks; add both secrets under Repository Settings $\to$ Actions to enable live CDN purges. |
| Vercel purge returns `401` / `403` | Token expired or team scope mismatched. | Regenerate `VERCEL_API_TOKEN`, verify `VERCEL_PROJECT_ID` (`prj_...`), and set `VERCEL_TEAM_ID` (`team_...`) if the project belongs to a Vercel Team / personal team scope. |
| `gh release download catalog-cache` prints not-found warning | First-ever cold sync before `catalog-cache` release exists. | Safe to ignore on first full live run (`limit` blank, `dry_run: false`): the `publish-cache` job (`Publish Verified Catalog Snapshot Cache`) creates the `catalog-cache` release automatically with `--latest=false` (never displacing official `vX.Y.Z` app releases) once active books exceed `50,000`. |
| `release.yml` fails in `check-release` missing `CHANGELOG.md` header | `package.json` version was bumped without a matching `## [X.Y.Z]` entry in `CHANGELOG.md`. | Run `npm run release:cut -- --auto` (which promotes `UNRELEASED` in [`scripts/generate-changelog.js`](../scripts/generate-changelog.js) and syncs the 5 versioned files directly; `npm run docs:sync:fast` syncs the 6th, `ROADMAP.md`), run `npm run docs:sync:fast`, and push to `master`. |
