import React, { useRef } from 'react';
import { Volume2, MicOff, Headphones, Activity, Maximize2, Minimize2 } from 'lucide-react';
import VideoRenderer from './VideoRenderer';
import { useTileFullscreen } from '../hooks/useTileFullscreen';
import Avatar from '../../../shared/ui/Avatar';
import type { PresenceUser } from '../../../shared/types';

// Csempe háttere / kerete: beszél (cián fény) vagy nyugalmi üveg
export const tileClass = (speaking: boolean | undefined) =>
  `rounded-3xl backdrop-blur-xl border transition-all ${
    speaking
      ? 'border-accent-cyan shadow-[0_0_0_1px_rgb(var(--accent-cyan)/0.6),0_0_36px_-6px_rgb(var(--accent-cyan)/0.55)]'
      : 'border-white/[0.08] shadow-[0_8px_32px_-12px_rgb(var(--bg-void)/0.8)]'
  }`;
export const tileStyle = (speaking: boolean | undefined): React.CSSProperties => ({
  background: speaking
    ? 'radial-gradient(70% 70% at 50% 40%, rgb(var(--accent-cyan)/0.16), transparent 75%), rgb(var(--surface-1)/0.55)'
    : 'radial-gradient(80% 80% at 50% 30%, rgb(var(--accent-blue)/0.08), transparent 75%), rgb(var(--surface-1)/0.55)'
});

// Név chip a csempén: beszél / némítva / süketítve ikon + név + "te"
export function TileLabel({ p, isSelf, suffix, className = '' }: { p: PresenceUser; isSelf: boolean; suffix?: React.ReactNode; className?: string }) {
  return (
    <div className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs sm:text-[13px] font-semibold text-fg bg-void/60 border border-white/[0.06] backdrop-blur max-w-full ${className}`}>
      {p.isSpeaking && <Volume2 className="w-3.5 h-3.5 text-accent-cyan flex-shrink-0" aria-label="Beszél" />}
      {p.isMuted && <MicOff className="w-3.5 h-3.5 text-danger flex-shrink-0" aria-label="Némítva" />}
      {p.isDeafened && <Headphones className="w-3.5 h-3.5 text-danger flex-shrink-0" aria-label="Süketítve" />}
      <span className="truncate">{p.username}</span>
      {suffix}
      {isSelf && <span className="font-normal text-fg-faint flex-shrink-0">· te</span>}
    </div>
  );
}

interface ParticipantGridProps {
  participants: PresenceUser[];
  currentUserId: string | undefined;
  onOpenSpeedTest?: (() => void) | undefined;
  getCameraStream?: (p: PresenceUser) => MediaStream | null;
}

// Alapértelmezett nézet: résztvevők rácsa. Mobilon (Figma 08) a kiemelt beszélő nagy csempe,
// a többiek alatta kis csempék sorában.
export default function ParticipantGrid({ participants, currentUserId, onOpenSpeedTest, getCameraStream }: ParticipantGridProps) {
  const fullscreen = useTileFullscreen();
  const count = participants.length;
  const gridCols = count <= 1 ? 'sm:grid-cols-1 sm:max-w-lg' : count <= 4 ? 'sm:grid-cols-2' : 'sm:grid-cols-3 lg:grid-cols-4';
  const compact = count > 4;

  // Kiemelt: aki most beszél, különben aki utoljára beszélt, különben mi magunk
  const lastSpeaker = useRef<string | null>(null);
  const speaking = participants.find((p) => p.isSpeaking);
  if (speaking) lastSpeaker.current = speaking.id;
  const featured = participants.find((p) => p.id === lastSpeaker.current)
    ?? participants.find((p) => p.id === currentUserId) ?? participants[0];

  return (
    <div className="flex-1 min-h-0 overflow-y-auto flex p-1 sm:p-2 w-full min-w-0">
      <div className={`w-full grid grid-cols-3 gap-2.5 sm:gap-4 grid-rows-[minmax(16rem,1fr)] auto-rows-[6.75rem] sm:grid-rows-none sm:auto-rows-fr sm:max-w-5xl sm:m-auto ${gridCols}`}>
        {participants.map((p) => {
          const camera = getCameraStream?.(p);
          const isFs = fullscreen.fullscreenId === p.id;
          const big = p === featured;
          const isSelf = p.id === currentUserId;
          return (
          <div
            key={p.id}
            data-tile-id={camera ? p.id : undefined}
            onDoubleClick={camera ? fullscreen.toggle : undefined}
            className={`${tileClass(p.isSpeaking)} ${camera ? 'overflow-hidden' : 'p-2 sm:p-6'} flex flex-col items-center justify-center relative group min-w-0 ${
              big ? 'col-span-3 order-first sm:col-span-1 sm:order-none' : ''
            } ${isFs ? '!bg-void' : ''} ${
              camera ? 'sm:aspect-video w-full sm:min-h-[190px]' : 'sm:min-h-[190px]'
            }`}
            style={{ ...tileStyle(p.isSpeaking), ...(isFs ? { aspectRatio: 'auto' } : {}) }}
          >
            {p.speedTest && (
              <div
                className="absolute top-2.5 left-2.5 sm:top-3 sm:left-3 px-1.5 sm:px-2 py-0.5 rounded-full text-[9px] sm:text-[10px] font-mono hidden sm:flex items-center gap-1 cursor-pointer bg-void/80 border border-white/10 text-online backdrop-blur"
                onClick={onOpenSpeedTest}
                title={`Ping: ${p.speedTest.ping}ms • DL: ${p.speedTest.download} Mbps • UL: ${p.speedTest.upload} Mbps`}
              >
                <Activity className="w-2.5 h-2.5" />
                <span>{p.speedTest.ping}ms</span>
              </div>
            )}

            {camera ? (
              <>
                <VideoRenderer
                  stream={camera}
                  isMuted
                  className={`absolute inset-0 ${isFs ? 'object-contain' : 'object-cover'} ${isSelf ? '-scale-x-100' : ''}`}
                />
                <button
                  type="button"
                  onClick={fullscreen.toggle}
                  title={isFs ? 'Kilépés a teljes képernyőből' : 'Teljes képernyő (dupla kattintás)'}
                  className="absolute top-2 right-2 sm:top-3 sm:right-3 p-1.5 sm:p-2 rounded-xl text-fg z-10 transition-opacity opacity-100 sm:opacity-0 sm:group-hover:opacity-100 bg-void/70 border border-white/10 backdrop-blur-xl"
                >
                  {isFs ? <Minimize2 className="w-3.5 h-3.5 sm:w-4 sm:h-4" /> : <Maximize2 className="w-3.5 h-3.5 sm:w-4 sm:h-4" />}
                </button>
                <TileLabel p={p} isSelf={isSelf} className="absolute bottom-2.5 left-2.5 sm:bottom-3 sm:left-3 max-w-[80%]" />
              </>
            ) : (
              <>
                <div className={`${big ? 'w-28 h-28' : 'w-14 h-14'} ${compact ? 'sm:w-12 sm:h-12' : 'sm:w-[72px] sm:h-[72px]'} mb-2 sm:mb-3`}>
                  <Avatar user={p} size="fill" speaking={p.isSpeaking} />
                </div>
                <TileLabel p={p} isSelf={isSelf} suffix={big && p.isSpeaking && <span className="sm:hidden">beszél</span>} />
              </>
            )}
          </div>
          );
        })}
      </div>
    </div>
  );
}
