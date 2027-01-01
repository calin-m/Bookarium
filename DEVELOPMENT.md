# Development Guide - Bookarium

## Getting Started

### Prerequisites
- Node.js 24+ (Node 24 LTS recommended, matching `package.json` `engines.node`)
- npm 10+

### Installation
```bash
npm install
```

### ⚡ Dev Fast-Path & Local Workspace Quirks
- **Daily iteration loop**: `npm run test:changed` → `npm run typecheck` → `npm run lint` → `npm run docs:sync:fast` → `npm run gate:approve` → `npm run security:audit` (run full `npm run verify` before PRs or commits).
- **Planning impact sweep**: Run `npm run plan:impact -- <paths>` during planning (or `npm run plan:impact` with no args after edits) for deterministic `T1`–`T6`, generator, guide, and co-located test discovery.
- **`next dev --webpack`**: Used explicitly in `dev`/`dev:open`/`dev:all` for Next.js 16 bundler parity with `next build --webpack`.
- **`next-env.d.ts` (gitignored)**: Next.js regenerates this file on `next typegen` (inside `npm run typecheck`), `next dev`, and `next build`; it is listed in `.gitignore` and never needs to be committed.
- **Mode 0 vs. Full Online Mode**: Local UI tests and IndexedDB work keyless without API keys; online catalog/reading routes require Supabase + private Cloudflare R2 env vars in `.env.local`.
- **Windows PowerShell 5.1**: Invoke `npm.cmd` / `npx.cmd` when policy blocks `.ps1` shims, and use `;` instead of `&&`.

### Everyday Development & Jurisdiction Testing
```bash
npm run dev                   # Start Next.js development server only (http://localhost:3000)
npm run dev:open              # Start Next.js dev server + auto-open browser via scripts/open-browser.js
npm run dev:all               # Start dev server alongside continuous Vitest watch runner
npm run typecheck             # Strict TypeScript compiler check (next typegen && tsc --noEmit)
npm run lint                  # ESLint zero-warning check (--max-warnings 0 + 9-rule bookarium-security)
npm run build                 # Production Next.js build (requires valid Supabase/site config or Mode 0 env)
```
Open [http://localhost:3000](http://localhost:3000) in your browser.

- **Jurisdiction Testing (`?country=XX` & Timezone)**: In local development (`NODE_ENV !== 'production'`), append `?country=US`, `?country=GB`, `?country=CO`, or `?country=MX` (or set `DEV_COUNTRY` in `.env.local`) to test `US 1930`, `Life+70`, `Life+80`, and `Life+100` copyright rules; note `src/proxy.ts` sets `bookarium-geo-country` (and silently ignores `?country=` on page URLs in production), while `?country=` is rejected with `HTTP 400` on `/api/books*`, `/covers/[file]`, and `/og/books/[file]` in production (`Rule 4`).
- **Windows WSL `rsync` Prerequisite**: Background `catalog:sync` and `r2:sync` scripts rely on `rsync`. On Windows, install Ubuntu/WSL with `rsync` (`wsl rsync --version`) and pass `--source=wsl-rsync` for local `r2:sync` runs.

### Running Tests
```bash
# Run unit tests with V8 code coverage (enforcing tiered thresholds: Lines >= 96%, Statements >= 96%, Functions >= 93%, Branches >= 86%)
npm test                      # Alias: npm run test:coverage

# Run tests quickly without coverage overhead
npm run test:fast

# Run only tests affected by modified files
npm run test:changed

# Run pre-commit security, SAST, AST taint & governance audit (Passes 0.5, 0.75 & 5)
npm run security:audit

# Run interactive Vitest UI
npm run test:ui

# Run tests in watch mode
npm run test:watch
```

### Automated Governance & Quality Checks
```bash
# Full 7-Gateway Quality Engine (Passes 0.5, 0.75, and 1 - 7)
npm run verify                # CI alias: npm run verify:build

# Standalone pre-commit security, SAST, AST taint, hook-gate & governance audits
npm run security:audit
npm run gate:approve
npm run plan:impact           # Read-only T1-T6 / Stage 4a/4c / test impact manifest (pass file paths or omit for git diff)

# Combined ESLint (--max-warnings 0) & Knip dead-code check
npm run audit:detailed
npm run knip

# Sync Living Documentation (AST Matrix, System Contracts `@scope`/`@invariant`, Gutenberg Parser docs, GitHub Actions workflow/SHA tables, Quality Report, Roadmap, and Changelog — runs `generate-quality-report.js`, `generate-changelog.js`, `generate-parser-docs.js`, `generate-contracts-docs.js`, `generate-roadmap.js`, and `generate-architecture-matrix.js`)
npm run docs:sync
npm run docs:sync:fast        # Fast living-doc sync (skips ESLint/Knip pass inside generate-quality-report.js)
npm run release:cut           # Roll UNRELEASED changelog entries into next SemVer release (--auto|patch|minor|major, --dry-run)
npm run docs:contracts
npm run docs:parser

# Quality audit report (Pass 4 engine audit; alias: npm run audit:quality)
npm run report

# Public Domain Catalog Ingestion, R2 Asset Sync, Content Scan, Quotes, Translation & Edge Cache Purge Pipelines
npm run catalog:sync
npm run r2:sync
npm run r2:scan
npm run catalog:ingest
npm run translations:sync
npm run quotes:sync
node scripts/purge-vercel-cache.js --tags=catalog,quotes,translations --dry-run
```

> ⚡ **GitHub Actions & Edge Cache Automation**: For all 12 GitHub Actions workflows (triggers, `workflow_dispatch` inputs, required/optional secrets, `catalog-cache` release bootstrap, CodeQL/Dependency Review gates, R2 integrity scans, and manual `Vercel-Cache-Tag` purges), see [**`docs/GITHUB_ACTIONS.md`**](docs/GITHUB_ACTIONS.md). For the 7-Gateway Quality Engine and console telemetry formats, see [**`docs/PIPELINE_GUIDE.md`**](docs/PIPELINE_GUIDE.md).

---

## 🔐 Environment Variables & Secrets Reference

Configure these variables in `.env.local` for local development, in **Vercel Project Settings** for web deployments, and in **GitHub Secrets** (detailed per workflow in [**`docs/GITHUB_ACTIONS.md`**](docs/GITHUB_ACTIONS.md#-2-prerequisites-secrets--cache-infrastructure)) for automated GitHub Actions workflows. For Mode `0`–`2` hosting options, Free vs. Paid provider limits, and hard platform coding guardrails, see [**`docs/INFRASTRUCTURE.md`**](docs/INFRASTRUCTURE.md).

### 📋 Platform-by-Platform Placement Checklist

| Target Platform | What Goes Here | How to Set Up |
| :--- | :--- | :--- |
| 🚀 **Vercel Project Settings**<br>*(Production Web App)* | • `NEXT_PUBLIC_SITE_URL`<br>• `NEXT_PUBLIC_SUPABASE_URL` *(Required for 78k+ catalog & Auth)*<br>• `NEXT_PUBLIC_SUPABASE_ANON_KEY` *(Required for 78k+ catalog & Auth)*<br>• `R2_ACCOUNT_ID` *(Required for online covers, `.txt` & fallback `.epub`/`.html.zip` reading)*<br>• `R2_BUCKET_NAME` *(Required for online covers, `.txt` & fallback `.epub`/`.html.zip` reading)*<br>• `R2_ACCESS_KEY_ID` *(Required, Read-Only S3 key)*<br>• `R2_SECRET_ACCESS_KEY` *(Required, Read-Only signing secret)*<br>• `NEXT_PUBLIC_GITHUB_REPO` *(Optional)*<br>• `BOOKARIUM_REPO_URL` *(Optional fallback when `NEXT_PUBLIC_GITHUB_REPO` is unset)*<br>• `NEXT_PUBLIC_TURNSTILE_SITE_KEY` *(Optional)*<br>• `NEXT_PUBLIC_LEGAL_CONTACT_FORM` *(Optional)*<br>• `NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION` *(Optional)*<br>• `ERROR_ALERT_WEBHOOK_URL` *(Optional, server-only)* | Go to **Vercel Dashboard $\to$ Project $\to$ Settings $\to$ Environment Variables**. Required for full online deployments (missing `R2_*` fails closed with `404`/`503`). *Note: Hosting the full 78k+ R2 corpus (~12–25+ GB across `.txt.gz`, fallback `.epub`/`.html.zip`, & covers) exceeds Cloudflare R2's 10 GB free storage quota.* |
| ⚙️ **GitHub Actions Secrets**<br>*(Automated Cron / CI Sync)* | • `NEXT_PUBLIC_SUPABASE_URL`<br>• `NEXT_PUBLIC_SUPABASE_ANON_KEY` *(Optional read-only fallback for `r2-sync.yml` and `catalog-sync.yml` `r2_sync`)*<br>• `SUPABASE_SERVICE_ROLE_KEY`<br>• `R2_ACCOUNT_ID`, `R2_BUCKET_NAME`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` *(Bucket-scoped Read & Write required for `r2-sync.yml` and R2 steps in `catalog-sync.yml`)*<br>• `R2_READ_ACCESS_KEY_ID`, `R2_READ_SECRET_ACCESS_KEY` *(Optional read-only override for `quotes-sync.yml`, `r2-content-scan.yml` & `catalog-sync.yml` `catalog_sync`/`quotes_sync` steps)*<br>• `GUTENBERG_CONTACT_EMAIL` *(Optional)*<br>• `VERCEL_API_TOKEN` *(Optional, recommended)*<br>• `VERCEL_PROJECT_ID` *(Optional, recommended)*<br>• `VERCEL_TEAM_ID` *(Optional, team/personal team)* | Go to **GitHub Repository $\to$ Settings $\to$ Secrets and variables $\to$ Actions $\to$ New repository secret**. Used by background catalog, R2 asset, quote, translation, and Edge cache purge workflows. |
| 💻 **Local `.env.local`**<br>*(Development Machine)* | • Public `NEXT_PUBLIC_*` variables & `R2_*` *(Optional for offline UI tests / curated preview; **Required** to test live Supabase catalog & R2 cover/text streaming locally)*<br>• `SUPABASE_SERVICE_ROLE_KEY` *(if running local sync)*<br>• `BOOKARIUM_REPO_URL` *(Optional)*<br>• `GUTENBERG_CONTACT_EMAIL` *(Optional)*<br>• `DEV_COUNTRY` *(Optional dev jurisdiction override)*<br>• `TRUST_CLOUDFLARE_HEADERS` / `TRUST_X_REAL_IP` / `TRUSTED_PROXY_HOPS` *(Optional behind trusted reverse proxies outside Vercel)* | Copy `.env.example` to `.env.local`. This file is gitignored and stays strictly on your computer. |
| 🔑 **Supabase Dashboard**<br>*(Where to obtain keys)* | • `NEXT_PUBLIC_SUPABASE_URL` *(Project URL)*<br>• `NEXT_PUBLIC_SUPABASE_ANON_KEY` *(anon public key)*<br>• `SUPABASE_SERVICE_ROLE_KEY` *(service_role secret key)* | Open your **Supabase Dashboard $\to$ Project Settings $\to$ API**. Copy keys from *Project API Keys*. |

### 📖 Complete Environment Variables Reference

| Environment Variable | Where to Obtain | Where to Configure | Security Scope & Purpose |
| :--- | :--- | :--- | :--- |
| **`NEXT_PUBLIC_SUPABASE_URL`** | Supabase Dashboard $\to$ Project Settings $\to$ API $\to$ *Project URL* | • `.env.local`<br>• Vercel Project Settings<br>• GitHub Actions Secrets | **Public URL**: Connects client components and backend CLI engines to your PostgreSQL catalog (`public.books`). |
| **`NEXT_PUBLIC_SUPABASE_ANON_KEY`** | Supabase Dashboard $\to$ Project Settings $\to$ API $\to$ *anon / public* key | • `.env.local`<br>• Vercel Project Settings<br>• GitHub Actions Secrets *(Optional read-only fallback for `r2-sync.yml` / `catalog-sync.yml` Step 2)* | **Public Client Key**: Scoped strictly by PostgreSQL Row Level Security (RLS) for public catalog reads and authenticated user sync. |
| **`NEXT_PUBLIC_GITHUB_REPO`** | Your hosted Git repository link (e.g. `https://github.com/<owner>/<repo>`) | • Vercel Project Settings *(Optional)*<br>• `.env.local` *(Optional)* | **Public Repository Link**: Highest-precedence override for the Navbar GitHub icon, Footer links, DMCA issue intake, and `User-Agent` repo attribution (`NEXT_PUBLIC_GITHUB_REPO` > `BOOKARIUM_REPO_URL` > `GITHUB_REPOSITORY` > `VERCEL_GIT_REPO_*`). |
| **`SUPABASE_SERVICE_ROLE_KEY`** | Supabase Dashboard $\to$ Project Settings $\to$ API $\to$ *service_role* key | • `.env.local`<br>• GitHub Actions Secrets | ⚠️ **Admin Secret (CLI Only)**: Bypasses RLS to batch-upsert catalog, quote, and translation data. **NEVER expose to Vercel or client browser bundles.** |
| **`GUTENBERG_CONTACT_EMAIL`** | Your personal or organization contact email | • `.env.local`<br>• GitHub Actions Secrets *(Optional)* | **Optional Contact**: Appended by `ingest-translations.js` to automated Wikidata SPARQL `User-Agent` headers (`Bookarium-Gatekeeper/1.0`); `ingest-catalog.js` only writes SQL locally and `SITE_CONFIG.USER_AGENT` (`src/config/site-config.ts`) has zero runtime HTTP callers. If omitted, `resolveUserAgent()` cleanly falls back to the resolved public repository URL without exposing private contact details. |
| **`BOOKARIUM_REPO_URL`** | Your Git repository link (e.g. `https://github.com/<owner>/<repo>`) | • `.env.local` *(Optional)*<br>• Vercel *(Optional)* | **Optional Override**: Secondary repository URL override (`NEXT_PUBLIC_GITHUB_REPO` takes precedence when both are set; otherwise overrides Vercel `VERCEL_GIT_REPO_*`, while GitHub Actions resolves `GITHUB_REPOSITORY` natively). |
| **`VERCEL_API_TOKEN`** | Vercel Dashboard $\to$ Account Settings $\to$ *Tokens* | • GitHub Actions Secrets *(Optional, recommended)* | **Optional CI Edge Cache Purge Token**: Authenticates `scripts/purge-vercel-cache.js` (`POST /v1/edge-cache/invalidate-by-tags?projectIdOrName={projectId}` SWR default; `--hard-delete` for `dangerously-delete-by-tags`) at the end of non-dry-run catalog, quote, translation, and conditional `r2-sync.yml` (`covers`, `book-content`) runs as well as manual `cache-purge.yml` dispatches (`exit 0` skip if unset). |
| **`VERCEL_PROJECT_ID`** | Vercel Dashboard $\to$ Project $\to$ Settings $\to$ General $\to$ *Project ID* (`prj_...`) | • GitHub Actions Secrets *(Optional, recommended)* | **Optional CI Edge Cache Project ID**: Identifies the Vercel project whose `Vercel-Cache-Tag` entries (`catalog`, `quotes`, `translations`, `covers`, `book-content`) should be purged after ingestion or R2 overwrites/deletions. |
| **`VERCEL_TEAM_ID`** | Vercel Dashboard $\to$ Team Settings $\to$ General $\to$ *Team ID* (`team_...`) | • GitHub Actions Secrets *(Optional)* | **Optional CI Edge Cache Team ID**: Appends `&teamId=...` to the Vercel tag-purge API request when your project lives inside a Vercel Team or Hobby personal team scope. |
| **`NEXT_PUBLIC_SITE_URL`** | Canonical production origin (e.g. `https://your-domain.com`); falls back automatically via `NEXT_PUBLIC_SITE_URL` $\to$ `NEXT_PUBLIC_VERCEL_PROJECT_PRODUCTION_URL` $\to$ SSR-only `VERCEL_PROJECT_PRODUCTION_URL` $\to$ `https://bookarium.vercel.app` | • `.env.local`<br>• Vercel Project Settings | **Public Origin**: Canonical origin for OpenGraph social preview images, sitemaps, reading card host footers, PKCE auth callbacks, and shareable links. |
| **`NEXT_PUBLIC_TURNSTILE_SITE_KEY`** | [Cloudflare Dashboard](https://dash.cloudflare.com/) $\to$ Turnstile $\to$ Add Site | • `.env.local` *(Optional)*<br>• Vercel Project Settings *(Optional)* | **Public Bot Protection**: Renders Cloudflare Turnstile challenges on `AuthModal`, `EmailSentView` resends, `AccountDeleteModal`, `/auth/confirm-deletion`, and `/account` recovery/verification flows when configured to prevent automated account spam. |
| **`NEXT_PUBLIC_LEGAL_CONTACT_FORM`** | Any external form link (Google Forms, Tally, Formspree) | • `.env.local` *(Optional)*<br>• Vercel Project Settings *(Optional)* | **Optional Intake**: Link displayed on `/copyright`, `/privacy`, and `/terms` for DMCA, privacy, Terms of Service, and jurisdictional requests. Falls back to GitHub Issues / maintainer repository if blank. |
| **`NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION`** | [Google Search Console](https://search.google.com/search-console) $\to$ Add Property (`URL prefix`) $\to$ HTML tag `content` value | • Vercel Project Settings *(Optional)*<br>• `.env.local` *(Optional)* | **Domain Ownership Verification**: Dynamically emits `<meta name="google-site-verification" content="..." />` in root metadata without hardcoding verification tokens. |
| **`DEV_COUNTRY`** | ISO 3166-1 alpha-2 code (`US`, `RO`, `DE`, `MX`, `GB`) | • `.env.local` only *(Dev)* | **Dev Override**: Simulates reading from specific countries to test multi-jurisdictional copyright rules (`Life+70`, `Life+80`, `Life+100`). |
| **`TRUST_CLOUDFLARE_HEADERS`** | `true` *(when hosted behind Cloudflare Proxy rather than Vercel)* | • Self-Hosted Server Env *(Optional)* | **Opt-In Cloudflare Proxy Headers**: Allows `cf-ipcountry`, `cf-connecting-ip`, and dynamic `cf-ipcountry` `Vary` only when explicitly enabled outside Vercel (`VERCEL !== '1'`). |
| **`TRUST_X_REAL_IP`** | `true` *(when hosted behind a trusted nginx/proxy outside Vercel)* | • Self-Hosted Server Env *(Optional)* | **Opt-In Reverse-Proxy Client IP**: Allows `getClientIp()` to read `x-real-ip` when explicitly enabled outside Vercel (`VERCEL === '1'` reads `x-vercel-forwarded-for` then `x-forwarded-for`, never `x-real-ip`). |
| **`TRUSTED_PROXY_HOPS`** | `1..10` *(default `1` outside Vercel)* | • Self-Hosted Server Env *(Optional)* | **Multi-Hop Reverse-Proxy Depth**: Selects the Nth-from-right trusted `x-forwarded-for` hop inside `getClientIp()` and gates `x-forwarded-host`/`x-forwarded-proto` inside `resolveTrustedRequestOrigin()` CSRF checks (`POST /auth/callback`, `POST /api/profiles/revalidate`) outside Vercel (`VERCEL !== '1'`). |
| **`R2_ACCOUNT_ID`** | Cloudflare Dashboard $\to$ R2 Overview $\to$ *Account ID* | • Vercel Project Settings *(Required for online covers/texts/archives)*<br>• GitHub Secrets / `.env.local` | **Server-Only R2 Endpoint Identifier**: Builds private S3 endpoint `https://<R2_ACCOUNT_ID>.r2.cloudflarestorage.com` inside `src/lib/r2-client.ts`. Missing `R2_*` fails closed (`404` covers / `503` uncached texts & archives); full 78k+ catalog exceeds R2's 10 GB free-tier allowance. |
| **`R2_BUCKET_NAME`** | Cloudflare Dashboard $\to$ R2 $\to$ Bucket Name (e.g. `bookarium-assets`) | • Vercel Project Settings *(Required for online covers/texts/archives)*<br>• GitHub Secrets / `.env.local` | **Server-Only R2 Bucket Name**: Targets `covers/<id>.jpg`, `books/<id>.txt.gz`, and fallback `books/<id>.epub` / `books/<id>.html.zip` inside private R2 storage via `/api/books/content` (zero runtime PG fallback). |
| **`R2_ACCESS_KEY_ID`** | Cloudflare Dashboard $\to$ R2 $\to$ Manage R2 API Tokens *(Read-Only in Vercel / Read & Write in GitHub Secrets)* | • Vercel Project Settings *(Required, Read-Only)*<br>• GitHub Actions Secrets *(Read/Write)*<br>• `.env.local` | **Server-Only S3 Access Key**: Signs AWS SigV4 `GET` requests in Vercel/local `r2-client.ts` & `sync-featured-quotes.js` and `List`/`Put`/`Delete` operations in `sync-r2-assets.js`. |
| **`R2_SECRET_ACCESS_KEY`** | Cloudflare Dashboard $\to$ R2 $\to$ Manage R2 API Tokens *(Read-Only in Vercel / Read & Write in GitHub Secrets)* | • Vercel Project Settings *(Required, Read-Only)*<br>• GitHub Actions Secrets *(Read/Write)*<br>• `.env.local` | ⚠️ **Server-Only Signing Secret**: Derives `AWS4-HMAC-SHA256` keys for private R2 asset reads (`type=cover`, `.txt.gz`, & `.epub`/`.html.zip` streams) and CI asset synchronization. |
| **`R2_READ_ACCESS_KEY_ID`** | Cloudflare Dashboard $\to$ R2 $\to$ Manage R2 API Tokens *(Optional Object Read-Only token)* | • GitHub Actions Secrets *(Optional, recommended)*<br>• `.env.local` *(Optional)* | **Optional Read-Only CI Access Key**: Preferred over `R2_ACCESS_KEY_ID` by read-only CI steps (`quotes-sync.yml`, `r2-content-scan.yml`, and `catalog-sync.yml` `catalog_sync` + `quotes_sync` steps) so read/quote/scan jobs never receive bucket write/delete keys. |
| **`R2_READ_SECRET_ACCESS_KEY`** | Cloudflare Dashboard $\to$ R2 $\to$ Manage R2 API Tokens *(Optional Object Read-Only token)* | • GitHub Actions Secrets *(Optional, recommended)*<br>• `.env.local` *(Optional)* | ⚠️ **Optional Read-Only CI Signing Secret**: Paired with `R2_READ_ACCESS_KEY_ID` to sign read-only AWS SigV4 `GetObject` / `ListObjectsV2` requests in CI preflight, quote, and integrity scan jobs. |
| **`ERROR_ALERT_WEBHOOK_URL`** | Discord / Slack / ntfy HTTPS webhook URL | • Vercel Project Settings *(Optional, server-only)*<br>• `.env.local` *(Optional)* | **Optional Server Alert Webhook**: Never prefix with `NEXT_PUBLIC_`. Receives sanitized, per-isolate throttled (`<= 1`/fingerprint/`15m`, `<= 3`/`15m` global, `1.5s` timeout) server/client error alerts via Next.js `after()` inside `src/lib/server-error-reporter.ts`; silent no-op when unset. |

---

## 🔑 Google OAuth & Account Linking Setup (Supabase Dashboard & Google Cloud Console)

Bookarium's **Continue with Google** sign-in and **Connected Accounts** linking/unlinking require **zero repository or `.env.local` secrets**. All OAuth credentials live strictly inside your Supabase Dashboard:

1. **Google Cloud Console (`APIs & Services -> Credentials`)**:
   - Create an **OAuth client ID** (`Web application`).
   - **Authorized redirect URIs**: Add your Supabase OAuth callback URL:
     ```text
     https://<your-project-ref>.supabase.co/auth/v1/callback
     ```
   - **Authorized JavaScript origins**: Set to your production domain (`https://<your-production-domain>`) or leave blank (`http://localhost:3000` is not needed in Google Cloud Console because Supabase brokers the OAuth redirect server-side).
2. **Supabase Dashboard (`Authentication -> Providers -> Google`)**:
   - Toggle **Enable Sign in with Google** to **ON** and paste your **Client ID** and **Client Secret**.
   - Keep **Skip nonce checks** and **Allow users without an email** **OFF** to enforce full OIDC replay protection and verified email requirements.
3. **Supabase Dashboard (`Authentication -> User Signups` & `URL Configuration`)**:
   - Toggle **Enable Manual Linking** to **ON** so authenticated users can manually connect or disconnect Google inside `/account?tab=security`.
   - Under **Redirect URLs**, include your exact production callback (`https://<your-production-domain>/auth/callback`) and local callback (`http://localhost:3000/auth/callback`).
   - *(Optional — Cross-Device Password Reset Links)*: Default Supabase `{{ .ConfirmationURL }}` / `{{ .RedirectTo }}` recovery templates use PKCE, which requires opening the reset link in the same browser that requested it (and intentionally preserves `http://localhost:3000` when requested from local Next.js, whereas `{{ .SiteURL }}` uses Supabase's configured Site URL). To support stateless cross-device recovery links (e.g. requesting on desktop and opening on mobile mail), customize **Authentication -> Email Templates -> Reset Password** to link via token-hash OTP: `{{ .SiteURL }}/auth/callback?token_hash={{ .TokenHash }}&type=recovery&next=%2Faccount%3Ftab%3Dsecurity%26recovery%3Dtrue` (for local testing, substitute `{{ .RedirectTo }}` or keep `{{ .ConfirmationURL }}` during local-only PKCE flows).

---

## ☁️ Private Cloudflare R2 Storage & Dual-Token Setup

Bookarium proxies book covers (`covers/<id>.jpg`), gzipped plain-text books (`books/<id>.txt.gz`), and original fallback archives (`books/<id>.epub`, `books/<id>.html.zip`) strictly from private Cloudflare R2 storage with zero runtime fallback to Project Gutenberg mirrors:

1. **Create a Private Bucket (`bookarium-assets`)**:
   - In **Cloudflare Dashboard $\to$ R2 Object Storage**, create your bucket (e.g., `bookarium-assets`).
   - Keep **Public Development URL (`r2.dev`)** and custom public domains **disabled** so all covers and texts flow exclusively through `/api/books/content` (`HTTP 451` jurisdiction checks and rate limits).
2. **Generate Least-Privilege API Tokens (`Manage R2 API Tokens`)**:
   - **Vercel / Runtime Token (Read-Only)**: Grant `Object Read only` scoped to your bucket; set `R2_ACCESS_KEY_ID` and `R2_SECRET_ACCESS_KEY` in **Vercel Project Settings** (and optionally local `.env.local` to stream online volumes locally).
   - **GitHub Actions / CLI Token (Read & Write + Optional Read-Only Override)**: Grant `Object Read & Write` scoped strictly to your bucket; store `R2_ACCOUNT_ID`, `R2_BUCKET_NAME`, `R2_ACCESS_KEY_ID`, and `R2_SECRET_ACCESS_KEY` in **GitHub Repository Secrets** for `npm run r2:sync` and `catalog-sync.yml` (optionally add read-only `R2_READ_ACCESS_KEY_ID` / `R2_READ_SECRET_ACCESS_KEY` for `quotes-sync.yml`, `r2-content-scan.yml`, and `catalog-sync.yml`). Running `npm install` also activates local `.husky/pre-commit` (fast security/type/lint gates) automatically via `"prepare": "husky"`; full 7-Gateway verification runs on demand via `npm run verify` and remotely in GitHub Actions `ci.yml`.
3. **Seed Initial Corpus & Storage Sizing Note**:
   - Hosting the complete 78,000+ catalog text, fallback archive, + cover corpus exceeds Cloudflare R2's `10 GB` free storage quota (`~12–25+ GB` — see [**`docs/INFRASTRUCTURE.md`**](docs/INFRASTRUCTURE.md) for Mode `0`–`2` tiers and Free vs. Paid provider bounds).
   - Run `npm run catalog:sync -- --cache-file=gutenberg-catalog-cache.json.gz` followed by `npm run r2:sync -- --cache-file=gutenberg-catalog-cache.json.gz --source=rsync --rsync-host=auto` (`--list-only` freshness ranking promoting `aleph.gutenberg.org` when newer, tie-breaking to `ftp.ibiblio.org` $\rightarrow$ `aleph.gutenberg.org` failover; add `--source=wsl-rsync` on Windows, or `--rsync-host=aleph` to reverse host order) to populate initial volumes before going live.

---

## 🛡️ Edge Firewall & Bot Protection Checklist (Vercel, Turnstile & Supabase)

Repository middleware (`src/proxy.ts`) and per-isolate sliding-window rate limiters (`src/lib/rate-limiter.ts`) protect origin misses cleanly. Keep SaaS dashboard rules aligned with the full canonical checklist in [**`docs/INFRASTRUCTURE.md`**](docs/INFRASTRUCTURE.md#guardrail-4--r2-class-ab-budgets-github-runner-ceilings--custom-waf-warnings):

- **Vercel Firewall Rules**: Active `Deny 403` on CMS/webshell probes (`(\.php|^/(wp-|xmlrpc|\.env|\.git))`) and `Rate Limit 429` (`120–150 req / 60s` per IP) on `^(/api/books|/og/|/api/profiles/card)`.
- **Attack Challenge Mode**: Keep **OFF** so PWA Service Workers, social unfurlers, and Search / AI-Search bots remain unblocked.
- **Vercel Pro Spend Cap (if enabled)**: Set hard **`$25`** pause cap under `Settings -> Billing -> Spend Management`.
- **Cloudflare Turnstile ↔ Supabase Parity**: Toggle **Supabase Dashboard $\to$ Authentication $\to$ Attack Protection** ON only when `NEXT_PUBLIC_TURNSTILE_SITE_KEY` is configured (leave OFF in Mode 0 keyless local dev).

---

## 🔧 Local Dev, Supabase & R2 Troubleshooting

| Symptom | Likely Cause | Fix / Recovery |
| :--- | :--- | :--- |
| **App starts in Mode 0 with only 27 curated books** | `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY` unset in `.env.local` | Expected offline-safe **Mode 0** fallback (`curated-fallback.ts`); configure Supabase env vars in `.env.local` for full 78k+ catalog queries. |
| **Sign-up / password reset blocked locally (`captcha verification failed`)** | Supabase Dashboard Turnstile protection is ON while `NEXT_PUBLIC_TURNSTILE_SITE_KEY` is blank locally | In **Mode 0/1** local dev without Turnstile configured, either add test/dev Turnstile keys or keep **Supabase Dashboard $\to$ Attack Protection** OFF. |
| **`PGRST204` or missing column/RPC error after pulling updates** | App code updated before running pending DDL in **Supabase SQL Editor** | Execute the pending idempotent `[RUN BEFORE PUSH]` SQL migration from `supabase/schema.sql` in **Supabase Dashboard $\to$ SQL Editor**. |
| **`covers` return dark placeholder / reader `404` or `503` locally** | `R2_*` credentials omitted or private bucket not seeded for that volume | Normal fail-closed behavior (`ADR-084`); seed assets with `npm run r2:sync -- --ids=1342 --source=wsl-rsync` (or `rsync`) and configure Read-Only `R2_*` in `.env.local`. |
| **`403` / `AccessDenied` during `npm run r2:sync` (`List`/`Put`/`Delete`)** | `.env.local` uses a Read-Only Vercel R2 token for write CLI runs | Supply a bucket-scoped **Object Read & Write** token locally / in GitHub Secrets for `r2:sync`, keeping Vercel runtime tokens **Object Read only**. |
| **`spawn rsync ENOENT` / mirror timeout on Windows CLI runs** | Native Windows lacks `rsync` or one mirror daemon is slow | Ensure `wsl rsync --version` succeeds and run `r2:sync` with `--source=wsl-rsync --rsync-host=auto` (falls back automatically between `ftp.ibiblio.org` and `aleph.gutenberg.org`). |
| **`?country=GB` is ignored on pages or returns `HTTP 400` on API/image routes during preview** | Running `npm start` (`NODE_ENV=production`) where page URLs silently ignore `?country=` and `/api/books*`, `/covers/[file]`, `/og/books/[file]` return `HTTP 400` | Use `npm run dev` locally or test regional headers (`x-vercel-ip-country`) rather than `?country=` query overrides in production builds. |
| **Stale HTML/assets after changing routes or `public/sw.js`** | Prior Service Worker (`bookarium-app-shell-v11` / earlier) cached older local shell chunks | Open DevTools $\to$ **Application $\to$ Service Workers $\to$ Unregister**, clear site storage, and hard-reload `http://localhost:3000`. |
| **`npm run gate:approve` or `.husky/pre-commit` blocks** | Generated docs (`docs:sync`), hook manifest (`.agents/hooks.json`), or lint/SAST checks drifted | Run `npm run docs:sync`, then `npm run gate:approve` and `npm run security:audit` (or full `npm run verify`) before committing. |

