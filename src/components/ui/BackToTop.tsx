'use client';

import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import { ArrowUp } from 'lucide-react';
import { motionTokens } from '@/components/motion/motion-config';
import { resolveAccessibleScrollBehavior } from '@/lib/scroll-utils';

export interface BackToTopProps {
  threshold?: number;
  className?: string;
}

export const BackToTop: React.FC<BackToTopProps> = ({
  threshold = 300,
  className = '',
}) => {
  const shouldReduceMotion = useReducedMotion();
  const [isVisible, setIsVisible] = useState(false);

  useEffect(() => {
    const onScroll = () => {
      const shouldShow = window.scrollY > threshold;
      setIsVisible((prev) => (prev !== shouldShow ? shouldShow : prev));
    };

    onScroll();

    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
    };
  }, [threshold]);

  const scrollToTop = () => {
    window.scrollTo({
      top: 0,
      behavior: resolveAccessibleScrollBehavior('smooth'),
    });
  };

  return (
    <AnimatePresence>
      {isVisible && (
        <motion.button
          type="button"
          onClick={scrollToTop}
          initial={shouldReduceMotion ? { opacity: 1 } : { opacity: 0, scale: 0.8, y: 10 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.8, y: 10 }}
          transition={
            shouldReduceMotion
              ? { duration: 0 }
              : { duration: motionTokens.duration.fast, ease: motionTokens.ease.smooth }
          }
          className={`fixed bottom-[calc(5rem+env(safe-area-inset-bottom,0px))] right-4 sm:bottom-[calc(1.5rem+env(safe-area-inset-bottom,0px))] sm:right-6 z-40 p-3 rounded-full bg-card hover:bg-muted text-foreground border border-border shadow-booksaw hover:shadow-booksaw-hover transition-colors active:scale-95 group cursor-pointer focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary ${className}`}
          aria-label="Back to top"
          title="Back to top"
          data-testid="back-to-top-btn"
        >
          <ArrowUp className="w-5 h-5 text-primary group-hover:-translate-y-0.5 transition-transform motion-reduce:transition-none motion-reduce:transform-none" />
        </motion.button>
      )}
    </AnimatePresence>
  );
};