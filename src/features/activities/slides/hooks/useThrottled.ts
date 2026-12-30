import { useLayoutEffect, useRef, useState } from 'react';

/** Runs `fn` at most once per `ms` with the latest argument; what still waits is sent on unmount. */
export function useThrottled<A>(fn: (arg: A) => void, ms: number): { call: (arg: A) => void; flush: () => void } {
  const latest = useRef(fn);
  latest.current = fn;
  const [api] = useState(() => {
    let waiting: { arg: A } | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const flush = () => {
      clearTimeout(timer);
      const due = waiting;
      waiting = null;
      if (due) latest.current(due.arg);
    };
    const call = (arg: A) => {
      if (!waiting) timer = setTimeout(flush, ms);
      waiting = { arg };
    };
    return { call, flush };
  });
  // Layout cleanup: runs before the passive one that closes the deck
  useLayoutEffect(() => api.flush, [api]);
  return api;
}
