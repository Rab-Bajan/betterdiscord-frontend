import React from 'react';
import { Volume2, MicOff, Headphones, Activity, Maximize2, Minimize2 } from 'lucide-react';
import VideoRenderer from './VideoRenderer';
import { useTileFullscreen } from '../hooks/useTileFullscreen';
import Avatar from '../../../shared/ui/Avatar';
import type { PresenceUser } from '../../../shared/types';

interface ParticipantGridProps {
  participants: PresenceUser[];
  currentUserId: string | undefined;
  onOpenSpeedTest?: (() => void) | undefined;
  getCameraStream?: (p: PresenceUser) => MediaStream | null;
}

// Alapértelmezett nézet: résztvevők rácsa
export default function ParticipantGrid({ participants, currentUserId, onOpenSpeedTest, getCameraStream }: ParticipantGridProps) {
  const solo = participants.length <= 1;
  const fullscreen = useTileFullscreen();
  const count = participants.length;
  const gridCols = count === 2
    ? 'grid-cols-1 sm:grid-cols-2'
    : count <= 4
      ? 'grid-cols-2'
      : 'grid-cols-2 md:grid-cols-3 lg:grid-cols-4';
  const compact = count > 4;

  return (
    <div className="flex-1 min-h-0 overflow-y-auto flex p-3 sm:p-6 w-full min-w-0">
      <div className={`w-full max-w-5xl m-auto ${
        solo ? 'flex justify-center items-center' : `grid ${gridCols} gap-2.5 sm:gap-4 auto-rows-fr`
      }`}>
        {participants.map((p) => {
          const camera = getCameraStream?.(p);
          const isFs = fullscreen.fullscreenId === p.id;
          return (
          <div
            key={p.id}
            data-tile-id={camera ? p.id : undefined}
            onDoubleClick={camera ? fullscreen.toggle : undefined}
            className={`rounded-3xl backdrop-blur-xl ${camera ? 'overflow-hidden' : 'p-4 sm:p-6'} flex flex-col items-center justify-center relative group transition-all border ${
              isFs ? 'bg-void' : 'bg-surface-1/55'
            } ${
              p.isSpeaking ? 'border-accent-cyan shadow-[0_0_0_2px_rgb(var(--accent-cyan)/0.5),0_0_32px_-4px_rgb(var(--accent-cyan)/0.5)]' : 'border-white/[0.08] shadow-[0_8px_32px_-12px_rgb(var(--bg-void)/0.8)]'
            } ${
              camera ? 'aspect-video w-full ' + (solo ? 'max-w-2xl' : 'min-h-[140px] sm:min-h-[190px]') : solo ? 'w-full max-w-md sm:max-w-lg min-h-[200px] sm:min-h-[260px]' : 'min-h-[140px] sm:min-h-[190px]'
            }`}
            style={isFs ? { aspectRatio: 'auto' } : undefined}
          >
            {p.speedTest && (
              <div
                className="absolute top-2.5 left-2.5 sm:top-3 sm:left-3 px-1.5 sm:px-2 py-0.5 rounded-full text-[9px] sm:text-[10px] font-mono flex items-center gap-1 cursor-pointer bg-void/80 border border-white/10 text-online backdrop-blur"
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
                  className={`absolute inset-0 ${isFs ? 'object-contain' : 'object-cover'} ${p.id === currentUserId ? '-scale-x-100' : ''}`}
                />
                <button
                  type="button"
                  onClick={fullscreen.toggle}
                  title={isFs ? 'Kilépés a teljes képernyőből' : 'Teljes képernyő (dupla kattintás)'}
                  className="absolute top-2 right-2 sm:top-3 sm:right-3 p-1.5 sm:p-2 rounded-xl text-fg z-10 transition-opacity opacity-100 sm:opacity-0 sm:group-hover:opacity-100 bg-void/70 border border-white/10 backdrop-blur-xl"
                >
                  {isFs ? <Minimize2 className="w-3.5 h-3.5 sm:w-4 sm:h-4" /> : <Maximize2 className="w-3.5 h-3.5 sm:w-4 sm:h-4" />}
                </button>
                <div
                  className="absolute bottom-2.5 left-2.5 sm:bottom-3 sm:left-3 flex items-center gap-1 px-2 py-0.5 rounded-lg text-xs font-semibold text-fg max-w-[70%] bg-void/70 backdrop-blur"
                >
                  <span className="truncate">{p.username}</span>
                  {p.id === currentUserId && <span className="font-normal opacity-70">(Te)</span>}
                </div>
              </>
            ) : (
              <>
            <div className="relative mb-2.5 sm:mb-3">
              <Avatar user={p} size={compact ? 'lg' : 'xl'} speaking={p.isSpeaking} />
              {p.isSpeaking && (
                <div className="absolute -bottom-1 -right-1 p-0.5 sm:p-1 rounded-full bg-accent-grad text-on-accent shadow-[0_0_14px_rgb(var(--accent-cyan)/0.6)]">
                  <Volume2 className="w-3.5 h-3.5 sm:w-4 sm:h-4 animate-bounce" />
                </div>
              )}
            </div>

            <div className="text-center">
              <div className="font-semibold text-xs sm:text-sm flex items-center gap-1 justify-center text-fg px-2.5 py-1 rounded-full bg-void/40 border border-white/[0.06]">
                <span className="truncate max-w-[120px] sm:max-w-none">{p.username}</span>
                {p.id === currentUserId && (
                  <span className="text-[10px] sm:text-[11px] font-normal text-fg-faint">
                    Te
                  </span>
                )}
              </div>
            </div>

              </>
            )}

            <div className="absolute bottom-2.5 right-2.5 sm:bottom-3 sm:right-3 flex items-center gap-1">
              {p.isMuted && (
                <div className="p-1.5 rounded-full bg-danger/15 border border-danger/40 text-danger backdrop-blur" title="Némítva">
                  <MicOff className="w-2.5 h-2.5 sm:w-3.5 sm:h-3.5" />
                </div>
              )}
              {p.isDeafened && (
                <div className="p-1.5 rounded-full bg-danger/15 border border-danger/40 text-danger backdrop-blur" title="Süketítve">
                  <Headphones className="w-2.5 h-2.5 sm:w-3.5 sm:h-3.5" />
                </div>
              )}
            </div>
          </div>
          );
        })}
      </div>
    </div>
  );
}
