'use client';

import React from 'react';
import { Compass, Eye, EyeOff, Flame, Layers, Library, Lock, Sparkles, Target } from 'lucide-react';
import { Switch } from '@/components/ui/Switch';

export interface AccountSanctuaryVisibilityPanelProps {
  isEditing: boolean;
  isPublic: boolean;
  showInDirectory: boolean;
  showStreak: boolean;
  showChallenge: boolean;
  showSavedBooks: boolean;
  showCustomShelves: boolean;
  onToggleIsPublic: (checked: boolean) => void;
  onToggleShowInDirectory: (checked: boolean) => void;
  onToggleShowStreak: (checked: boolean) => void;
  onToggleShowChallenge: (checked: boolean) => void;
  onToggleShowSavedBooks: (checked: boolean) => void;
  onToggleShowCustomShelves: (checked: boolean) => void;
}

export const AccountSanctuaryVisibilityPanel: React.FC<
  AccountSanctuaryVisibilityPanelProps
> = ({
  isEditing,
  isPublic,
  showInDirectory,
  showStreak,
  showChallenge,
  showSavedBooks,
  showCustomShelves,
  onToggleIsPublic,
  onToggleShowInDirectory,
  onToggleShowStreak,
  onToggleShowChallenge,
  onToggleShowSavedBooks,
  onToggleShowCustomShelves,
}) => {
  const visibilityItems = [
    {
      id: 'streak' as const,
      label: 'Reading Streak',
      description: 'Display active reading streak & days',
      checked: showStreak,
      icon: <Flame className="w-3.5 h-3.5 text-amber-500 shrink-0" aria-hidden="true" />,
      onToggle: onToggleShowStreak,
    },
    {
      id: 'challenge' as const,
      label: 'Annual Goal',
      description: 'Display yearly reading goal progress',
      checked: showChallenge,
      icon: <Target className="w-3.5 h-3.5 text-emerald-500 shrink-0" aria-hidden="true" />,
      onToggle: onToggleShowChallenge,
    },
    {
      id: 'saved_books' as const,
      label: 'Saved Works',
      description: 'Display general saved books shelf',
      checked: showSavedBooks,
      icon: <Library className="w-3.5 h-3.5 text-primary shrink-0" aria-hidden="true" />,
      onToggle: onToggleShowSavedBooks,
    },
    {
      id: 'custom_shelves' as const,
      label: 'Custom Shelves',
      description: 'Display public curated bookshelves',
      checked: showCustomShelves,
      icon: <Layers className="w-3.5 h-3.5 text-purple-500 shrink-0" aria-hidden="true" />,
      onToggle: onToggleShowCustomShelves,
    },
  ];

  return (
    <div className="pt-6 border-t border-border space-y-4">
      {isEditing ? (
        <div className="p-4 sm:p-5 rounded-2xl border border-border bg-muted/20 flex items-center justify-between gap-4">
          <div className="space-y-0.5 min-w-0">
            <label
              htmlFor="public-profile-toggle"
              className="text-sm font-serif font-bold text-foreground flex items-center gap-2 cursor-pointer"
            >
              {isPublic ? (
                <Eye className="w-4 h-4 text-success shrink-0" />
              ) : (
                <EyeOff className="w-4 h-4 text-muted-foreground shrink-0" />
              )}
              <span>Enable Public Scholar Profile</span>
            </label>
            <p className="text-xs text-muted-foreground font-sans">
              When disabled, visiting your public URL renders the Private Sanctuary shield.
            </p>
          </div>

          <Switch
            id="public-profile-toggle"
            mode="checkbox"
            checked={isPublic}
            onCheckedChange={onToggleIsPublic}
          />
        </div>
      ) : (
        <div
          data-testid="public-profile-status-indicator"
          className="p-4 sm:p-5 rounded-2xl border border-border bg-muted/20 flex items-center justify-between gap-4"
        >
          <div className="space-y-0.5 min-w-0">
            <div className="text-sm font-serif font-bold text-foreground flex items-center gap-2">
              {isPublic ? (
                <Eye className="w-4 h-4 text-success shrink-0" aria-hidden="true" />
              ) : (
                <EyeOff
                  className="w-4 h-4 text-muted-foreground shrink-0"
                  aria-hidden="true"
                />
              )}
              <span>Public Scholar Profile</span>
            </div>
            <p className="text-xs text-muted-foreground font-sans">
              {isPublic
                ? 'Visible to readers via your public sanctuary link.'
                : 'When disabled, visiting your public URL renders the Private Sanctuary shield.'}
            </p>
          </div>

          <span
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-mono font-bold border shrink-0 whitespace-nowrap ${
              isPublic
                ? 'bg-success/10 text-success border-border'
                : 'bg-muted text-muted-foreground border-border'
            }`}
          >
            {isPublic ? (
              <>
                <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Publicly Visible</span>
              </>
            ) : (
              <>
                <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Private Shield</span>
              </>
            )}
          </span>
        </div>
      )}

      {/* Double-Opt-In Public Scholar Directory Toggle / Indicator */}
      {isEditing ? (
        <div
          className={`p-4 sm:p-5 rounded-2xl border border-border bg-muted/20 flex items-center justify-between gap-4 ${
            !isPublic ? 'opacity-65' : ''
          }`}
        >
          <div className="space-y-0.5 min-w-0">
            <label
              htmlFor="scholar-directory-toggle"
              className="text-sm font-serif font-bold text-foreground flex items-center gap-2 cursor-pointer"
            >
              <Compass
                className={`w-4 h-4 shrink-0 ${
                  isPublic && showInDirectory ? 'text-primary' : 'text-muted-foreground'
                }`}
                aria-hidden="true"
              />
              <span>List in Public Scholar Directory</span>
            </label>
            <p className="text-xs text-muted-foreground font-sans">
              {isPublic
                ? 'Separate opt-in listing showing your display name, @username, favorite book attribution, pinned bookplates, and public shelf count. Free-text bio is omitted from directory cards.'
                : 'Enable Public Scholar Profile above first to opt into the Public Scholar Directory.'}
            </p>
          </div>

          <Switch
            id="scholar-directory-toggle"
            mode="checkbox"
            disabled={!isPublic}
            checked={isPublic && showInDirectory}
            onCheckedChange={onToggleShowInDirectory}
          />
        </div>
      ) : (
        <div
          data-testid="scholar-directory-status-indicator"
          className="p-4 sm:p-5 rounded-2xl border border-border bg-muted/20 flex items-center justify-between gap-4"
        >
          <div className="space-y-0.5 min-w-0">
            <div className="text-sm font-serif font-bold text-foreground flex items-center gap-2">
              <Compass
                className={`w-4 h-4 shrink-0 ${
                  isPublic && showInDirectory ? 'text-primary' : 'text-muted-foreground'
                }`}
                aria-hidden="true"
              />
              <span>Public Scholar Directory</span>
            </div>
            <p className="text-xs text-muted-foreground font-sans">
              {isPublic && showInDirectory
                ? 'Listed in the opt-in Scholar Directory (free-text bio is omitted from grid cards).'
                : 'Not listed in the Scholar Directory. Opt in anytime after enabling your Public Scholar Profile.'}
            </p>
          </div>

          <span
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-mono font-bold border shrink-0 whitespace-nowrap ${
              isPublic && showInDirectory
                ? 'bg-success/10 text-success border-border'
                : 'bg-muted text-muted-foreground border-border'
            }`}
          >
            {isPublic && showInDirectory ? 'Listed' : 'Unlisted'}
          </span>
        </div>
      )}

      <div className="space-y-3">
        <h3 className="text-xs font-mono font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
          <Sparkles className="w-3.5 h-3.5 text-primary" />
          <span>Telemetry & Accomplishment Visibility</span>
        </h3>

        {isEditing ? (
          <div className="space-y-2.5">
            {visibilityItems.map((item) => (
              <label
                key={item.id}
                className="p-3.5 sm:p-4 rounded-xl border border-border bg-card hover:bg-muted/30 transition-colors flex items-start sm:items-center gap-3 cursor-pointer"
              >
                <input
                  type="checkbox"
                  checked={item.checked}
                  onChange={(e) => item.onToggle(e.target.checked)}
                  className="mt-0.5 sm:mt-0 rounded border-border text-primary focus:ring-primary/20 shrink-0"
                />
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-0.5 sm:gap-4 flex-1 min-w-0">
                  <span className="text-xs font-serif font-bold text-foreground flex items-center gap-1.5">
                    {item.icon}
                    <span>{item.label}</span>
                  </span>
                  <p className="text-[11px] text-muted-foreground font-sans leading-tight">
                    {item.description}
                  </p>
                </div>
              </label>
            ))}
          </div>
        ) : (
          <div
            data-testid="sanctuary-visibility-indicators"
            className="grid grid-cols-1 sm:grid-cols-2 gap-2.5"
          >
            {visibilityItems.map((item) => (
              <div
                key={item.id}
                data-testid={`visibility-indicator-${item.id}`}
                className="p-3 sm:p-3.5 rounded-xl border border-border bg-muted/20 flex items-center justify-between gap-3"
              >
                <span className="text-xs font-serif font-bold text-foreground flex items-center gap-2 min-w-0">
                  {item.icon}
                  <span className="truncate">{item.label}</span>
                </span>
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-mono font-semibold border shrink-0 ${
                    item.checked
                      ? 'bg-success/10 text-success border-border'
                      : 'bg-muted text-muted-foreground border-border'
                  }`}
                >
                  {item.checked ? (
                    <>
                      <Eye className="w-3 h-3" aria-hidden="true" />
                      <span>Visible</span>
                    </>
                  ) : (
                    <>
                      <EyeOff className="w-3 h-3" aria-hidden="true" />
                      <span>Hidden</span>
                    </>
                  )}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
