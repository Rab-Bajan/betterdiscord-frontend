// Full-screen Settings page (Figma "09 · Settings"). Desktop: left nav with scroll-spy, search and one scrolling page.
// Mobile: a grouped list; each row opens its section as a detail view.
import React, { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { ArrowLeft, ChevronRight, Gamepad2, LogOut, Search, ShieldCheck, X } from 'lucide-react';
import Avatar from '../../../shared/ui/Avatar';
import { Chip, GlassPanel, IconButton } from '../../../shared/ui/controls';
import { THEMES, useTheme } from '../lib/themeStore';
import type { SettingsPageProps } from '../types';
import {
  GAMES_SUBTITLE, LogoutCard, SECTIONS, SectionBody, SectionCard, SettingsCtx, SubCard, hit,
  type SectionDef, type SectionGroup, type SectionId
} from './sections';

const cx = (...c: Array<string | false | null | undefined>) => c.filter(Boolean).join(' ');
const FOCUS = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-glow';
const DESKTOP_MQ = '(min-width: 768px)';
const GROUPS: readonly SectionGroup[] = ['Fiók', 'Alkalmazás', 'Játékok', 'Adminisztráció'];
const GAME_IDS: readonly SectionId[] = ['arena', 'sweepers', 'empire'];
const anchor = (id: SectionId) => `settings-${id}`;
const GLOW_BG = { backgroundImage: 'radial-gradient(1100px 600px at 15% -10%, rgb(var(--accent-blue)/0.14), transparent 60%), radial-gradient(900px 500px at 100% 100%, rgb(var(--accent-cyan)/0.07), transparent 60%)' };

type CtxFor = (d: SectionDef) => { q: string; flash: () => void; mobile: boolean };

function useDesktop(): boolean {
  return useSyncExternalStore(
    (cb) => { const m = window.matchMedia(DESKTOP_MQ); m.addEventListener('change', cb); return () => m.removeEventListener('change', cb); },
    () => window.matchMedia(DESKTOP_MQ).matches
  );
}

export default function SettingsPage(props: SettingsPageProps) {
  const { onClose, onOpenAdmin } = props;
  const desktop = useDesktop();
  const themeId = useTheme();
  const themeLabel = THEMES.find((t) => t.id === themeId)?.label ?? '';
  const [query, setQuery] = useState('');
  const [view, setView] = useState<SectionId | null>(null);
  const [saved, setSaved] = useState(false);
  const savedTimer = useRef<ReturnType<typeof setTimeout>>();
  const dialogRef = useRef<HTMLDivElement>(null);

  const flash = useCallback(() => {
    setSaved(true);
    clearTimeout(savedTimer.current);
    savedTimer.current = setTimeout(() => setSaved(false), 1600);
  }, []);
  useEffect(() => () => clearTimeout(savedTimer.current), []);

  // Focus moves into the dialog on open and back to the opener on close.
  useEffect(() => {
    const prev = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    dialogRef.current?.focus();
    return () => prev?.focus();
  }, []);

  // Esc: back to the list from a mobile detail view, otherwise close.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const box = dialogRef.current;
      // Tab trap; skipped while a modal on top (profile, speed test, admin) owns focus.
      if (e.key === 'Tab' && box && (box.contains(document.activeElement) || document.activeElement === document.body)) {
        const f = box.querySelectorAll<HTMLElement>('a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])');
        const first = f[0], last = f[f.length - 1];
        if (!first || !last) return;
        const a = document.activeElement;
        if (e.shiftKey ? a === first || a === box : a === last) { e.preventDefault(); (e.shiftKey ? last : first).focus(); }
        return;
      }
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      if (!desktop && view) setView(null);
      else onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [desktop, view, onClose]);

  const available = useMemo(() => SECTIONS.filter((d) => d.id !== 'admin' || onOpenAdmin), [onOpenAdmin]);
  const q = query.trim().toLowerCase();
  const visible = available.filter((d) => !q || hit(d.label, q) || d.terms.some((t) => hit(t, q)));
  // A section whose title matches shows all its rows; otherwise rows are filtered by the query.
  const ctxFor: CtxFor = (d) => ({ q: q && !hit(d.label, q) ? q : '', flash, mobile: !desktop });

  return (
    <div ref={dialogRef} role="dialog" aria-modal="true" aria-label="Beállítások" tabIndex={-1}
      className="fixed inset-0 z-[45] flex bg-void text-fg outline-none" style={GLOW_BG}>
      {desktop
        ? <Desktop props={props} visible={visible} query={query} setQuery={setQuery} saved={saved} themeLabel={themeLabel} ctxFor={ctxFor} />
        : <Mobile props={props} available={available} view={view} setView={setView} themeLabel={themeLabel} ctxFor={ctxFor} />}
      <span className="sr-only" aria-live="polite">{saved ? 'Mentve' : ''}</span>
    </div>
  );
}

// ---- Desktop ----

interface DesktopProps {
  props: SettingsPageProps;
  visible: SectionDef[];
  query: string;
  setQuery: (q: string) => void;
  saved: boolean;
  themeLabel: string;
  ctxFor: CtxFor;
}

function Desktop({ props, visible, query, setQuery, saved, themeLabel, ctxFor }: DesktopProps) {
  const { currentUser, onClose, onLogout } = props;
  const mainRef = useRef<HTMLElement>(null);
  const lockUntil = useRef(0);
  const [active, setActive] = useState<SectionId>('profile');
  const byId = (id: SectionId) => visible.find((d) => d.id === id);
  const arena = byId('arena');
  const right = (['sweepers', 'empire'] as const).map(byId).filter((d): d is SectionDef => !!d);
  const showLogout = !query.trim() || hit('Kijelentkezés', query.trim().toLowerCase());

  // Scroll-spy: the first section (in nav order) that crosses a line near the top of the scroller.
  const spy = () => {
    const main = mainRef.current;
    if (!main || Date.now() < lockUntil.current) return;
    const ids = visible.map((d) => d.id);
    const line = main.getBoundingClientRect().top + 140;
    const atBottom = main.scrollTop + main.clientHeight >= main.scrollHeight - 4;
    const found = atBottom ? ids[ids.length - 1] : ids.find((id) => {
      const r = document.getElementById(anchor(id))?.getBoundingClientRect();
      return !!r && r.top <= line && r.bottom > line;
    });
    if (found) setActive(found);
  };

  const go = (id: SectionId) => {
    lockUntil.current = Date.now() + 900; // keep the clicked item lit while the smooth scroll runs
    setActive(id);
    document.getElementById(anchor(id))?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const card = (id: SectionId, aside?: React.ReactNode) => {
    const d = byId(id);
    return d && (
      <SettingsCtx.Provider value={ctxFor(d)}>
        <SectionCard id={anchor(id)} icon={d.icon} title={d.label} subtitle={d.subtitle} aside={aside}><SectionBody id={id} props={props} /></SectionCard>
      </SettingsCtx.Provider>
    );
  };
  const sub = (d: SectionDef) => (
    <SettingsCtx.Provider key={d.id} value={ctxFor(d)}>
      <SubCard id={anchor(d.id)} icon={d.icon} title={d.label}><SectionBody id={d.id} props={props} /></SubCard>
    </SettingsCtx.Provider>
  );

  return (
    <>
      <nav aria-label="Beállítás-szakaszok" className="w-[290px] shrink-0 flex flex-col border-r border-line/70 bg-ground/60 backdrop-blur-xl px-4 py-6 overflow-y-auto">
        <div className="flex items-center gap-2.5 px-2">
          <span className="w-6 h-6 rounded-full bg-accent-grad shadow-[0_0_14px_rgb(var(--accent-blue)/0.6)]" aria-hidden="true" />
          <span className="text-[15px] font-bold text-fg">SharkVoic</span>
        </div>
        <button type="button" onClick={onClose} className={cx('self-start flex items-center gap-1 mt-2 px-2 text-xs text-fg-muted hover:text-fg rounded', FOCUS)}>
          <ArrowLeft className="w-3 h-3" aria-hidden="true" />Vissza a csevegéshez
        </button>
        {currentUser && (
          <div className="flex items-center gap-3 mt-4 p-3 rounded-2xl bg-surface-1/60 border border-line">
            <Avatar user={currentUser} size="md" status="online" />
            <div className="min-w-0">
              <div className="text-sm font-semibold text-fg truncate">{currentUser.username}</div>
              <div className="text-xs text-online">Online</div>
            </div>
          </div>
        )}
        <div className="flex-1 mt-5 space-y-5">
          {GROUPS.map((g) => {
            const items = visible.filter((d) => d.group === g);
            if (!items.length) return null;
            return (
              <div key={g}>
                <div className="px-2 mb-1.5 text-[11px] font-bold uppercase tracking-[0.08em] text-fg-faint">{g}</div>
                {items.map((d) => {
                  const on = active === d.id;
                  return (
                    <button key={d.id} type="button" onClick={() => go(d.id)} aria-current={on ? 'true' : undefined}
                      className={cx('w-full flex items-center gap-3 h-10 px-3 rounded-xl text-sm border transition', FOCUS, on
                        ? 'bg-accent-blue/15 border-glow/40 text-fg font-semibold shadow-[0_4px_18px_-8px_rgb(var(--accent-blue)/0.8)]'
                        : 'border-transparent text-fg-muted hover:text-fg hover:bg-surface-2/50')}>
                      <d.icon className={cx('w-4 h-4 shrink-0', on && 'text-accent-cyan')} aria-hidden="true" />
                      <span className="flex-1 text-left truncate">{d.label}</span>
                      {d.id === 'appearance' && <Chip>{THEMES.length}</Chip>}
                      {d.id === 'admin' && <Chip tone="warn">Admin</Chip>}
                    </button>
                  );
                })}
              </div>
            );
          })}
        </div>
        <button type="button" onClick={onLogout} className={cx('flex items-center gap-3 h-10 px-3 mt-6 rounded-xl text-sm font-semibold text-danger hover:bg-danger/10', FOCUS)}>
          <LogOut className="w-4 h-4" aria-hidden="true" />Kijelentkezés
        </button>
        <div className="px-3 mt-2 text-[11px] text-fg-faint">SharkVoic · {themeLabel} téma</div>
      </nav>

      <main ref={mainRef} onScroll={spy} className="flex-1 min-w-0 overflow-y-auto">
        <header className="sticky top-0 z-10 bg-void/75 backdrop-blur-xl">
          <div className="max-w-[1100px] mx-auto px-8 lg:px-12 pt-8 pb-5 flex flex-wrap items-start gap-4">
            <div className="flex-1 min-w-[260px]">
              <h1 className="text-[32px] font-extrabold tracking-tight text-fg leading-tight">Beállítások</h1>
              <p className="text-[13px] text-fg-muted mt-1">Minden beállítás egy helyen · a változások azonnal mentődnek erre az eszközre.</p>
            </div>
            <label className="flex items-center gap-2 w-[300px] h-11 px-3.5 rounded-xl bg-surface-1/70 border border-line focus-within:border-glow">
              <Search className="w-4 h-4 text-fg-muted" aria-hidden="true" />
              <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Beállítás keresése..." aria-label="Beállítás keresése"
                className="flex-1 min-w-0 bg-transparent text-sm text-fg placeholder:text-fg-faint outline-none" />
            </label>
            <span className={cx('self-center transition duration-300', saved ? 'opacity-100 scale-110 drop-shadow-[0_0_10px_rgb(var(--status-online)/0.8)]' : 'opacity-50')}>
              <Chip tone="online" dot>Mentve</Chip>
            </span>
            <IconButton label="Bezárás (Esc)" onClick={onClose}><X className="w-5 h-5" /></IconButton>
          </div>
        </header>
        <div className="max-w-[1100px] mx-auto px-8 lg:px-12 pt-2 pb-16">
          <div className="space-y-6">
            {card('profile')}
            {card('appearance', <Chip>{THEMES.length} téma</Chip>)}
            {card('audio')}
            {card('notifications')}
            {card('network')}
            {(arena || right.length > 0) && (
              <SectionCard icon={Gamepad2} title="Játékok" subtitle={GAMES_SUBTITLE}>
                <div className={cx('grid gap-5 items-start', arena && right.length > 0 && 'lg:grid-cols-[1.15fr_1fr]')}>
                  {arena && sub(arena)}
                  {right.length > 0 && <div className="space-y-5">{right.map(sub)}</div>}
                </div>
              </SectionCard>
            )}
            {card('admin', <Chip tone="warn" dot>Csak adminoknak</Chip>)}
            {showLogout && <LogoutCard onLogout={onLogout} />}
            {!visible.length && !showLogout && <p className="text-center text-sm text-fg-muted py-16">Nincs találat erre: „{query.trim()}”</p>}
          </div>
        </div>
      </main>
    </>
  );
}

// ---- Mobile ----

interface MobileProps {
  props: SettingsPageProps;
  available: readonly SectionDef[];
  view: SectionId | null;
  setView: (id: SectionId | null) => void;
  themeLabel: string;
  ctxFor: CtxFor;
}

function MobileRow({ icon: Icon, label, value, danger, onClick, view }:
  { icon: React.ComponentType<{ className?: string }>; label: string; value?: string; danger?: boolean; onClick: () => void; view?: string }) {
  return (
    <button type="button" data-view={view} onClick={onClick}
      className={cx('w-full flex items-center gap-3 px-4 min-h-[52px] text-left border-t border-line/60 first:border-t-0', FOCUS, danger ? 'text-danger' : 'text-fg')}>
      <Icon className={cx('w-[18px] h-[18px] shrink-0', danger ? 'text-danger' : 'text-accent-ice')} />
      <span className="flex-1 text-[15px] font-medium">{label}</span>
      {value && <span className="text-sm text-fg-muted">{value}</span>}
      {!danger && <ChevronRight className="w-4 h-4 text-fg-faint" />}
    </button>
  );
}

const GroupLabel = ({ children }: { children: string }) => (
  <h2 className="px-1 mb-2 text-[11px] font-bold uppercase tracking-[0.08em] text-fg-faint">{children}</h2>
);

function Mobile({ props, available, view, setView, themeLabel, ctxFor }: MobileProps) {
  const { currentUser, onClose, onLogout, onOpenAdmin } = props;
  const scrollRef = useRef<HTMLDivElement>(null);
  const def = view ? available.find((d) => d.id === view) : undefined;
  const backRef = useRef<HTMLButtonElement>(null);
  const lastView = useRef(view);
  // The clicked button unmounts on open/close, so move focus to the back button or the row we came from.
  useEffect(() => {
    scrollRef.current?.scrollTo(0, 0);
    if (view) backRef.current?.focus();
    else if (lastView.current) scrollRef.current?.querySelector<HTMLElement>(`[data-view="${lastView.current}"]`)?.focus();
    lastView.current = view;
  }, [view]);

  return (
    <div ref={scrollRef} className="flex-1 overflow-y-auto pt-safe pb-safe">
      <div className="px-4 pt-5 pb-10 max-w-xl mx-auto">
        {def ? (
          <>
            <button ref={backRef} type="button" onClick={() => setView(null)} className={cx('flex items-center gap-1 text-sm font-medium text-accent-ice rounded', FOCUS)}>
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />Beállítások
            </button>
            <h1 className="text-[28px] font-extrabold tracking-tight text-fg mt-1">{def.label}</h1>
            <p className="text-[13px] text-fg-muted mt-1 mb-5">{def.subtitle}</p>
            <SettingsCtx.Provider value={ctxFor(def)}>
              {def.id === 'appearance'
                ? <SectionBody id={def.id} props={props} />
                : <GlassPanel className="p-4 rounded-2xl"><SectionBody id={def.id} props={props} /></GlassPanel>}
            </SettingsCtx.Provider>
          </>
        ) : (
          <>
            <div className="flex items-center justify-between">
              <h1 className="text-[28px] font-extrabold tracking-tight text-fg">Beállítások</h1>
              <IconButton label="Bezárás" onClick={onClose}><X className="w-5 h-5" /></IconButton>
            </div>
            {currentUser && (
              <button type="button" data-view="profile" onClick={() => setView('profile')}
                className={cx('w-full flex items-center gap-3 mt-4 p-3.5 rounded-2xl bg-surface-1/60 border border-line text-left', FOCUS)}>
                <Avatar user={currentUser} size="lg" status="online" />
                <span className="flex-1 min-w-0">
                  <span className="block text-base font-bold text-fg truncate">{currentUser.username}</span>
                  <span className="block text-xs text-fg-muted">Profil szerkesztése</span>
                </span>
                <ChevronRight className="w-4 h-4 text-fg-faint" aria-hidden="true" />
              </button>
            )}
            {(['Alkalmazás', 'Játékok'] as const).map((g) => (
              <div key={g} className="mt-6">
                <GroupLabel>{g}</GroupLabel>
                <GlassPanel className="rounded-2xl overflow-hidden">
                  {available.filter((d) => d.group === g).map((d) => (
                    <MobileRow key={d.id} icon={d.icon} label={d.mobileLabel ?? d.label} value={d.id === 'appearance' ? themeLabel : undefined} view={d.id} onClick={() => setView(d.id)} />
                  ))}
                </GlassPanel>
              </div>
            ))}
            <div className="mt-6">
              <GroupLabel>Fiók</GroupLabel>
              <GlassPanel className="rounded-2xl overflow-hidden">
                {onOpenAdmin && <MobileRow icon={ShieldCheck} label="Admin panel" view="admin" onClick={() => setView('admin')} />}
                <MobileRow icon={LogOut} label="Kijelentkezés" danger onClick={onLogout} />
              </GlassPanel>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
