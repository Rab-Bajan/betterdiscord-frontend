// Az admin menü közös stílusai (Abyss tokenek).
import type { CSSProperties } from 'react';

export const card: CSSProperties = { background: 'rgb(var(--surface-1)/0.55)', border: '1px solid rgb(255 255 255/0.08)' };
export const inputCls = 'px-2.5 py-1.5 rounded-lg text-sm outline-none text-fg w-full min-w-0 focus:border-glow';
export const inputStyle: CSSProperties = { background: 'rgb(var(--surface-2)/0.7)', border: '1px solid rgb(255 255 255/0.1)' };
export const btnCls = 'px-3 py-2 min-h-[36px] rounded-lg text-xs font-bold transition active:scale-95 flex-shrink-0 bg-accent-grad text-on-accent hover:brightness-110 disabled:opacity-50';

/** A status line under an admin form. */
export interface AdminMessage {
  text: string;
  ok: boolean;
}

export const fmtDateTime = (ms: number | null | undefined): string =>
  ms ? new Date(ms).toLocaleString('hu-HU', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }) : '–';
