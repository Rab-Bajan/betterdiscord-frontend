import React, { useState, useRef, useEffect } from 'react';
import { Maximize2, MonitorUp, Users } from 'lucide-react';
import VideoRenderer from './VideoRenderer';
import { TileLabel, tileClass, tileStyle } from './ParticipantGrid';
import { useTileFullscreen } from '../hooks/useTileFullscreen';
import Avatar from '../../../shared/ui/Avatar';
import type { PresenceUser } from '../../../shared/types';

interface ScreenShareStageProps {
  participants: PresenceUser[];
  currentUserId: string | undefined;
  stream: MediaStream;
  sharer: PresenceUser | undefined;
  selectedSharerId: string | null;
  onSelectSharer: (id: string | null) => void;
  isSharing: (p: PresenceUser) => boolean;
  isDeafened: boolean;
  getCameraStream?: (p: PresenceUser) => MediaStream | null;
}

// Képernyőmegosztás nézet (Figma 02): nagy színpad balra, résztvevő-csempék oszlopban jobbra
// (keskeny képernyőn alul egy sorban).
export default function ScreenShareStage({
  participants,
  currentUserId,
  stream,
  sharer,
  selectedSharerId,
  onSelectSharer,
  isSharing,
  isDeafened,
  getCameraStream
}: ScreenShareStageProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  const cameraFs = useTileFullscreen();
  const [isFullScreen, setIsFullScreen] = useState(false);

  useEffect(() => {
    const onChange = () => setIsFullScreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  const toggleFullScreen = () => {
    if (!stageRef.current) return;
    if (!document.fullscreenElement) stageRef.current.requestFullscreen?.().catch(() => {});
    else document.exitFullscreen?.().catch(() => {});
  };

  // Valós adat: nézők = a szoba többi tagja; felbontás a videósáv beállításaiból (ha a böngésző megadja)
  const viewers = Math.max(0, participants.length - 1);
  const settings = stream.getVideoTracks()[0]?.getSettings();
  const resolution = settings?.height ? `${settings.height}p${settings.frameRate ? Math.round(settings.frameRate) : ''}` : null;

  return (
    <div className="flex-1 flex flex-col lg:flex-row min-h-0 gap-2.5 sm:gap-4">
      <div
        ref={stageRef}
        className="flex-1 w-full min-h-[40vh] sm:min-h-0 overflow-hidden relative flex items-center justify-center group rounded-3xl border border-accent-blue/50 p-3 pt-14 sm:p-12 sm:pt-16 shadow-[0_0_40px_-12px_rgb(var(--accent-blue)/0.5)]"
        style={{ background: 'radial-gradient(90% 80% at 70% 100%, rgb(var(--accent-blue)/0.35), transparent 70%), rgb(var(--surface-1)/0.7)' }}
      >
        <VideoRenderer stream={stream} isMuted={selectedSharerId === currentUserId || !!isDeafened} className="max-h-full max-w-full rounded-2xl" />

        <div className="absolute top-3 left-3 sm:top-5 sm:left-5 flex items-center gap-2 z-10 min-w-0 max-w-[calc(100%-4rem)]">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] sm:text-xs font-bold text-on-accent bg-danger shadow-[0_0_14px_rgb(var(--status-danger)/0.5)] min-w-0">
            <MonitorUp className="w-3.5 h-3.5 flex-shrink-0" />
            <span className="truncate">ÉLŐ · {sharer?.username} képernyője</span>
          </span>
          <span className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold text-fg-muted bg-void/60 border border-white/10 backdrop-blur flex-shrink-0">
            <Users className="w-3.5 h-3.5" />
            {viewers} néző{resolution && ` · ${resolution}`}
          </span>
        </div>

        <div className="absolute top-3 right-3 sm:top-5 sm:right-5 flex items-center gap-1.5 z-10 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
          <button
            onClick={toggleFullScreen}
            title={isFullScreen ? 'Kilépés a teljes képernyőből' : 'Teljes képernyő'}
            className="p-1.5 sm:p-2 rounded-xl text-fg transition bg-void/70 border border-white/10 backdrop-blur-xl"
          >
            <Maximize2 className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
          </button>
        </div>
      </div>

      <div className="h-24 sm:h-32 lg:h-auto lg:w-[300px] xl:w-[340px] flex-shrink-0 flex lg:flex-col gap-2.5 sm:gap-4 overflow-x-auto lg:overflow-x-hidden lg:overflow-y-auto scrollbar-none">
        {participants.map((p) => {
          const sharing = isSharing(p);
          const selected = selectedSharerId === p.id;
          const camera = getCameraStream?.(p);
          return (
            <div
              key={p.id}
              onClick={() => sharing && onSelectSharer(p.id)}
              className={`${tileClass(p.isSpeaking)} h-full min-w-[120px] sm:min-w-[160px] lg:min-w-0 lg:h-auto lg:flex-1 lg:min-h-[150px] p-2 sm:p-3 flex flex-col items-center justify-center gap-1.5 sm:gap-3 relative flex-shrink-0 ${sharing ? 'cursor-pointer' : ''} ${
                selected ? '!border-accent-blue' : sharing && !p.isSpeaking ? '!border-danger/60' : ''
              }`}
              style={tileStyle(p.isSpeaking)}
            >
              {camera ? (
                <div
                  data-tile-id={`cam-${p.id}`}
                  onDoubleClick={cameraFs.toggle}
                  title="Dupla kattintás: teljes képernyő"
                  className={`w-full flex-1 min-h-0 rounded-2xl overflow-hidden ${cameraFs.fullscreenId === `cam-${p.id}` ? 'bg-void' : ''}`}
                >
                  <VideoRenderer
                    stream={camera}
                    isMuted
                    className={`${cameraFs.fullscreenId === `cam-${p.id}` ? 'object-contain' : 'object-cover'} ${p.id === currentUserId ? '-scale-x-100' : ''}`}
                  />
                </div>
              ) : (
                <div className="w-10 h-10 sm:w-14 sm:h-14 lg:w-[72px] lg:h-[72px]">
                  <Avatar user={p} size="fill" speaking={p.isSpeaking} />
                </div>
              )}
              <TileLabel p={p} isSelf={p.id === currentUserId} className="!text-[11px] sm:!text-[13px]" />

              {sharing && (
                <span className="absolute top-2 right-2 inline-flex items-center gap-1 text-on-accent text-[9px] sm:text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-danger">
                  <MonitorUp className="w-3 h-3" />
                  ÉLŐ
                </span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
