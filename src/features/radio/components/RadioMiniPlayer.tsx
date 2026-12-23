import { Volume2, VolumeX, X } from 'lucide-react';
import { radioPlayer } from '../lib/radioPlayer';
import { roomRadio } from '../lib/roomRadio';
import { useRoomRadio } from '../hooks/useRoomRadio';
import { useRadioPlayer } from '../hooks/useRadioPlayer';
import { statusText } from './radioUi';
import Equalizer from './Equalizer';
import PlayPauseButton from './PlayPauseButton';

/** Now-playing bar of the channel sidebar; the radio keeps playing in every view. */
export default function RadioMiniPlayer({ onOpen }: { onOpen: () => void }) {
  const state = useRadioPlayer();
  const { station, status, suspended, muted } = state;
  const { shared } = useRoomRadio();
  if (!station || status === 'idle') return null;
  const audible = status === 'playing' && !suspended;

  return (
    <div className="mx-2 my-2 p-2 flex items-center gap-1.5 text-xs select-none rounded-2xl bg-accent-cyan/10 border border-accent-cyan/30 backdrop-blur-xl">
      <button type="button" onClick={onOpen} title="Földgömb rádió megnyitása"
        className="flex items-center gap-2 flex-1 min-w-0 text-left group rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-glow">
        <Equalizer on={audible} />
        <span className="min-w-0 flex-1 leading-tight">
          <span className="block font-semibold truncate text-accent-cyan group-hover:underline">{station.name}</span>
          <span className={`block text-[11px] truncate ${status === 'error' ? 'text-danger' : 'text-fg-muted'}`}>{audible ? `${shared ? 'Közös · ' : ''}${station.city}` : statusText(state)}</span>
        </span>
      </button>
      {shared && (
        // Pause and stop act on the whole room, so silencing it just for yourself needs its own button
        <button type="button" onClick={() => radioPlayer.setMuted(!muted)} aria-pressed={muted}
          title={muted ? 'Rádió hangja vissza (csak nálad)' : 'Rádió némítása (csak nálad)'} aria-label="Rádió némítása csak nálam"
          className={`w-8 h-8 flex-shrink-0 rounded-xl flex items-center justify-center transition hover:bg-accent-blue/15 focus-visible:outline focus-visible:outline-2 focus-visible:outline-glow ${muted ? 'text-danger' : 'text-fg-muted hover:text-fg'}`}>
          {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
        </button>
      )}
      <PlayPauseButton status={status} suspended={suspended} size="sm" />
      <button type="button" onClick={() => roomRadio.stop()} title={shared ? 'Leállítás mindenkinek' : 'Rádió leállítása'} aria-label={shared ? 'Leállítás mindenkinek' : 'Rádió leállítása'}
        className="w-8 h-8 flex-shrink-0 rounded-xl flex items-center justify-center transition text-fg-muted hover:bg-danger/15 hover:text-danger focus-visible:outline focus-visible:outline-2 focus-visible:outline-glow">
        <X className="w-4 h-4" />
      </button>
    </div>
  );
}
