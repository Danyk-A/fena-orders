import { useEffect, useRef, useState } from 'react';

const TICK_MS = 1000;

/**
 * Milliseconds left until `deadline`, ticking every second.
 * Uses the server's clock (offset measured from `serverTime`) so a wrong clock on the device
 * does not show a misleading countdown. Calls `onElapsed` once when it reaches zero.
 */
export function useCountdown(deadline: string, serverTime: string, onElapsed?: () => void): number {
  const offset = useRef(new Date(serverTime).getTime() - Date.now());
  const [now, setNow] = useState(() => Date.now() + offset.current);
  const left = Math.max(0, new Date(deadline).getTime() - now);
  const elapsed = left === 0;

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now() + offset.current), TICK_MS);
    return () => clearInterval(timer);
  }, []);

  const onElapsedRef = useRef(onElapsed);
  onElapsedRef.current = onElapsed;
  useEffect(() => {
    if (elapsed) onElapsedRef.current?.();
  }, [elapsed]);

  return left;
}
