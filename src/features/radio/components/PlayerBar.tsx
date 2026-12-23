import { Heart, SkipBack, SkipForward, Volume2, VolumeX } from 'lucide-react';
import { GlassPanel, IconButton } from '../../../shared/ui/controls';
import { radioLibrary } from '../lib/library';
import { radioPlayer } from '../lib/radioPlayer';
import type { RoomState } from '../lib/roomRadio';
import type { Place, PlayerState, Station } from '../types';
import { statusText, stepStation } from './radioUi';
import Equalizer from './Equalizer';
import PlayPauseButton from './PlayPauseButton';

interface PlayerBarProps {
  player: PlayerState;
  room: RoomState;
  /** Town of the loaded station, for stepping. */
  place: Place | undefined;
  isFavorite: boolean;
  compact: boolean;
  onPlay: (station: Station) => void;
}

export default function PlayerBar({ player, room, place, isFavorite, compact, onPlay }: PlayerBarProps) {
  const { station, status, volume, muted, suspended } = player;
  if (!station) {
    return (
      <GlassPanel className="pointer-events-auto px-4 py-3 flex items-center gap-3 rounded-2xl text-sm text-fg-muted">
        <Equalizer on={false} />
        <span className="min-w-0">{room.shared
          ? 'Közös rádió: koppints egy fénypontra vagy válassz állomást, és a hangszobában mindenki ezt hallja.'
          : 'Forgasd a földgömböt, vagy koppints egy fénypontra, és már szól is.'}</span>
      </GlassPanel>
    );
  }

  const prev = stepStation(place, station, -1);
  const next = stepStation(place, station, 1);
  const audible = status === 'playing' && !suspended;
  const silent = muted || volume === 0;

  const transport = (
    <div className="flex items-center gap-2 flex-shrink-0">
      <IconButton label="Előző állomás a városban" disabled={!prev} onClick={() => prev && onPlay(prev)} className="disabled:opacity-40 disabled:pointer-events-none"><SkipBack className="w-4 h-4" /></IconButton>
      <PlayPauseButton status={status} suspended={suspended} />
      <IconButton label="Következő állomás a városban" disabled={!next} onClick={() => next && onPlay(next)} className="disabled:opacity-40 disabled:pointer-events-none"><SkipForward className="w-4 h-4" /></IconButton>
    </div>
  );
  const favorite = (
    <IconButton label={isFavorite ? 'Eltávolítás a kedvencekből' : 'Hozzáadás a kedvencekhez'} aria-pressed={isFavorite}
      onClick={() => radioLibrary.toggleFavorite(station)} className={isFavorite ? '!text-danger' : ''}>
      <Heart className="w-4 h-4" fill={isFavorite ? 'currentColor' : 'none'} />
    </IconButton>
  );
  const sound = (
    <div className="flex items-center gap-2 flex-shrink-0">
      <IconButton label={silent ? 'Hang bekapcsolása' : 'Némítás'}
        onClick={() => { if (volume === 0) radioPlayer.setVolume(0.5); radioPlayer.setMuted(!silent); }}>
        {silent ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
      </IconButton>
      <input type="range" min={0} max={100} value={muted ? 0 : Math.round(volume * 100)} aria-label="Hangerő"
        onChange={(e) => { radioPlayer.setVolume(Number(e.target.value) / 100); if (muted) radioPlayer.setMuted(false); }}
        className="w-20 h-1.5 cursor-pointer rounded-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-glow" style={{ accentColor: 'rgb(var(--accent-cyan))' }} />
    </div>
  );

  return (
    <GlassPanel as="section" aria-label="Lejátszó" className={`pointer-events-auto relative overflow-hidden p-3 rounded-2xl flex gap-3 ${compact ? 'flex-col' : 'items-center'}`}>
      <span aria-hidden="true" className={`absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-accent-cyan to-transparent transition-opacity duration-500 ${audible ? 'opacity-100' : 'opacity-20'}`} />
      <div className="flex items-center gap-3 flex-1 min-w-0">
        <Equalizer on={audible} className="radio-eq-lg" />
        <div className="min-w-0 flex-1 leading-tight">
          <div className="flex items-center gap-2 min-w-0">
            <span className="font-bold text-[15px] text-fg truncate" title={station.name}>{station.name}</span>
            {room.shared && (
              <span title="A hangszobában mindenki ezt hallja" className="flex-shrink-0 px-1.5 py-0.5 rounded-md bg-accent-cyan/15 border border-accent-cyan/40 text-accent-cyan text-[9px] font-extrabold tracking-[0.14em]">KÖZÖS</span>
            )}
            {audible && (
              <span className="flex-shrink-0 inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-danger/15 border border-danger/40 text-danger text-[9px] font-extrabold tracking-[0.14em]">
                <span className="w-1.5 h-1.5 rounded-full bg-current animate-pulse motion-reduce:animate-none" />ÉLŐ
              </span>
            )}
          </div>
          <div className="mt-0.5 text-xs text-fg-muted truncate">{station.city}, {station.country}</div>
          <div role="status" className={`text-[11px] truncate ${status === 'error' ? 'text-danger' : audible ? 'text-online' : 'text-fg-muted'}`}>
            {statusText(player)}{audible && station.bitrate ? ` · ${station.codec ?? ''} ${station.bitrate} kbps` : ''}{room.session?.by ? ` · utoljára: ${room.session.by}` : ''}
          </div>
        </div>
        {compact && favorite}
      </div>
      {compact ? <div className="flex items-center justify-between gap-2">{transport}{sound}</div> : <>{transport}{favorite}{sound}</>}
    </GlassPanel>
  );
}
