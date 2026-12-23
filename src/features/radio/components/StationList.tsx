import type { ReactNode } from 'react';
import { Heart, Pause, Play } from 'lucide-react';
import { radioLibrary } from '../lib/library';
import type { PlayerState, Station } from '../types';
import Equalizer from './Equalizer';

interface StationListProps {
  stations: Station[];
  player: PlayerState;
  favorites: Station[];
  /** Mixed lists name the town; a town's own list shows the genre instead. */
  showCity?: boolean;
  empty: ReactNode;
  onPlay: (station: Station) => void;
}

export default function StationList({ stations, player, favorites, showCity = false, empty, onPlay }: StationListProps) {
  if (stations.length === 0) return <p className="px-3 py-8 text-center text-sm text-fg-muted">{empty}</p>;
  const loved = new Set(favorites.map((s) => s.id));
  return (
    <ul className="space-y-1">
      {stations.map((s) => {
        const current = player.station?.id === s.id;
        const running = current && (player.status === 'playing' || player.status === 'loading');
        const love = loved.has(s.id);
        const sub = showCity ? `${s.city}, ${s.country}` : s.tags?.slice(0, 3).join(' · ');
        return (
          <li key={s.id} className={`group flex items-center rounded-xl border transition ${current ? 'bg-accent-blue/20 border-accent-blue/50' : 'border-transparent hover:bg-accent-blue/10'}`}>
            <button type="button" onClick={() => onPlay(s)} aria-current={current || undefined} aria-label={`${s.name}: ${running ? 'szünet' : 'lejátszás'}`}
              className="flex items-center gap-3 flex-1 min-w-0 pl-2 py-2 text-left rounded-xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-glow">
              <span className={`relative w-8 h-8 flex-shrink-0 rounded-lg flex items-center justify-center border ${current ? 'bg-accent-cyan/15 border-accent-cyan/40 text-accent-cyan' : 'bg-surface-2/70 border-white/[0.06] text-fg-muted group-hover:text-accent-cyan'}`}>
                {running ? (
                  <>
                    <span className="group-hover:hidden"><Equalizer on={player.status === 'playing' && !player.suspended} /></span>
                    <Pause className="w-3.5 h-3.5 hidden group-hover:block" fill="currentColor" />
                  </>
                ) : <Play className="w-3.5 h-3.5" fill="currentColor" />}
              </span>
              <span className="min-w-0 leading-tight">
                <span className={`block truncate text-sm ${current ? 'font-semibold text-fg' : 'font-medium text-fg'}`}>{s.name}</span>
                {sub && <span className="block truncate text-[11px] text-fg-muted mt-0.5">{sub}</span>}
              </span>
            </button>
            <button type="button" onClick={() => radioLibrary.toggleFavorite(s)} aria-pressed={love} aria-label={`${s.name}: ${love ? 'eltávolítás a kedvencekből' : 'kedvenc'}`}
              className={`w-10 h-10 flex-shrink-0 flex items-center justify-center rounded-xl transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-glow ${love ? 'text-danger' : 'text-fg-faint hover:text-danger'}`}>
              <Heart className="w-4 h-4" fill={love ? 'currentColor' : 'none'} />
            </button>
          </li>
        );
      })}
    </ul>
  );
}
