/**
 * @module src/app/(public)/terms/page
 * @scope Terms of Service disclosure page (`/terms`) covering guest vs. optional account terms, PGLAF non-affiliation, 13+ eligibility, acceptable use, user content ownership, MIT software vs. public-domain licensing, and contact channels.
 * @invariant Display `SITE_CONFIG.TOS_VERSION`, cross-link `ROUTES.PRIVACY`, `ROUTES.COPYRIGHT`, and `ROUTES.ACCOUNT + '?tab=security'`, disclose Project Gutenberg / PGLAF non-affiliation and the 13+ digital age of consent requirement, keep card/pill borders aligned on `border-border` (never `border-primary/20`), and route private inquiries via `SITE_CONFIG.LEGAL_CONTACT_FORM` with `SITE_CONFIG.GITHUB_REPO` fallback.
 * @rationale Providing clear, versioned Terms of Service alongside explicit sign-up clickwrap protects both readers and instance operators while separating MIT software rights from public-domain literary works.
 * @adr ADR-044, ADR-092
 */

import React from 'react';
import Link from 'next/link';
import {
  FileText,
  BookOpen,
  Scale,
  UserCheck,
  ShieldAlert,
  BookmarkCheck,
  Code2,
  Mail,
  ArrowLeft,
  ExternalLink,
} from 'lucide-react';
import { Navbar } from '@/components/presentation/Navbar';
import { Footer } from '@/components/presentation/Footer';
import { BackToTop } from '@/components/ui/BackToTop';
import { ROUTES } from '@/config/routes';
import { SITE_CONFIG } from '@/config/site-config';

export const revalidate = false;

export default function TermsPage() {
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
              <FileText className="w-3.5 h-3.5" />
              <span>Version {SITE_CONFIG.TOS_VERSION} • Plain-Language Terms</span>
            </div>
            <h1 className="text-3xl sm:text-4xl font-serif font-bold text-foreground tracking-tight">
              Terms of Service
            </h1>
            <p className="text-sm sm:text-base text-muted-foreground font-sans leading-relaxed max-w-prose">
              These Terms govern your use of {SITE_CONFIG.NAME}, a free, open-access public domain digital library.
              Browsing and reading anonymously requires no account. Creating an optional cloud account signifies your
              agreement to the terms below.
            </p>
            <nav aria-label="On this page" className="flex flex-wrap items-center gap-1.5 pt-1">
              {[
                { id: 'sec-1', label: '1. Scope' },
                { id: 'sec-2', label: '2. Public Domain' },
                { id: 'sec-3', label: '3. Eligibility' },
                { id: 'sec-4', label: '4. Acceptable Use' },
                { id: 'sec-5', label: '5. Your Content' },
                { id: 'sec-6', label: '6. Open Source' },
                { id: 'sec-7', label: '7. Disclaimers' },
              ].map((item) => (
                <a
                  key={item.id}
                  href={`#${item.id}`}
                  className="px-2.5 py-1 rounded-full text-[11px] font-mono bg-muted/60 hover:bg-muted text-muted-foreground hover:text-foreground border border-border transition-colors active:scale-95 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary"
                >
                  {item.label}
                </a>
              ))}
            </nav>
          </div>
        </div>

        {/* Section Cards */}
        <div className="space-y-6">
          {/* 1. Acceptance & Scope */}
          <section id="sec-1" className="bg-card border border-border rounded-2xl p-6 sm:p-8 space-y-3 shadow-xs scroll-mt-24">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-primary/10 border border-border text-primary flex items-center justify-center shrink-0">
                <FileText className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-lg font-serif font-semibold text-foreground">
                  1. Acceptance &amp; Scope
                </h2>
                <p className="text-xs font-mono text-muted-foreground">Effective Version: {SITE_CONFIG.TOS_VERSION}</p>
              </div>
            </div>
            <p className="text-sm text-muted-foreground leading-relaxed font-sans pt-1 max-w-prose">
              {SITE_CONFIG.NAME} provides free, ad-free access to classic public domain literature directly in your browser
              and offline via local device storage. Anonymous guests may discover, read, highlight, and export public
              domain works without registering. Creating an optional cloud account requires checking the registration
              agreement box confirming acceptance of Terms version{' '}
              <code className="font-mono text-primary font-semibold">{SITE_CONFIG.TOS_VERSION}</code> (recorded as{' '}
              <code className="font-mono">tos_accepted_version</code> in authentication metadata) and acknowledging our{' '}
              <Link
                href={ROUTES.PRIVACY} prefetch={false}
                className="font-medium text-foreground underline-offset-4 hover:underline hover:text-primary transition-colors"
              >
                Privacy Architecture
              </Link>
              .
            </p>
          </section>

          {/* 2. Public Domain Works & Non-Affiliation */}
          <section id="sec-2" className="bg-card border border-border rounded-2xl p-6 sm:p-8 space-y-3 shadow-xs scroll-mt-24">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-500/10 border border-border text-emerald-600 dark:text-emerald-400 sepia:text-emerald-300 flex items-center justify-center shrink-0">
                <Scale className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-lg font-serif font-semibold text-foreground">
                  2. Public Domain Works &amp; Non-Affiliation
                </h2>
                <p className="text-xs font-mono text-muted-foreground">Independent Open-Source Reader • Not Legal Advice</p>
              </div>
            </div>
            <p className="text-sm text-muted-foreground leading-relaxed font-sans pt-1 max-w-prose">
              {SITE_CONFIG.NAME} is an independent open-source reading application and is <strong>not affiliated with,
              sponsored by, or endorsed by Project Gutenberg or the Project Gutenberg Literary Archive Foundation (PGLAF)</strong>.
              Literary works are filtered on a best-effort basis using regional public domain heuristics (e.g., U.S. 1930
              and Life+70/80/100 rules), but this filtering is provided for informational compliance and does not constitute
              formal legal advice.
            </p>
            <div className="bg-muted/50 border border-border rounded-xl p-4 text-xs font-sans text-muted-foreground space-y-1.5">
              <p>
                You are responsible for verifying whether a work is free to download, share, or redistribute under the
                laws of your jurisdiction before reusing it outside personal reading. For full term rules, trademark
                notices, and our notice &amp; takedown procedure, review{' '}
                <Link
                  href={ROUTES.COPYRIGHT} prefetch={false}
                  className="font-medium text-foreground underline-offset-4 hover:underline hover:text-primary transition-colors inline-flex items-center gap-0.5"
                >
                  <span>Copyright &amp; Public Domain Governance</span>
                  <ExternalLink className="w-3 h-3 text-muted-foreground inline" />
                </Link>
                .
              </p>
            </div>
          </section>

          {/* 3. Account Eligibility & Stewardship */}
          <section id="sec-3" className="bg-card border border-border rounded-2xl p-6 sm:p-8 space-y-3 shadow-xs scroll-mt-24">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-blue-500/10 border border-border text-blue-600 dark:text-blue-400 sepia:text-blue-300 flex items-center justify-center shrink-0">
                <UserCheck className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-lg font-serif font-semibold text-foreground">
                  3. Account Eligibility &amp; Stewardship
                </h2>
                <p className="text-xs font-mono text-muted-foreground">COPPA &amp; GDPR Art. 8 Minimum Age • Self-Service Erasure</p>
              </div>
            </div>
            <ul className="list-disc pl-5 text-sm text-muted-foreground space-y-2 font-sans max-w-prose pt-1">
              <li>
                <strong className="text-foreground font-medium">Minimum Age:</strong> Optional cloud accounts are restricted
                to individuals who are at least <strong>13 years of age</strong> (or the higher digital age of consent
                applicable in their jurisdiction).
              </li>
              <li>
                <strong className="text-foreground font-medium">Credential Security:</strong> You are responsible for
                maintaining the confidentiality of your login credentials, Magic Links, and linked OAuth accounts, and for
                activity occurring under your authenticated session.
              </li>
              <li>
                <strong className="text-foreground font-medium">Account Deletion:</strong> You may permanently erase your
                account and synced library at any time via{' '}
                <Link
                  href={`${ROUTES.ACCOUNT}?tab=security`}
                  prefetch={false}
                  className="font-medium text-foreground underline-offset-4 hover:underline hover:text-primary transition-colors"
                >
                  Account Security
                </Link>
                , subject to our email-verified zero-retention erasure protocol.
              </li>
            </ul>
          </section>

          {/* 4. Acceptable Use & Public Scholar Profiles */}
          <section id="sec-4" className="bg-card border border-border rounded-2xl p-6 sm:p-8 space-y-3 shadow-xs scroll-mt-24">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-border text-amber-600 dark:text-amber-400 sepia:text-amber-300 flex items-center justify-center shrink-0">
                <ShieldAlert className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-lg font-serif font-semibold text-foreground">
                  4. Acceptable Use &amp; Public Scholar Profiles
                </h2>
                <p className="text-xs font-mono text-muted-foreground">Respectful Community &amp; Infrastructure Protection</p>
              </div>
            </div>
            <p className="text-sm text-muted-foreground leading-relaxed font-sans pt-1 max-w-prose">
              When using {SITE_CONFIG.NAME}, public <code className="font-mono">@username</code> Scholar Profiles, Reader
              Circles, or Symposiums, you agree not to:
            </p>
            <ul className="list-disc pl-5 text-sm text-muted-foreground space-y-2 font-sans max-w-prose">
              <li>Register offensive, unlawful, deceptive, or impersonating <code className="font-mono">@username</code> handles or display names, or post abusive content in public bios or shared shelves.</li>
              <li>Send unsolicited fellowship invitations, spam, or harass other readers through Reader Circles or Symposiums.</li>
              <li>Run automated bulk scrapers, denial-of-service floods, or attempt to circumvent API rate limits, WAF protections, authentication boundaries, or regional <code className="font-mono">HTTP 451</code> copyright restrictions.</li>
              <li>Probe, reverse-engineer, or exploit private infrastructure endpoints, storage keys, or other users&apos; accounts.</li>
            </ul>
            <p className="text-xs font-sans text-muted-foreground pt-1 max-w-prose">
              The instance operator reserves the right to reclaim abusive handles, disable public profile visibility, or
              suspend/terminate accounts that violate these rules or threaten platform stability.
            </p>
          </section>

          {/* 5. User Content Ownership & Sync License */}
          <section id="sec-5" className="bg-card border border-border rounded-2xl p-6 sm:p-8 space-y-3 shadow-xs scroll-mt-24">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-purple-500/10 border border-border text-purple-600 dark:text-purple-400 sepia:text-purple-300 flex items-center justify-center shrink-0">
                <BookmarkCheck className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-lg font-serif font-semibold text-foreground">
                  5. User Content Ownership &amp; Sync License
                </h2>
                <p className="text-xs font-mono text-muted-foreground">Private by Default • Zero Monetization</p>
              </div>
            </div>
            <p className="text-sm text-muted-foreground leading-relaxed font-sans pt-1 max-w-prose">
              You retain <strong>100% ownership</strong> of your personal annotations, highlights, margin notes, ratings,
              custom bookshelf names, and scholar bio text. We do not claim copyright over your notes or sell them to third
              parties.
            </p>
            <p className="text-sm text-muted-foreground leading-relaxed font-sans max-w-prose">
              By saving content to an optional cloud account, you grant the instance operator a limited, non-exclusive,
              revocable license solely to store, synchronize, and display that content back to you—and to other readers
              strictly where you explicitly opt in (such as enabling a Public Scholar Profile, toggling a Public Shelf, or
              joining a mutual Symposium). This license terminates immediately when you delete the content or your account,
              as detailed in our{' '}
              <Link
                href={ROUTES.PRIVACY} prefetch={false}
                className="font-medium text-foreground underline-offset-4 hover:underline hover:text-primary transition-colors"
              >
                Privacy Architecture
              </Link>
              .
            </p>
          </section>

          {/* 6. Open-Source Software & Infrastructure */}
          <section id="sec-6" className="bg-card border border-border rounded-2xl p-6 sm:p-8 space-y-3 shadow-xs scroll-mt-24">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-indigo-500/10 border border-border text-indigo-600 dark:text-indigo-400 sepia:text-indigo-300 flex items-center justify-center shrink-0">
                <Code2 className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-lg font-serif font-semibold text-foreground">
                  6. Open-Source Software &amp; Infrastructure
                </h2>
                <p className="text-xs font-mono text-muted-foreground">MIT Application License vs. Public Domain Texts</p>
              </div>
            </div>
            <p className="text-sm text-muted-foreground leading-relaxed font-sans pt-1 max-w-prose">
              {SITE_CONFIG.NAME}&apos;s application source code is licensed under the permissive <strong>MIT License</strong>.
              That software license is separate from the public domain status and upstream terms governing Project Gutenberg
              ebooks. Hosted deployments rely on third-party infrastructure processors including Vercel, Supabase, and
              Cloudflare, as described in our{' '}
              <Link
                href={ROUTES.PRIVACY} prefetch={false}
                className="font-medium text-foreground underline-offset-4 hover:underline hover:text-primary transition-colors"
              >
                Privacy Architecture
              </Link>
              .
            </p>
          </section>

          {/* 7. Disclaimers, Changes & Contact */}
          <section id="sec-7" className="bg-card border border-border rounded-2xl p-6 sm:p-8 space-y-3 shadow-xs scroll-mt-24">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-zinc-500/10 border border-border text-zinc-600 dark:text-zinc-400 sepia:text-stone-300 flex items-center justify-center shrink-0">
                <Mail className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-lg font-serif font-semibold text-foreground">
                  7. Disclaimers, Changes &amp; Contact
                </h2>
                <p className="text-xs font-mono text-muted-foreground">As-Is Service • Updates &amp; Inquiries</p>
              </div>
            </div>
            <p className="text-sm text-muted-foreground leading-relaxed font-sans pt-1 max-w-prose">
              {SITE_CONFIG.NAME} is provided on an <strong>&ldquo;as is&rdquo; and &ldquo;as available&rdquo;</strong>{' '}
              basis without warranties of any kind, whether express or implied, including uninterrupted uptime, error-free
              availability, or fitness for a particular purpose. To the fullest extent permitted by applicable law, the
              project maintainer and instance operator shall not be liable for indirect, incidental, or consequential
              damages arising from your use of the service.
            </p>
            <p className="text-sm text-muted-foreground leading-relaxed font-sans max-w-prose">
              We may revise these Terms periodically as features evolve; updates will be reflected by the version badge and
              &ldquo;Last Updated&rdquo; date on this page. For questions or legal notices, contact us via{' '}
              {SITE_CONFIG.LEGAL_CONTACT_FORM ? (
                <>
                  our{' '}
                  <a
                    href={SITE_CONFIG.LEGAL_CONTACT_FORM}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-medium text-foreground underline-offset-4 hover:underline hover:text-primary transition-colors inline-flex items-center gap-0.5"
                  >
                    <span>Legal &amp; Privacy Contact Form</span>
                    <ExternalLink className="w-3 h-3 text-muted-foreground inline" />
                  </a>{' '}
                  or the{' '}
                </>
              ) : (
                <>the{' '}</>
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
              . Never post passwords, session tokens, or private personal data in public repository issues.
            </p>
          </section>
        </div>

        {/* Closing Guarantee */}
        <div className="border-t border-border pt-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs font-mono text-muted-foreground">
          <div className="inline-flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-primary" />
            <span>{SITE_CONFIG.NAME} • Terms Version {SITE_CONFIG.TOS_VERSION}</span>
          </div>
          <p className="text-[11px] text-muted-foreground/80">
            Last Updated: December 2026 • Open-Access Public Domain Library
          </p>
        </div>
      </main>

      <Footer />
      <BackToTop />
    </div>
  );
}
