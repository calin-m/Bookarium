'use client';

import { useState, useEffect, useCallback } from 'react';

/**
 * Shared 1-second countdown hook (e.g., for email verification / password-reset resend cooldowns)
 * with automatic `clearInterval` cleanup on completion or component unmount.
 */
export function useCooldownTimer(initialSeconds = 0) {
  const [secondsLeft, setSecondsLeft] = useState<number>(
    initialSeconds > 0 ? Math.floor(initialSeconds) : 0
  );

  const isActive = secondsLeft > 0;

  useEffect(() => {
    if (!isActive) return;
    const timer = setInterval(() => {
      setSecondsLeft((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [isActive]);

  const startCooldown = useCallback((seconds: number) => {
    setSecondsLeft(seconds > 0 ? Math.floor(seconds) : 0);
  }, []);

  const resetCooldown = useCallback(() => {
    setSecondsLeft(0);
  }, []);

  return {
    secondsLeft,
    startCooldown,
    resetCooldown,
  };
}
