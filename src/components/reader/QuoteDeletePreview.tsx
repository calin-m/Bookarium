import React from 'react';
import { cn } from '@/lib/utils';

export interface QuoteDeletePreviewProps {
  selectedText: string;
  note?: string | null;
  className?: string;
  borderClassName?: string;
}

export const QuoteDeletePreview: React.FC<QuoteDeletePreviewProps> = ({
  selectedText,
  note,
  className,
  borderClassName,
}) => {
  return (
    <div className={cn('mt-2 p-3 rounded-lg bg-muted/40 border border-border text-xs', className)}>
      <p className="font-serif italic text-inherit opacity-90 line-clamp-3">
        &ldquo;{selectedText}&rdquo;
      </p>
      {note && (
        <p className={cn('mt-1.5 pt-1.5 border-t border-border font-sans opacity-80 line-clamp-2', borderClassName)}>
          <span className="font-mono text-[10px] uppercase text-primary mr-1">Note:</span>
          {note}
        </p>
      )}
    </div>
  );
};
