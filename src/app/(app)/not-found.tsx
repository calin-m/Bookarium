import React from 'react';

/**
 * @module src/app/(app)/not-found
 * @scope Editorial `rounded-3xl` 404 Not Found boundary with warm `AmbientSanctuaryGlow` illumination and direct navigation back to the public domain catalog.
 */
import Link from 'next/link';
import { buttonVariants } from '@/components/ui/Button';
import { AmbientSanctuaryGlow } from '@/components/ui/AmbientSanctuaryGlow';
import { BookOpen, Library, Compass } from 'lucide-react';
import { ROUTES } from '@/config/routes';

export default function NotFound() {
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
            Error 404 &bull; Volume Not Found
          </p>
          <h1 className="text-3xl sm:text-4xl font-serif font-bold text-foreground">
            Lost in the Stacks
          </h1>
          <blockquote className="italic text-muted-foreground font-serif text-sm sm:text-base border-l-2 border-primary/30 pl-4 py-1 my-4 text-left">
            &ldquo;There are books of which the backs and covers are by far the best parts.&rdquo;
            <span className="block not-italic text-xs font-sans text-muted-foreground/80 mt-1">
              &mdash; Charles Dickens, <em>Oliver Twist</em>
            </span>
          </blockquote>
          <p className="text-sm text-muted-foreground leading-relaxed">
            The volume or manuscript you seek may have been moved, retired, or has not yet entered our public domain sanctuary.
          </p>
        </div>

        <div className="relative z-10 flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
          <Link
            href={ROUTES.CATALOG}
            prefetch={false}
            className={buttonVariants({
              variant: 'primary',
              isLink: true,
              className: 'w-full sm:w-auto gap-2',
            })}
          >
            <BookOpen className="w-4 h-4" aria-hidden="true" />
            Explore Public Catalog
          </Link>
          <Link
            href={ROUTES.BOOKSHELF}
            prefetch={false}
            className={buttonVariants({
              variant: 'outline',
              isLink: true,
              className: 'w-full sm:w-auto gap-2',
            })}
          >
            <Library className="w-4 h-4" aria-hidden="true" />
            My Bookshelf
          </Link>
        </div>
      </div>
    </main>
  );
}

