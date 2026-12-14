// Shared game entry layout (Abyss "Game Hub"): header + 338px glass cards + primary CTA.
import type { ReactNode } from 'react';
import { ArrowRight, X } from 'lucide-react';
import { Chip } from '../../../../shared/ui/controls';

type Tone = 'accent' | 'online' | 'warn' | 'danger';

export function GameHubShell({ children }: { children: ReactNode }) {
  return (
    <div className="relative flex-1 min-h-0 overflow-y-auto bg-void">
      <div className="pointer-events-none absolute -top-40 left-1/4 w-[520px] h-[420px] rounded-full bg-accent-blue/15 blur-[120px]" />
      <div className="relative max-w-[1100px] mx-auto px-4 py-5 md:px-8 md:py-8 space-y-6">{children}</div>
    </div>
  );
}

export function GameHubHeader({ icon, title, subtitle, players, status, actions, onClose }: {
  icon: ReactNode; title: string; subtitle?: string; players?: number;
  status?: { label: string; tone?: Tone }; actions?: ReactNode; onClose?: () => void;
}) {
  return (
    <header className="flex flex-wrap items-center gap-4">
      <span className="w-12 h-12 md:w-14 md:h-14 shrink-0 rounded-2xl bg-accent-blue/15 border border-accent-blue/30 text-accent-cyan flex items-center justify-center text-2xl shadow-[0_6px_24px_-8px_rgb(var(--accent-blue)/0.6)]">{icon}</span>
      <div className="min-w-0 flex-1 basis-48">
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="text-2xl md:text-[28px] font-bold tracking-tight text-fg leading-tight">{title}</h1>
          {status && <Chip tone={status.tone ?? 'accent'} dot>{status.label}</Chip>}
        </div>
        <p className="mt-1 text-[13px] text-fg-muted">
          {players !== undefined && <span className="text-fg font-semibold">{players} játékos</span>}
          {players !== undefined && subtitle && <span className="text-fg-faint"> · </span>}
          {subtitle}
        </p>
      </div>
      {(actions || onClose) && (
        <div className="flex items-center gap-2">
          {actions}
          {onClose && (
            <button type="button" onClick={onClose} aria-label="Bezárás" title="Bezárás" className="w-10 h-10 rounded-xl bg-surface-2/70 border border-white/5 text-fg-muted hover:text-fg flex items-center justify-center transition">
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      )}
    </header>
  );
}

export function HubSection({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section>
      <div className="flex items-center justify-between mb-3">
        <h2 className="text-[11px] font-semibold uppercase tracking-[0.18em] text-fg-faint">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

export function HubGrid({ children }: { children: ReactNode }) {
  return <div className="grid gap-4 grid-cols-1 sm:grid-cols-[repeat(auto-fill,minmax(280px,338px))]">{children}</div>;
}

export function HubCard({ icon, title, desc, meta, active, onClick, footer = 'Megnyitás', disabled, children }: {
  icon?: ReactNode; title: ReactNode; desc?: ReactNode; meta?: ReactNode; active?: boolean;
  onClick?: () => void; footer?: string; disabled?: boolean; children?: ReactNode;
}) {
  return (
    <div className={`flex flex-col rounded-2xl p-5 backdrop-blur-xl border transition ${active
      ? 'bg-accent-blue/15 border-accent-blue/60 shadow-[0_0_0_1px_rgb(var(--accent-blue)/0.3),0_10px_30px_-10px_rgb(var(--accent-blue)/0.5)]'
      : 'bg-surface-1/55 border-white/[0.08] hover:border-accent-blue/35'}`}>
      <div className="flex items-start gap-3">
        {icon && <span className="w-10 h-10 shrink-0 rounded-xl bg-accent-blue/15 border border-accent-blue/30 text-accent-cyan flex items-center justify-center text-lg">{icon}</span>}
        <div className="min-w-0 flex-1">
          <div className="text-[15px] font-semibold text-fg truncate">{title}</div>
          {desc && <div className="mt-0.5 text-[13px] text-fg-muted">{desc}</div>}
        </div>
        {meta}
      </div>
      {children && <div className="mt-4">{children}</div>}
      {onClick && (
        <button type="button" onClick={onClick} disabled={disabled}
          className="mt-4 pt-3 border-t border-white/[0.06] flex items-center justify-between text-[13px] font-semibold text-accent-cyan hover:text-accent-ice disabled:opacity-50 disabled:pointer-events-none transition">
          {footer} <ArrowRight className="w-4 h-4" />
        </button>
      )}
    </div>
  );
}
