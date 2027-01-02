/**
 * @module src/app/(public)/contact/page
 * @scope Build-time static Contact & Inquiries hub (`/contact`, `revalidate = false`) routing readers, rights holders, and researchers across Bookarium's confidential intake portal, GitHub Issues, and GitHub Security Advisories without exposing personal email addresses.
 * @invariant Compile cleanly as static zero-auth HTML under `src/app/(public)/` (`revalidate = false`), require zero runtime DB/API calls, expose `SITE_CONFIG.LEGAL_CONTACT_FORM` when configured (falling back cleanly to `${SITE_CONFIG.GITHUB_REPO}/issues`), never expose hardcoded personal email addresses, and cross-link `/copyright`, `/privacy`, and `/about`.
 * @rationale Providing a dedicated, spam-resistant `/contact` page gives readers, estates, and AI trust evaluators a clear way to reach Bookarium while preserving maintainer privacy.
 * @adr ADR-016, ADR-036, ADR-092
 */

import React from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  Bug,
  ExternalLink,
  Mail,
  MessageSquare,
  Scale,
  ShieldAlert,
  BookOpen,
  Lock,
} from 'lucide-react';
import { Navbar } from '@/components/presentation/Navbar';
import { Footer } from '@/components/presentation/Footer';
import { BackToTop } from '@/components/ui/BackToTop';
import { ROUTES } from '@/config/routes';
import { SITE_CONFIG } from '@/config/site-config';

export const revalidate = false;

export default function ContactPage() {
  return (
    <div className="min-h-dvh flex flex-col justify-between bg-background text-foreground transition-colors duration-theme">
      <Navbar activeView={null} signInHref={`${ROUTES.HOME}?auth=sign_in`} />

      <main
        id="main-content"
        tabIndex={-1}
        className="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14 space-y-10 focus:outline-hidden"
      >
        <div className="space-y-4">
          <Link
            href={ROUTES.HOME}
            prefetch={false}
            className="inline-flex items-center gap-2 text-xs font-mono text-muted-foreground hover:text-foreground transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Catalog</span>
          </Link>

          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-primary/10 border border-primary/20 text-primary text-xs font-mono">
              <Mail className="w-3.5 h-3.5" />
              <span>Contact &amp; Inquiries</span>
            </div>
            <h1 className="text-3xl sm:text-4xl font-serif font-bold text-foreground tracking-tight">
              Contact Bookarium
            </h1>
            <p className="text-sm sm:text-base text-muted-foreground font-sans leading-relaxed max-w-prose">
              Whether you have a reader question, noticed an issue with a book&apos;s formatting or copyright status, spotted a bug, or want to report a security concern responsibly, please use the appropriate channel below.
            </p>
          </div>
        </div>

        <div className="space-y-6">
          {/* 1. General Inquiries & Confidential Copyright/Legal Notices */}
          <section className="bg-card border border-border rounded-2xl p-6 sm:p-8 space-y-4 shadow-xs">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
                <MessageSquare className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-lg font-serif font-semibold text-foreground">
                  1. General Inquiries &amp; Confidential Legal Notices
                </h2>
                <p className="text-xs font-mono text-muted-foreground">Reader Feedback, Privacy &amp; Rights-Holder Requests</p>
              </div>
            </div>
            <p className="text-sm text-muted-foreground leading-relaxed font-sans max-w-prose">
              {SITE_CONFIG.LEGAL_CONTACT_FORM
                ? 'Use our confidential intake portal for general questions, feedback, privacy inquiries, DMCA or copyright notices, and estate verification requests—no GitHub account required.'
                : 'General inquiries, feedback, and copyright verification requests can currently be submitted through our public GitHub Issues tracker below.'}
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-1">
              {SITE_CONFIG.LEGAL_CONTACT_FORM ? (
                <a
                  href={SITE_CONFIG.LEGAL_CONTACT_FORM}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-primary text-primary-foreground text-xs font-medium font-sans hover:bg-primary/90 transition-colors shadow-xs focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span>Open Confidential Intake Portal</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              ) : (
                <a
                  href={`${SITE_CONFIG.GITHUB_REPO}/issues`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-primary text-primary-foreground text-xs font-medium font-sans hover:bg-primary/90 transition-colors shadow-xs focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span>Open GitHub Issues</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
              <Link
                href={`${ROUTES.COPYRIGHT}#sec-5`}
                prefetch={false}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-primary underline-offset-4 hover:underline"
              >
                <Scale className="w-3.5 h-3.5" />
                <span>View Takedown Checklist (24–48h response)</span>
              </Link>
            </div>
          </section>

          {/* 2. Bug Reports & Feature Requests */}
          <section className="bg-card border border-border rounded-2xl p-6 sm:p-8 space-y-4 shadow-xs">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-blue-500/10 text-blue-600 dark:text-blue-400 sepia:text-blue-300 flex items-center justify-center shrink-0">
                <Bug className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-lg font-serif font-semibold text-foreground">
                  2. Bug Reports &amp; Feature Requests
                </h2>
                <p className="text-xs font-mono text-muted-foreground">Open-Source Issue Tracker on GitHub</p>
              </div>
            </div>
            <p className="text-sm text-muted-foreground leading-relaxed font-sans max-w-prose">
              Encountered a broken book layout, display glitch, translation mismatch, or have an idea that would make reading better? Open a ticket on Bookarium&apos;s public GitHub repository so improvements can be tracked openly.
            </p>
            <a
              href={`${SITE_CONFIG.GITHUB_REPO}/issues`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-muted hover:bg-muted/80 border border-border text-foreground text-xs font-medium font-sans transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span>Report a Bug or Request a Feature</span>
              <ExternalLink className="w-3.5 h-3.5 text-muted-foreground" />
            </a>
          </section>

          {/* 3. Responsible Security Disclosure */}
          <section className="bg-card border border-border rounded-2xl p-6 sm:p-8 space-y-4 shadow-xs">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-500/10 text-rose-600 dark:text-rose-400 sepia:text-rose-300 flex items-center justify-center shrink-0">
                <ShieldAlert className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-lg font-serif font-semibold text-foreground">
                  3. Security Vulnerability Reports
                </h2>
                <p className="text-xs font-mono text-muted-foreground">Private Disclosure via GitHub Security Advisories</p>
              </div>
            </div>
            <p className="text-sm text-muted-foreground leading-relaxed font-sans max-w-prose">
              Please do not open public issues for suspected security vulnerabilities. Report security findings privately through GitHub Security Advisories so they can be verified and patched safely before public disclosure.
            </p>
            <a
              href={`${SITE_CONFIG.GITHUB_REPO}/security/advisories`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-muted hover:bg-muted/80 border border-border text-foreground text-xs font-medium font-sans transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span>Open GitHub Security Advisories</span>
              <ExternalLink className="w-3.5 h-3.5 text-muted-foreground" />
            </a>
          </section>

          {/* Helpful Links */}
          <section className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <Link
              href={ROUTES.ABOUT}
              prefetch={false}
              className="p-4 rounded-xl bg-muted/40 hover:bg-muted border border-border transition-colors space-y-1"
            >
              <div className="flex items-center gap-2 text-xs font-mono font-bold text-foreground">
                <BookOpen className="w-3.5 h-3.5 text-primary" />
                <span>About Bookarium</span>
              </div>
              <p className="text-[11px] text-muted-foreground font-sans">
                Mission, reader features, and public archives.
              </p>
            </Link>

            <Link
              href={ROUTES.COPYRIGHT}
              prefetch={false}
              className="p-4 rounded-xl bg-muted/40 hover:bg-muted border border-border transition-colors space-y-1"
            >
              <div className="flex items-center gap-2 text-xs font-mono font-bold text-foreground">
                <Scale className="w-3.5 h-3.5 text-primary" />
                <span>Copyright Policy</span>
              </div>
              <p className="text-[11px] text-muted-foreground font-sans">
                Regional public domain rules &amp; takedown steps.
              </p>
            </Link>

            <Link
              href={ROUTES.PRIVACY}
              prefetch={false}
              className="p-4 rounded-xl bg-muted/40 hover:bg-muted border border-border transition-colors space-y-1"
            >
              <div className="flex items-center gap-2 text-xs font-mono font-bold text-foreground">
                <Lock className="w-3.5 h-3.5 text-primary" />
                <span>Privacy &amp; Erasure</span>
              </div>
              <p className="text-[11px] text-muted-foreground font-sans">
                Data minimization &amp; account deletion details.
              </p>
            </Link>
          </section>
        </div>
      </main>

      <Footer />
      <BackToTop />
    </div>
  );
}
