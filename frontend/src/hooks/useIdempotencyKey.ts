import { useRef } from 'react';

/**
 * A key that stays the same across retries of one action (double click, network retry) and is
 * renewed once the action has completed, so the server can de-duplicate.
 */
export function useIdempotencyKey() {
  const ref = useRef(crypto.randomUUID());
  return {
    get key() {
      return ref.current;
    },
    renew() {
      ref.current = crypto.randomUUID();
    },
  };
}
