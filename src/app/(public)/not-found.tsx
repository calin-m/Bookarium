import React from 'react';

/**
 * @module src/app/(public)/not-found
 * @scope Editorial `rounded-3xl` 404 Not Found boundary for `(public)` discovery hubs linking back to `/genres` and `/`.
 */
import Link from 'next/link';
import { Button } from '@/components/ui/Button';
import { AmbientSanctuaryGlow } from '@/components/ui/AmbientSanctuaryGlow';
import { BookOpen, Compass } from 'lucide-react';
import { ROUTES } from '@/config/routes';

export default function PublicNotFound() {
  return (
    <div className="min-h-[75vh] flex items-center justify-center p-6 text-foreground">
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
          <Link href={ROUTES.GENRES} prefetch={false} className="w-full sm:w-auto">
            <Button variant="primary" className="w-full gap-2">
              <Compass className="w-4 h-4" />
              Browse Genres
            </Button>
          </Link>
          <Link href={ROUTES.CATALOG} prefetch={false} className="w-full sm:w-auto">
            <Button variant="outline" className="w-full gap-2">
              <BookOpen className="w-4 h-4" />
              Explore Catalog
            </Button>
          </Link>
        </div>
      </div>
    </div>
  );
}
