import { useEffect, useState } from 'react';

/**
 * The current time, kept in state so render stays pure, and refreshed every `everyMs`.
 * Use it instead of calling Date.now() while rendering.
 */
export function useNow(everyMs = 30_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const h = setInterval(() => setNow(Date.now()), everyMs);
    return () => clearInterval(h);
  }, [everyMs]);
  return now;
}
