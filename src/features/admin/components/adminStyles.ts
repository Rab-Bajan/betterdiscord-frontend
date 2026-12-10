// Az admin menü közös stílusai.
import type { CSSProperties } from 'react';

export const card: CSSProperties = { background: 'rgb(var(--surface-1)/0.55)', border: '1px solid rgb(255 255 255/0.08)' };
export const inputCls = 'px-2.5 py-1.5 rounded-lg text-sm outline-none text-fg w-full min-w-0';
export const inputStyle: CSSProperties = { background: 'rgb(var(--surface-2)/0.7)', border: '1px solid rgb(255 255 255/0.1)' };
export const btnCls = 'px-3 py-2 min-h-[36px] rounded-lg text-xs font-bold transition active:scale-95 flex-shrink-0';
export const btnStyle: CSSProperties = { background: 'rgb(var(--status-warn))', color: 'rgb(var(--bg-void))' };

/** A status line under an admin form. */
export interface AdminMessage {
  text: string;
  ok: boolean;
}
