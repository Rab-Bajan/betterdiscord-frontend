import { Pause, Play, RotateCw } from 'lucide-react';
import { radioPlayer } from '../lib/radioPlayer';
import type { PlayerStatus } from '../types';
import { SUSPENDED_TEXT } from './radioUi';

export default function PlayPauseButton({ status, suspended, size = 'lg' }: { status: PlayerStatus; suspended: boolean; size?: 'sm' | 'lg' }) {
  const on = status === 'playing' || status === 'loading';
  const label = suspended ? SUSPENDED_TEXT : status === 'error' ? 'Újrapróbálás' : on ? 'Szünet' : 'Lejátszás';
  const Icon = status === 'error' ? RotateCw : on ? Pause : Play;
  return (
    <button type="button" disabled={suspended} onClick={() => radioPlayer.toggle()} aria-label={label} title={label}
      className={`relative flex-shrink-0 rounded-full flex items-center justify-center bg-accent-grad text-on-accent transition disabled:opacity-50 hover:brightness-110 active:scale-95 shadow-[0_6px_22px_-6px_rgb(var(--accent-blue)/0.8)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-glow ${size === 'lg' ? 'w-12 h-12' : 'w-8 h-8'}`}>
      <Icon className={size === 'lg' ? 'w-5 h-5' : 'w-4 h-4'} fill={status === 'error' ? 'none' : 'currentColor'} />
      {status === 'loading' && <span aria-hidden="true" className="absolute -inset-1 rounded-full border-2 border-transparent border-t-accent-cyan animate-spin motion-reduce:animate-none" />}
    </button>
  );
}
