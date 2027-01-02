'use client';

/**
 * @module src/components/presentation/notebook/NotebookExportModal
 * @scope Client-side export dialog letting scholars download their Commonplace Notebook in Markdown (`.md`), sandboxed standalone HTML (`.html`), or plain text (`.txt`) with explicit opt-in for Fellow Symposium marginalia.
 * @invariant Default format to `'md'`, scope to `'all_personal'`, and `includeFellows` to `false` (hiding the fellow toggle when `fellowAnnotations.length === 0`); seed HTML theme from `useThemeStore`; never perform network calls; and report download completion via `role="status"`.
 * @rationale Keeping export controls in a dedicated modal prevents header clutter in `NotebookView` while guaranteeing zero accidental inclusion of another scholar's marginalia.
 * @adr ADR-072, ADR-080, ADR-089
 */

import React, { useMemo, useState } from 'react';
import { Download, FileText, Globe, FileCode2, CheckCircle2 } from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { useThemeStore } from '@/stores/useThemeStore';
import type { Annotation, FellowAnnotation } from '@/stores/useAnnotationStore';
import { formatFellowScholarLabel } from '@/stores/useFellowshipStore';
import { isFellowAnnotation } from '@/lib/reader-annotator';
import {
  exportNotebookFile,
  type NotebookExportFormat,
  type NotebookExportItem,
  type NotebookExportScope,
} from '@/lib/notebook-export';
import type { ResolvedNotebookBookDetails } from '@/hooks/useNotebookMetadataResolver';

export interface NotebookExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  annotations: Annotation[];
  fellowAnnotations: FellowAnnotation[];
  filteredAnnotations: Array<Annotation | FellowAnnotation>;
  hasActiveFilters: boolean;
  resolveBookDetails: (ann: Annotation | FellowAnnotation) => ResolvedNotebookBookDetails;
}

const FORMAT_OPTIONS: ReadonlyArray<{
  value: NotebookExportFormat;
  label: string;
  description: string;
  icon: React.FC<{ className?: string }>;
}> = [
  {
    value: 'md',
    label: 'Markdown (.md)',
    description: 'Best for Obsidian, Notion, and plain-text note archives.',
    icon: FileCode2,
  },
  {
    value: 'html',
    label: 'Standalone HTML (.html)',
    description: 'Single offline file with built-in Day, Sepia, and Dark themes.',
    icon: Globe,
  },
  {
    value: 'txt',
    label: 'Plain Text (.txt)',
    description: 'Universal archival citations with zero markup.',
    icon: FileText,
  },
];

export const NotebookExportModal: React.FC<NotebookExportModalProps> = ({
  isOpen,
  onClose,
  annotations,
  fellowAnnotations,
  filteredAnnotations,
  hasActiveFilters,
  resolveBookDetails,
}) => {
  const theme = useThemeStore((s) => s.theme);
  const [format, setFormat] = useState<NotebookExportFormat>('md');
  const [scope, setScope] = useState<NotebookExportScope>('all_personal');
  const [includeFellows, setIncludeFellows] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const effectiveScope: NotebookExportScope = hasActiveFilters ? scope : 'all_personal';

  const exportItems: NotebookExportItem[] = useMemo(() => {
    const sourceList: Array<Annotation | FellowAnnotation> =
      effectiveScope === 'filtered'
        ? filteredAnnotations
        : includeFellows
          ? [...annotations, ...fellowAnnotations]
          : annotations;

    return sourceList.map((ann) => {
      const details = resolveBookDetails(ann);
      const isFellow = isFellowAnnotation(ann);
      return {
        id: ann.id,
        bookId: ann.bookId,
        bookTitle: details.title,
        bookAuthor: details.author,
        chapterIndex: ann.chapterIndex,
        chapterPage: ann.chapterPage,
        selectedText: ann.selectedText,
        color: ann.color,
        note: ann.note,
        createdAt: ann.createdAt,
        isFellow,
        fellowLabel: isFellow
          ? formatFellowScholarLabel(ann.fellowDisplayName, ann.fellowUsername)
          : undefined,
      };
    });
  }, [
    annotations,
    fellowAnnotations,
    filteredAnnotations,
    effectiveScope,
    includeFellows,
    resolveBookDetails,
  ]);

  const previewStats = useMemo(() => {
    const visible = exportItems.filter((item) => (includeFellows ? true : !item.isFellow));
    const volumes = new Set(visible.map((item) => item.bookId));
    return {
      highlightCount: visible.length,
      volumeCount: volumes.size,
    };
  }, [exportItems, includeFellows]);

  const handleClose = () => {
    setStatusMessage(null);
    onClose();
  };

  const handleExport = () => {
    const result = exportNotebookFile(exportItems, {
      format,
      includeFellows,
      theme,
    });
    setStatusMessage(
      `Exported ${result.highlightCount} highlight${result.highlightCount === 1 ? '' : 's'} to ${result.filename}.`
    );
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      title="Export Commonplace Notebook"
      maxWidth="md"
      testId="notebook-export-modal"
    >
      <div className="p-4 sm:p-6 space-y-5 overflow-y-auto">
        <p className="text-sm text-muted-foreground leading-relaxed">
          Download a read-only offline copy of your highlights and reflections. Exports are generated locally in your browser with zero uploads.
        </p>

        {/* Format Selection */}
        <fieldset className="space-y-2">
          <legend className="text-xs font-mono uppercase tracking-wider text-muted-foreground mb-1">
            Export Format
          </legend>
          <div className="space-y-2">
            {FORMAT_OPTIONS.map((opt) => {
              const Icon = opt.icon;
              const isSelected = format === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => {
                    setFormat(opt.value);
                    setStatusMessage(null);
                  }}
                  aria-pressed={isSelected}
                  data-testid={`notebook-export-format-${opt.value}`}
                  className={`w-full text-left flex items-start gap-3 p-3 rounded-xl border transition-colors cursor-pointer ${
                    isSelected
                      ? 'border-primary bg-primary/5 text-foreground'
                      : 'border-border bg-card hover:border-primary/40 text-foreground'
                  }`}
                >
                  <Icon className={`w-4 h-4 mt-0.5 shrink-0 ${isSelected ? 'text-primary' : 'text-muted-foreground'}`} />
                  <div className="min-w-0">
                    <div className="text-sm font-medium">{opt.label}</div>
                    <div className="text-xs text-muted-foreground">{opt.description}</div>
                  </div>
                </button>
              );
            })}
          </div>
        </fieldset>

        {/* Scope Selection (shown only when active Notebook filters exist) */}
        {hasActiveFilters && (
          <fieldset className="space-y-2">
            <legend className="text-xs font-mono uppercase tracking-wider text-muted-foreground mb-1">
              Highlights Scope
            </legend>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                aria-pressed={effectiveScope === 'all_personal'}
                onClick={() => {
                  setScope('all_personal');
                  setStatusMessage(null);
                }}
                className={`p-2.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                  effectiveScope === 'all_personal'
                    ? 'border-primary bg-primary/5 text-primary'
                    : 'border-border bg-card text-muted-foreground hover:text-foreground'
                }`}
              >
                All Personal Highlights
              </button>
              <button
                type="button"
                aria-pressed={effectiveScope === 'filtered'}
                onClick={() => {
                  setScope('filtered');
                  setStatusMessage(null);
                }}
                className={`p-2.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                  effectiveScope === 'filtered'
                    ? 'border-primary bg-primary/5 text-primary'
                    : 'border-border bg-card text-muted-foreground hover:text-foreground'
                }`}
              >
                Current Filtered View
              </button>
            </div>
          </fieldset>
        )}

        {/* Opt-in Fellow Symposium Marginalia */}
        {fellowAnnotations.length > 0 && (
          <label className="flex items-start gap-2.5 p-3 rounded-xl border border-border bg-muted/30 cursor-pointer">
            <input
              type="checkbox"
              checked={includeFellows}
              onChange={(e) => {
                setIncludeFellows(e.target.checked);
                setStatusMessage(null);
              }}
              data-testid="notebook-export-include-fellows"
              className="mt-0.5 accent-primary"
            />
            <span className="text-xs text-foreground leading-relaxed">
              <span className="font-medium block">Include Fellow Symposium Marginalia</span>
              <span className="text-muted-foreground">
                Off by default so personal archives only contain your own highlights.
              </span>
            </span>
          </label>
        )}

        {/* Preview Summary */}
        <div
          data-testid="notebook-export-summary"
          className="text-xs font-mono text-muted-foreground bg-muted/40 border border-border rounded-lg px-3 py-2 flex items-center justify-between"
        >
          <span>Ready to export</span>
          <span className="text-foreground font-medium">
            {previewStats.highlightCount} highlight{previewStats.highlightCount === 1 ? '' : 's'} · {previewStats.volumeCount} volume{previewStats.volumeCount === 1 ? '' : 's'}
          </span>
        </div>

        {previewStats.highlightCount === 0 &&
          !includeFellows &&
          exportItems.some((item) => item.isFellow) && (
            <p
              role="status"
              data-testid="notebook-export-fellows-hint"
              className="text-xs text-amber-800 dark:text-amber-300 sepia:text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded-lg px-3 py-2"
            >
              This filtered view contains Fellow Symposium highlights. Enable &ldquo;Include Fellow Symposium Marginalia&rdquo; above to export them.
            </p>
          )}

        {statusMessage && (
          <div
            role="status"
            data-testid="notebook-export-status"
            className="flex items-center gap-2 text-xs text-success bg-emerald-500/10 border border-emerald-500/30 rounded-lg px-3 py-2"
          >
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{statusMessage}</span>
          </div>
        )}

        <div className="flex items-center justify-end gap-2 pt-1">
          <Button variant="outline" size="sm" onClick={handleClose}>
            Close
          </Button>
          <Button
            variant="primary"
            size="sm"
            onClick={handleExport}
            disabled={previewStats.highlightCount === 0}
            data-testid="notebook-export-download-btn"
            className="gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            Download .{format}
          </Button>
        </div>
      </div>
    </Modal>
  );
};
