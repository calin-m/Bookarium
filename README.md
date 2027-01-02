# Bookarium — 100% Legal Public Domain Library & Reader

> **Pure Literature. Zero Paywalls. Zero Reader API Keys Required.**

[![Developed with Antigravity](https://img.shields.io/badge/Developed%20with-Google%20AI%20%2F%20Antigravity-4285F4?style=flat-square&logo=google)](https://antigravity.google)
[![Next.js](https://img.shields.io/badge/Next.js-16.5.3%20(Webpack)-black?style=flat-square&logo=next.js)](https://nextjs.org/)
[![React](https://img.shields.io/badge/React-19.3.1-blue?style=flat-square&logo=react)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.9.3-3178C6?style=flat-square&logo=typescript)](https://www.typescriptlang.org/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind%20CSS-4.3.5-38B2AC?style=flat-square&logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![TanStack Query](https://img.shields.io/badge/TanStack%20Query-5.108.9-FF4154?style=flat-square&logo=reactquery&logoColor=white)](https://tanstack.com/query)
[![Zustand](https://img.shields.io/badge/Zustand-5.1.1-443E38?style=flat-square)](https://github.com/pmndrs/zustand)
[![Framer Motion](https://img.shields.io/badge/Framer%20Motion-15.0.3-0055FF?style=flat-square&logo=framer&logoColor=white)](https://motion.dev/)
[![Node.js](https://img.shields.io/badge/Node.js-%3E%3D24%20LTS-339933?style=flat-square&logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![Supabase](https://img.shields.io/badge/Supabase-Auth%20%26%20Sync-3ECF8E?style=flat-square&logo=supabase)](https://supabase.com/)
[![Cloudflare R2](https://img.shields.io/badge/Cloudflare%20R2-Zero--Egress%20Storage-F38020?style=flat-square&logo=cloudflare&logoColor=white)](https://developers.cloudflare.com/r2/)
[![PWA Offline](https://img.shields.io/badge/PWA-Offline%20Ready-5A0FC8?style=flat-square&logo=pwa)](public/sw.js)
[![Vercel](https://img.shields.io/badge/Vercel-Deployment-000000?style=flat-square&logo=vercel)](https://vercel.com/)
[![CI Pipeline](https://img.shields.io/github/actions/workflow/status/calin-m/Bookarium/ci.yml?branch=master&style=flat-square&logo=githubactions&logoColor=white&label=CI%20Pipeline)](https://github.com/calin-m/Bookarium/actions/workflows/ci.yml)
[![Quality Gateways](https://img.shields.io/badge/7--Gateway-100%25%20Verified-success?style=flat-square)](docs/QUALITY_AUDIT_REPORT.md)
[![Vitest](https://img.shields.io/badge/Vitest-494%20Suites%20%7C%204211%20Tests-729B1B?style=flat-square&logo=vitest)](docs/QUALITY_AUDIT_REPORT.md)
[![MSW](https://img.shields.io/badge/MSW-3.0.11-FF6A33?style=flat-square&logo=mockserviceworker&logoColor=white)](https://mswjs.io/)
[![Code Coverage](https://img.shields.io/badge/Coverage-97.32%25-brightgreen?style=flat-square)](docs/QUALITY_AUDIT_REPORT.md)
[![Roadmap](https://img.shields.io/badge/Roadmap-Living%20AST-blueviolet?style=flat-square)](ROADMAP.md)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg?style=flat-square)](LICENSE)

---

An open-source, offline-first web application and reader for discovering, reading, and downloading over **78,000 free public domain books** (Project Gutenberg, filtered per country) — with **no account, subscription, or API key required**. Powered by **Next.js 16 App Router**, **React 19**, and **Tailwind CSS v4**, it pairs a **5-tier Edge CDN & LRU cache** over **Supabase** (**PostgreSQL GIN search, Auth, RLS, & 7-store cloud sync**) and private **Cloudflare R2** zero-egress storage with **TanStack React Query v5**, **10-store Zustand (`9` persistent + session `useJurisdictionStore`) + IndexedDB + PWA** offline persistence, **Web Worker AST pagination**, and **multi-jurisdictional copyright (`HTTP 451`) compliance** — deployed on the **Vercel Edge Platform**, developed with **[Google AI / Antigravity](https://antigravity.google)**, and verified by a deterministic **7-Gateway Quality Engine**.

## 📖 What You Can Do on Bookarium

* **📚 Browse & Filter 78,000+ Free Classic Books (`/`)**:
  * Search by title, author, or keyword, or combine multiple filters at once across **32 Project Gutenberg book categories** (Fiction, Sci-Fi & Fantasy, Mystery, Gothic, Romance, Philosophy, History, Children's Literature, Poetry, Drama, Science, Mythology, and more), **20 languages**, **historical time periods** (from Antiquity to the Early 20th Century), and **asset formats** (filtering available plain text assets alongside client-generated Web HTML and EPUB 3 exports and planned Kindle support).
  * Preview sample chapters and notable quotes inside an interactive **3D open book** before starting a volume, and switch your view between a visual **Cover Grid** and a **3D Bookshelf** where books stand side-by-side by their spines.
* **🧭 Explore the Literary Compendium, Author Analytics & Book Dossiers (`/compendium`)**:
  * Browse an 8-tab reference atlas (**Authors**, **Reading Lists**, **Categories**, **Genres**, **Languages**, **Historical Eras**, a chronological **Timeline**, and a lazy macro **Observatory**) with A–Z jumping, custom filters, and instant pagination.
  * Click any author's name anywhere in Bookarium to open their full bibliography, discover **historical contemporaries**, and inspect full-corpus **Author Statistics** (popularity rankings, solo vs. co-authored split, copyright clearance breakdown, and a visual lifespan Gantt chart).
  * Click any book title to open its full-page **Bibliographic Dossier** featuring a regional **Public Domain Passport** (`US`, `Life+70`, `Life+80`, `Life+100`), academic citations, featured passages, multilingual editions, and progress-free reading cards.
* **🤝 Co-Read Books with Friends, Share Notes & Track Reading Habits (`/account`, `/u/[username]`)**:
  * Everything works privately on your device without signing up, or you can optionally create a free account to **sync your shelves, bookmarks, highlights, and notes across all your devices**.
  * **Shared Reading & Shared Notes**: Connect with friends by `@username` to **read the same book together**—see each other's live chapter progress, **view and respond to each other's highlights and margin notes directly inside the book and in your Notebook**, and turn on the **Spoiler Shield** to automatically hide a friend's notes from chapters you haven't reached yet.
  * **Streaks, Goals & Achievements**: Track daily reading and listening time, build daily reading streaks, set a yearly book goal, unlock reading achievements, and customize a public or private reader profile.
* **✍️ Highlight Text & Write Margin Notes (`/notebook`)**:
  * Select any sentence or paragraph while reading to **highlight it in 7 colors** and attach your own **written notes**.
  * Review all of your saved highlights and notes in one central **Notebook**—organized either by book or in chronological order—and filter them by highlight color, keyword search, or whether they include a personal note.
* **✈️ Read Offline Without Internet or Export Clean Book Editions**:
  * **One-Click Browser Offline Reading & Device Cap**: Save individual `.txt`, `.epub`, and `.html.zip` editions directly to your browser (`Save Offline`, governed by a device-local **Offline Storage Limit** preset in `/account`) so you can browse your saved library and read full books **completely offline** (on flights, commutes, or as an installed mobile/desktop app).
  * **Self-Hosted Cloudflare R2 Assets & Client `EPUB <-> HTML` Cross-Conversion**: Bookarium self-hosts book texts (`books/<id>.txt.gz`), fallback original archives (`books/<id>.epub`, `books/<id>.html.zip`), and cover artwork (`covers/<id>.jpg`) on private **Cloudflare R2** storage served through same-origin `/api/books/content` routes (`404` dark typographic fallback on missing covers, with zero Gutenberg hotlinking). Download any cleared book from **Download Hub** as **Clean Plain Text (`.txt`)**, **Web HTML (`.html`)** inheriting your active Bookarium Day/Sepia/Dark theme with an offline zero-JS theme pill, linked TOC & inline cover, or theme-neutral **EPUB 3 (`.epub`)** for Apple Books, Kobo, Calibre & Send-to-Kindle — or cross-convert `.epub` $\leftrightarrow$ `.html`/`.html.zip` natively on-device (*in-house Kindle `.mobi` coming soon*).
* **🏛️ Organize Your Shelves, Favorites, Ratings & Reading Progress (`/bookshelf`, `/bookmarks`)**:
  * Save books to your **General** shelf or create **custom-named shelves**, keep **Favorites** inside an always-visible built-in virtual shelf alongside conditional **Downloaded** volumes (or use the `/favorites` shortcut), toggle **Bookshelf** between **Shelf** (3D spines) and **Book Cards** grid views, rate books from **1 to 5 stars**, and track reading status (**Want to Read**, **Reading**, **Finished**, plus automatic **On Hold** in Bookmarks).
  * View all the books you have in progress in a dedicated **Bookmarks** list showing your current chapter, page, bookmarked line, and completion percentage so you can jump right back in.
* **📖 Read Comfortably with Custom Fonts, Themes & Line-Level Bookmarks (`/read/[id]`)**:
  * Read complete, unabridged `.txt`, `.epub`, and `.html.zip` editions in a clean, distraction-free view that automatically formats plain-text classics and sanitized EPUB/HTML archives into readable chapters and pages.
  * Customize **Day (Light)**, **Sepia (Warm Coffee)**, or **Dark** themes, and adjust **font style** (Serif, Sans-Serif, Monospace), **font size** (`12px–36px`), **line spacing**, **page width**, and **page brightness** (`30%–100%`).
  * **Bookmark Any Specific Line**: Drag the margin bookmark ribbon to the **exact line on a page** where you stopped reading—even if you resize the font or switch between a phone and a desktop screen, the reader remembers that exact sentence and highlights it for you.
  * **Search Inside Any Book & Switch Languages**: Search for any word or phrase across the entire book with instant chapter/page jump links, and switch between available **translated editions** of the same work in one click.
* **🔊 Listen with Built-In Read-Aloud Audio (Text-to-Speech)**:
  * Have any book read aloud using your device's natural voices, complete with live word-by-word highlighting on the page, adjustable speaking speed, and automatic page turning when a page finishes.

---

## 🎨 Design Inspiration & Aesthetic Philosophy

Bookarium's visual identity and tactile layout are deeply inspired by classical editorial typography, archival letterpress printing, and modern Figma bookstore design systems:

* **Figma Editorial Concept**: Inspired by the minimalist elegance of curated bookstore layouts, specifically referencing the [Booksaw — Bookstore E-Commerce Website Design Template](https://www.figma.com/community/file/1521831984874247291/booksaw-bookstore-ecommerce-website-design-template) on the Figma Community.
* **Open-Book Skeuomorphic Details**: Custom open-book card spreads with subtle center spine creases (`.book-center-crease`), realistic paper texture shadows (`shadow-booksaw`), and page depth elevation.
* **Warm Editorial Palettes & 100% Solid Surfaces**:
  * **Day / Standard**: Crisp cream-paper tones (`#f9f8f6`, `#ffffff`) with rich obsidian ink typography and 100% solid, non-transparent surfaces.
  * **Sepia / Cozy Coffee (Warm Midtone)**: Warm roasted espresso and cafe mocha tones (`#2b1d16`, `#3c281e`, `#332219`) with steamed milk cream typography (`#fef6eb`) and warm caramel amber accents (`#f59e0b`) for eye comfort in ambient evening light.
  * **Dark Mode**: High-contrast slate obsidian canvas (`#0e1117`, `#161b26`) preserving focus in low-light settings.
* **Refined Typography**: Pairings of classic literary serifs, clean sans-serifs, and monospace archival metadata accents.

---

## 📚 Living Documentation & Quality Assurance Matrix

| Document / Artifact | Scope & Verification Status | Live Resource Link |
|---|---|---|
| 📋 **Quality Audit & Test Suite Catalog** | 7-Gateway status summary, live coverage metrics, and complete index of all 4211 tests across 494 test suites. | [`docs/QUALITY_AUDIT_REPORT.md`](docs/QUALITY_AUDIT_REPORT.md) |
| 📊 **CI/CD Quality Telemetry** | Machine-readable JSON summary of build metrics, test suites, and coverage passes. | [`docs/quality-audit-results.json`](docs/quality-audit-results.json) |
| 🏛️ **Living Architecture Matrix (C4)** | Hub overview (`Diagram 1`) and 7 modular `docs/architecture/` subsystem specs (`Diagrams 2–20`, component/store/hook/DB/AST inventories). | [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) |
| 🧭 **Codebase Map & Subsystem Routing Index** | Compact 1-page lookup mapping all 12 core subsystems to entrypoints, core modules, DB tables/RPCs, diagrams, active ADRs, primary tests, and live AST inventory counts. | [`docs/CODEBASE_MAP.md`](docs/CODEBASE_MAP.md) |
| 📖 **Gutenberg Parser & Segmentation Reference** | AST-compiled specification of the Gutenberg parser subsystem, heuristic regex contracts, pagination limits, and subtitle extraction rules. | [`docs/GUTENBERG_PARSER.md`](docs/GUTENBERG_PARSER.md) |
| 🛡️ **System Contracts & Behavioral Invariants** | AST-compiled Hub + `6` modular `docs/contracts/` layer slices covering `@scope`, `@invariant`, `@rationale`, `@adr` links, blast radius, and priority contract queue across `src/`, CLI modules, `next.config.ts`, & `public/sw.js` (`320` Tier-1..Tier-4 protected). | [`docs/SYSTEM_CONTRACTS.md`](docs/SYSTEM_CONTRACTS.md) |
| 🗺️ **Living Product Roadmap** | AST-verified roadmap with 0% drift, feature milestone tracking, and live progress metrics. | [`ROADMAP.md`](ROADMAP.md) |
| 📜 **Living Changelog** | Keep a Changelog 1.0.0 & SemVer release history across all milestones. | [`CHANGELOG.md`](CHANGELOG.md) |
| ⚖️ **Architecture Decision Records (ADRs)** | 93 validated ADRs (`51` active in `docs/decisions/*.md` + `42` archived in `docs/decisions/archive/*.md`, `ADR-001` through `ADR-093`) governing end-user keyless reading, self-hosted Cloudflare R2 delivery (`txt.gz`, `.epub`, `.html.zip`), 10-store offline-first (`9` persistent + session `useJurisdictionStore`) & 7-store Supabase cloud sync, multi-jurisdiction copyright compliance, 3D & pure-JSX rich readers, OWASP/AST security gates, dual `(app)`/`(public)` Edge ISR & multi-tier CDN caching, `rsync`-only Gutenberg ingestion, `/compendium` reference atlas, and AST-compiled code contracts. | [`docs/DECISIONS.md`](docs/DECISIONS.md) |
| 🔒 **Security Policy & Responsible Disclosure** | Supported versions, vulnerability reporting protocols, and architectural safeguards. | [`SECURITY.md`](SECURITY.md) |
| 🤝 **Contributor Guidelines** | Onboarding guide, local development quickstart, testing protocols, and conventional commits. | [`CONTRIBUTING.md`](CONTRIBUTING.md) |
| 🕊️ **Code of Conduct** | Contributor Covenant v2.1 standards for an inclusive, welcoming community. | [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md) |
| 🚀 **CI/CD Pipeline Guide** | Developer runbook and pipeline execution workflows. | [`docs/PIPELINE_GUIDE.md`](docs/PIPELINE_GUIDE.md) |
| ⚡ **GitHub Actions Operator Runbook** | Complete triggers, schedules, secrets, `workflow_dispatch` inputs, SHA pins, and local CLI parity for all 12 workflows. | [`docs/GITHUB_ACTIONS.md`](docs/GITHUB_ACTIONS.md) |
| 🏗️ **Infrastructure & Hosting Tiers** | Mode 0–2 deployment profiles, approximate Free vs. Paid provider quotas, and hard platform coding guardrails. | [`docs/INFRASTRUCTURE.md`](docs/INFRASTRUCTURE.md) |
| 🛠️ **Developer Maintenance Hub** | Local setup, environment configuration, and contributor commands. | [`DEVELOPMENT.md`](DEVELOPMENT.md) |

---

## 🛡️ The 7-Gateway Quality Engine

The repository enforces a closed-loop quality verification engine before any release or commit:

```
+-----------------------------------------------------------------------------+
|                     7-GATEWAY CLOSED-LOOP VERIFICATION                      |
+-----------------------------------------------------------------------------+
| Pass 0.5  | Secret & Boundary   | Secrets, env parity & AST graph isolation |
| Pass 0.75 | 7-Pillar SAST/OWASP | Single-pass `npm audit --json` & 9-rule |
| Pass 1    | TypeScript Engine   | Strict typecheck with 0 compile errors    |
| Pass 2    | Vitest MSW & Query  | Verified from Pass 3 `test-results.json`  |
| Pass 3    | Vitest Full Suite   | All 494 suites & coverage (96/96/93/86)   |
| Pass 4    | Living Docs Sync    | Auto-updates ARCHITECTURE, SECURITY & CHG |
| Pass 5    | ADR & Parity Gate   | ADRs, SECURITY, SQL<->TS & 1:1 test parity|
| Pass 6    | Quality & Dead Code | ESLint (--max-warnings 0) and Knip audit  |
| Pass 7    | Production Build    | Next build, routes-manifest & HTTP probe  |
+-----------------------------------------------------------------------------+
```

🔒 **Pre-Commit & CI Enforcement**: `.husky/pre-commit` runs fast fail-closed local checks (`approval-gate.js`, `verify-build.js --security-only`, `typecheck`, `lint`) without auto-staging partial diffs; `npm run verify` (on demand locally) and GitHub Actions CI run the full 7-Gateway `verify-build.js` (`Passes 0.5–7`) and halt immediately on any failure (`git push` does not re-run verification locally).

---

<!-- BEGIN:latest-release -->
## 🛠️ Latest Improvements (v2.10.0)

- **Compendium Inline Collection SPA View Batch D (`COMP-12`: `CompendiumCollectionView`, `ROUTES.COMPENDIUM_COLLECTION`, `robots.ts`)**: Add inline `/compendium?collection=<slug>` browsing (`464` → `465` suites) keeping Reading List and Category clicks inside the persistent `/compendium` app shell with live visitor jurisdiction filtering, sibling collection pills, `limit: 48` sort controls, capped-48 disclosure, and inline Book Dossier drill-down while disallowing `/*?*collection=*` in `robots.ts` to protect canonical `/collections/[slug]` SEO authority; align `AppShellChromeProvider.test.tsx` with Batch B's `120ms` focus/hover prefetch debounce (`ADR-080`, `ADR-093`).
- **Compendium Statistics Batch 1 (`STAT-01`–`STAT-03`, `STAT-05`)**: Add zero-schema inline `Volumes | Statistics` analytics for all Reading Lists & Categories (`CompendiumCollectionStats`, `useCollectionStats`, `taxonomy-aggregator.js` Pass 2 populating existing `catalog_taxonomies.stats JSONB` + uncapped `distinctLanguages` on authors), extract shared zero-dep primitives (`compendium-stats-helpers.ts`, `compendium-collection-stats.ts`, `CompendiumChartPrimitives.tsx`, `465` → `469` suites), add clickable `Archive Shelves` -> `?collection=` and unblocked cached `fullStats`, add a zero-network `Timeline` 7-century `Authors | Volumes` histogram (`CompendiumArchivePanels`), and upgrade populated `/api/books/taxonomies` responses to `7d` `Vercel-CDN-Cache-Control: s-maxage=604800` with `Vercel-Cache-Tag: catalog,taxonomies` (`ADR-036`, `ADR-080`, `ADR-093`).
- **Compendium Statistics Batch 2 (`STAT-04`, `[RUN BEFORE PUSH]`)**: Expand `public.catalog_taxonomies.kind` `CHECK` (`chk_catalog_taxonomies_kind_valid`) to include `genre`, `language`, and `era` (`+58` fixed hub rows, `~6 KB`, `stats: null`) aggregated weekly via `HUB_GENRE_DEFS`/`HUB_LANGUAGE_DEFS`/`HUB_ERA_DEFS` matching `GENRE_FACETS`, `CATALOG_LANGUAGES`, and `LITERARY_ERAS` 1:1; widen `TaxonomyKind`, `/api/books/taxonomies`, `useCatalogTaxonomies`, `seo-hub-data.ts`, and `CompendiumPage` SSR hydration across all `6` kinds; enable `Most Volumes` / `A–Z` sorting on `/compendium` `Genres` & `Languages`; and add compact CSS Language Distribution Share and 6-Era Corpus strips with in-RAM verified author count fallback pre-sync (`ADR-080`, `ADR-090`, `ADR-091`, `ADR-093`).
- **Compendium Statistics Batch 3 (`STAT-08`, `[RUN BEFORE PUSH]`)**: Add lazy macro Archive Observatory 8th tab (`?tab=observatory`, `CompendiumArchiveObservatory`, `compendium-corpus-stats.ts`, `469` → `471` suites) summarizing all indexed public-domain volumes across 4 KPIs and 4 views (`Overview & Clearance`, `Centuries & Subjects`, `Most-Read Classics`, `Top Authors`) backed by `1` weekly `kind = 'corpus', slug = 'global'` snapshot row (`~2.5 KB` JSONB) in `public.catalog_taxonomies`, `?corpus_stats=1` (`1`-entry `__bookariumCorpusStatsCache`, `7d` Edge CDN `catalog,taxonomies` / `5m` pending), `useCorpusStats`, and instant directory-index fallback offline/pre-sync (`ADR-036`, `ADR-080`, `ADR-093`).
- **AI Discoverability & Trust Anchors Batch A (`AID-02`, `AID-03`, `AID-04`, `AID-06`)**: Add static Edge-cached `public/llms.txt` (`llmstxt.org` when-to-use guide & canonical URL map, excluded from `src/proxy.ts` and allowed in `robots.ts`), add build-time static `(public)` `/about` and `/contact` pages (`revalidate = false`, expanding `publicIsrPrefixes` / `allowedPublicIsrSources` from `9` → `11`, `471` → `475` suites, linked from Footer `About & Legal`, `robots.ts`, and `sitemap.ts`), enrich `Organization` JSON-LD with `sameAs` + `contactPoint` on both root layouts, and fix homepage sequential `H1 → H2 → H3` heading hierarchy across `HeroFeaturedBook3D`, `HeroSearch`, `HomeClient`, `BookCard`, and `EditorialQuoteSection` with zero visual change (`ADR-016`, `ADR-090`, `ADR-092`).
- **AI Discoverability Scoped Markdown Negotiation Batch B (`AID-05`)**: Add pure RFC 9110 `Accept: text/markdown` negotiation helper (`src/lib/markdown-negotiation.ts` + pure-Node suite, `475` → `476` suites) and wire it strictly into `src/proxy.ts` for `GET`/`HEAD` `/` (`200`, `s-maxage=86400`, `Vary: Accept`) and unknown non-app `404` paths (`404 no-store`, `Vary: Accept`) ahead of SSR while appending `Accept` to `Vary` on `/` HTML responses (leaving `(public)` `7d` ISR hubs untouched and scanner/bot guards fail-closed), plus 3 `Pass 7` loopback assertions in `scripts/lib/verify/live-server-probe.js` (`ADR-016`, `ADR-092`).

> 📖 **Complete Historical Ledger**: For full chronological release notes, breaking changes, and migration details across all versions, see [**`CHANGELOG.md`**](CHANGELOG.md).
<!-- END:latest-release -->

---

## 🌐 Data Sources & Infrastructure

Bookarium offers a **100% Free, End-User Zero-Key Reading Experience** powered by self-hosted open infrastructure:

| Service / Source | Endpoint / Provider | Description & Usage |
|---|---|---|
| **Dedicated Supabase Catalog** | [`public.books`](#step-3-populate-public-domain-catalog--private-cloudflare-r2-storage) (PostgreSQL) | Primary catalog provider hosting 78,000+ Project Gutenberg titles with automated GIN full-text search (`search_vector`) and pre-computed author lifespan indexes, delivering sub-50ms single-book copyright verification, consistent ~1–2s 24-volume catalog page searches, and zero-egress searches. |
| **Bundled Curated Classics Archive** | [`src/lib/catalog/curated-fallback.ts`](src/lib/catalog/curated-fallback.ts) | Zero-network bundled classic anthology (`FEATURED_HERO_BOOKS`, strict `copyright=false` jurisdictional filtering) automatically serving `/api/books` searches during offline-first previews or unconfigured local dev without external API dependencies (`ADR-080`). |
| **Cloudflare R2 & Archive Feeds** | Private R2 Bucket • [`gutenberg.org`](https://www.gutenberg.org/) | Zero-egress private Cloudflare R2 storage serving pre-seeded cover artwork (`covers/<id>.jpg`), gzipped public-domain texts (`books/<id>.txt.gz`), and original fallback `.epub` / `.html.zip` archives (failing closed `404`/`503` without `R2_*` and zero runtime PG fallback), paired with weekly official `https://www.gutenberg.org/cache/epub/feeds/` HTTPS primary (`pg_catalog.csv.gz` & `rdf-files.tar.bz2` only) with `rsync` failover (`ftp.ibiblio.org` $\leftrightarrow$ `aleph.gutenberg.org`) and strictly `rsync`-only bulk texts/archives/covers (`scripts/lib/gutenberg-rsync.js`) (`ADR-082`, `ADR-083`, `ADR-084`). *(Note: Hosting the full 78k+ catalog exceeds Cloudflare R2's 10 GB free-tier allowance — see [`docs/INFRASTRUCTURE.md`](docs/INFRASTRUCTURE.md)).* |
| **Wikidata SPARQL Knowledge Graph** | [`query.wikidata.org`](https://query.wikidata.org/) • [`CC0 1.0`](https://www.wikidata.org/) | Open public-domain bibliographic knowledge graph (`wdt:P2034` Project Gutenberg eBook ID, `wdt:P407` / `wdt:P424` language of work) powering relational FRBR work clustering across multilingual editions (`public.book_translations`). |
| **Supabase (Auth, Sync & Catalog)** | [`supabase.com`](https://supabase.com/) | Cloud authentication, user library synchronization (bookshelves, annotations, progress, streaks, accolades) with RLS user isolation, and dedicated public domain catalog. |
| **Vercel Edge Platform** | [`vercel.com`](https://vercel.com/) | High-performance edge deployment, dynamic SSR route handlers, zero-config production caching, global CDN delivery, and cookie-less aggregate performance telemetry (Vercel Web Analytics & Speed Insights). |
| **Public Domain, Discovery & Asset Routes** | `/genres*`, `/collections*`, `/authors*`, `/eras*`, `/popular*`, `/languages/[code]`, `/api/books`, `/api/books/taxonomies`, `/api/books/content`, `/api/books/translations`, `/api/profiles/card`, `/api/profiles/revalidate`, `/covers/[file]`, `/og/books/[file]` & `public/og/site.png` | Next.js Server Components & route handlers providing `24h` `unstable_cache`-backed SSR home catalog hydration + `13` cookie-free discovery hubs (`11` `7d` Edge ISR `revalidate = 604800` + `2` build-time static directory hubs `/genres` & `/eras` with `revalidate = false`, Edge `/page/1` `308` redirects) (pure Server Component CSS spine cards, zero cover fetches) + `5` build-time static info/legal documents (`/about`, `/contact`, `/privacy`, `/terms`, `/copyright`, `revalidate = false`) under `src/app/(public)/` alongside multi-tier Vercel Edge CDN caching (`12h` 48-volume rotating quote pool, `24h` 10-column catalog, `7d` pre-aggregated `/api/books/taxonomies` (`catalog,taxonomies` tag; pending `stats: null` rows `5m`), `?ids=...&has_quotes=true` country-partitioned quote bundles, bounded UTF-8 gunzipped plain-text & `.epub`/`.html.zip` archive streams with `1h` browser / `7d` Vercel CDN TTL and legacy `type=card` retired -> `400 no-store`, social-unfurler `1200×630` book OpenGraph cards at `/og/books/[file]`, and static `7d`-cached `/og/site.png` site/hub OpenGraph cards, `7d` `include_restricted_metadata=true` / `ids`-scoped `include_quotes=true` metadata & quote lookups & FRBR translations, `30d` strict R2-only JPEG cover streaming via standalone `/covers/[file]` [`cover-asset.ts`, 0 `next/og`/`sharp` weight] and `?type=cover` with `404` dark typographic fallback on misses, and stateless Scholar Sanctuary PNG cards with `ADR-033` neutral fallback), Supabase/curated-fallback catalog resolution, and guaranteed public domain integrity before client delivery. |

---

## 🎯 Key Features & Capabilities

Bookarium is structured around six core engineering pillars:

### 1. 🎨 Tactile Editorial Design & 3D Book Physics
* **Booksaw Editorial Aesthetic**: Classical typography inspired by fine art bookstore catalogues, featuring open-book card spreads with center spine creases, realistic paper shadows, and 100% solid non-transparent surfaces across Day (`#f9f8f6`), Cozy Coffee Sepia (`#2b1d16`), and Dark Obsidian (`#0e1117`) themes.
* **Hourly Rotating 3D Featured Book (48-Volume 12h Rotating Quote Pool & 27-Masterwork Canon)**: Powered by the shared **Two-Tier Bounded Quote Pool (`Top 500 Popular + Rolling 64 Most Recent` in `public.books.quotes`)** delivered via a **48-Volume 12-Hour Rotating Edge Cache (`GET /api/books?pool=quotes`, `s-maxage=43200`)** with native PostgREST 2-spread slicing (`quote0`, `quote1`, cycling all `~564` weekly books across 14 half-day batches at `~22 KB`/request) and priority pinning of the 27 curated world literature masterworks, rotated every UTC hour with zero-cron deterministic synchronization (`selectHourlyHeroFromPool`).
  * **Synchronized Dynamic SSR & Zero-Swap Hydration**: Edge-stamped geo-cookie (`bookarium-geo-country`) extracted at the Next.js `src/app/(app)/layout.tsx` boundary synchronously seeds the jurisdiction store and aligns server snapshots with the client (`ssrMatch`), guaranteeing 0.00 Cumulative Layout Shift on refresh.
  * **Interactive Open-Cover Physics & Interaction-Gated Deep Spreads**: On desktop hover or click, the hardbound volume opens 180° on its spine hinge, rendering the 2 cached pool spreads immediately on paint and upgrading on-demand (`isBookOpen || hasShuffled`) to all 10–16 spreads via the country-varied 24-hour Edge-cached `/api/books?ids=...&has_quotes=true` endpoint with physical 60–120 FPS page-turn animations.
* **Daily Rotating Editorial Classic of the Day & Words That Shaped Humanity**: Dedicated editorial showcase (`EditorialQuoteSection.tsx`) with territorial copyright filtering, Hero anti-collision protection, and 1-click reader handoff (`selectDailyClassicFromPool`), paired with **"Words That Shaped Humanity"** (`LiteraryQuotes.tsx`) featuring unbiased book-first Fisher-Yates shuffling and a 36-passage offline/unseeded fallback.
* **Interactive 3D Book Preview Modal**: Clicking or tapping any book cover launches a 3D hardcover preview spread (`BookPreviewModal.tsx`) with FLIP geometry transitions, Notable Passages shuffling, and 1-click reader handoff.
* **Studio Built-In Alcove Bookshelf, Persistent Shelf/Cards Toggle & Deterministic 2-Shelf Capacity**: Built-in recessed wall-alcove bookshelf (`.shelf-wall-recess`, `BookshelfRack.tsx`, `BookshelfSpine.tsx`, `spine-styles.ts`) paired with an always-visible **Favorites** virtual shelf, synced **Shelf / Book Cards** layout toggle (`bookshelfViewMode`), flush-packed (`1px` seam) fine-press volumes grounded on uninterrupted timber-grained sills (`honey-oak` Light, `smoked walnut` Dark, `oiled walnut` Sepia) and `.shelf-contact-shadow` strips, `8` Light/Dark/Sepia CSS-variable cloth swatches and `5` pure-CSS genre-driven textures (`vellum`, `laid-paper`, `buckram`, `canvas`, `leather` with pattern offsets) paired with `resolveShelfRowLayout` adjacent de-duplication & print-run variance across `4` finishes (`fine-press`, `debossed-groove`, `classic-rule`, `quarter-bound`), `3.5px` cover-board/page depth slivers & neighbor cast shadows, width-proportional vertical typography without volume numerals or `TXT` badges, jitter-free pull-forward hover enlargement (`-translate-y-1 scale-[1.07]`) backed by stationary `::before` wedge hit-buffers (`0°` plumb hover cards), restrained bookmark ribbons & `5px` archival pips, lazy cover+aura inspection previews (`ShelfBookCoverPreview.tsx`) with rack-level Symposium invites, and dynamic 2-shelf capacity coupling (`useBookshelfCapacity`) filling Shelf 1 then Shelf 2 sequentially with zero layout shift.
* **Stepped Scroll Navigation, Bottom Sliding Filter Drawers & Ambient Capsule Dock**: Configurable header auto-hide (`useScrollDirection`), hardware-accelerated bottom sliding filter drawers (`BottomSheetDrawerShell.tsx`, `AdvancedFilterDrawer.tsx`, `CollectionFilterDrawer.tsx`) with high-contrast active chips, and a floating **Ambient Capsule Dock** (`AmbientCapsuleDock.tsx`) paired with auto-dismissing mobile/tablet floating search (`CollectionFloatingSearch.tsx`).
* **Windowed Sub-Pagination, Predictive Prefetching & Intentional Search**: Sub-slices 24-volume upstream batches into user-configurable pages (`6`, `12` default, or `24` per page) with `0ms` in-memory sub-page turns, background prefetching (`usePrefetchNextPage`), and intentional <kbd>Enter</kbd>/button search activation with a 2-character minimum guardrail.
* **Literary Compendium Atlas, Persistent App Shell Chrome & Card Navigation (`/compendium`)**: Pairs an 8-tab Reference Atlas over weekly pre-aggregated `public.catalog_taxonomies` (`CompendiumClient.tsx`, `CompendiumArchivePanels.tsx`, `CompendiumArchiveObservatory.tsx` macro `?tab=observatory` view, `CompendiumCollectionView.tsx` inline `?collection=` view, `CompendiumFilterDrawer.tsx`, `CompendiumBottomDock.tsx`) with lazy full-corpus `CompendiumAuthorStats` & `CompendiumCollectionStats` (`?author_slug=` / `?collection_kind=&collection_slug=`, shared zero-dep `CompendiumChartPrimitives`, `1h` aligned `staleTime` / `24h` `gcTime` + `5m` L4 LRUs), zero-network `Timeline` 7-century `Authors | Volumes` histogram, weekly `Genre`/`Language`/`Era` hub volume counts with compact Language Share & 6-Era distribution strips, full-page `CompendiumBookDossier` (4-rule regional Public Domain Passport & lazy progress-free `ReaderShareModal`), shared `CompendiumAuthorLinks` + `/compendium?book=` titles across all `12` desktop/mobile card surfaces, `MOBILE_VIEW_ORDER` swipe parity, and a persistent `<AppShellChromeProvider />` `<Navbar />` (`0 ms` optimistic underline gliding, `120 ms` hover/focus-intent prefetch with `retry: 0`, and `150 ms`-delayed in-content route loaders).

### 2. 📖 Dedicated Focus Reader & Typography Engine
* **Unabridged Reading Canvas & 3-Page Activation Threshold (`/read/[id]`)**: Distraction-free reading with exact chapter/page auto-resume toasts, 1-click restart, and a **3-Page Reading Activation Threshold** (`useReaderHabitTelemetry.ts`, `useReaderSession.ts`) before auto-enrolling a volume as `currently_reading`.
* **Gutenberg Paragraph Reflow & Persistent Web Worker AST**: Normalizes legacy 70-character hard linebreaks into fluid prose across Narrow (`576px`), Normal (`768px`), and Wide (`1024px`) layouts while preserving dialogue and poetry via a long-lived Web Worker (`useGutenbergParserWorker`) and a 500-entry LRU virtual pagination engine.
* **Granular Typography, Page Brightness (`Aa`) & Two-Tier Custom Defaults**: Real-time font sizing (`12px–36px`), line height (`1.2–2.6`), page brightness (`30%–100%`), font family (Serif, Sans, Mono), and mode (Paginated / Scroll), with **Two-Tier Preset Management (`Save as My Default`, `Revert to My Default`, `Factory Reset`)** synced via `public.profiles.preferences` JSONB.
* **Cross-Display Silk Bookmark (`bookmarkText`) & Exit Reminder Modal**: Draggable row-snapping silk ribbon (`ReaderRowBookmark.tsx`) that persists the canonical text passage (`bookmarkText`) across font/viewport reflows, decouples passive page flipping from pinned bookmarks, and gently prompts unbookmarked reader exits (`ReaderExitBookmarkModal.tsx`).
* **Single-Tap Immersive Mode, Draggable Tools Pod & Integrated Drawers**: Touch-tap header/footer slide-away, vertically draggable floating tools pod (`ReaderFloatingToolsPod.tsx`), `1200×630` canvas reading & quote share cards (`ReaderShareModal.tsx`, triggered directly from `TextHighlightPopover.tsx`), two-finger pinch-to-zoom, cross-page/cross-spine EPUB `#fragment` footnote navigation, and portaled drawers for **Table of Contents** (`ReaderTocDrawer`), **In-Book Regex Search** (`ReaderSearchDrawer`, `WeakMap`-indexed & scroll-mode jumping), **Language Editions** (`ReaderLanguageDrawer`), **Marginalia** (`ReaderAnnotationsDrawer`), and **Downloads** (`DownloadDrawer`).

### 3. 🌐 Universal Languages, Historical Editions & Web Speech Narration
* **20-Language Catalog & Archive Filtering (12 Primary + 8 Extended)**: Full search and facet filtering across 20 languages via `<LanguageSelector />` and `AdvancedFilterDrawer`.
* **Relational FRBR Historical Editions & Translations (`ReaderLanguageDrawer`)**: In-reader discovery of authentic foreign-language Gutenberg editions indexed via Wikidata `P2034` relational work clusters (`public.book_translations`) with 7-day Edge CDN caching and client author-AST fallback.
* **Synchronized W3C Voice Read-Aloud (Text-to-Speech)**: Offline-first narration (`window.speechSynthesis`, `useReaderSpeech.ts`, `ReaderSpeechBar.tsx`) with automatic language-voice pairing (demoting cloud voices offline with local retry on synthesis failure), `240`-char clause sub-splitting for Chromium/mobile longevity, canonical annotation- and EPUB-safe sentence highlight tracking (`resolveHighlightedSentenceSpan`), safe-band viewport auto-scroll, bookmark/scroll-aware start anchoring paired with an optional remote `"Bookmark p. X"` jump pill, speed presets (`0.85x–2.0x`), `visibilitychange` stall recovery, and OS MediaSession lockscreen controls, plus native browser translation guidance.

### 4. ⚡ Offline-First Persistence, Cloud Sync & Data Sovereignty
* **Native IndexedDB Offline Storage, Same-Origin R2 Cover LRU & Adaptive Offline Catalog**: Persists human-downloaded unabridged plain-text volumes and binary rich archives (`archiveBlob` `.epub`/`.html.zip`, bounded by configurable device-local `offlineStorageLimitMb` defaulting to `250 MiB` across `100 MB`–`2 GB` / `Browser Limit` presets with `navigator.storage.persist()` eviction protection via `OfflineStorageLimitError`) in `offline_books` alongside local binary cover `Blob`s (`BookariumOfflineDB` v2: `offline_books` + bounded `300`-entry / `30d` `cover_cache` LRU, resolved via `useOfflineCoverImage.ts` ahead of same-origin `/covers/<id>.jpg` R2 reads with zero external cover hotlinking) for `0ms` offline reading. Includes lean App Shell `v12` Service Worker caching (`public/sw.js` precaching core icons `< 120 KB`, lazily caching visited `/read/*` shells and loaded chunks with off-root JS build-skew refresh), an **Adaptive Offline Catalog** (`useOfflineCatalogFallback.ts`), the **`Downloaded (N)` Smart Shelf**, and unified `Downloaded` filtering across all personal collections.
* **Bookmarks & Continue Reading Ledger (`/bookmarks`)**: 2-column archival reading ledger with silk ribbon markers, live progress percentages, multi-attribute sorting, status filtering, completed book progress latching (`Read Again` flow), and 7-layer author lifespan self-healing (`isPlaceholderAuthor` guardrails).
* **In-Reader Highlighting, Interactive Crop-Boundary Resizing, Dual-State Marginalia & Commonplace Notebook (`/notebook`)**: 7 archival highlighters (Yellow, Amber, Mint, Rose, Sky, Lavender, Indigo) with page-boundary partial span matching, a **Dual-State Read/Edit Marginalia Popover** (`TextHighlightPopover.tsx`) with Save-gated Start/End crop-handle resizing (`ReaderHighlightAdjustOverlay.tsx`, horizontal word-snapping, vertical row-snapping, `+ Sentence` / `+ Paragraph` quick-snap, and Supabase outbox sync), composite union cards for overlapping personal + Fellow Scholar highlights (`pairOverlappingAnnotations`), and 1-click academic citation export.
* **7-Store Authoritative Cloud Sync & Multi-Tier Vercel Edge CDN Offloading**: Bi-directional Supabase outbox reconciliation across 7 synced stores (`useAuthStore` + `useBookshelfStore`, `useReaderStore`, `useAnnotationStore`, `useHabitsStore`, `useAccoladesStore`, and `useFellowshipStore`) featuring timestamp-aware tombstone & pre-flush LWW multi-device conflict resolution, `lastCurationSyncAt` cleared-curation pruning, additive post-sync reading/listening habit delta merging (`pending*Seconds` + `5,000`-date clamping), deterministic paginated PostgREST syncs (`200`-UUID `get_fellow_profiles` batching), and slim `partialize` `localStorage` persistence (`500`-tombstone caps + emergency `QuotaExceededError` compaction/alert recovery), plus unified `public.profiles.preferences` JSONB persistence (with independent `customDefaultsUpdatedAt` preset reconciliation) across `usePreferencesStore`, `useThemeStore`, `useReaderStore` layout/narration settings, and `useAnnotationStore.spoilerShieldEnabled`, passive `15s` mount auth cooldown, `5m` visibility/`TOKEN_REFRESHED` sync cooldown (`VISIBILITY_SYNC_COOLDOWN_MS`), and `15s` session-checked reconnect sync, paired with `{ count: 'estimated' }` / `{ count: 'planned' }` planner scans, 10-column selective projection (`+ content_format`), per-key `inFlight` L4 coalescing, aligned `60m` reader text & archive caching, single-transaction IndexedDB cover reuse, `(select auth.uid())` RLS `InitPlan` policies (`48` policies across `16` RLS tables: `15` `public.*` + `supabase_migrations.schema_migrations`), and Multi-Tier Edge CDN caching (`12h` / `24h` / `7d` / `30d`) that cuts quote discovery egress by **>99% (`~44 KB/day`)**.
* **Hardened Authentication, Active Device Sessions & 3-Tier Zero-Retention Erasure (`/account`, `/privacy`, `/terms`)**: Supports Email/Password, Magic Link, and Google OAuth 2.0 PKCE with Cloudflare Turnstile (including `/account` recovery & resend gating) + Honeypot bot protection, fail-closed JWT `amr` password recovery (`auth-recovery.ts`), owner-scoped **Active Device Sessions** inspection & single-device/peer revocation (`public.get_active_sessions()`, `public.revoke_user_session(UUID)`, `verifyActiveSessionValidity`), Connected Accounts linking, dual Reading/Listening streak & annual challenge telemetry (`useHabitsStore`), Dynamic OpenGraph Reading Quote Cards, and a **Two-Step Email-Verified 3-Tier Zero-Retention Data Erasure Protocol** (`public.delete_current_user()` + device storage wipe).

### 5. 🤝 Reader Circles, Literary Symposiums & Scholarly Honors
* **Mutual Reader Circle Fellowships (`public.reader_circles`)**: Opt-in two-way fellowship connections (`useFellowshipStore.ts`, `AccountSymposiumSection.tsx`, `Navbar.tsx` `Account` / `Fellowship` (`Invitations`) / `Public Profile` quick links & attention bubbles) gated on target `is_public = true` (`INSERT` RLS + unconnected private-handle `'not_found'` masking in `invite_scholar_by_username`) with append-only rate-limited `@username` and Symposium invitations (`public.invite_scholar_by_username`, `enforce_invite_rate_limit`, `10/15m` global, `3/15m` per target, & `24h` post-decline cooldowns via `public.invite_rate_limit_events`), undirected pair uniqueness, monotonic state guards with server-side dual-`100%` auto-completion, `60s` visible-tab active-Symposium polling with manual drawer refresh and persisted milestone dismissals, contextual `/u/[username]` accept/cancel actions on `PublicProfileView.tsx`, and privacy-scoped scholar identity hydration (`public.get_fellow_profiles` returning `is_public` so `ScholarIdentityLink` links public fellows while masking private outbound pending handles and defaulting omitted names to `'Fellow Scholar'`).
* **Per-Volume Literary Symposium Pacts (`public.symposium_sessions`)**: Co-read specific volumes (`SymposiumInviteModal.tsx`, `ReaderShareModal.tsx` `Read Together` trigger, `PublicProfileView.tsx` shared strip & per-book pact CTAs, and amber `BookmarkCard` highlights) with synchronized companion progress micro-pills, layered dual-band in-book highlights, `All | Mine | Fellows` filters, and a chapter-bound **Spoiler Shield**.
* **Deterministic Literary Accolades, Ex-Libris Bookplates, Highlight Mottos & Public Sanctuaries (`/u/[username]`)**: Client-side accolades engine (`src/lib/accolades-engine.ts`) unlocking 3D woodcut **Ex-Libris Bookplates** (`ExLibrisBookplate.tsx`), opt-in public scholar profiles (`PublicProfileView.tsx`) protected by strict `is_public` Row-Level Security, searchable **Highlight Motto** picking (`HighlightBioPickerModal.tsx`) with attributed `/u/[username]` `"Read Book"` links, and the **`1200×630` Scholar Share Canvas** (`ProfileShareModal.tsx`, `profile-card-export.ts`, handle-salted visual `?s=` tokens, and `/api/profiles/card` OpenGraph previews).

### 6. ⚖️ 100% Airtight Jurisdictional Copyright Governance & Legal Compliance
* **Autonomous Multi-Jurisdiction Engine (`src/lib/copyright-engine.ts` & `useBookCopyright.ts`)**: Enforces global Project Gutenberg `<dcterms:rights>` exclusion (`copyright === false`, synchronized from `rdf-files.tar.bz2`) alongside statutory public domain cutoffs by visitor country (year 2026): **United States** (`published <= 1930` and `copyright === false`), **Life + 70** (EU, UK, CA, AU, NZ, JP: `death <= 1955`), **Life + 80** (CO, ES pre-1987, GQ, plus Life + 75 conservative GT, HN, VC, WS: `death <= 1945`), and **Life + 100** (MX, CI, plus Life + 95 conservative JM: `death <= 1925`), including Joint Authorship (Berne Art. 7bis), Translator Protection (Berne Art. 2(3)), and fail-closed longevity heuristics.
* **Edge Geo-IP Seeding, Dual-Layout CSP Boundary, HTTP 451 Gatekeeper, Fetch Metadata Anti-Deeplink & Hyperlink Neutralization**: `src/proxy.ts` excludes stateless `/covers/*`, `/og/*`, `/llms.txt`, `/api/books`, `/api/books/content`, `/api/books/taxonomies`, `/api/books/translations`, `/api/profiles/*`, and all `11` read-only `(public)` static/ISR prefixes (`/genres`, `/collections`, `/authors`, `/eras`, `/popular`, `/languages`, `/privacy`, `/terms`, `/copyright`, `/about`, `/contact`) via `config.matcher` (while `guardScraperBotRequest` enforces the `25`-bot `403 private, no-store` blocklist directly on `/api/books`, `/api/books/taxonomies`, `/api/books/translations`, `/og/books/[file]`, and `/api/profiles/card`, `guardContentAssetRequest` enforces it with `403 no-store` on `/api/books/content` and `/covers/[file]`, and `src/instrumentation.ts` logs sanitized server request errors), fast-rejects automated CMS/PHP/secret scanner probes (`isScannerProbePathname` -> cacheable `404`) and all `25` disallowed scraper bots (`isDisallowedScraperBotUserAgent` -> non-cacheable `403 private, no-store`), serves scoped RFC 9110 `Accept: text/markdown` responses via `src/lib/markdown-negotiation.ts` strictly on `GET`/`HEAD` `/` (`200`, `s-maxage=86400`, `Vary: Accept`) and unknown `404` paths (`404 no-store`, `Vary: Accept`) while appending `Accept` to `Vary` on `/` HTML responses (never `(public)` ISR hubs), resolves `x-vercel-ip-country` / opt-in `TRUST_CLOUDFLARE_HEADERS`-gated `cf-ipcountry` (or `?country=XX` in dev) conditionally for zero-flash SSR seeding (`allowProxyHeader`-gated `x-bookarium-country`), scrubs client-supplied `x-nonce` and `x-bookarium-*` headers, stamps fresh 128-bit cryptographic CSP nonces (`'nonce-...' 'strict-dynamic'` + `worker-src 'self' blob:` via `src/lib/csp.ts`, `!isDev && isHttps`-gated `upgrade-insecure-requests`, zero `'unsafe-inline'` in production `script-src`) strictly onto matched `(app)` HTML document navigations while path-scoping `publicIsrCspHeader` (including production `upgrade-insecure-requests`) strictly to the `11` zero-auth `(public)` static/ISR prefixes (`next.config.ts` `poweredByHeader: false`, `/og/site.png` `CORP: cross-origin` + `7d` cache, `/llms.txt` static Edge guide, & `/auth/verify` `no-store` + `Referrer-Policy: origin`), and enforces direct in-route Fetch Metadata anti-deeplink / cross-site isolation (`guardContentAssetRequest`: `403 no-store` on direct browser navigations and `cross-site` subresource hotlinks against `/api/books/content` and `/covers/[file]`, preserving `/og/*` OpenGraph images, SEO crawlers, same-origin readers/offline saves, and shared `s-maxage` CDN keys); `/api/books/content` (bounded UTF-8 gunzipped plain-text & `type=epub|html_zip` binary archives; legacy `type=card` retired -> `400 no-store`, decoupled from `next/og`/`sharp` via `jurisdiction-gate.ts`) and `/og/books/[file]` enforce **`HTTP 451: Unavailable For Legal Reasons`** globally whenever `copyright === true` (including US) as well as for territorially restricted works (and fail closed with `503 no-store` via `resolveBookMetadataStatus` on unavailable metadata); `DownloadDrawer`, `BookCard`, and `ReaderErrorView` neutralize restricted download links (`CopyrightNoticeBanner.tsx`); Edge routes emit dynamic `Vary` headers via `resolveVaryCountryHeader()` (`/api/books`, `/api/books/translations`, and `/og/books/[file]` emit `Vary: x-vercel-ip-country, Accept-Encoding` [or `cf-ipcountry, Accept-Encoding` when `TRUST_CLOUDFLARE_HEADERS=true` outside Vercel], collapsing to `Vary: Accept-Encoding` for globally PD translation clusters and `Life+100`-cleared classics via `resolveBookAssetVaryHeader` on `/api/books/content` and `/og/books/[file]`, `?pool=quotes` and `include_restricted_metadata=true` normalize to `GLOBAL` / `Vary: Accept-Encoding`, and `type=cover`, `/covers/[file]`, static `/og/site.png`, and `/api/profiles/card` emit `Vary: Accept-Encoding`); and `/copyright` provides a confidential notice & takedown intake channel alongside versioned `/terms` Terms of Service.

---

<!-- BEGIN:architecture-diagrams -->
## 🏛️ System Architecture

> For the modular architecture hub (`Diagram 1` + Subsystem TOC linking all 7 `docs/architecture/` specifications with `Diagrams 2–20`, C4 models, temporal sequence workflows, and failure recovery trees), see [**docs/ARCHITECTURE.md**](docs/ARCHITECTURE.md).

### 1. End-to-End System Context & Data Flow

```mermaid
flowchart TD
    User["👤 Reader / Scholar"]

    subgraph ClientLayer ["Client PWA & Offline Runtime (Next.js 16 + React 19)"]
        AppShell["🖥️ App Shell, Providers & SW\n(providers.tsx • AppShellChromeProvider [<Navbar />] • ServiceWorkerRegister • v12 • Vercel Telemetry)"]
        CatalogViews["📚 Catalog, Compendium, Discovery Hubs, Shelves, Bookmarks, Notebook & Sanctuary\n(/ • /compendium • /genres* • /collections* • /authors* • /eras* • /popular* • /languages/* • /bookshelf • /bookmarks • /notebook • /u/[username])"]
        ReaderRuntime["📖 Focus Reader, Web Speech & Drawers\n(/read/[id] • Worker Plain-Text AST • Pure-JSX EPUB/HTML-ZIP • Export)"]
        AccountLegal["🔐 Account Hub & Legal Governance\n(/account • Turnstile Auth • Privacy • Terms • Copyright)"]
        Stores["⚡ 10 Zustand Stores & Cloud Outbox\n(9 LocalStorage + Jurisdiction • 20-Key Prefs • 7-Store RLS Sync)"]
        OfflineIDB[("📦 IndexedDB Offline Cache (BookariumOfflineDB)\n(.txt & binary archiveBlob capped at 250 MiB default • 300 covers)")]
        TanStack["🔄 TanStack Query v5 Layer\n(useBooks SSR initialData • useBookContent • useRichBookArchive • useBookTranslations)"]
    end

    subgraph EdgeLayer ["Vercel Global Edge, Proxy & Serverless Routes (dub1)"]
        RootProxy["🛡️ Root Proxy (src/proxy.ts)\n(Matched (app) HTML/Auth Routes • Excludes /api/books/content & (public) Hubs • Scraper 403 • CSP Nonce)"]
        ApiCatalog["⚡ Catalog, Taxonomies & 7d ISR Discovery Hubs\n(/ • (public) 7d ISR /genres*../languages/* • /api/books • /api/books/taxonomies • /api/books/translations • /api/profiles/card & /revalidate • Sitemap)"]
        ApiContent["📦 Non-OG R2 Proxy, OG Cards & Auth Gateways\n(/api/books/content [Life+100 Vary] • /covers/[file] • /og/books/[file] • public/og/site.png • /auth/callback)"]
        PolicyEngine["⚖️ Multi-Jurisdiction & Safety Engine\n(US 1930, Life+70/80/100 • Joint/Translator • 5m LRU • Advisories)"]
        CuratedFallback["📚 Curated Fallback Archive\n(featured-books.ts • 27 Classics)"]
    end

    subgraph InfraAndOps ["Cloud Persistence, Private R2 & Autonomous CLI Ops"]
        SupabaseCloud[("🗄️ Supabase PostgreSQL + Auth (16 RLS Tables • 25 Indexes)\n(78k+ books • FRBR translations • profiles • shelves • progress • habits)")]
        CloudflareR2[("☁️ Cloudflare R2 Private Bucket\n(covers/*.jpg • books/*.txt.gz • *.epub • *.html.zip • _meta state)")]
        OpsPipelines["🔄 GitHub Actions & CLI Sync Engines\n(catalog-sync + Fault-Isolated R2/Trans/Quotes • Purge • 7-Gateway CI)"]
        ExternalSources["🏛️ Official PG rsync & Wikidata CC0\n(ftp.ibiblio.org ↔ aleph • SPARQL • CLI Only)"]
    end

    User --> RootProxy
    RootProxy --> AppShell
    AppShell --> CatalogViews
    AppShell --> ReaderRuntime
    AppShell --> AccountLegal
    CatalogViews --> TanStack
    ReaderRuntime --> TanStack
    CatalogViews <--> Stores
    ReaderRuntime <--> Stores
    AccountLegal <--> Stores
    ReaderRuntime <--> OfflineIDB
    CatalogViews -->|"Adaptive Offline Catalog"| OfflineIDB
    TanStack -->|"API & Metadata"| ApiCatalog
    TanStack -->|"Text, EPUB, HTML-ZIP & Covers"| ApiContent
    ApiCatalog --> PolicyEngine
    ApiContent --> PolicyEngine
    PolicyEngine --> SupabaseCloud
    PolicyEngine -.->|"No-DB Fallback"| CuratedFallback
    ApiContent -->|"SigV4 Zero-Egress"| CloudflareR2
    Stores -->|"7-Store RLS Sync & Auth"| SupabaseCloud
    OpsPipelines -->|"Weekly Delta, FRBR & Quotes"| SupabaseCloud
    OpsPipelines <-->|"R2 Sync & Scans"| CloudflareR2
    OpsPipelines -.->|"CLI-Only rsync & SPARQL"| ExternalSources
    OpsPipelines -.->|"Selective Tag Purge"| RootProxy
```

---

### 📚 Living Architecture Directory (20 Interactive Diagrams)

| # | Architectural Diagram | Primary Layer & Subsystem | Living Architecture Specification |
|---|---|---|---|
| **1** | **End-to-End System Context & Data Flow** | Global System Context, Edge Proxy & Client SPA | [docs/ARCHITECTURE.md#1-end-to-end-system-context--data-flow](docs/ARCHITECTURE.md#1-end-to-end-system-context--data-flow) |
| **2** | **Focus Reader State & Typography Engine** | Reader Runtime, Web Speech & Virtual Pagination | [docs/architecture/reader-components-and-state.md#2-focus-reader-state--typography-engine-diagram-2](docs/architecture/reader-components-and-state.md#2-focus-reader-state--typography-engine-diagram-2) |
| **3** | **Bookmarks & Continue Reading Ledger Architecture** | Offline Ledger, Row Snap & Metadata Curation | [docs/architecture/reader-components-and-state.md#3-bookmarks--continue-reading-ledger-architecture-diagram-3](docs/architecture/reader-components-and-state.md#3-bookmarks--continue-reading-ledger-architecture-diagram-3) |
| **4** | **Cross-Store, Worker & DOM Event Bus Diagram** | Reactivity, Custom Events & Worker IPC | [docs/architecture/event-bus-and-runtime-flows.md#1-cross-store-worker--dom-event-bus-diagram-diagram-4](docs/architecture/event-bus-and-runtime-flows.md#1-cross-store-worker--dom-event-bus-diagram-diagram-4) |
| **5** | **Cold Launch & 7-Store Cloud Reconciliation** | Edge Geo-IP, Hydration & RLS Outbox Replay | [docs/architecture/event-bus-and-runtime-flows.md#1-cold-launch-edge-geo-ip-resolution-hydration--7-store-cloud-outbox-reconciliation-diagram-5](docs/architecture/event-bus-and-runtime-flows.md#1-cold-launch-edge-geo-ip-resolution-hydration--7-store-cloud-outbox-reconciliation-diagram-5) |
| **6** | **Focus Reader Launch & R2 Stream** | HTTP 451 Gatekeeping, Cloudflare R2 & Worker AST | [docs/architecture/event-bus-and-runtime-flows.md#2-focus-reader-launch-jurisdictional-gatekeeping-http-451-cloudflare-r2-streaming--worker-ast-diagram-6](docs/architecture/event-bus-and-runtime-flows.md#2-focus-reader-launch-jurisdictional-gatekeeping-http-451-cloudflare-r2-streaming--worker-ast-diagram-6) |
| **7** | **Offline Mutation Queueing & Reconnect Replay** | PWA App Shell v12, IndexedDB & Outbox Queue | [docs/architecture/event-bus-and-runtime-flows.md#3-offline-mutation-queueing-adaptive-offline-catalog--reconnect-outbox-replay-diagram-7](docs/architecture/event-bus-and-runtime-flows.md#3-offline-mutation-queueing-adaptive-offline-catalog--reconnect-outbox-replay-diagram-7) |
| **8** | **GitHub Actions & Database Ingestion Topology** | Cron Pipelines, Concurrency Locks, Feeds & Service-Role Upserts | [docs/architecture/database-and-pipelines.md#1-github-actions--database-ingestion-topology-diagram-8](docs/architecture/database-and-pipelines.md#1-github-actions--database-ingestion-topology-diagram-8) |
| **9** | **Hermetic Testing, MSW v3 & V8 Coverage Pipeline** | 4-Tier Test Suites, AST Taint & 7 Gateways | [docs/architecture/ast-topology-and-tooling.md#1-hermetic-testing-msw-v3-interception-sastowasp--v8-coverage-pipeline-diagram-9](docs/architecture/ast-topology-and-tooling.md#1-hermetic-testing-msw-v3-interception-sastowasp--v8-coverage-pipeline-diagram-9) |
| **10** | **External Integration Topology Diagram** | Cloudflare R2, Supabase, CLI Mirror Feeds & Timeouts | [docs/architecture/integrations-failure-and-ops.md#1-external-integration-topology-diagram-diagram-10](docs/architecture/integrations-failure-and-ops.md#1-external-integration-topology-diagram-diagram-10) |
| **11** | **Multi-Tier Failover & Self-Healing Decision Diagram** | Circuit Breakers, Strict R2 Delivery & Worker Fallback | [docs/architecture/integrations-failure-and-ops.md#1-multi-tier-failover--self-healing-decision-diagram-diagram-11](docs/architecture/integrations-failure-and-ops.md#1-multi-tier-failover--self-healing-decision-diagram-diagram-11) |
| **12** | **Edge Routing, Regional Compute & Cron Topology** | Vercel Edge PoPs, dub1 Serverless & Weekly Cron | [docs/architecture/integrations-failure-and-ops.md#1-edge-routing-regional-compute-pinning-dub1--autonomous-cron-topology-diagram-12](docs/architecture/integrations-failure-and-ops.md#1-edge-routing-regional-compute-pinning-dub1--autonomous-cron-topology-diagram-12) |
| **13** | **Multi-Tier Caching, Egress Shielding & R2 Serving** | 5-Layer Cache Hierarchy, Edge TTLs & Cloudflare R2 Cover/Text Proxy | [docs/architecture/integrations-failure-and-ops.md#2-multi-tier-caching-supabase-egress-shielding--cloudflare-r2-covertext-serving-diagram-13](docs/architecture/integrations-failure-and-ops.md#2-multi-tier-caching-supabase-egress-shielding--cloudflare-r2-covertext-serving-diagram-13) |
| **14** | **Auth, Password Recovery, Session Revocation & Origin Flow** | Edge Refresh Bypass, PKCE/OTP, JWT AMR & Pre-Null Teardown | [docs/architecture/security-and-fellowship.md#3-authentication-password-recovery-session-revocation--origin-security-flow-diagram-14](docs/architecture/security-and-fellowship.md#3-authentication-password-recovery-session-revocation--origin-security-flow-diagram-14) |
| **15** | **Literary Fellowship, Symposium & Marginalia Guard Topology** | Reader Circles, Symposiums, Fellow Highlights & DB Triggers | [docs/architecture/security-and-fellowship.md#1-reader-circles-symposium-lifecycle-fellow-marginalia--trigger-guards-diagram-15](docs/architecture/security-and-fellowship.md#1-reader-circles-symposium-lifecycle-fellow-marginalia--trigger-guards-diagram-15) |
| **16** | **Technical SEO Crawler Routing & Structured Metadata** | Crawler vs. rsc=1 Bypass, /covers/, /og/books/, Sitemap & Schema.org | [docs/architecture/routes-hooks-and-engines.md#1-technical-seo-crawler-routing-and-structured-metadata-architecture-diagram-16](docs/architecture/routes-hooks-and-engines.md#1-technical-seo-crawler-routing-and-structured-metadata-architecture-diagram-16) |
| **17** | **Multi-Format Rich Archive Lifecycle & Cross-Conversion** | R2 Pass 3 Fallback, Edge Stream, archiveBlob, Pure-JSX AST & EPUB/HTML Export | [docs/architecture/reader-components-and-state.md#17-multi-format-rich-archive-lifecycle--cross-conversion-diagram-17](docs/architecture/reader-components-and-state.md#17-multi-format-rich-archive-lifecycle--cross-conversion-diagram-17) |
| **18** | **Catalog Search, Adaptive Facet RPC & Compendium Atlas** | B-Tree vs. GIN Planner, 5m LRU & Pre-Aggregated Stats | [docs/architecture/routes-hooks-and-engines.md#3-catalog-search-adaptive-facet-rpc--compendium-atlas-architecture-diagram-18](docs/architecture/routes-hooks-and-engines.md#3-catalog-search-adaptive-facet-rpc--compendium-atlas-architecture-diagram-18) |
| **19** | **Multi-Jurisdictional Copyright Engine & Dynamic Vary Collapsing** | US 1930, Life+70/80/100, HTTP 451 & Global PD CDN Coalescing | [docs/architecture/routes-hooks-and-engines.md#4-multi-jurisdictional-copyright-engine--dynamic-vary-collapsing-diagram-19](docs/architecture/routes-hooks-and-engines.md#4-multi-jurisdictional-copyright-engine--dynamic-vary-collapsing-diagram-19) |
| **20** | **Edge Proxy Trust Zones, Dual CSP & Fetch Metadata Isolation** | (app) Nonce CSP vs. (public) ISR CSP, 25-Bot 403 & Hotlink Guards | [docs/architecture/security-and-fellowship.md#4-edge-proxy-trust-zones-dual-csp--fetch-metadata-hotlink-isolation-diagram-20](docs/architecture/security-and-fellowship.md#4-edge-proxy-trust-zones-dual-csp--fetch-metadata-hotlink-isolation-diagram-20) |
<!-- END:architecture-diagrams -->

---

## ⚡ Quick Start

### 1. Prerequisites
- **Node.js**: `>= 24.0.0` (Node 24 LTS recommended)
- **npm**: `>= 10.0.0`

### 2. Installation & Local Development

```bash
# 1. Clone the repository and install dependencies
npm install

# 2. Start local development server (automatically launches browser)
npm run dev:open

# 3. Or launch full development environment with background test watcher
npm run dev:all
```

The application will be accessible at [http://localhost:3000](http://localhost:3000). *(Curated classics previews, IndexedDB offline reading, and the full test harness run locally without external keys; full 78k+ online catalog search and R2 cover/text streaming require configuring Supabase and Cloudflare R2 environment variables below).*

### 3. Regional Copyright & Jurisdictional Testing
Bookarium strictly enforces territorial copyright compliance in accordance with international public domain statutes:
- **In Production (Vercel)**: Automatically inspects the client's network connection via `x-vercel-ip-country` (tamper-proof edge IP header).
- **In Local Development (`localhost:3000`)**: Automatically infers your country via your machine's **System Timezone** (e.g. `Europe/Bucharest` $\rightarrow$ `RO` / Life+70), displaying the authentic regional catalog out-of-the-box (55,754 volumes in the EU vs. 78,086 in the U.S.).
- **Testing Other Jurisdictions Locally**:
  - Append `?country=XX` to the URL (e.g. `http://localhost:3000/?country=US` or `http://localhost:3000/?country=MX`).
  - Or define `DEV_COUNTRY=XX` in `.env.local` to permanently anchor your local environment to any ISO 3166-1 country code.

---

## 🗄️ Supabase & Cloudflare R2 Hosting Setup (Required Online / Optional Offline Preview)

For local curated-fallback previews, IndexedDB offline reading, and running the Vitest test suite, no secrets are needed *(uncached online `/api/books/content` text/archive/cover reads fail closed cleanly with `503`/`404`)*. For a full online deployment with 78,000+ titles, cloud user sync, covers, and plain-text/rich-archive streaming, configure **Supabase PostgreSQL** and a **private Cloudflare R2 bucket** *(see [**`docs/INFRASTRUCTURE.md`**](docs/INFRASTRUCTURE.md) for Mode `0`–`2` deployment profiles, Free vs. Paid provider tiers, and hard platform limits)*:

### Step 1: Create a Free Supabase Project & Configure `.env.local`
1. Go to [supabase.com](https://supabase.com/) and create a new project.
2. Note your **Project URL**, **anon public key**, and **`service_role` secret key** (for CLI ingestion only — never expose publicly) from **Project Settings $\to$ API**.
3. Create a `.env.local` file in the project root (matching [`.env.example`](.env.example)):

```env
# Public Browser / Client Env
NEXT_PUBLIC_SITE_URL=http://localhost:3000
NEXT_PUBLIC_SUPABASE_URL=https://your-project-id.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-supabase-anon-key

# Private Cloudflare R2 Storage (Required for online covers, .txt & fallback .epub/.html.zip reading; omit for offline/curated-only UI previews)
R2_ACCOUNT_ID=your-cloudflare-account-id
R2_BUCKET_NAME=bookarium-assets
R2_ACCESS_KEY_ID=your-r2-access-key-id
R2_SECRET_ACCESS_KEY=your-r2-secret-access-key

# CLI Ingestion Only (NEVER expose to Vercel client runtime or browser bundles)
SUPABASE_SERVICE_ROLE_KEY=your-supabase-service-role-key
GUTENBERG_CONTACT_EMAIL=

# Optional Repository Links, Legal Form, Bot Protection & Search Verification
NEXT_PUBLIC_GITHUB_REPO=
BOOKARIUM_REPO_URL=
NEXT_PUBLIC_LEGAL_CONTACT_FORM=
NEXT_PUBLIC_TURNSTILE_SITE_KEY=
NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION=

# Optional Local Dev Jurisdiction Override
DEV_COUNTRY=
```

*(Optional: To enable **Continue with Google** OAuth 2.0 login and **Connected Accounts** linking, enable the **Google** provider under **Supabase Dashboard $\to$ Authentication $\to$ Providers**, enable **Manual Linking** under **Authentication $\to$ User Signups**, and add your site URL + `/auth/callback` under **Authentication $\to$ URL Configuration**. See [`DEVELOPMENT.md`](DEVELOPMENT.md#-google-oauth--account-linking-setup-supabase-dashboard--google-cloud-console) for the step-by-step guide.)*

### Step 2: Run Database Schema Script
1. In your Supabase Dashboard, open the **SQL Editor** from the left sidebar.
2. Click **New Query**, copy and paste the contents of [`supabase/schema.sql`](supabase/schema.sql), and click **Run**.
3. The script is **100% idempotent** and safely provisions all `16` RLS-enabled database tables (`15` `public.*` + `supabase_migrations.schema_migrations`), `48` consolidated `(select auth.uid())` Row Level Security (RLS) policies, `25` explicit indexes, and `21` stored RPC/trigger functions (`20` table triggers: `11` row + `9` statement) plus `1` conditional `rls_auto_enable()` hardening guard:

| Database Object | Type | Purpose & Security Governance |
|---|---|---|
| `public.profiles` | Table (RLS) | Scholar display name, unique `@username`, bio (plus optional highlighted volume snapshot `bio_book_id`/`bio_book_title`/`bio_book_author`), public sanctuary toggles (`is_public`, `show_saved_books`, `show_custom_shelves`, `show_streak`, `show_challenge`, `show_bookshelves`), server-managed `deletion_requested_at`, and `preferences` JSONB (`active` & `customDefaults`; `15`-col public `GRANT SELECT`, `14`-col `GRANT UPDATE`, revoked direct client `INSERT`/`DELETE`). |
| `public.bookshelves` | Table (RLS) | Default `'General'` shelf and custom collection shelves with granular public/private visibility (`is_public = true`), owner-only write RLS, `enforce_bookshelf_immutability()` trigger (`id`, `user_id`, `is_default`, `created_at`), and `DELETE` guard (`is_default = false`). |
| `public.bookshelf_items` | Table (RLS) | Normalized shelf-to-volume links (`PRIMARY KEY (bookshelf_id, book_id)`) hydrated from `public.books`, with parent shelf ownership verification, public shelf read isolation, and cascade-indexed `user_id`. |
| `public.user_favorites` | Table (RLS) | Cross-device synchronized favorited volume IDs (`PRIMARY KEY (user_id, book_id)`) with authenticated user isolation and live `public.books` hydration. |
| `public.reading_progress` | Table (RLS) | Normalized per-volume reading coordinates (`PRIMARY KEY (user_id, book_id)`): chapter index, progress %, fractional scroll offset, and row-snapped `bookmark_text`. |
| `public.user_annotations` | Table (RLS) | 7-color archival highlights, scholarly notes, and consolidated Symposium Fellow marginalia RLS. |
| `public.user_book_curation` | Table (RLS) | Personal 1–5 star ratings and reading status (`want_to_read`, `currently_reading`, `finished`, `PRIMARY KEY (user_id, book_id)`). |
| `public.user_reading_habits` | Table (RLS) | Reading streaks, native `DATE[]` daily session dates, annual goal targets, `completed_books_count`, and dual reading/listening duration (`PRIMARY KEY (user_id)`). |
| `public.user_accolades` | Table (RLS) | Unlocked literary accolades, timestamps, and 3-plate Ex-Libris showcase pinning. |
| `public.reader_circles` | Table (RLS) | Two-way Fellow Scholar connections (`pending` / `accepted`) with `ON DELETE CASCADE` and participant-only RLS (`INSERT` gated on target `is_public = true`). |
| `public.symposium_sessions` | Table (RLS) | Per-volume Literary Symposium pacts (`pending`, `active`, `completed`) with synchronized companion coordinates and monotonic state guards. |
| `public.invite_rate_limit_events` | Table (RLS) | Append-only, zero-client-access server throttle ledger (`10/15m` global & `3/15m` per-target, `7-day` opportunistic pruning preserving `24h` post-decline cooldowns across Reader Circle & Symposium invites, `ON DELETE CASCADE` + target-side UUID erasure on account deletion) preventing DELETE-reset invite enumeration. |
| `public.books` | Table (RLS) | Dedicated 78,000+ book catalog with GIN `search_vector` (`title`, `authors`, `subjects`, `bookshelves`), GIN `languages` & `bookshelves` indexes, `download_count`, `content_format` (`'txt'`, `'epub'`, `'html_zip'`, `'none'`), `3` format/readability partial indexes (`idx_books_readable_download_count`, `idx_books_readable_id`, `idx_books_non_txt_format`), partial author lifespan bounds (`max_author_death_year`, `min_author_birth_year`), `quotes` JSONB (`10–16` spreads/volume), and public read RLS. |
| `public.catalog_taxonomies` | Table (RLS) | Weekly pre-aggregated Project Gutenberg Main Categories (`category`), Curated Reading Lists (`reading_list`), Verified Authors (`author`), `58` fixed hub count rows (`32` `genre`, `20` `language`, `6` `era`), and `1` global archive snapshot row (`corpus`/`global`) (`PRIMARY KEY (kind, slug)` + `idx_catalog_taxonomies_kind_count`, nullable `stats JSONB` populated for top-500 authors, winning categories/reading lists, and global corpus served on demand via `?author_slug=`, `?collection_kind=&collection_slug=`, and `?corpus_stats=1`, public read RLS, `service_role` write) backing `/api/books/taxonomies`, `/compendium`, and `/collections*` + `/authors*` discovery hubs. |
| `public.book_translations` | Table (RLS) | Relational FRBR junction table linking Gutenberg volumes to canonical literary works across languages (`< 2.5 MB` for 78,000+ books). |
| `supabase_migrations.schema_migrations` | Table (RLS) | Applied Supabase SQL migration ledger (`ENABLE ROW LEVEL SECURITY` with zero permissive client policies, keeping schema migration history strictly server/admin-only). |
| `public.get_own_profile()` | RPC Function | Owner-scoped full profile hydration returning the signed-in scholar's `public.profiles` row (including private `preferences` JSONB locked via 15-column `GRANT SELECT`; `authenticated`-only, `SET search_path = ''`). |
| `public.get_public_profile_by_username()` | RPC Function | Index-aligned public scholar lookup (`lower(trim(username))` on `unique_profile_username_lower`, `is_public = true`, excluding `preferences` & `deletion_requested_at`; `anon`/`authenticated`, `SET search_path = ''`). |
| `public.request_account_deletion_challenge()` | RPC Function | Stamps server-managed `public.profiles.deletion_requested_at = NOW()` for `auth.uid()` prior to deletion OTP dispatch (`authenticated`-only, `SET search_path = ''`). |
| `public.cancel_account_deletion_challenge()` | RPC Function | Clears server-managed `public.profiles.deletion_requested_at = NULL` for `auth.uid()` when clicking `"Cancel & Keep Account"` on `/auth/confirm-deletion` (`authenticated`-only, `SET search_path = ''`). |
| `public.handle_new_user()` | Trigger | Provisions `public.profiles` (clamping `display_name` to `120` chars) and the default `'General'` shelf on `auth.users` insert (`SET search_path = ''`, execute revoked from `PUBLIC, anon, authenticated`). |
| `public.enforce_fellowship_update_guard()` | Trigger | Enforces anti-spoofing ownership/status integrity, dual-`100` `host_progress` + `fellow_progress` checks with server-side `active -> completed` auto-promotion, and monotonic state transitions (blocking `accepted -> pending` and `active`/`completed` downgrades) across `reader_circles` and `symposium_sessions` (`SET search_path = ''`, execute revoked from `PUBLIC, anon, authenticated`). |
| `public.enforce_invite_rate_limit()` | Trigger | Enforces append-only `10/15m` global, `3/15m` per-target, and `24h` post-decline cooldown throttles (`7-day` pruning) on direct `BEFORE INSERT` writes across `reader_circles` and `symposium_sessions` (`SET search_path = ''`, execute revoked from `PUBLIC, anon, authenticated`). |
| `public.enforce_pinned_accolade_limit()` | Trigger | Advisory-locked `BEFORE INSERT OR UPDATE OF is_pinned` trigger enforcing max `3` pinned accolades per scholar server-side (`SET search_path = ''`, execute revoked from `PUBLIC, anon, authenticated`). |
| `public.cascade_delete_symposium_on_circle_removal()` | Trigger | Atomically deletes shared `public.symposium_sessions` rows on `AFTER DELETE` of a `public.reader_circles` link and records `24h` post-decline cooldown markers on pending rejections across `reader_circles` and `symposium_sessions` (skipped during `delete_current_user()` account erasure; `SET search_path = ''`, execute revoked from `PUBLIC, anon, authenticated`). |
| `public.enforce_profile_immutability()` | Trigger | Locks immutable `public.profiles` identity columns (`id`, `created_at`) and server-managed `deletion_requested_at` on `BEFORE INSERT OR UPDATE` (`SET search_path = ''`, execute revoked from `PUBLIC, anon, authenticated`). |
| `public.enforce_bookshelf_immutability()` | Trigger | Locks immutable `public.bookshelves` columns (`id`, `user_id`, `is_default`, `created_at`) on `BEFORE UPDATE` (`SET search_path = ''`, execute revoked from `PUBLIC, anon, authenticated`). |
| `public.enforce_user_row_quota()` | Trigger | Enforces advisory-locked, conflict-aware per-scholar `AFTER INSERT ... REFERENCING NEW TABLE AS inserted_rows FOR EACH STATEMENT` row quotas across `9` tables: `bookshelves` (`50`), `bookshelf_items` (`2,000`), `user_favorites` (`2,000`), `user_annotations` (`5,000`, owner-scoped), `user_accolades` (`200`), `reading_progress` (`5,000`), `user_book_curation` (`5,000`), `reader_circles` (`500`), and `symposium_sessions` (`200`) (`SET search_path = ''`, execute revoked from `PUBLIC, anon, authenticated`). |
| `public.delete_current_user()` | RPC Function | Atomic 12-table (including target-side `invite_rate_limit_events` UUID marker erasure) + `storage.objects` user data erasure prior to `auth.users` deletion, enforcing an explicit `deletion_requested_at` challenge paired with a fresh (`<= 30 min`) signed JWT `amr` `'otp'`/`'magiclink'` re-authentication check (`authenticated`-only, `SET search_path = ''`). |
| `public.query_books_by_facet()` | RPC Function | Adaptive `SECURITY INVOKER` B-Tree/GIN catalog facet query (`SET statement_timeout = '2s'`, returning empty past `p_offset > 2400`, `'en'` B-Tree fast path, and `idx_books_readable_download_count` `reltuples` fallback; `anon`/`authenticated`, `SET search_path = ''`). |
| `public.get_public_reading_habits()` | RPC Function | Privacy-gated read-only public habit summary honoring `show_streak` and `show_challenge` independently with 1D array and `d <= CURRENT_DATE + 1` guards without exposing raw `active_dates[]` or duration telemetry (`anon`/`authenticated`, `SET search_path = ''`). |
| `public.get_fellow_profiles()` | RPC Function | Privacy-scoped fellow identity hydration rejecting 2D `UUID[]` arrays and returning `(id, username, display_name, is_public)` for up to `200` connected or public scholars while masking non-public outbound pending handles & defaulting hidden display names (`authenticated`-only, `SET search_path = ''`). |
| `public.invite_scholar_by_username()` | RPC Function | Append-only rate-limited (`10/15m` global, `3/15m` per `uid:<uuid>` target, & `24h` post-decline cooldown, advisory-locked) Reader Circle invitation RPC using index-aligned `lower(trim(username))` lookup, masking unconnected private profiles identically to `'not_found'`, and returning `NULL` `display_name` before acceptance (`authenticated`-only, `SET search_path = ''`). |
| `public.get_active_sessions()` | RPC Function | Owner-scoped (`(select auth.uid())`) active device session inspection returning masked IP addresses (IPv4 `.x`, IPv6 `/48 ::x`), user-agent strings, and `"isCurrent"` UUID claim matching (`authenticated`-only, `SET search_path = ''`). |
| `public.revoke_user_session()` | RPC Function | Owner-scoped remote device session revocation deleting target `auth.sessions` rows for `(select auth.uid())` (`authenticated`-only, `SET search_path = ''`). |
| `public.books_search_vector_trigger()` | Trigger | Maintains accent-insensitive, weighted `search_vector` (`extensions.unaccent`: `A` positional `title`, `B` `authors`+`translators`, `C` `subjects`+`bookshelves`) with an `IS DISTINCT FROM` guard skipping recomputation on `download_count`-only updates (`SET search_path = ''`, execute revoked from `PUBLIC, anon, authenticated`). |
| `public.rls_auto_enable()` | Conditional Hardening Guard | Conditional hardening block applied when Supabase has already provisioned `public.rls_auto_enable()` on the target DB (`REVOKE EXECUTE` + `SET search_path = ''`, not installed by `schema.sql` directly). |

### Step 3: Populate Public Domain Catalog & Private Cloudflare R2 Storage
To activate the dedicated PostgreSQL book catalog, pre-seed private Cloudflare R2 assets (`books/<id>.txt.gz`, `books/<id>.epub`, `books/<id>.html.zip`, `covers/<id>.jpg`), and bypass third-party rate limits, run the ingestion pipelines below (see [**`docs/GITHUB_ACTIONS.md`**](docs/GITHUB_ACTIONS.md) for all 12 workflow triggers, secrets, `workflow_dispatch` inputs, `catalog-cache` setup, security scans, and manual tag purging, plus [**`docs/PIPELINE_GUIDE.md`**](docs/PIPELINE_GUIDE.md#-autonomous-ingestion-pipelines--telemetry-reference) for console telemetry banners and run-report formats):

#### Option A: Autonomous Full-Catalog Sync (78,000+ Titles — Recommended)
```bash
# 1. Quick test run (first 100 books, ~2 seconds):
npm run catalog:sync -- --limit=100

# 2. Full autonomous catalog population + local snapshot cache for Option E (78,000+ titles):
npm run catalog:sync -- --cache-file=gutenberg-catalog-cache.json.gz --diff-output=quote-diff.json
```
> [!TIP]
> **Hands-Free Weekly Sync & GitHub Actions Automation**: Configure `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, optional `R2_*` / `R2_READ_*` secrets, `GUTENBERG_CONTACT_EMAIL`, and optional `VERCEL_*` edge-purge tokens in **GitHub Secrets** (`Settings -> Secrets and variables -> Actions`).
> - **Unified Sunday Pipeline ([`.github/workflows/catalog-sync.yml`](.github/workflows/catalog-sync.yml))**: Runs every Sunday at `02:17 UTC` pulling the 2 official weekly PG catalog archives via `https://www.gutenberg.org/cache/epub/feeds/` HTTPS primary with `::gutenberg-epub/feeds/` `rsync` failover (`ftp.ibiblio.org` $\leftrightarrow$ `aleph.gutenberg.org` + `30s` CI progress heartbeats), restores/verifies the `.sha256`-pinned `catalog-cache` snapshot (`>= 50,000`-row safety floor), syncs `public.catalog_taxonomies`, runs fault-isolated `r2:sync` (plus `--reconcile-formats` for `.epub`/`.html.zip` fallbacks), `translations:sync`, and strict R2-only `quotes:sync`, purges Vercel Edge cache tags, and publishes updated snapshots via the secret-free `publish-cache` job (`contents: write`).
> - **Manual & Snapshot Utility Workflows**: Trigger [`r2-sync.yml`](.github/workflows/r2-sync.yml), [`r2-content-scan.yml`](.github/workflows/r2-content-scan.yml), [`translations-sync.yml`](.github/workflows/translations-sync.yml), [`quotes-sync.yml`](.github/workflows/quotes-sync.yml), and [`cache-purge.yml`](.github/workflows/cache-purge.yml) on demand, while [`catalog-tag-sync.yml`](.github/workflows/catalog-tag-sync.yml) keeps `refs/tags/catalog-cache` current on `master` pushes. See [**`docs/GITHUB_ACTIONS.md`**](docs/GITHUB_ACTIONS.md) and [**`docs/PIPELINE_GUIDE.md`**](docs/PIPELINE_GUIDE.md) for triggers, secrets, and CLI flags across all 12 workflows.

#### Option B: Curated Masterworks Starter Seed (10 Books Metadata Only)
```bash
npm run catalog:ingest -- --curated --dry-run
# 1. Paste and run generated supabase/seed_books.sql in the Supabase SQL Editor (populates metadata rows)
# 2. Seed matching covers/texts into private Cloudflare R2 via Option E (`npm run r2:sync -- --ids=1342,84,... --source=rsync`)
```

#### Option C: Ingest Relational Translations (Multilingual Edition Links)
```bash
npm run translations:sync -- --dry-run      # Validate clustering without DB writes
npm run translations:sync -- --limit=200    # Quick 200-cluster test sync
npm run translations:sync -- --all          # Full live translation clustering & upsert
```

#### Option D: Ingest Featured Literary Quotes (`10–16` Multi-Quote Spreads/Book)
```bash
npm run quotes:sync -- --dry-run            # Generates supabase/seed_quotes.sql locally without mutating Supabase
npm run quotes:sync -- --ids=1342,84,2701   # Sync specific classics by Gutenberg ID from R2
npm run quotes:sync -- --limit=50           # Live Two-Tier batch (40 Popular + 10 Recent) from R2
npm run quotes:sync -- --ids=1342 --force   # Re-extract & overwrite quotes for specific IDs from R2
```

#### Option E: Provision & Synchronize Private Cloudflare R2 Covers, Gzipped Texts & Rich Archives
1. In **Cloudflare Dashboard $\to$ R2**, create a private bucket (e.g. `bookarium-assets`) and keep public `r2.dev` / custom-domain exposure **disabled** so all traffic is proxied and jurisdiction-checked via `/api/books/content`.
2. Create two API tokens under **Manage R2 API Tokens**:
   - **Object Read Only** (for Vercel Production Runtime & local `.env.local` web app reads).
   - **Object Read & Write** scoped to `bookarium-assets` (for CLI `npm run r2:sync` & GitHub Actions Secrets).
   - *(Note: Storing all `~78,000+` covers, `.txt.gz` volumes, and fallback `.epub`/`.html.zip` archives exceeds Cloudflare R2's `10 GB` free storage allowance and incurs standard R2 storage billing).*
3. Seed missing assets (omit `--cache-file` if you did not save `gutenberg-catalog-cache.json.gz` in Option A, or use `--source=wsl-rsync` on Windows):

```bash
npm run r2:sync -- --dry-run --limit=100                 # Inspect R2 inventory & delta plan
npm run r2:sync -- --ids=1342,84 --source=rsync --force  # Upload/refresh specific classics via rsync
npm run r2:sync -- --cache-file=gutenberg-catalog-cache.json.gz --source=rsync --max-minutes=25
npm run r2:sync -- --source=wsl-rsync --max-minutes=25    # Direct Supabase PK scan + WSL rsync on Windows
npm run r2:scan -- --dry-run                             # Count stored R2 books (0 Class B reads)
npm run r2:scan                                          # Scan stored books/*.txt.gz for 'asiafilm'
```

Once seeded, `/api/books` automatically routes queries to your dedicated Supabase PostgreSQL catalog with predictable ~1–2s catalog page responses and sub-50ms single-book lookups, eliminating the 20–60s wait times and timeouts common on public APIs.

### Step 4: Configure Authentication Redirect URLs
1. In your Supabase Dashboard, navigate to **Authentication $\to$ URL Configuration**.
2. Set **Site URL** to your canonical public domain:
   - Your production deployment URL (e.g. `https://your-domain.com` or `https://bookarium.vercel.app` — **never** use a branch or deployment preview URL such as `https://bookarium-git-*.vercel.app`, which is gated by Vercel Deployment Protection) or `http://localhost:3000` (for local-only projects).
3. Under **Redirect URLs**, add the following allowed callback patterns (alongside any secondary/previous domain you still redirect during migration):
   - `https://<your-production-domain>/**` (e.g. `https://bookarium.vercel.app/**`)
   - `http://localhost:3000/**`
   - *(Or explicitly list `/auth/callback`, `/auth/confirm-deletion`, and `/account` for both origins).*

---

### 🚀 Production Deployment on Vercel

Bookarium is architected for zero-config deployment on **[Vercel](https://vercel.com/)**:

1. Push your repository branch to GitHub.
2. Import the project into the [Vercel Dashboard](https://vercel.com/new).
3. Under **Environment Variables**, configure your required runtime variables and optional enhancements:
   * **Required (Database, Catalog & Auth)**:
     * `NEXT_PUBLIC_SUPABASE_URL` = your Supabase project URL
     * `NEXT_PUBLIC_SUPABASE_ANON_KEY` = your Supabase public anon key
   * **Required (Online Covers, Plain-Text & Rich-Archive Streaming — missing `R2_*` fails closed with `404`/`503`)**:
     * `R2_ACCOUNT_ID` = your Cloudflare R2 account ID
     * `R2_BUCKET_NAME` = your private Cloudflare R2 bucket name (e.g., `bookarium-assets`; full 78k+ corpus exceeds Cloudflare R2's 10 GB free-tier limit)
     * `R2_ACCESS_KEY_ID` = your Read-Only R2 S3 access key ID
     * `R2_SECRET_ACCESS_KEY` = your Read-Only R2 S3 signing secret
   * **Optional (Canonical Origin, Bot Defense & Verification)**:
     * `NEXT_PUBLIC_SITE_URL` = canonical public origin (e.g., `https://your-domain.com`; falls back automatically via Vercel production URL env vars)
     * `NEXT_PUBLIC_GITHUB_REPO` = your hosted Git repository URL (auto-detected if omitted)
     * `NEXT_PUBLIC_TURNSTILE_SITE_KEY` = optional Cloudflare Turnstile public site key
     * `NEXT_PUBLIC_LEGAL_CONTACT_FORM` = optional DMCA/takedown form URL (falls back to GitHub Issues)
     * `NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION` = optional Google Search Console meta verification token
4. Click **Deploy** — Vercel will automatically build the Next.js 16 production bundle, configure edge caching, and provision serverless API proxies.

---

## 🔒 Enterprise Security & Defense-in-Depth

Bookarium enforces an automated 7-Pillar SAST & OWASP defense-in-depth model across the edge, serverless runtime, CLI pipelines, and offline client layers. For the AST-compiled security matrix, validator inventory, AST taint rules, and vulnerability disclosure protocol, see [**SECURITY.md**](SECURITY.md).

---

## 🛠️ CLI Command Matrix

| Command | Action / Description |
|---|---|
| `npm run dev` | Starts Next.js development server at `http://localhost:3000` |
| `npm run dev:open` | Starts dev server and opens your default browser concurrently |
| `npm run dev:all` | Starts dev server, Vitest test watcher, and browser concurrently |
| `npm run verify` / `verify:build` | **Runs the full 7-Gateway Quality Engine** before commits / in CI |
| `npm run security:audit` | Runs Pass 0.5, Pass 0.75 & Pass 5 (SAST, License SCA, AST Taint & Governance Parity) standalone |
| `npm run gate:approve` | Validates `.agents/hooks.json` stage allowlists against `package.json` and verifies static `.husky/pre-commit` (plus optional `.husky/pre-push`) integrity |
| `npm run plan:impact` | Generates a read-only `T1`–`T6` trigger, generator/verifier, editable guide, diagram/ADR, and co-located test impact manifest |
| `npm test` / `test:coverage` | Runs the full Vitest suite with V8 code coverage report |
| `npm run test:fast` | Runs Vitest test suites without coverage calculation for rapid developer validation |
| `npm run test:changed` | Runs only Vitest suites impacted by current uncommitted changes (`vitest related --run`) |
| `npm run test:ui` | Launches Vitest interactive visual testing UI |
| `npm run test:watch` | Runs Vitest in reactive watch mode for TDD |
| `npm run typecheck` | Validates TypeScript types across all `.ts`/`.tsx` files |
| `npm run lint` | Runs ESLint 10 rules and Core Web Vitals checks (`--max-warnings 0`) |
| `npm run knip` | Audits repository for unused exports and dead dependencies |
| `npm run audit:detailed` | Executes ESLint zero-warning check paired with Knip dead-code analysis |
| `npm run docs:sync` | Auto-generates `docs/ARCHITECTURE.md` (+ `docs/architecture/*.md`), `docs/CODEBASE_MAP.md`, `docs/GUTENBERG_PARSER.md`, `docs/SYSTEM_CONTRACTS.md` (+ `docs/contracts/*.md`), `docs/GITHUB_ACTIONS.md` workflow/SHA tables, `ROADMAP.md`, `CHANGELOG.md`, `SECURITY.md`, and `docs/QUALITY_AUDIT_REPORT.md` from source AST & YAML |
| `npm run docs:sync:fast` | Fast iteration alias for `docs:sync` passing `--fast` to `generate-quality-report.js` (skips duplicate ESLint/Knip spawn) |
| `npm run release:cut` | Rolls `UNRELEASED` changelog bullets into a new SemVer release (`--auto`, `patch`, `minor`, `major`, `--dry-run`) and syncs versioned release files |
| `npm run report` | Regenerates `docs/QUALITY_AUDIT_REPORT.md` & `docs/quality-audit-results.json` standalone |
| `npm run catalog:sync` | Synchronizes Project Gutenberg's catalog feed into Supabase via cached RAM diffs and emits quote-diff candidates ([Pipeline Guide](docs/PIPELINE_GUIDE.md)) |
| `npm run r2:sync` | Synchronizes missing public-domain `.txt.gz` texts, `.epub`/`.html.zip` fallback archives (`<= 25 MiB`), & `.jpg` covers into private Cloudflare R2 strictly via `ListObjectsV2` + `rsync --files-from` (`ftp.ibiblio.org` $\leftrightarrow$ `aleph.gutenberg.org` / Windows `wsl-rsync` with checkpointed `unrecoverableTexts` state protection, `clearBookTextCooldowns()`, bounded concurrency, `--format-report-out`, and conditional `covers`/`book-content` purge tags) and prunes copyrighted/withdrawn keys ([Actions Runbook](docs/GITHUB_ACTIONS.md)) |
| `npm run r2:scan` | Scans stored R2 `books/<id>.txt.gz` texts for unwanted or injected terms (`asiafilm` default) using zero third-party dependencies, `0` Vercel/Supabase compute, and `$0` R2 egress ([Actions Runbook](docs/GITHUB_ACTIONS.md)) |
| `npm run catalog:ingest` | Generates idempotent curated starter catalog metadata (`supabase/seed_books.sql`) for local setup *(legacy `--with-content` scraping deprecated in favor of R2)* |
| `npm run translations:sync` | Clusters multilingual FRBR editions via Wikidata SPARQL and batch-upserts `public.book_translations` ([Actions Runbook](docs/GITHUB_ACTIONS.md)) |
| `npm run quotes:sync` | Maintains the Two-Tier bounded quote pool in `public.books.quotes` strictly reading private R2 `.txt.gz` (`0s` external mirror delay, non-sentinel `r2-miss` skips) with CI Run Reports ([Pipeline Guide](docs/PIPELINE_GUIDE.md)) |
| `npm run build` / `npm start` | Compiles optimized Next.js 16 production bundle and serves production build locally |

> ⚡ **Running in GitHub Actions?** See [**`docs/GITHUB_ACTIONS.md`**](docs/GITHUB_ACTIONS.md) for how these commands and security checks execute across all **12** workflows (`.github/workflows/catalog-sync.yml`, `catalog-tag-sync.yml`, `supabase-keepalive.yml`, `r2-sync.yml`, `r2-content-scan.yml`, `quotes-sync.yml`, `translations-sync.yml`, `cache-purge.yml`, `ci.yml`, `codeql.yml`, `dependency-review.yml`, and `release.yml`, including dry-run flags and required secrets).

---

## 🙏 Acknowledgements & Open-Source Credits

* **[Google AI / Antigravity](https://antigravity.google)**: For powering the autonomous agentic engineering, architectural refactoring, and deterministic quality verification driving the development of this codebase.
* **[Project Gutenberg](https://www.gutenberg.org/)**: For pioneering the public domain digitization movement and preserving thousands of classic literary masterpieces for humanity.
* **[Wikidata / Wikimedia Foundation (CC0 1.0)](https://www.wikidata.org/)**: For providing the open, public-domain SPARQL knowledge graph and bibliographic entity identifiers (`P2034`) powering Bookarium's multilingual FRBR translation clustering.
* **[Booksaw Bookstore Design Template (CC BY 4.0)](https://www.figma.com/community/file/1521831984874247291/booksaw-bookstore-ecommerce-website-design-template)**: For inspiring the warm, tactile bookstore aesthetic and skeuomorphic open-book layouts.

---

## ⚖️ License & Public Domain Notice

Licensed under the **MIT License**. Literature metadata and source texts originate from **Project Gutenberg** public domain releases (archived and served via Bookarium's PostgreSQL catalog and private Cloudflare R2 storage) and are in the **Public Domain** (with the Project Gutenberg™ License preserved where attributed) in accordance with international public domain statutes. For detailed term calculations, Berne Convention rules, and our confidential notice & takedown portal, see our [**Terms of Service**](<src/app/(public)/terms/page.tsx>) and [**Copyright & Licensing**](<src/app/(public)/copyright/page.tsx>) policies.
