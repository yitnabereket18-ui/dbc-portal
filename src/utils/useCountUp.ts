import { useEffect, useRef, useState } from 'react';

export function useCountUp(target: number, durationMs = 680): number {
  const [displayValue, setDisplayValue] = useState<number>(target);
  const previousRef = useRef<number>(0);
  const firstMountRef = useRef<boolean>(true);

  useEffect(() => {
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (prefersReducedMotion || !Number.isFinite(target)) {
      previousRef.current = target;
      setDisplayValue(target);
      firstMountRef.current = false;
      return;
    }

    const from = firstMountRef.current ? 0 : previousRef.current;
    firstMountRef.current = false;

    if (from === target) {
      setDisplayValue(target);
      return;
    }

    let frameId = 0;
    let startTime: number | null = null;

    const tick = (now: number) => {
      if (startTime === null) startTime = now;
      const elapsed = now - startTime;
      const progress = Math.min(1, elapsed / durationMs);
      const eased = 1 - Math.pow(1 - progress, 3);
      const current = from + (target - from) * eased;

      previousRef.current = current;
      setDisplayValue(current);

      if (progress < 1) {
        frameId = requestAnimationFrame(tick);
      } else {
        previousRef.current = target;
        setDisplayValue(target);
      }
    };

    frameId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frameId);
  }, [target, durationMs]);

  return displayValue;
}
