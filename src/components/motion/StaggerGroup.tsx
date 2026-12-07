'use client';

import React from 'react';
import { motion, type HTMLMotionProps } from 'framer-motion';
import {
  staggerContainerVariants,
  compactStaggerContainerVariants,
} from './motion-config';

export interface StaggerGroupProps extends HTMLMotionProps<'div'> {
  children: React.ReactNode;
  className?: string;
  disabled?: boolean;
  compact?: boolean;
}

export const StaggerGroup: React.FC<StaggerGroupProps> = ({
  children,
  className = '',
  disabled = false,
  compact = false,
  ...props
}) => {
  return (
    <motion.div
      variants={compact ? compactStaggerContainerVariants : staggerContainerVariants}
      initial={disabled ? false : 'hidden'}
      animate="visible"
      className={className}
      {...props}
    >
      {children}
    </motion.div>
  );
};

