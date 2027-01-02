'use client';

import React, { useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { Users, BookOpen, Check, Sparkles, UserPlus, ChevronDown } from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { Select } from '@/components/ui/Select';
import { Alert } from '@/components/ui/Alert';
import {
  useFellowshipStore,
  formatFellowScholarLabel,
  type AcceptedFellowSummary,
} from '@/stores/useFellowshipStore';
import { useBookshelfStore } from '@/stores/useBookshelfStore';
import { resolveScholarInitials } from '@/lib/profile-card-export';

export interface SymposiumInviteModalProps {
  isOpen: boolean;
  onClose: () => void;
  bookId?: number;
  bookTitle?: string;
  preselectedFellow?: {
    fellowId: string;
    username: string;
    displayName: string;
  };
  suggestedBooks?: Array<{
    id: number;
    title: string;
  }>;
}

export const SymposiumInviteModal: React.FC<SymposiumInviteModalProps> = ({
  isOpen,
  onClose,
  bookId: initialBookId,
  bookTitle: initialBookTitle,
  preselectedFellow,
  suggestedBooks = [],
}) => {
  const { symposiums, getAcceptedFellows, createSymposiumInvite, inviteFellowByUsername } =
    useFellowshipStore(
      useShallow((s) => ({
        circles: s.circles,
        symposiums: s.symposiums,
        getAcceptedFellows: s.getAcceptedFellows,
        createSymposiumInvite: s.createSymposiumInvite,
        inviteFellowByUsername: s.inviteFellowByUsername,
      }))
    );
  const savedBooks = useBookshelfStore((s) => s.savedBooks);
  const readableSavedBooks = savedBooks.filter(
    (b) => b.content_format !== 'none'
  );
  const suggestedOnlyBooks: Array<{ id: number; title: string }> = [];
  const seenBookIds = new Set(readableSavedBooks.map((b) => b.id));
  for (const sb of suggestedBooks) {
    if (sb && typeof sb.id === 'number' && sb.id > 0 && sb.title?.trim() && !seenBookIds.has(sb.id)) {
      seenBookIds.add(sb.id);
      suggestedOnlyBooks.push({ id: sb.id, title: sb.title.trim() });
    }
  }

  const acceptedFellows: AcceptedFellowSummary[] = getAcceptedFellows();
  const [selectedFellowId, setSelectedFellowId] = useState<string>(
    preselectedFellow?.fellowId || acceptedFellows[0]?.fellowId || ''
  );
  const defaultBookId =
    initialBookId || readableSavedBooks[0]?.id || suggestedOnlyBooks[0]?.id || 1342;
  const [selectedBookId, setSelectedBookId] = useState<number>(defaultBookId);
  const [newFellowHandle, setNewFellowHandle] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [prevIsOpen, setPrevIsOpen] = useState(isOpen);

  if (prevIsOpen !== isOpen) {
    setPrevIsOpen(isOpen);
    if (isOpen) {
      setErrorMsg(null);
      setSuccessMsg(null);
      setNewFellowHandle('');
      setSelectedBookId(defaultBookId);
      setSelectedFellowId(preselectedFellow?.fellowId || acceptedFellows[0]?.fellowId || '');
    }
  }

  const effectiveFellow =
    preselectedFellow ||
    acceptedFellows.find((f) => f.fellowId === selectedFellowId) ||
    acceptedFellows[0];

  const existingPactBookIds = new Set<number>();
  if (effectiveFellow?.fellowId) {
    for (const sym of symposiums) {
      if (sym.host_id === effectiveFellow.fellowId || sym.fellow_id === effectiveFellow.fellowId) {
        existingPactBookIds.add(sym.book_id);
      }
    }
  }

  const candidateBookId = initialBookId ?? selectedBookId;
  const selectedBookObj =
    savedBooks.find((b) => b.id === candidateBookId) ||
    suggestedOnlyBooks.find((b) => b.id === candidateBookId);
  const effectiveBookId = initialBookId ?? selectedBookObj?.id ?? selectedBookId;
  const effectiveBookTitle =
    initialBookTitle || selectedBookObj?.title || `Volume #${effectiveBookId}`;
  const hasExistingPactForSelectedBook = Boolean(
    effectiveFellow?.fellowId && existingPactBookIds.has(effectiveBookId)
  );

  const handleQuickCircleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFellowHandle.trim()) return;
    setIsSubmitting(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    const { error, circle } = await inviteFellowByUsername(newFellowHandle);
    setIsSubmitting(false);
    if (error) {
      setErrorMsg(error.message);
    } else if (circle) {
      setNewFellowHandle('');
      setSuccessMsg(
        `Reader Circle invitation dispatched to @${circle.recipient_username}. Once accepted, you can start a Symposium together.`
      );
    }
  };

  const handleStartSymposium = async () => {
    if (!effectiveFellow) {
      setErrorMsg('Please select or invite a Fellow Scholar first.');
      return;
    }
    setIsSubmitting(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    const { error } = await createSymposiumInvite({
      bookId: effectiveBookId,
      bookTitle: effectiveBookTitle,
      fellowId: effectiveFellow.fellowId,
      fellowUsername: effectiveFellow.username,
      fellowDisplayName: effectiveFellow.displayName,
    });

    setIsSubmitting(false);
    if (error) {
      setErrorMsg(error.message);
    } else {
      setSuccessMsg(
        `Literary Symposium invitation sent to @${effectiveFellow.username} for "${effectiveBookTitle}".`
      );
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Invite Fellow to Literary Symposium"
      maxWidth="lg"
    >
      <div className="p-5 sm:p-6 space-y-4 sm:space-y-5" data-testid="symposium-invite-modal">
        {/* Symposium Volume Card */}
        <div className="p-4 rounded-xl bg-primary/5 border border-border flex items-start gap-3.5 shadow-xs">
          <div className="w-9 h-9 rounded-xl bg-primary/10 border border-border text-primary flex items-center justify-center shrink-0 mt-0.5">
            <BookOpen className="w-4 h-4" />
          </div>
          <div className="min-w-0 flex-1 space-y-1">
            <p className="text-[11px] font-mono uppercase tracking-wider text-muted-foreground font-bold">
              Symposium Volume
            </p>
            {initialBookTitle ? (
              <p
                className="text-sm font-serif font-bold text-foreground truncate"
                title={initialBookTitle}
              >
                {initialBookTitle}
              </p>
            ) : readableSavedBooks.length > 0 || suggestedOnlyBooks.length > 0 ? (
              <Select
                wrapperClassName="mt-1"
                aria-label="Select volume for Symposium"
                value={effectiveBookId}
                onChange={(e) => setSelectedBookId(Number(e.target.value))}
                className="w-full appearance-none py-2 pl-3 pr-8 text-base sm:text-xs font-mono rounded-xl border border-border bg-card text-foreground focus:outline-hidden focus:ring-1 focus:ring-primary/40 transition-colors"
                rightChevron={
                  <ChevronDown className="w-4 h-4 text-muted-foreground pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
                }
              >
                {readableSavedBooks.length > 0 && (
                  <optgroup label="Your Saved Books">
                    {readableSavedBooks.map((book) => (
                      <option key={`saved-${book.id}`} value={book.id}>
                        {existingPactBookIds.has(book.id)
                          ? `${book.title} (Already in Symposium)`
                          : book.title}
                      </option>
                    ))}
                  </optgroup>
                )}
                {suggestedOnlyBooks.length > 0 && (
                  <optgroup label="Fellow's Public Shelves">
                    {suggestedOnlyBooks.map((book) => (
                      <option key={`fellow-${book.id}`} value={book.id}>
                        {existingPactBookIds.has(book.id)
                          ? `${book.title} (Already in Symposium)`
                          : book.title}
                      </option>
                    ))}
                  </optgroup>
                )}
              </Select>
            ) : (
              <div className="space-y-0.5">
                <p className="text-sm font-serif font-bold text-foreground">
                  Pride and Prejudice (#1342)
                </p>
                <p className="text-[11px] font-sans text-muted-foreground">
                  No saved volumes on your shelf yet — defaulting to Pride and Prejudice (#1342).
                </p>
              </div>
            )}
          </div>
        </div>

        {/* Select Fellow Scholar */}
        {preselectedFellow ? (
          <div className="p-4 rounded-xl border border-border bg-muted/20 flex items-center justify-between gap-3 shadow-xs">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-amber-500/20 via-primary/15 to-muted/40 border border-border text-primary flex items-center justify-center font-serif font-bold text-sm shrink-0 select-none">
                {resolveScholarInitials(preselectedFellow.displayName, preselectedFellow.username)}
              </div>
              <div className="min-w-0 space-y-0.5">
                <p
                  className="text-xs font-serif font-bold text-foreground truncate"
                  title={preselectedFellow.displayName}
                >
                  {preselectedFellow.displayName}
                </p>
                <p className="text-[11px] font-mono text-muted-foreground truncate">
                  @{preselectedFellow.username}
                </p>
              </div>
            </div>
            <span className="text-[10px] font-mono uppercase px-2.5 py-1 rounded-full bg-primary/10 text-primary border border-border font-bold shrink-0">
              Fellow Scholar
            </span>
          </div>
        ) : acceptedFellows.length > 0 ? (
          <div className="space-y-1.5">
            <label
              htmlFor="symposium-fellow-select"
              className="block text-xs font-mono font-bold text-foreground uppercase tracking-wider"
            >
              Choose Fellow Scholar from Reader Circle
            </label>
            <Select
              id="symposium-fellow-select"
              value={effectiveFellow?.fellowId || ''}
              onChange={(e) => setSelectedFellowId(e.target.value)}
              className="w-full appearance-none py-2 pl-3 pr-8 text-xs font-mono rounded-xl border border-border bg-card text-foreground focus:outline-hidden focus:ring-1 focus:ring-primary/40 transition-colors"
              rightChevron={
                <ChevronDown className="w-4 h-4 text-muted-foreground pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
              }
            >
              {acceptedFellows.map((f) => (
                <option key={f.fellowId} value={f.fellowId}>
                  {formatFellowScholarLabel(f.displayName, f.username)}
                </option>
              ))}
            </Select>
          </div>
        ) : (
          <form onSubmit={handleQuickCircleInvite} className="space-y-2.5 p-4 rounded-xl border border-border bg-muted/20">
            <p className="text-xs font-sans text-muted-foreground leading-relaxed">
              Your Reader Circle is currently empty. Invite a companion by their <code className="font-mono text-primary font-bold">@username</code> handle:
            </p>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={newFellowHandle}
                onChange={(e) => setNewFellowHandle(e.target.value)}
                placeholder="@scholar_handle"
                aria-label="Scholar handle to invite"
                className="flex-1 min-w-0 rounded-xl border border-border bg-card px-3 py-2 text-base sm:text-xs font-mono text-foreground focus:outline-hidden focus:ring-1 focus:ring-primary/40"
              />
              <Button
                type="submit"
                variant="outline"
                size="sm"
                disabled={isSubmitting || !newFellowHandle.trim()}
                className="font-mono text-xs uppercase shrink-0"
              >
                <UserPlus className="w-3.5 h-3.5 mr-1.5" />
                <span>Invite</span>
              </Button>
            </div>
          </form>
        )}

        <Alert
          variant="neutral"
          role={null}
          icon={<Sparkles className="w-3.5 h-3.5 text-primary shrink-0 mt-0.5" />}
          className="rounded-xl flex items-start gap-2.5"
        >
          Once accepted, both scholars can view and filter shared marginalia in this volume while keeping all other books private.
        </Alert>

        {hasExistingPactForSelectedBook && !successMsg && (
          <Alert
            variant="warning"
            data-testid="symposium-existing-pact-notice"
            className="rounded-xl flex items-start gap-2"
          >
            A Literary Symposium pact with @{effectiveFellow?.username} for &ldquo;{effectiveBookTitle}&rdquo; already exists.
          </Alert>
        )}

        {errorMsg && (
          <Alert variant="error" className="rounded-xl border-border flex items-start gap-2">
            {errorMsg}
          </Alert>
        )}

        {successMsg && (
          <Alert
            variant="success-token"
            icon={<Check className="w-3.5 h-3.5 shrink-0 mt-0.5" />}
            className="rounded-xl flex items-start gap-2"
          >
            {successMsg}
          </Alert>
        )}

        <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-border">
          <Button variant="outline" size="sm" onClick={onClose} className="font-mono text-xs uppercase">
            Close
          </Button>
          {(preselectedFellow || acceptedFellows.length > 0) && (
            <Button
              variant="primary"
              size="sm"
              onClick={handleStartSymposium}
              disabled={isSubmitting || hasExistingPactForSelectedBook}
              className="font-mono text-xs uppercase"
            >
              <Users className="w-3.5 h-3.5 mr-1.5" />
              <span>Send Symposium Pact</span>
            </Button>
          )}
        </div>
      </div>
    </Modal>
  );
};

