import React from 'react';

/**
 * @module src/app/(public)/not-found
 * @scope Editorial `rounded-3xl` 404 Not Found boundary for `(public)` discovery hubs linking back to `/genres` and `/`.
 */
import Link from 'next/link';
import { buttonVariants } from '@/components/ui/Button';
import { AmbientSanctuaryGlow } from '@/components/ui/AmbientSanctuaryGlow';
import { BookOpen, Compass } from 'lucide-react';
import { ROUTES } from '@/config/routes';

export default function PublicNotFound() {
  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="min-h-[75vh] flex items-center justify-center p-6 text-foreground focus:outline-hidden"
    >
      <div className="relative overflow-hidden max-w-lg w-full bg-card border border-border rounded-3xl p-8 sm:p-10 text-center space-y-6 shadow-booksaw">
        <AmbientSanctuaryGlow tone="warm" scale="compact" />

        <div className="relative z-10 w-16 h-16 rounded-full bg-primary/10 text-primary flex items-center justify-center mx-auto">
          <Compass className="w-8 h-8 animate-pulse motion-reduce:animate-none" aria-hidden="true" />
        </div>

        <div className="relative z-10 space-y-3">
          <p className="text-xs font-mono uppercase tracking-widest text-primary font-semibold">
            Error 404 &bull; Collection Not Found
          </p>
          <h1 className="text-3xl sm:text-4xl font-serif font-bold text-foreground">
            Lost in the Stacks
          </h1>
          <p className="text-sm text-muted-foreground leading-relaxed">
            The literary collection, author index, or page you seek could not be found in our public domain archive.
          </p>
        </div>

        <div className="relative z-10 flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
          <Link
            href={ROUTES.GENRES}
            prefetch={false}
            className={buttonVariants({
              variant: 'primary',
              isLink: true,
              className: 'w-full sm:w-auto gap-2',
            })}
          >
            <Compass className="w-4 h-4" aria-hidden="true" />
            Browse Genres
          </Link>
          <Link
            href={ROUTES.CATALOG}
            prefetch={false}
            className={buttonVariants({
              variant: 'outline',
              isLink: true,
              className: 'w-full sm:w-auto gap-2',
            })}
          >
            <BookOpen className="w-4 h-4" aria-hidden="true" />
            Explore Catalog
          </Link>
        </div>
      </div>
    </main>
  );
}
