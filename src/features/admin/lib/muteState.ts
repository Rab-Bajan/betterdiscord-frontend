// A saját némítás (`moderation:muted`) állapota. Modul-szintű tároló, hogy az üzenetíró sáv
// prop-láncolás nélkül olvashassa; a felirat 15 mp-enként frissül, lejáratkor magától törlődik.
import { useSyncExternalStore } from 'react';

const TICK_MS = 15_000;
const subscribers = new Set<() => void>();
let until: number | null = null;
let label: string | null = null;
let ticker: ReturnType<typeof setInterval> | undefined;

const clock = (ms: number) => new Date(ms).toLocaleTimeString('hu-HU', { hour: '2-digit', minute: '2-digit' });

/** "3 perc", "2 óra 5 perc", "1 nap 4 óra". */
export function formatRemaining(ms: number): string {
  const min = Math.max(1, Math.ceil(ms / 60_000));
  const d = Math.floor(min / 1440);
  const h = Math.floor((min % 1440) / 60);
  const m = min % 60;
  if (d) return h ? `${d} nap ${h} óra` : `${d} nap`;
  if (h) return m ? `${h} óra ${m} perc` : `${h} óra`;
  return `${m} perc`;
}

/** The composer's text while muted, or null. */
export const muteLabel = (mutedUntil: number | null, now = Date.now()): string | null =>
  mutedUntil && mutedUntil > now ? `Le vagy némítva még ${formatRemaining(mutedUntil - now)} (eddig: ${clock(mutedUntil)}).` : null;

function refresh(): void {
  const next = muteLabel(until);
  if (!next) { until = null; clearInterval(ticker); ticker = undefined; }
  if (next !== label) { label = next; subscribers.forEach((f) => f()); }
}

/** `moderation:muted`: `null` or a past time lifts it. */
export function setMutedUntil(value: number | null): void {
  until = value;
  clearInterval(ticker);
  ticker = muteLabel(value) ? setInterval(refresh, TICK_MS) : undefined;
  refresh();
}

const subscribe = (f: () => void) => { subscribers.add(f); return () => { subscribers.delete(f); }; };
export const useMuteLabel = (): string | null => useSyncExternalStore(subscribe, () => label);
