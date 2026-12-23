import { X } from 'lucide-react';
import { radioPlayer } from '../lib/radioPlayer';
import { useRadioPlayer } from '../hooks/useRadioPlayer';
import { statusText } from './radioUi';
import Equalizer from './Equalizer';
import PlayPauseButton from './PlayPauseButton';

/** Now-playing bar of the channel sidebar; the radio keeps playing in every view. */
export default function RadioMiniPlayer({ onOpen }: { onOpen: () => void }) {
  const state = useRadioPlayer();
  const { station, status, suspended } = state;
  if (!station || status === 'idle') return null;
  const audible = status === 'playing' && !suspended;

  return (
    <div className="mx-2 my-2 p-2 flex items-center gap-1.5 text-xs select-none rounded-2xl bg-accent-cyan/10 border border-accent-cyan/30 backdrop-blur-xl">
      <button type="button" onClick={onOpen} title="Földgömb rádió megnyitása"
        className="flex items-center gap-2 flex-1 min-w-0 text-left group rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-glow">
        <Equalizer on={audible} />
        <span className="min-w-0 flex-1 leading-tight">
          <span className="block font-semibold truncate text-accent-cyan group-hover:underline">{station.name}</span>
          <span className={`block text-[11px] truncate ${status === 'error' ? 'text-danger' : 'text-fg-muted'}`}>{audible ? station.city : statusText(state)}</span>
        </span>
      </button>
      <PlayPauseButton status={status} suspended={suspended} size="sm" />
      <button type="button" onClick={() => radioPlayer.stop()} title="Rádió leállítása" aria-label="Rádió leállítása"
        className="w-8 h-8 flex-shrink-0 rounded-xl flex items-center justify-center transition text-fg-muted hover:bg-danger/15 hover:text-danger focus-visible:outline focus-visible:outline-2 focus-visible:outline-glow">
        <X className="w-4 h-4" />
      </button>
    </div>
  );
}
