import React from 'react';

export interface RailItem {
  id: string;
  title: string;
  icon: React.ReactNode;
  onClick: () => void;
  active?: boolean;
  /** Red notification dot (e.g. unread DM). */
  dot?: boolean;
  /** Icon color class when not active. */
  tone?: string;
}

// The 76px app rail (desktop: vertical column; mobile: horizontal row above the channel panel)
export default function IconRail({ items, bottom = [] }: { items: RailItem[]; bottom?: RailItem[] }) {
  return (
    <nav className="flex md:flex-col items-center gap-3 px-4 py-3 md:px-0 md:py-4 md:w-[76px] md:h-full flex-shrink-0 overflow-x-auto md:overflow-visible bg-void md:border-r border-white/[0.06]">
      <div className="w-12 h-12 rounded-2xl bg-accent-grad text-on-accent flex items-center justify-center font-black text-xl flex-shrink-0 shadow-[0_8px_24px_-6px_rgb(var(--accent-blue)/0.7)] md:mb-2" aria-label="SharkVoic">
        S
      </div>
      {items.map((it) => <RailButton key={it.id} item={it} />)}
      <div className="md:flex-1" />
      {bottom.map((it) => <RailButton key={it.id} item={it} />)}
    </nav>
  );
}

function RailButton({ item }: { item: RailItem }) {
  return (
    <button
      type="button"
      onClick={item.onClick}
      title={item.title}
      aria-label={item.title}
      aria-current={item.active ? 'page' : undefined}
      className={`relative w-12 h-12 flex items-center justify-center flex-shrink-0 border transition-all ${
        item.active
          ? 'rounded-2xl bg-accent-blue/20 border-accent-blue/60 text-accent-cyan shadow-[0_0_22px_-4px_rgb(var(--accent-blue)/0.75)]'
          : `rounded-full bg-surface-2/40 border-white/[0.08] hover:bg-surface-3/70 hover:rounded-2xl ${item.tone || 'text-fg-muted hover:text-fg'}`
      }`}
    >
      {item.icon}
      {item.dot && <span className="absolute top-0.5 right-0.5 w-2.5 h-2.5 rounded-full bg-danger ring-2 ring-[rgb(var(--bg-void))]" />}
    </button>
  );
}
