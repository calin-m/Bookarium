'use client';

import React from 'react';
import { motion, type HTMLMotionProps } from 'framer-motion';
import { fadeInVariants } from './motion-config';

export interface MotionRevealProps extends HTMLMotionProps<'div'> {
  children: React.ReactNode;
  delay?: number;
  className?: string;
  staggerChild?: boolean;
  disabled?: boolean;
}

export const MotionReveal: React.FC<MotionRevealProps> = ({
  children,
  delay = 0,
  className = '',
  staggerChild = false,
  disabled = false,
  ...props
}) => {
  if (staggerChild) {
    return (
      <motion.div
        variants={fadeInVariants}
        initial={disabled ? false : undefined}
        className={className}
        {...props}
      >
        {children}
      </motion.div>
    );
  }

  const resolvedVariants =
    delay > 0
      ? {
          ...fadeInVariants,
          visible: {
            ...fadeInVariants.visible,
            transition: {
              ...fadeInVariants.visible.transition,
              delay,
            },
          },
        }
      : fadeInVariants;

  return (
    <motion.div
      variants={resolvedVariants}
      initial={disabled ? false : 'hidden'}
      animate="visible"
      className={className}
      {...props}
    >
      {children}
    </motion.div>
  );
};

