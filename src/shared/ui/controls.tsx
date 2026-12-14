// Abyss design-system controls (Figma: Foundations + "09 · Settings · Components").
// Token-only colors; see src/styles/themes.css.
import React, { type ButtonHTMLAttributes, type ReactNode, type SelectHTMLAttributes } from 'react';

const cx = (...c: Array<string | false | null | undefined>) => c.filter(Boolean).join(' ');

type ButtonKind = 'primary' | 'glass' | 'danger';
const BUTTON: Record<ButtonKind, string> = {
  primary: 'bg-accent-grad text-on-accent shadow-[0_6px_20px_-6px_rgb(var(--accent-blue)/0.6)] hover:brightness-110',
  glass: 'bg-surface-2/70 text-fg border border-white/10 backdrop-blur hover:bg-surface-3/80',
  danger: 'bg-danger text-on-accent shadow-[0_6px_20px_-6px_rgb(var(--status-danger)/0.6)] hover:brightness-110'
};

export function Button({ kind = 'primary', className, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { kind?: ButtonKind }) {
  return (
    <button type="button" {...rest}
      className={cx('inline-flex items-center justify-center gap-2 h-10 px-4 rounded-xl text-sm font-semibold transition disabled:opacity-50 disabled:pointer-events-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-glow', BUTTON[kind], className)} />
  );
}

export function IconButton({ label, active = false, className, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string; active?: boolean }) {
  return (
    <button type="button" aria-label={label} title={label} aria-pressed={active || undefined} {...rest}
      className={cx('inline-flex items-center justify-center w-10 h-10 rounded-xl transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-glow',
        active ? 'bg-accent-grad text-on-accent' : 'bg-surface-2/70 text-fg-muted border border-white/5 hover:text-fg hover:bg-surface-3', className)} />
  );
}

export function Toggle({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} disabled={disabled} onClick={() => onChange(!checked)}
      className={cx('relative inline-flex shrink-0 w-[46px] h-[26px] rounded-full p-[3px] transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-glow disabled:opacity-50',
        checked ? 'bg-accent-grad shadow-[0_2px_14px_-2px_rgb(var(--accent-blue)/0.45)]' : 'bg-surface-3 border border-line')}>
      <span className={cx('block w-5 h-5 rounded-full transition-transform', checked ? 'translate-x-5 bg-white' : 'bg-fg-muted')} />
    </button>
  );
}

export function Select({ icon, className, children, ...rest }: SelectHTMLAttributes<HTMLSelectElement> & { icon?: ReactNode }) {
  return (
    <div className={cx('relative flex items-center h-11 rounded-xl bg-surface-2 border border-line focus-within:border-glow', className)}>
      {icon && <span className="pl-3.5 text-accent-ice flex">{icon}</span>}
      <select {...rest} className="appearance-none w-full h-full bg-transparent pl-3 pr-9 text-sm font-medium text-fg outline-none truncate [&>option]:bg-surface-1">
        {children}
      </select>
      <svg className="absolute right-3 w-4 h-4 text-fg-muted pointer-events-none" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
    </div>
  );
}

export function Slider({ label, value, onChange, min = 0, max = 100, step = 1, format = (v: number) => `${v}%` }:
  { label: string; value: number; onChange: (v: number) => void; min?: number; max?: number; step?: number; format?: (v: number) => string }) {
  const pct = ((value - min) / (max - min)) * 100;
  return (
    <label className="block">
      <span className="flex justify-between text-[13px] mb-2"><span className="font-medium text-fg">{label}</span><span className="font-semibold text-accent-ice">{format(value)}</span></span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))}
        className="w-full h-1.5 rounded-full appearance-none cursor-pointer [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-3.5 [&::-webkit-slider-thumb]:h-3.5 [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-white [&::-webkit-slider-thumb]:shadow-[0_0_0_3px_rgb(var(--accent-blue)/0.35),0_0_10px_rgb(var(--accent-cyan)/0.6)] [&::-moz-range-thumb]:w-3.5 [&::-moz-range-thumb]:h-3.5 [&::-moz-range-thumb]:border-0 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:bg-white"
        style={{ accentColor: 'rgb(var(--accent-blue))', background: `linear-gradient(90deg, rgb(var(--accent-blue)), rgb(var(--accent-cyan)) ${pct}%, rgb(var(--surface-3)) ${pct}%)` }} />
    </label>
  );
}

export function Segmented<T extends string>({ options, value, onChange, label }: { options: ReadonlyArray<{ value: T; label: string }>; value: T; onChange: (v: T) => void; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex gap-1 p-1 rounded-xl bg-surface-2 border border-line"
      onKeyDown={(e) => {
        const i = options.findIndex((o) => o.value === value);
        const d = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
        if (d) { e.preventDefault(); onChange(options[(i + d + options.length) % options.length]!.value); }
      }}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button key={o.value} type="button" role="radio" aria-checked={on} tabIndex={on ? 0 : -1} onClick={() => onChange(o.value)}
            className={cx('flex-1 px-3.5 py-2 rounded-[9px] text-[13px] transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-glow',
              on ? 'font-semibold text-on-accent bg-gradient-to-br from-accent-blue to-accent-indigo shadow-[0_2px_12px_-2px_rgb(var(--accent-blue)/0.4)]' : 'font-medium text-fg-muted hover:text-fg')}>
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

type ChipTone = 'accent' | 'online' | 'warn' | 'danger';
const CHIP: Record<ChipTone, string> = {
  accent: 'text-accent-cyan bg-accent-cyan/10 border-accent-cyan/35',
  online: 'text-online bg-online/10 border-online/35',
  warn: 'text-warn bg-warn/10 border-warn/35',
  danger: 'text-danger bg-danger/10 border-danger/35'
};

export function Chip({ tone = 'accent', dot = false, children }: { tone?: ChipTone; dot?: boolean; children: ReactNode }) {
  return (
    <span className={cx('inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-semibold', CHIP[tone])}>
      {dot && <span className="w-1.5 h-1.5 rounded-full bg-current" />}{children}
    </span>
  );
}

export function GlassPanel({ className, children, as: Tag = 'div', ...rest }: React.HTMLAttributes<HTMLElement> & { as?: 'div' | 'section' | 'aside' | 'nav' }) {
  return <Tag {...rest} className={cx('bg-surface-1/55 border border-white/[0.08] backdrop-blur-xl rounded-3xl', className)}>{children}</Tag>;
}
