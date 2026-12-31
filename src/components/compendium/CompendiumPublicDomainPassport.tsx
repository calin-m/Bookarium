'use client';

/**
 * @module src/components/compendium/CompendiumPublicDomainPassport
 * @scope Regional-conglomerate 4-rule Public Domain Passport section (`data-testid="dossier-copyright-passport"`) displaying the contributor death-year anchor, `"Your Region"` pill, restriction alert, and collapsible `Covered Countries & Exceptions` chip breakdown.
 * @invariant Derive regional groups directly from `getPassportRegionGroups()`, keep the country breakdown collapsed by default, reset `showPassportCountries` during render whenever `book.id` changes (zero `setState`-in-`useEffect`), and preserve all `dossier-passport-*` and `passport-country-active-*` `data-testid` attributes.
 * @rationale Encapsulating statutory passport computation and collapsible country-group disclosure trims ~165 lines from `CompendiumBookDossier` and makes regional rendering independently testable.
 * @adr ADR-036, ADR-080, ADR-093
 */

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { ChevronDown, ChevronUp, Scale } from 'lucide-react';
import type { CatalogBook } from '@/types/book.types';
import { ROUTES } from '@/config/routes';
import { buildPublicDomainPassport } from '@/lib/compendium-utils';
import { getPassportRegionGroups } from '@/lib/copyright-engine';

export interface CompendiumPublicDomainPassportProps {
  book: CatalogBook;
  country: string;
  isRestricted: boolean;
  restrictionReason?: string;
}

export const CompendiumPublicDomainPassport: React.FC<CompendiumPublicDomainPassportProps> = ({
  book,
  country,
  isRestricted,
  restrictionReason,
}) => {
  const [showPassportCountries, setShowPassportCountries] = useState(false);
  const [prevBookId, setPrevBookId] = useState<number>(book.id);

  if (book.id !== prevBookId) {
    setPrevBookId(book.id);
    setShowPassportCountries(false);
  }

  const passport = useMemo(
    () => buildPublicDomainPassport(book, country),
    [book, country]
  );
  const passportRegionGroups = useMemo(() => getPassportRegionGroups(), []);

  return (
    <section
      className="space-y-3 border-t border-border pt-4"
      data-testid="dossier-copyright-passport"
    >
      <div className="space-y-1">
        <h2 className="text-xs font-mono uppercase tracking-widest text-muted-foreground font-semibold flex items-center gap-1.5">
          <Scale className="w-3.5 h-3.5 text-primary" />
          Public Domain Passport
        </h2>
        {passport.latestDeathYear !== null && (
          <p
            className="text-[11px] font-mono text-muted-foreground"
            data-testid="dossier-passport-anchor"
          >
            Anchor: latest contributor death year{' '}
            <span className="text-foreground font-semibold">
              {passport.latestDeathYear}
            </span>
            {passport.anchorContributorLabel ? ` (${passport.anchorContributorLabel})` : ''}
          </p>
        )}
      </div>

      {isRestricted && restrictionReason && (
        <p className="text-xs text-amber-700 dark:text-amber-400 sepia:text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded-lg p-2.5">
          {restrictionReason}
        </p>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        {passport.entries.map((entry) => (
          <div
            key={entry.rule}
            className={`p-3 rounded-lg border text-xs space-y-1.5 ${
              entry.isUserJurisdiction
                ? 'border-primary/50 bg-primary/5'
                : 'border-border bg-background'
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <span className="font-mono font-semibold text-foreground leading-snug">
                {entry.label}
              </span>
              <span
                className={`text-[10px] font-mono uppercase font-bold shrink-0 ${
                  entry.isAllowed
                    ? 'text-emerald-600 dark:text-emerald-400 sepia:text-emerald-300'
                    : 'text-amber-700 dark:text-amber-400 sepia:text-amber-300'
                }`}
              >
                {entry.isAllowed ? 'Cleared' : 'Restricted'}
              </span>
            </div>

            {entry.isUserJurisdiction && entry.userMembershipLabel && (
              <div className="flex flex-wrap items-center gap-1">
                <span
                  data-testid="dossier-passport-user-region"
                  className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold bg-primary/15 text-primary border border-primary/25"
                >
                  Your Region: {entry.userMembershipLabel}
                </span>
              </div>
            )}

            <p className="text-[11px] text-muted-foreground leading-snug">
              {entry.isAllowed && entry.enteredPublicDomainYear
                ? `Entered public domain in ${entry.enteredPublicDomainYear}`
                : !entry.isAllowed && entry.publicDomainYear
                  ? `Projected public domain: ${entry.publicDomainYear}`
                  : entry.statutoryBasis}
            </p>
          </div>
        ))}
      </div>

      {/* Collapsible Covered Countries & Exceptions Breakdown */}
      <div className="rounded-lg border border-border bg-background overflow-hidden">
        <button
          type="button"
          aria-expanded={showPassportCountries}
          aria-controls="dossier-passport-regions-panel"
          data-testid="dossier-passport-countries-toggle"
          onClick={() => setShowPassportCountries((prev) => !prev)}
          className="w-full flex items-center justify-between gap-2 px-3 py-2 text-left text-[11px] font-mono font-semibold text-muted-foreground hover:text-foreground hover:bg-muted/40 transition-colors cursor-pointer"
        >
          <span>Covered Countries &amp; Exceptions</span>
          {showPassportCountries ? (
            <ChevronUp className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          ) : (
            <ChevronDown className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          )}
        </button>

        {showPassportCountries && (
          <div
            id="dossier-passport-regions-panel"
            data-testid="dossier-passport-regions-panel"
            className="px-3 pb-3 pt-2 border-t border-border space-y-3 text-[11px] max-h-64 overflow-y-auto overscroll-contain"
          >
            {passportRegionGroups.map((group) => (
              <div key={group.id} className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <span className="font-mono font-semibold text-foreground">
                    {group.label}
                    {group.countries.length > 0 ? ` · ${group.countries.length}` : ''}
                  </span>
                  <span className="text-[10px] font-mono text-muted-foreground">
                    {group.ruleLabel}
                  </span>
                </div>
                {group.note && (
                  <p className="text-[10px] font-sans text-muted-foreground leading-snug">
                    {group.note}
                  </p>
                )}
                {group.countries.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {group.countries.map((item) => {
                      const isActiveCountry = item.code === passport.userCountry;
                      return (
                        <span
                          key={`${group.id}-${item.code}`}
                          data-testid={
                            isActiveCountry
                              ? `passport-country-active-${group.id}-${item.code}`
                              : undefined
                          }
                          className={`px-2 py-0.5 rounded-full text-[10px] font-mono border ${
                            isActiveCountry
                              ? 'border-primary/60 bg-primary/15 text-primary font-bold'
                              : 'border-border bg-card text-muted-foreground'
                          }`}
                        >
                          {item.name}
                        </span>
                      );
                    })}
                  </div>
                )}
              </div>
            ))}

            <p className="pt-2 border-t border-border text-[10px] font-sans text-muted-foreground leading-relaxed">
              Special national exceptions (such as France&apos;s wartime prorogations or the UK&apos;s{' '}
              <em>Peter Pan</em> perpetual royalty right) cannot be derived from country codes alone and are governed by our{' '}
              <Link
                href={ROUTES.COPYRIGHT}
                prefetch={false}
                className="text-primary font-medium hover:underline underline-offset-4"
              >
                Copyright &amp; Takedown Policy
              </Link>
              .
            </p>
          </div>
        )}
      </div>
    </section>
  );
};
