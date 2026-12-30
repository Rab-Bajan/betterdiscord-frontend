import React, { useEffect, useState, type ReactNode } from 'react';
import { Volume2, Minimize2, Tv, Paintbrush, LayoutGrid, Code2, Globe, Gamepad2, Presentation, Menu, ChevronDown, SignalHigh, SignalMedium, SignalLow, Maximize } from 'lucide-react';
import { Button, IconButton } from '../../../shared/ui/controls';
import type { VoiceChannel } from '../../chat/types';
import type { RoomSubView } from '../types';

// Eltelt idő a csatlakozás óta: 1:24:07 / 4:07
function RoomTimer({ since }: { since: number }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  const s = Math.max(0, Math.floor((now - since) / 1000));
  const pad = (n: number) => String(n).padStart(2, '0');
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return <span className="tabular-nums">{h > 0 ? `${h}:${pad(m)}:${pad(s % 60)}` : `${m}:${pad(s % 60)}`}</span>;
}

// A saját legutóbbi sebességteszt pingjéből: minőség felirat, szín, ikon
function quality(ping: number) {
  if (ping < 60) return { label: 'Kiváló', tone: 'text-online', Icon: SignalHigh };
  if (ping < 120) return { label: 'Jó', tone: 'text-warn', Icon: SignalMedium };
  return { label: 'Gyenge', tone: 'text-danger', Icon: SignalLow };
}

interface ViewItem {
  view: RoomSubView;
  label: string;
  icon: ReactNode;
  live?: boolean;
  badge?: number;
}

// Tevékenységek menü: minden nézet (játékok, böngésző, aktivitások) egy helyen
function ActivitiesMenu({ items, subView, onSelect }: { items: ViewItem[]; subView: RoomSubView; onSelect: (view: RoomSubView) => void }) {
  const [open, setOpen] = useState(false);
  const liveCount = items.filter((i) => i.live).length;
  const current = items.find((i) => i.view === subView && i.view !== 'stage');

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);

  return (
    <div className="relative flex-shrink-0">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        title="Tevékenységek és játékok"
        aria-label="Tevékenységek és játékok"
        className={`relative inline-flex items-center justify-center gap-2 h-10 min-w-[40px] px-2.5 lg:px-3.5 rounded-xl text-sm font-semibold transition border focus-visible:outline focus-visible:outline-2 focus-visible:outline-glow ${
          current ? 'bg-accent-grad text-on-accent border-transparent' : 'bg-surface-2/70 text-fg border-white/10 hover:bg-surface-3/80'
        }`}
      >
        <LayoutGrid className="w-4 h-4" />
        <span className="hidden lg:inline">{current ? current.label : 'Tevékenységek'}</span>
        {liveCount > 0 && (
          <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-online text-on-accent text-[10px] font-bold flex items-center justify-center">
            {liveCount}
          </span>
        )}
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} aria-hidden="true" />
          <div role="menu" className="absolute right-0 top-full mt-2 z-50 w-60 max-h-[70vh] overflow-y-auto p-1.5 rounded-2xl bg-surface-1/95 border border-white/[0.08] backdrop-blur-xl shadow-[0_16px_48px_-12px_rgb(var(--bg-void)/0.9)]">
            {items.map((item) => (
              <button
                key={item.view}
                type="button"
                role="menuitem"
                onClick={() => { onSelect(item.view); setOpen(false); }}
                className={`w-full flex items-center gap-2.5 px-3 py-2 min-h-[40px] rounded-xl text-sm text-left transition ${
                  item.view === subView ? 'bg-accent-blue/20 text-fg font-semibold' : 'text-fg-muted hover:text-fg hover:bg-surface-2'
                }`}
              >
                <span className="w-5 flex justify-center flex-shrink-0">{item.icon}</span>
                <span className="flex-1 truncate">{item.label}</span>
                {item.badge ? <span className="text-[10px] px-1.5 rounded-full font-bold bg-online text-on-accent">{item.badge}</span> : null}
                {item.live && <span className="w-2 h-2 rounded-full animate-pulse bg-online" title="Fut" />}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

interface RoomTopBarProps {
  channel: VoiceChannel | undefined;
  participantCount: number;
  sharerCount: number;
  /** Join time for the room timer. */
  joinedAt: number | null;
  /** Own latest speed-test ping (ms), if any. */
  ping: number | undefined;
  subView: RoomSubView;
  onChangeView: (view: RoomSubView) => void;
  whiteboardCount: number;
  casinoActive: boolean;
  watchActive: boolean;
  chessActive: boolean;
  empireActive: boolean;
  phobiaActive: boolean;
  sweepersActive: boolean;
  browserActive: boolean;
  gameActive: boolean;
  onStartCasino: () => void;
  onClose: () => void;
  onOpenMobileSidebar?: (() => void) | undefined;
  /** Shown only when the current view can go fullscreen. */
  onToggleFullscreen?: (() => void) | undefined;
}

export default function RoomTopBar({
  channel,
  participantCount,
  sharerCount,
  joinedAt,
  ping,
  subView,
  onChangeView,
  whiteboardCount,
  casinoActive,
  watchActive,
  chessActive,
  empireActive,
  phobiaActive,
  sweepersActive,
  browserActive,
  gameActive,
  onStartCasino,
  onClose,
  onOpenMobileSidebar,
  onToggleFullscreen
}: RoomTopBarProps) {
  const q = ping !== undefined ? quality(ping) : null;
  const emoji = (e: string) => <span className="text-sm leading-none">{e}</span>;
  const items: ViewItem[] = [
    { view: 'stage', label: 'Szoba', icon: <LayoutGrid className="w-4 h-4" /> },
    { view: 'game', label: 'Játékok', icon: <Gamepad2 className="w-4 h-4" />, live: gameActive },
    { view: 'browser', label: 'Böngésző', icon: <Globe className="w-4 h-4" />, live: browserActive },
    { view: 'whiteboard', label: 'Közös Paint', icon: <Paintbrush className="w-4 h-4" />, badge: whiteboardCount },
    { view: 'code', label: 'Kód Editor', icon: <Code2 className="w-4 h-4" /> },
    { view: 'slides', label: 'Diák', icon: <Presentation className="w-4 h-4" /> },
    { view: 'casino', label: '3D Kaszinó', icon: emoji('🎰'), live: casinoActive },
    { view: 'watch', label: 'YouTube', icon: emoji('🔴'), live: watchActive },
    { view: 'chess', label: 'Sakk', icon: emoji('♟️'), live: chessActive },
    { view: 'empire', label: 'MiskolcEmpire', icon: emoji('⚔️'), live: empireActive },
    { view: 'phobia', label: 'MiskolcPhobia', icon: emoji('🔦'), live: phobiaActive },
    { view: 'sweepers', label: 'MiskolcSweepers', icon: emoji('🧹'), live: sweepersActive }
  ];
  // A kaszinó megnyitása (ha még nem fut) el is indítja, ahogy korábban az alsó sáv gombja
  const select = (view: RoomSubView) => {
    onChangeView(view);
    if (view === 'casino' && subView !== 'casino' && !casinoActive) onStartCasino();
  };

  return (
    <div className="px-3 pt-2 pb-1 sm:px-7 sm:pt-5 sm:pb-3 flex items-center gap-2 sm:gap-3 flex-shrink-0 z-10 min-w-0 w-full">
      <IconButton label="Vissza a csevegéshez (Hangkapcsolat megmarad)" onClick={onClose} className="sm:hidden flex-shrink-0">
        <ChevronDown className="w-5 h-5" />
      </IconButton>

      <span className="hidden sm:flex w-11 h-11 rounded-xl bg-accent-grad text-on-accent items-center justify-center flex-shrink-0 shadow-[0_6px_20px_-6px_rgb(var(--accent-cyan)/0.6)]">
        <Volume2 className="w-5 h-5" />
      </span>
      <div className="flex-1 min-w-0 text-center sm:text-left">
        <div className="font-bold truncate text-base sm:text-xl leading-tight text-fg">{channel ? channel.name : 'Hangcsatorna'}</div>
        <div className="mt-0.5 flex items-center justify-center sm:justify-start gap-1.5 text-[11px] sm:text-[13px] text-online sm:text-fg-muted min-w-0 whitespace-nowrap">
          <span className="hidden sm:inline-block w-2 h-2 rounded-full bg-online flex-shrink-0" aria-hidden="true" />
          {joinedAt !== null && <RoomTimer since={joinedAt} />}
          {q && <span className={`sm:hidden ${q.tone}`}>· {q.label} kapcsolat</span>}
          <span className={`truncate ${q ? 'hidden sm:inline' : ''}`}>
            {joinedAt !== null && '· '}{participantCount}{channel?.userLimit ? `/${channel.userLimit}` : ''} résztvevő
          </span>
          {sharerCount > 0 && (
            <span className="hidden sm:inline-flex items-center gap-1 text-danger font-semibold flex-shrink-0">
              · <Tv className="w-3 h-3" /> Közvetítés ({sharerCount})
            </span>
          )}
        </div>
      </div>

      {q && (
        <span
          className="hidden md:inline-flex items-center gap-1.5 h-9 px-3 rounded-xl text-xs font-semibold text-fg bg-surface-1/55 border border-white/[0.08] backdrop-blur-xl flex-shrink-0"
          title="A legutóbbi sebességteszted alapján"
        >
          <q.Icon className={`w-4 h-4 ${q.tone}`} />
          {q.label} · {ping} ms
        </span>
      )}
      {onToggleFullscreen && (
        <IconButton label="Teljes képernyő" onClick={onToggleFullscreen} className="flex-shrink-0">
          <Maximize className="w-4 h-4" />
        </IconButton>
      )}
      <ActivitiesMenu items={items} subView={subView} onSelect={select} />
      <Button kind="glass" onClick={onClose} title="Vissza a csevegéshez (Hangkapcsolat megmarad)" className="hidden sm:inline-flex flex-shrink-0">
        <Minimize2 className="w-4 h-4" />
        <span>Csevegés nézet</span>
      </Button>
      {onOpenMobileSidebar && (
        <IconButton label="Csatornák megnyitása" onClick={onOpenMobileSidebar} className="md:hidden flex-shrink-0">
          <Menu className="w-5 h-5" />
        </IconButton>
      )}
    </div>
  );
}
