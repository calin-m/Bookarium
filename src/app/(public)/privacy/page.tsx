/**
 * @module src/app/(public)/privacy/page
 * @scope Statutory privacy, ePrivacy cookie exemption, local-first storage, Rule-9 3-tier erasure, and global framework compliance disclosure page (`/privacy`).
 * @invariant Disclose zero third-party ad/behavioral trackers, enumerate every first-party cookie (`sb-*-auth-token`, `bookarium-client-ip-sync`, `bookarium-auth-hint`, `bookarium-geo-country`, `bookarium-theme-preference`), disclose `tos_accepted_version` auth metadata and cross-link `ROUTES.TERMS`, align 3-tier deletion disclosures across all `12` user tables (including `deletion challenge & invite throttle telemetry`), `bookarium-app-shell-*` Cache Storage, IndexedDB `offline_books` (including local taxonomy `subjects`/`bookshelves`/`languages`), and `15 public tables (16 total including internal migrations)`, and keep Turnstile placement synchronized across sign-in, sign-up, magic-link, password reset/update, email verification resend, and account deletion request/confirmation resend forms.
 * @rationale Keeping `/privacy` copy synchronized with live schemas, cookies, and teardown hooks maintains Rule-9 deletion parity and Pass 5 `auditLegalDocumentationParity` compliance.
 * @adr ADR-033, ADR-072, ADR-073
 */

import React from 'react';
import Link from 'next/link';
import {
  ShieldCheck,
  Cookie,
  HardDrive,
  Cloud,
  UserCheck,
  Server,
  ArrowLeft,
  ExternalLink,
  BookOpen,
  Globe,
} from 'lucide-react';
import { Navbar } from '@/components/presentation/Navbar';
import { Footer } from '@/components/presentation/Footer';
import { BackToTop } from '@/components/ui/BackToTop';
import { ROUTES } from '@/config/routes';
import { SITE_CONFIG } from '@/config/site-config';

export const revalidate = false;

export default function PrivacyPage() {
  return (
    <div className="min-h-dvh flex flex-col justify-between bg-background text-foreground transition-colors duration-theme">
      <Navbar activeView={null} signInHref={`${ROUTES.HOME}?auth=sign_in`} />

      <main
        id="main-content"
        tabIndex={-1}
        className="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14 space-y-10 focus:outline-hidden"
      >
        {/* Back Link & Header */}
        <div className="space-y-4">
          <Link
            href={ROUTES.HOME} prefetch={false}
            className="inline-flex items-center gap-2 text-xs font-mono text-muted-foreground hover:text-foreground transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Catalog</span>
          </Link>

          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-primary/10 border border-border text-primary text-xs font-mono">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Transparent Data Architecture</span>
            </div>
            <h1 className="text-3xl sm:text-4xl font-serif font-bold text-foreground tracking-tight">
              Privacy & Data Architecture
            </h1>
            <p className="text-sm sm:text-base text-muted-foreground font-sans leading-relaxed max-w-prose">
              Bookarium is engineered with an uncompromising commitment to digital sovereignty: zero advertising networks,
              zero cross-site behavioral profiling, and zero monetization of your reading habits.
            </p>
            <nav aria-label="On this page" className="flex flex-wrap items-center gap-1.5 pt-1">
              {[
                { id: 'sec-1', label: '1. No Tracking' },
                { id: 'sec-2', label: '2. Cookies' },
                { id: 'sec-3', label: '3. Local Storage' },
                { id: 'sec-4', label: '4. Cloud Sync' },
                { id: 'sec-5', label: '5. Your Rights' },
                { id: 'sec-6', label: '6. Global Laws' },
                { id: 'sec-7', label: '7. Infrastructure' },
              ].map((item) => (
                <a
                  key={item.id}
                  href={`#${item.id}`}
                  className="px-2.5 py-1 rounded-full text-xs font-mono bg-muted/60 hover:bg-muted text-muted-foreground hover:text-foreground border border-border transition-colors active:scale-95 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary"
                >
                  {item.label}
                </a>
              ))}
            </nav>
            <div className="bg-muted/50 border border-border rounded-xl p-4 text-xs font-sans text-muted-foreground space-y-1.5">
              <p>
                <strong className="text-foreground font-medium">Data Controller &amp; Privacy Inquiries:</strong> For this deployment, {SITE_CONFIG.NAME} (maintained by its open-source project maintainer or the active instance operator) serves as the <strong>Data Controller</strong> for hosted reading infrastructure and optional cloud accounts.
              </p>
              <p>
                To submit privacy inquiries or exercise statutory access, correction, portability, objection, or erasure rights:{' '}
                {SITE_CONFIG.LEGAL_CONTACT_FORM ? (
                  <>
                    <a
                      href={SITE_CONFIG.LEGAL_CONTACT_FORM}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-medium text-foreground underline-offset-4 hover:underline hover:text-primary transition-colors inline-flex items-center gap-0.5"
                    >
                      <span>Privacy &amp; Legal Contact Form</span>
                      <ExternalLink className="w-3 h-3 text-muted-foreground inline" />
                    </a>{' '}
                    or reach maintainer channels via{' '}
                  </>
                ) : (
                  <>contact the project maintainer via{' '}</>
                )}
                <a
                  href={SITE_CONFIG.GITHUB_REPO}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-medium text-foreground underline-offset-4 hover:underline hover:text-primary transition-colors inline-flex items-center gap-0.5"
                >
                  <span>Bookarium Repository</span>
                  <ExternalLink className="w-3 h-3 text-muted-foreground inline" />
                </a>
                . When using public repository channels, never post passwords, session tokens, or private personal data publicly.
              </p>
            </div>
          </div>
        </div>

        {/* Section Grid */}
        <div className="space-y-6">
          {/* 1. No Ad Tracking & Privacy-First Telemetry */}
          <section id="sec-1" className="bg-card border border-border rounded-2xl p-6 sm:p-8 space-y-3 shadow-xs scroll-mt-24">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-primary/10 border border-border text-primary flex items-center justify-center shrink-0">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-lg font-serif font-semibold text-foreground">
                  1. No Ad Tracking &amp; Privacy-First Telemetry
                </h2>
                <p className="text-xs font-mono text-muted-foreground">GDPR Recital 30, Art. 6(1)(f) &amp; Privacy by Design</p>
              </div>
            </div>
            <p className="text-sm text-muted-foreground leading-relaxed font-sans pt-1 max-w-prose">
              Bookarium does not load Google Analytics, Meta Pixels, Hotjar, tracking beacons, or third-party marketing
              scripts. We do not profile your reading tastes, build behavioral advertising dossiers, or sell information
              to data brokers. Your reading journey is never monetized.
            </p>
            <div className="bg-muted/50 border border-border rounded-xl p-4 text-xs font-sans text-muted-foreground space-y-2.5">
              <p>
                <strong className="text-foreground font-medium">Privacy-First Aggregate Telemetry (Vercel Web Analytics &amp; Speed Insights):</strong> To monitor site reliability, Core Web Vitals, and general catalog reach, Bookarium uses cookie-free Vercel Web Analytics and Speed Insights processed by Vercel Inc. Aggregate page views, referrers, country, browser/device metadata, and performance timings are grouped via an ephemeral cryptographic hash (derived from the incoming request IP, User-Agent, and a daily salt) that is automatically discarded within 24 hours—zero persistent IP tracking, device fingerprinting, or cross-site tracking occurs. On the client, our telemetry sanitizer (<code className="font-mono">sanitizeVercelTelemetryEvent</code>) suppresses <code className="font-mono">/auth/*</code> routes and headless automation sessions and strips sensitive authentication query parameters and URL hash tokens before dispatch.
              </p>
              <p>
                <strong className="text-foreground font-medium">Edge Infrastructure, Firewall (WAF) &amp; Security Logging:</strong> Under GDPR Article 6(1)(f) (legitimate infrastructure security interest), edge nodes (Vercel) and endpoint rate limiters transiently inspect request IP addresses for DDoS/WAF mitigation, abuse blocking, and short-lived operational/firewall security logs retained strictly for the platform-enforced rolling security rotation window before automatic overwrite. Geolocation reads platform-supplied country headers (<code className="font-mono">x-vercel-ip-country</code> / <code className="font-mono">cf-ipcountry</code>) strictly to resolve a two-letter ISO country code without collecting GPS coordinates or storing IP addresses inside cookies. Web fonts are self-hosted at build time via <code className="font-mono">next/font/google</code>, generating zero runtime requests to Google.
              </p>
            </div>
          </section>

          {/* 2. The Cookie Exemption */}
          <section id="sec-2" className="bg-card border border-border rounded-2xl p-6 sm:p-8 space-y-3 shadow-xs scroll-mt-24">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-500/10 border border-border text-emerald-600 dark:text-emerald-400 sepia:text-emerald-300 flex items-center justify-center shrink-0">
                <Cookie className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-lg font-serif font-semibold text-foreground">
                  2. Why There Is No Cookie Consent Banner
                </h2>
                <p className="text-xs font-mono text-muted-foreground">EU ePrivacy Directive (Article 5(3)) &amp; EDPB Exemption</p>
              </div>
            </div>
            <p className="text-sm text-muted-foreground leading-relaxed font-sans pt-1 max-w-prose">
              Under the European Union ePrivacy Directive and European Data Protection Board (EDPB) guidelines, websites
              are only legally required to display intrusive consent banners when using non-essential, advertising, or
              cross-site tracking cookies. Every cookie stored by Bookarium serves an exempt strictly necessary or
              functional user-interface purpose:
            </p>
            <div className="bg-muted/50 border border-border rounded-xl p-4 text-xs font-sans text-muted-foreground space-y-2.5">
              <p>
                <strong className="text-foreground font-medium">Strictly Necessary Authentication &amp; Session Cookies:</strong> When you sign into your account, Supabase Auth sets encrypted session cookies (<code className="font-mono text-primary font-semibold">sb-*-auth-token</code>, including chunked <code className="font-mono">.0</code>/<code className="font-mono">.1</code> fragments and PKCE sign-in verifiers) alongside a short-lived post-login origin flag (<code className="font-mono text-primary font-semibold">bookarium-client-ip-sync</code>, <code className="font-mono">Max-Age=120 seconds</code>, <code className="font-mono">SameSite=Lax</code>, cleared after session reconciliation). Across visitors, <code className="font-mono text-primary font-semibold">bookarium-auth-hint</code> (<code className="font-mono">SameSite=Lax</code>, <code className="font-mono">Max-Age=30 days</code>) stores only <code className="font-mono">&apos;authenticated&apos;</code> or <code className="font-mono">&apos;guest&apos;</code> so server-rendered navigation avoids flicker.
              </p>
              <p>
                <strong className="text-foreground font-medium">Functional Copyright Jurisdiction Verification:</strong> To ensure regulatory compliance with international public domain copyright statutes (e.g. U.S. 1930 vs. Life+70/80/100 rules), Bookarium sets a non-tracking, functional cookie (<code className="font-mono text-primary font-semibold">bookarium-geo-country</code>, <code className="font-mono">SameSite=Lax</code>, <code className="font-mono">Max-Age=7 days</code>; plus local dev-only <code className="font-mono">bookarium-dev-country-override</code> when testing via <code className="font-mono">?country=XX</code>) storing solely your two-letter ISO country code. This functional cookie retains zero personal identifiers, zero IP addresses, and zero browsing history, serving exclusively to withhold copyrighted works in restricted countries. For details on term calculations, consult our{' '}
                <Link
                  href={ROUTES.COPYRIGHT} prefetch={false}
                  className="font-medium text-foreground underline-offset-4 hover:underline hover:text-primary transition-colors inline-flex items-center gap-0.5"
                >
                  <span>Copyright & Public Domain Governance</span>
                  <ExternalLink className="w-3 h-3 text-muted-foreground inline" />
                </Link>.
              </p>
              <p>
                <strong className="text-foreground font-medium">Functional Display Preference Cookie:</strong> To prevent white-screen flash on dark or sepia visits, Bookarium sets <code className="font-mono text-primary font-semibold">bookarium-theme-preference</code> (<code className="font-mono">SameSite=Lax</code>, <code className="font-mono">Max-Age=1 year</code>) storing solely your active theme (<code className="font-mono">light</code>, <code className="font-mono">sepia</code>, or <code className="font-mono">dark</code>) so initial HTML renders in your preferred palette.
              </p>
              <p>
                <strong className="text-foreground font-medium">Zero Advertising or Tracking Cookies:</strong> Zero marketing, behavioral, or cross-site tracking cookies are written to your browser. Vercel Web Analytics and Speed Insights operate completely cookie-free, and optional Cloudflare Turnstile verification loads only on sign-in, sign-up, magic-link, password reset/update, email verification resend, and account deletion request/confirmation resend forms for anti-bot security tokens without advertising cookies.
              </p>
            </div>
          </section>

          {/* 3. Local-First Storage */}
          <section id="sec-3" className="bg-card border border-border rounded-2xl p-6 sm:p-8 space-y-3 shadow-xs scroll-mt-24">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-border text-amber-600 dark:text-amber-400 sepia:text-amber-300 flex items-center justify-center shrink-0">
                <HardDrive className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-lg font-serif font-semibold text-foreground">
                  3. Local-First Browser Storage
                </h2>
                <p className="text-xs font-mono text-muted-foreground">Client-Side Persistence</p>
              </div>
            </div>
            <p className="text-sm text-muted-foreground leading-relaxed font-sans pt-1 max-w-prose">
              Bookarium prioritizes local-first architecture. Your reading preferences, speech narration settings, personal library state, and offline assets are preserved directly on your device:
            </p>
            <ul className="list-disc pl-5 text-sm text-muted-foreground space-y-2 font-sans max-w-prose">
              <li>
                <strong className="text-foreground font-medium">localStorage &amp; sessionStorage:</strong> <code className="font-mono text-primary font-semibold">localStorage</code> persists your active theme, reader typography/brightness/layout, narration voice/rate, bookmarks and reading positions, shelves/favorites/ratings, highlights and margin notes, reading habits/streaks/duration logs, accolades, local catalog quote/passage preview caches (<code className="font-mono">bookarium-quote-enriched-books-v1</code> 12-hour cache, <code className="font-mono">bookarium-extracted-passages-v1</code> bounded to 100 books with a 30-day expiry), fellowship/auth profile state, 2-hour consumed recovery markers (<code className="font-mono">bookarium-consumed-recovery</code>), and reload-safe cleanup markers until manually cleared or account erasure completes. Transient <code className="font-mono text-primary font-semibold">sessionStorage</code> keys (<code className="font-mono">bookarium_auto_heal_attempted</code>, <code className="font-mono">bookarium-chunk-reload-path</code>) expire automatically when the browser tab closes.
              </li>
              <li>
                <strong className="text-foreground font-medium">IndexedDB &amp; Service Worker Cache Storage:</strong> <code className="font-mono text-primary font-semibold">BookariumOfflineDB</code> caches unabridged public domain texts and binary EPUB/HTML-ZIP archives (plus title, author, subject, reading-list bookshelf, and language tags for offline search/filtering) along with covers when you click &ldquo;Save Offline&rdquo; (<code className="font-mono">offline_books</code>, bounded by your device-local Offline Storage Limit preference (250 MiB default) and cleared cleanly by <code className="font-mono">clearAllOfflineBooks()</code>), and automatically caches catalog cover images while browsing (<code className="font-mono">cover_cache</code>, bounded to 300 covers with a 30-day TTL) to prevent redundant origin fetches. Our PWA Service Worker (<code className="font-mono">bookarium-app-shell-v12</code>) stores static app-shell assets for offline navigation while bypassing <code className="font-mono">/api/*</code>, <code className="font-mono">/auth/*</code>, <code className="font-mono">/covers/*</code>, and <code className="font-mono">/og/*</code>.
              </li>
              <li>
                <strong className="text-foreground font-medium">On-Device Web Speech API Narration:</strong> Text-to-speech audio reader functionality runs 100% locally via your browser&apos;s native <code className="font-mono text-primary font-semibold">window.speechSynthesis</code> engine using voices installed in your operating system. Bookarium never records reader voice input, never streams generated audio from remote servers, and never transmits your reading coordinates, notes, or chapter text to external speech intelligence APIs.
              </li>
            </ul>
            <p className="text-xs font-mono text-muted-foreground pt-1">
              This local device data is never transmitted to analytics or advertising networks.
            </p>
          </section>

          {/* 4. Account Data & Cloud Sync */}
          <section id="sec-4" className="bg-card border border-border rounded-2xl p-6 sm:p-8 space-y-4 shadow-xs scroll-mt-24">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-blue-500/10 border border-border text-blue-600 dark:text-blue-400 sepia:text-blue-300 flex items-center justify-center shrink-0">
                <Cloud className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-lg font-serif font-semibold text-foreground">
                  4. Cloud Sync & Account Data
                </h2>
                <p className="text-xs font-mono text-muted-foreground">GDPR Article 6(1)(b) (Performance of Service)</p>
              </div>
            </div>
            <p className="text-sm text-muted-foreground leading-relaxed font-sans pt-1 max-w-prose">
              If you choose to create an optional account via email/password, passwordless Magic Link, or Google OAuth, we store data strictly required to synchronize your library and optional social scholar features across devices:
            </p>
            <ul className="list-disc pl-5 text-sm text-muted-foreground space-y-2 font-sans max-w-prose">
              <li>
                <strong className="text-foreground font-medium">Created on Sign-Up (Account &amp; Profile Initialization):</strong> Your email address, salted password hash (for email-password accounts) or Google OAuth identity metadata (when connected), the <strong>Full Name</strong> (<code className="font-mono">display_name</code>) entered at registration or provided by Google OAuth, the accepted <Link href={ROUTES.TERMS} prefetch={false} className="font-medium text-foreground underline-offset-4 hover:underline hover:text-primary transition-colors">Terms of Service</Link> version (<code className="font-mono">tos_accepted_version</code> in authentication metadata), an automatically created default <code className="font-mono">&apos;General&apos;</code> bookshelf, unified synced theme, display, reader, and narration <code className="font-mono">preferences</code>, a <strong>Private by default</strong> profile setting (<code className="font-mono">is_public = false</code>), and creation/update timestamps.
              </li>
              <li>
                <strong className="text-foreground font-medium">Shelves, Favorites &amp; Curation (<code className="font-mono">bookshelves</code>, <code className="font-mono">bookshelf_items</code>, <code className="font-mono">user_favorites</code>, <code className="font-mono">user_book_curation</code>):</strong> Custom bookshelf names and per-shelf visibility settings, favorited and shelved <code className="font-mono">book_id</code> catalog references (hydrated live against Bookarium&apos;s public catalog), personal 1–5 star ratings, reading statuses, and curation timestamps.
              </li>
              <li>
                <strong className="text-foreground font-medium">Reading Coordinates &amp; Marginalia (<code className="font-mono">reading_progress</code>, <code className="font-mono">user_annotations</code>):</strong> Cross-device reading positions keyed by <code className="font-mono">book_id</code>, chapter/scroll progress percentages, <code className="font-mono">last_read_at</code> timestamps, pinned passage bookmarks, highlighted excerpts, color tags, and written margin notes.
              </li>
              <li>
                <strong className="text-foreground font-medium">Habits &amp; Accolades (<code className="font-mono">user_reading_habits</code>, <code className="font-mono">user_accolades</code>):</strong> Annual goals and target years, calendar active dates, total reading and audio-listening duration, completed book counts, and unlocked/pinned accolades with unlock timestamps.
              </li>
              <li>
                <strong className="text-foreground font-medium">Optional Fellowships &amp; Symposiums (<code className="font-mono">reader_circles</code>, <code className="font-mono">symposium_sessions</code>):</strong> Connected fellow <code className="font-mono">@username</code> handles and display names, shared book IDs/titles, chapter/progress checkpoints, and highlights or margin notes recorded for active or completed Symposium volumes—visible strictly to mutual participants.
              </li>
              <li>
                <strong className="text-foreground font-medium">Active Session &amp; Abuse-Prevention Telemetry (<code className="font-mono">auth.sessions</code>, <code className="font-mono">invite_rate_limit_events</code>, <code className="font-mono">profiles.deletion_requested_at</code>):</strong> Active session metadata maintained natively by Supabase Auth (browser user-agent, session timestamps, and network IP) secures your login state until sign-out, manual revocation (inspect masked network IP and device labels or revoke active sessions in Account Security), expiration, or account deletion. Transient Reader Circle and Symposium invite throttle and decline-cooldown events (<code className="font-mono">invite_rate_limit_events</code>, opportunistically pruned after 7 days to preserve 24-hour decline cooldowns and invisible to clients) and account-deletion challenge timestamps (<code className="font-mono">deletion_requested_at</code>, cleared immediately when clicking &ldquo;Cancel &amp; Keep Account&rdquo; via <code className="font-mono">cancel_account_deletion_challenge()</code>) prevent automated abuse and are permanently erased immediately upon account deletion.
              </li>
            </ul>

            {/* Data Retention Schedule & Criteria */}
            <div className="bg-muted/50 border border-border rounded-xl p-4 sm:p-5 space-y-2 text-xs font-sans text-muted-foreground">
              <h3 className="font-mono font-bold uppercase tracking-wider text-foreground text-xs">
                Data Retention Schedule &amp; Criteria (GDPR Art. 13(2)(a))
              </h3>
              <ul className="list-disc pl-4 space-y-1.5 text-xs leading-relaxed">
                <li>
                  <strong className="text-foreground font-medium">Synced Account &amp; Library Records (all 12 user tables above):</strong> Retained strictly while your optional account remains active (with invite rate-limit telemetry opportunistically pruned after 7 days to enforce 24-hour decline cooldowns across Reader Circle and Symposium invites) and immediately, irreversibly deleted upon self-service erasure or an operator deletion request (zero soft-delete holding periods or archives).
                </li>
                <li>
                  <strong className="text-foreground font-medium">Authentication Sessions &amp; Platform Security Logs:</strong> Active auth sessions clear on sign-out, revocation, expiry, or deletion; transient Edge/WAF/serverless and Supabase Auth security logs are kept only for the short-lived, platform-enforced rolling security rotation window and automatically purged on rotation.
                </li>
              </ul>
            </div>

            {/* Private vs Public Accounts Differentiation */}
            <div className="bg-muted/50 border border-border rounded-xl p-4 sm:p-5 space-y-3 text-xs font-sans text-muted-foreground">
              <div className="space-y-1">
                <h3 className="font-mono font-bold uppercase tracking-wider text-foreground text-xs">
                  Private vs. Public Account Modes (Private by Default on Sign-Up)
                </h3>
                <p className="leading-relaxed">
                  Every account starts as a <strong>Private Account (Private Sanctuary)</strong> when created. Public sharing is strictly opt-in, reversible at any time, and separates your private reading workspace from an optional zero-PII showcase page (<code className="font-mono">/u/&lt;username&gt;</code> and shareable card previews via <code className="font-mono">/api/profiles/card</code>).
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-0.5">
                <div className="p-3 rounded-lg bg-card border border-border space-y-1.5">
                  <span className="font-mono font-bold text-foreground block text-xs">
                    Private Sanctuary (Default on Sign-Up)
                  </span>
                  <p className="text-xs leading-relaxed">
                    New accounts initialize with <code className="font-mono">is_public = false</code>. Your profile URL renders a <code className="font-mono">noindex</code> Private Sanctuary notice, and your shelves, favorites, ratings, progress, unshared highlights, habits, accolades, and email remain isolated to you under Row Level Security. If you choose to accept or send a fellowship invitation via <code className="font-mono">@username</code>, connected companions can still see your handle/display name plus checkpoints and annotations inside shared Symposium books.
                  </p>
                </div>

                <div className="p-3 rounded-lg bg-card border border-border space-y-1.5">
                  <span className="font-mono font-bold text-foreground block text-xs">
                    Public Scholar Profile (Opt-In — Where to Change)
                  </span>
                  <p className="text-xs leading-relaxed">
                    Switch between Private and Public anytime on{' '}
                    <Link href={ROUTES.ACCOUNT} prefetch={false} className="text-primary hover:underline underline-offset-4 font-medium">
                      /account
                    </Link>{' '}
                    under the <strong>Scholar Profile</strong> tab by clicking <strong>Edit</strong>, setting a unique <code className="font-mono">@username</code>, and toggling <strong>Enable Public Scholar Profile</strong>. Choose what appears via <strong>Telemetry &amp; Accomplishment Visibility</strong> checkboxes (<strong>Reading Streak</strong>, <strong>Annual Goal</strong>, <strong>Saved Works</strong>, <strong>Custom Shelves</strong>), optional bio/highlighted quote attribution, up to 3 pinned accolades, and per-shelf <strong>Public Shelf</strong> / <strong>Private Shelf</strong> toggles on{' '}
                    <Link href={ROUTES.BOOKSHELF} prefetch={false} className="text-primary hover:underline underline-offset-4 font-medium">
                      /bookshelf
                    </Link>
                    . A separate opt-in toggle, <strong>List in Public Scholar Directory</strong> (<code className="font-mono">show_in_directory = false</code> by default), controls whether your display name, <code className="font-mono">@username</code>, favorite book attribution, pinned bookplates, and public custom-shelf count appear in the Fellow Scholar directory—free-text bio prose is always omitted from directory grid cards. Email, credentials, sessions, ratings, reading positions, Private Shelves, and unshared notes never become public.
                  </p>
                </div>
              </div>
            </div>
          </section>

          {/* 5. User Rights & Self-Service Erasure */}
          <section id="sec-5" className="bg-card border border-border rounded-2xl p-6 sm:p-8 space-y-4 shadow-xs scroll-mt-24">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-purple-500/10 border border-border text-purple-600 dark:text-purple-400 sepia:text-purple-300 flex items-center justify-center shrink-0">
                <UserCheck className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-lg font-serif font-semibold text-foreground">
                  5. Your Rights &amp; Self-Service Data Erasure
                </h2>
                <p className="text-xs font-mono text-muted-foreground">GDPR Articles 15–21 (Access, Rectification, Erasure &amp; Objection) &amp; CCPA § 1798.105</p>
              </div>
            </div>
            <p className="text-sm text-muted-foreground leading-relaxed font-sans pt-1 max-w-prose">
              You maintain total dominion over your personal data. Under GDPR (Articles 15–21), UK GDPR, CCPA/CPRA, and global
              statutory standards, you have the right to inspect, rectify, restrict, or port your synced account data directly
              in Account Settings and export local works in non-DRM formats (<code className="font-mono">.txt</code>,{' '}
              <code className="font-mono">.html</code>, <code className="font-mono">.epub</code>); permanently erase your account
              at any moment; <strong>object (GDPR Article 21)</strong> to processing grounded on legitimate infrastructure interests
              (<code className="font-mono">Art. 6(1)(f)</code>); and <strong>lodge a complaint</strong> with a competent data
              protection supervisory authority (such as your EU national DPA, the UK Information Commissioner&apos;s Office (ICO),
              Swiss FDPIC, Canadian OPC, Brazilian ANPD, or Australian OAIC). If you require assistance accessing data or deleting
              an account without active inbox access, use our privacy contact channel below.
            </p>

            {/* Email-Verified 3-Tier Zero-Retention Protocol Callout */}
            <div className="bg-muted/50 border border-border rounded-xl p-4 sm:p-5 space-y-3 text-xs font-sans text-muted-foreground">
              <div className="space-y-1">
                <h3 className="font-mono font-bold uppercase tracking-wider text-foreground text-xs">
                  Email-Verified 3-Tier Zero-Retention Erasure Protocol
                </h3>
                <p className="leading-relaxed">
                  To protect your account against unauthorized destruction, session hijacking, or accidental deletion on shared computers, server-side account erasure strictly requires two-step email link verification opened in the same browser where you initiated the request. Dispatching a request sends a one-time confirmation link to your registered email address; your account remains intact until you click the link and confirm on the deletion portal.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                <div className="p-3 rounded-lg bg-card border border-border space-y-1">
                  <span className="font-mono font-bold text-foreground block text-xs">1. Database Purge</span>
                  <p className="text-xs leading-relaxed">
                    Atomic cascading deletion via <code className="font-mono text-primary font-semibold">public.delete_current_user()</code> permanently purges all 12 user tables (bookshelves, shelf items, favorites, ratings &amp; statuses, reading progress &amp; bookmarks, highlights &amp; margin notes, reading habits &amp; streaks, accolades, public profile/handle, mutual Reader Circle &amp; Symposium links without altering fellow scholars&apos; own libraries, and deletion challenge &amp; invite throttle telemetry), plus authentication credentials.
                  </p>
                </div>
                <div className="p-3 rounded-lg bg-card border border-border space-y-1">
                  <span className="font-mono font-bold text-foreground block text-xs">2. Hardware Teardown</span>
                  <p className="text-xs leading-relaxed">
                    Immediately after verified erasure succeeds, client teardown wipes unabridged offline books and cached covers from IndexedDB (clearing in-memory offline snapshot caches cleanly), clears Service Worker app-shell caches (<code className="font-mono">bookarium-app-shell-*</code>), resets all persistent Zustand stores, clears cached quote pools and session flags, and resets functional navigation/theme cookies to non-identifying guest defaults on the active device.
                  </p>
                </div>
                <div className="p-3 rounded-lg bg-card border border-border space-y-1">
                  <span className="font-mono font-bold text-foreground block text-xs">3. Zero Soft Deletes</span>
                  <p className="text-xs leading-relaxed">
                    Bookarium enforces immediate zero retention. We maintain zero 30-day holding periods, zero recycling bins, and zero shadow archives. Deletion is instantaneous, synchronous, and irreversible.
                  </p>
                </div>
              </div>

              <p className="text-xs text-muted-foreground pt-1 border-t border-border">
                <strong className="text-foreground font-medium">Guest Reader Dominion:</strong> Readers browsing without an account generate zero server-side user records. Local shelves, favorites, bookmarks, highlights, habits, accolades, preferences, and downloaded offline books live strictly on your device and can be deleted item-by-item (on Bookshelf including Favorites and <em>Clear Offline Downloads</em>, Bookmarks, and Notebook), wiped all at once via <strong>Clear All Local Data</strong> on{' '}
                <Link href={ROUTES.ACCOUNT} prefetch={false} className="text-primary hover:underline underline-offset-4">
                  /account
                </Link>
                , or cleared through your browser&apos;s site-storage settings.
              </p>
            </div>

            <div className="pt-1 flex flex-wrap items-center gap-4">
              <Link
                href={ROUTES.ACCOUNT + '?tab=security'} prefetch={false}
                className="inline-flex items-center gap-1.5 text-xs font-mono text-primary hover:underline underline-offset-4"
              >
                <span>Execute Self-Service Deletion in Account Security</span>
                <ExternalLink className="w-3 h-3" />
              </Link>
              {SITE_CONFIG.LEGAL_CONTACT_FORM ? (
                <a
                  href={SITE_CONFIG.LEGAL_CONTACT_FORM}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-mono text-foreground hover:text-primary hover:underline underline-offset-4"
                >
                  <span>Submit Privacy / GDPR Inquiry</span>
                  <ExternalLink className="w-3 h-3 text-muted-foreground" />
                </a>
              ) : (
                <a
                  href={SITE_CONFIG.GITHUB_REPO}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-mono text-foreground hover:text-primary hover:underline underline-offset-4"
                >
                  <span>Contact Data Controller (Maintainer Repository)</span>
                  <ExternalLink className="w-3 h-3 text-muted-foreground" />
                </a>
              )}
            </div>
          </section>

          {/* 6. US & Global Privacy Compliance */}
          <section id="sec-6" className="bg-card border border-border rounded-2xl p-6 sm:p-8 space-y-4 shadow-xs scroll-mt-24">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-indigo-500/10 border border-border text-indigo-600 dark:text-indigo-400 sepia:text-indigo-300 flex items-center justify-center shrink-0">
                <Globe className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-lg font-serif font-semibold text-foreground">
                  6. United States &amp; Global Privacy Frameworks
                </h2>
                <p className="text-xs font-mono text-muted-foreground">California CCPA/CPRA, COPPA, UK GDPR, Canada PIPEDA / Law 25, Swiss FADP, Brazil LGPD &amp; Australia APPs</p>
              </div>
            </div>

            <div className="space-y-3 text-sm text-muted-foreground leading-relaxed font-sans pt-1 max-w-prose">
              <div className="space-y-1">
                <h3 className="text-xs font-mono font-bold uppercase tracking-wider text-foreground">
                  California Consumer Privacy Act (CCPA / CPRA)
                </h3>
                <p>
                  <strong className="text-foreground font-medium">Do Not Sell or Share My Personal Information:</strong> Bookarium
                  does not sell, rent, release, disclose, or transfer personal data to third parties for monetary or other
                  valuable consideration, nor do we share information for cross-context behavioral advertising (Cal. Civ. Code § 1798.120).
                </p>
                <p>
                  <strong className="text-foreground font-medium">Non-Discrimination:</strong> We will never discriminate, charge
                  different rates, or deny library services to any reader who exercises their statutory privacy rights.
                </p>
              </div>

              <div className="space-y-1 pt-1">
                <h3 className="text-xs font-mono font-bold uppercase tracking-wider text-foreground">
                  Children&apos;s Online Privacy Protection (COPPA &amp; GDPR Art. 8)
                </h3>
                <p>
                  Bookarium is a dedicated open-access cultural archive. Guest reading operates anonymously with zero account requirement or personal data collection. For optional cloud bookshelf synchronization, account registration is strictly limited to individuals aged 13 or older (or the digital age of consent in their jurisdiction). We do not knowingly collect, solicit, or maintain personal information from children under the age of 13.
                </p>
              </div>

              <div className="space-y-1 pt-1">
                <h3 className="text-xs font-mono font-bold uppercase tracking-wider text-foreground">
                  United Kingdom (UK GDPR) &amp; International Parity
                </h3>
                <p>
                  Readers in the United Kingdom (UK GDPR), Canada (PIPEDA &amp; Quebec Law 25), Switzerland (FADP), Brazil (LGPD),
                  Australia (Privacy Act / Australian Privacy Principles — APPs), and worldwide receive the same uncompromising
                  standard of privacy protection: access, correction, portability, deletion, objection, and regulator complaint rights,
                  backed by zero behavioral profiling, strictly exempt functional cookies, and instant self-service account deletion.
                </p>
              </div>
            </div>
          </section>

          {/* 7. Infrastructure Providers & Open Archives */}
          <section id="sec-7" className="bg-card border border-border rounded-2xl p-6 sm:p-8 space-y-3 shadow-xs scroll-mt-24">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-zinc-500/10 border border-border text-zinc-600 dark:text-zinc-400 sepia:text-stone-300 flex items-center justify-center shrink-0">
                <Server className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-lg font-serif font-semibold text-foreground">
                  7. Infrastructure Providers &amp; Open Archives
                </h2>
                <p className="text-xs font-mono text-muted-foreground">Data Processors, Content Delivery &amp; Upstream Archives</p>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-2">
              <div className="p-3.5 rounded-xl bg-muted/40 border border-border space-y-1">
                <span className="text-xs font-mono font-bold text-foreground block">Vercel Edge Platform</span>
                <p className="text-xs text-muted-foreground font-sans">
                  Edge hosting, global CDN, WAF/firewall IP protection, and cookie-free aggregate telemetry (Web Analytics &amp; Speed Insights via 24h ephemeral request hashes).
                </p>
              </div>
              <div className="p-3.5 rounded-xl bg-muted/40 border border-border space-y-1">
                <span className="text-xs font-mono font-bold text-foreground block">Supabase</span>
                <p className="text-xs text-muted-foreground font-sans">
                  Encrypted PostgreSQL database and Email / Magic Link / OAuth authentication with Row Level Security (RLS) across all 15 public tables (16 total including internal migrations).
                </p>
              </div>
              <div className="p-3.5 rounded-xl bg-muted/40 border border-border space-y-1">
                <span className="text-xs font-mono font-bold text-foreground block">Project Gutenberg</span>
                <p className="text-xs text-muted-foreground font-sans">
                  Open-source archive providing unabridged public domain texts and metadata.
                </p>
              </div>
              <div className="p-3.5 rounded-xl bg-muted/40 border border-border space-y-1">
                <span className="text-xs font-mono font-bold text-foreground block">Cloudflare R2 &amp; Turnstile</span>
                <p className="text-xs text-muted-foreground font-sans">
                  Self-hosted Cloudflare R2 object storage serving public domain texts/covers via same-origin routes, plus optional Turnstile auth bot protection loaded on sign-in, sign-up, magic-link, password reset/update, email verification resend, and account deletion request/confirmation resend forms with zero advertising or cross-site tracking cookies.
                </p>
              </div>
            </div>
            <div className="space-y-1.5 text-xs text-muted-foreground font-sans pt-1">
              <p>
                <strong className="text-foreground">Project Gutenberg Archive Source:</strong> Unabridged public domain metadata and works (plain text, and original <code className="font-mono">.epub</code> or <code className="font-mono">.html.zip</code> archives when plain text is unavailable) originate from Project Gutenberg and are synced offline into Bookarium&apos;s Supabase catalog and private Cloudflare R2 storage so live reader sessions never transmit requests to Gutenberg servers.
              </p>
              <p>
                <strong className="text-foreground">Optional Google OAuth &amp; Self-Hosted Typography:</strong> Google authentication is contacted only if you explicitly choose &ldquo;Continue with Google&rdquo; for sign-in or account linking. Application fonts (<code className="font-mono">Playfair Display</code>, <code className="font-mono">Inter</code>, <code className="font-mono">JetBrains Mono</code>) are bundled at build time via <code className="font-mono">next/font/google</code> with zero runtime browser requests to Google Fonts.
              </p>
              <p>
                <strong className="text-foreground">International Data Transfers &amp; Processor Safeguards (GDPR Art. 13(1)(f)):</strong> Infrastructure processors—<strong>Vercel Inc.</strong>, <strong>Supabase Inc.</strong>, <strong>Cloudflare Inc.</strong>, and <strong>Google</strong> (solely if you sign in with Google OAuth)—may process edge telemetry or optional account data across servers in the United States or global regions outside your jurisdiction, the EEA, or the UK under processor Data Processing Agreements (DPA), European Commission Standard Contractual Clauses (SCCs) with UK/Swiss transfer addenda, and/or recognized transfer adequacy frameworks.
              </p>
            </div>
          </section>
        </div>

        {/* Closing Guarantee */}
        <div className="border-t border-border pt-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs font-mono text-muted-foreground">
          <div className="inline-flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-primary" />
            <span>{SITE_CONFIG.NAME} • Public Domain Digital Library</span>
          </div>
          <p className="text-xs text-muted-foreground/80">
            Last Updated: December 2026 • 100% Public Domain Preservation
          </p>
        </div>
      </main>

      <Footer />
      <BackToTop />
    </div>
  );
}

