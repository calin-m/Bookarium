'use client';

/**
 * @module src/components/compendium/CompendiumAcademicCitations
 * @scope Academic citations panel (`data-testid="dossier-citations"`) for `CompendiumBookDossier` generating canonical MLA, APA, Chicago, and BibTeX citations with timed clipboard copy feedback via `useCopyFeedback`.
 * @invariant Derive canonical URLs strictly from `SITE_CONFIG.SITE_URL` + `ROUTES.READ(book.id)`, clear transient `"Copied"` feedback when switching citation styles, and clean up clipboard timers automatically via `useCopyFeedback`.
 * @rationale Encapsulating citation style selection and clipboard acknowledgment trims ~95 lines from `CompendiumBookDossier` and replaces its manual timeout ref with the shared `useCopyFeedback` hook.
 * @adr ADR-036, ADR-080, ADR-093
 */

import React, { useMemo, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import type { CatalogBook } from '@/types/book.types';
import { ROUTES } from '@/config/routes';
import { SITE_CONFIG } from '@/config/site-config';
import { useCopyFeedback } from '@/hooks/useCopyFeedback';
import { buildAcademicCitations, type AcademicCitations } from '@/lib/compendium-utils';

type CitationStyle = keyof AcademicCitations;

const CITATION_TABS: ReadonlyArray<{ id: CitationStyle; label: string }> = [
  { id: 'mla', label: 'MLA' },
  { id: 'apa', label: 'APA' },
  { id: 'chicago', label: 'Chicago' },
  { id: 'bibtex', label: 'BibTeX' },
];

export interface CompendiumAcademicCitationsProps {
  book: CatalogBook;
}

export const CompendiumAcademicCitations: React.FC<CompendiumAcademicCitationsProps> = ({
  book,
}) => {
  const [citationStyle, setCitationStyle] = useState<CitationStyle>('mla');
  const { copiedKey, setCopiedKey, copyWithFeedback } = useCopyFeedback<'citation'>(1800);
  const copiedCitation = copiedKey === 'citation';

  const citations = useMemo(() => {
    const canonicalUrl = `${SITE_CONFIG.SITE_URL}${ROUTES.READ(book.id)}`;
    return buildAcademicCitations(book, canonicalUrl);
  }, [book]);

  const handleCopyCitation = () => {
    copyWithFeedback('citation', citations[citationStyle]);
  };

  return (
    <section className="space-y-3 border-t border-border pt-4" data-testid="dossier-citations">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <h2 className="text-xs font-mono uppercase tracking-widest text-muted-foreground font-semibold">
          Academic Citations
        </h2>
        <div className="flex items-center gap-1" role="group" aria-label="Citation format">
          {CITATION_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              aria-pressed={citationStyle === tab.id}
              onClick={() => {
                setCitationStyle(tab.id);
                setCopiedKey(null);
              }}
              className={`px-2 py-1 rounded text-[10px] font-mono uppercase font-semibold border transition-colors cursor-pointer ${
                citationStyle === tab.id
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'border-border bg-background text-muted-foreground hover:text-foreground'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>
      <div className="rounded-lg border border-border bg-background overflow-hidden">
        <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-border bg-muted/30">
          <span className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground font-semibold">
            {citationStyle.toUpperCase()} Citation
          </span>
          <button
            type="button"
            onClick={handleCopyCitation}
            data-testid="dossier-copy-citation-btn"
            className="inline-flex items-center gap-1 px-2 py-1 rounded border border-border bg-card text-[10px] font-mono uppercase hover:border-primary/50 hover:text-primary transition-colors cursor-pointer"
          >
            {copiedCitation ? (
              <span role="status" aria-live="polite" className="inline-flex items-center gap-1">
                <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400 sepia:text-emerald-300" aria-hidden="true" />
                Copied
              </span>
            ) : (
              <>
                <Copy className="w-3 h-3" />
                Copy
              </>
            )}
          </button>
        </div>
        <pre className="p-3 text-xs font-mono whitespace-pre-wrap break-words text-foreground/90">
          {citations[citationStyle]}
        </pre>
      </div>
    </section>
  );
};
