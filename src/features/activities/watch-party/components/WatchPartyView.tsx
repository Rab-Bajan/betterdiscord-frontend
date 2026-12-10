import React, { useState, useEffect, useRef } from 'react';
import {
  Play,
  RotateCcw,
  Maximize2,
  Minimize2,
  PowerOff,
  Timer,
  Radio,
  Youtube
} from 'lucide-react';
import { extractYouTubeId, isWatchState } from '../lib/youtube';
import { loadYouTubeApi, YouTubeSyncPlayer } from '../lib/YouTubeSyncPlayer';
import WatchPartyStartPanel from './WatchPartyStartPanel';
import { isRecord, stringField } from '../../../../shared/lib/guards';
import type { SocketLike } from '../../../../shared/services/socket/SocketLike';
import type { CurrentUser, PresenceUser } from '../../../../shared/types';
import { Button, IconButton } from '../../../../shared/ui/controls';
import ActivityHeader from '../../ActivityHeader';
import type { RoomSession } from '../../../voice-room/types';

interface FloatingReaction {
  id: string | undefined;
  emoji: string | undefined;
  username: string | undefined;
  left: number;
}

interface WatchPartyViewProps {
  channelId: string | undefined;
  channelName: string | undefined;
  currentUser: CurrentUser | null;
  socket: SocketLike | null | undefined;
  watchState: RoomSession | undefined;
  onClose: () => void;
  /** Room members for the header avatar stack. */
  participants?: PresenceUser[];
}

export default function WatchPartyView({
  channelId,
  channelName,
  currentUser,
  socket,
  watchState: session,
  onClose,
  participants = []
}: WatchPartyViewProps) {
  const watchState = isWatchState(session) ? session : null;
  const containerRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<YouTubeSyncPlayer | null>(null);
  const playerHostRef = useRef<HTMLDivElement>(null);
  const watchStateRef = useRef(watchState);
  watchStateRef.current = watchState;

  // Helyi input állapotok
  const [inputUrl, setInputUrl] = useState('');
  const [isFullScreen, setIsFullScreen] = useState(false);
  const [reactions, setReactions] = useState<FloatingReaction[]>([]);
  const [countdownNumber, setCountdownNumber] = useState<number | null>(null);
  const [countdownSender, setCountdownSender] = useState('');

  const activeVideoId = watchState?.active ? watchState.videoId : null;
  const isSessionActive = !!activeVideoId;

  // 1. YouTube IFrame API betöltése dinamikusan
  useEffect(() => {
    loadYouTubeApi();
  }, []);

  // Belépéskor / visszatéréskor friss állapotot kérünk a szervertől
  useEffect(() => {
    socket?.emit('watch:get-state', { channelId });
  }, [socket, channelId]);

  // 2. YouTube lejátszó létrehozása (videóváltáskor új példány, az ÉLŐ időkódtól indulva)
  useEffect(() => {
    const host = playerHostRef.current;
    if (!activeVideoId || !host) return undefined;

    const player = new YouTubeSyncPlayer({
      getState: () => watchStateRef.current,
      onLocalControl: (action, currentTime) => socket?.emit('watch:playback-control', { channelId, action, currentTime })
    });
    player.start(host, activeVideoId);
    playerRef.current = player;

    return () => {
      player.destroy();
      playerRef.current = null;
    };
  }, [activeVideoId, socket, channelId]);

  // 3. Socket szinkron események figyelése
  useEffect(() => {
    if (!socket) return undefined;

    // Lejátszás vezérlés szinkron (Play / Pause / Seek)
    const handleSyncEvent = (payload: unknown) => {
      if (isRecord(payload)) playerRef.current?.applyRemote(payload.action, payload.currentTime);
    };

    // Visszaszámláló szinkron (3... 2... 1... Indítás!)
    const handleCountdownStart = (payload: unknown) => {
      setCountdownSender(stringField(payload, 'triggeredBy') ?? '');
      setCountdownNumber(3);

      const interval = setInterval(() => {
        setCountdownNumber((prev) => {
          if (prev === null) return null;
          if (prev <= 1) {
            clearInterval(interval);
            setTimeout(() => setCountdownNumber(null), 1200);
            return 0; // "INDÍTÁS!"
          }
          return prev - 1;
        });
      }, 1000);
    };

    // Lebegő reakciók (🍿 Popcorn, 🔥 Tűz, stb.)
    const handleReactionReceived = (payload: unknown) => {
      const id = stringField(payload, 'id');
      const newReaction: FloatingReaction = {
        id,
        emoji: stringField(payload, 'emoji'),
        username: stringField(payload, 'username'),
        left: Math.random() * 70 + 15
      };
      setReactions((prev) => [...prev.slice(-15), newReaction]);

      setTimeout(() => {
        setReactions((prev) => prev.filter((r) => r.id !== id));
      }, 2500);
    };

    socket.on('watch:sync-event', handleSyncEvent);
    socket.on('watch:countdown-start', handleCountdownStart);
    socket.on('watch:reaction-received', handleReactionReceived);

    return () => {
      socket.off('watch:sync-event', handleSyncEvent);
      socket.off('watch:countdown-start', handleCountdownStart);
      socket.off('watch:reaction-received', handleReactionReceived);
    };
  }, [socket]);

  // 4. Média indítása / módosítása
  const handleStartMedia = (overrideUrl?: string, overrideTitle?: string) => {
    const rawUrl = (overrideUrl || inputUrl).trim();
    if (!rawUrl) return;

    const ytId = extractYouTubeId(rawUrl);
    if (!ytId) {
      alert('Kérlek érvényes YouTube videó linket vagy ID-t adj meg!');
      return;
    }

    const title = overrideTitle || 'YouTube Videó';

    socket?.emit('watch:update-media', {
      channelId,
      service: 'youtube',
      url: rawUrl,
      videoId: ytId,
      title
    });

    setInputUrl('');
  };

  // 5. Szinkron visszaszámláló kérése
  const handleTriggerCountdown = () => {
    socket?.emit('watch:countdown', { channelId });
  };

  // 6. Reakció küldése
  const handleSendReaction = (emoji: string) => {
    socket?.emit('watch:reaction', { channelId, emoji });
  };

  // 7. Session leállítása
  const handleStopSession = () => {
    if (window.confirm('Biztosan leállítod a közös YouTube nézést ebben a szobában?')) {
      socket?.emit('watch:stop', { channelId });
    }
  };

  // 8. Kényszerített újraszinkronizálás
  const handleResync = () => {
    if (watchState) playerRef.current?.resync(watchState);
  };

  // Teljes képernyő kezelés
  const toggleFullScreen = () => {
    if (!containerRef.current) return;
    if (!document.fullscreenElement) {
      containerRef.current.requestFullscreen?.().then(() => setIsFullScreen(true)).catch(() => {});
    } else {
      document.exitFullscreen?.().then(() => setIsFullScreen(false)).catch(() => {});
    }
  };

  useEffect(() => {
    const handleFsChange = () => setIsFullScreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', handleFsChange);
    return () => document.removeEventListener('fullscreenchange', handleFsChange);
  }, []);

  const subtitle = isSessionActive
    ? `Élő szinkron · ${watchState?.title || watchState?.url} · Indította: ${watchState?.startedBy || 'Valaki'}`
    : `${channelName || 'Szoba'} · Nincs lejátszott videó`;

  return (
    <div
      ref={containerRef}
      className={`flex-1 flex flex-col min-h-0 overflow-hidden select-none relative ${isFullScreen ? 'bg-void' : ''}`}
    >
      {/* 1. FEJLÉC */}
      <ActivityHeader icon={<Youtube />} title="Közös YouTube" subtitle={subtitle} onBack={onClose} backLabel="Vissza a szobába (Hang és videó a háttérben megmarad)" participants={participants}>
        {isSessionActive && (
          <>
            <IconButton label="Videó időkód újraszinkronizálása a szobához" onClick={handleResync}>
              <RotateCcw className="w-4 h-4" />
            </IconButton>
            <Button
              kind="glass"
              onClick={handleTriggerCountdown}
              title="Közös visszaszámlálás indítása (3-2-1)"
              className="px-3 !text-warn !border-warn/30"
            >
              <Timer className="w-4 h-4" />
              <span className="hidden sm:inline">3-2-1 Szinkron</span>
            </Button>
            <IconButton label={isFullScreen ? 'Kilépés a teljes képernyőből' : 'Teljes képernyő'} onClick={toggleFullScreen} className="hidden sm:inline-flex">
              {isFullScreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            </IconButton>
            <Button
              kind="glass"
              onClick={handleStopSession}
              title="YouTube session leállítása mindenki számára"
              className="px-3 !text-danger !border-danger/30"
            >
              <PowerOff className="w-4 h-4" />
              <span className="hidden sm:inline">Leállítás</span>
            </Button>
          </>
        )}
      </ActivityHeader>

      {/* 2. LEBEGŐ SZINKRON VISSZASZÁMLÁLÓ (3... 2... 1... INDÍTÁS!) */}
      {countdownNumber !== null && (
        <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-md pointer-events-none animate-in fade-in duration-200">
          <div className="flex flex-col items-center gap-3">
            <span className="text-xs font-bold uppercase tracking-widest text-warn bg-warn/20 px-3 py-1 rounded-full border border-warn/30">
              ⏱️ {countdownSender} szinkron visszaszámlálást indított
            </span>
            <div className="text-8xl sm:text-9xl font-black text-transparent bg-clip-text bg-gradient-to-tr from-warn to-danger animate-bounce">
              {countdownNumber === 0 ? '▶️ INDÍTÁS!' : countdownNumber}
            </div>
            <span className="text-xs text-fg-muted">
              {countdownNumber === 0 ? 'Kattints a lejátszásra most!' : 'Készülj fel a lejátszásra...'}
            </span>
          </div>
        </div>
      )}

      {/* 3. LEBEGŐ REAKCIÓK ZÁPORA */}
      <div className="absolute inset-0 pointer-events-none overflow-hidden z-40">
        {reactions.map((r) => (
          <div
            key={r.id}
            style={{ left: `${r.left}%` }}
            className="absolute bottom-16 flex flex-col items-center animate-reaction-rise"
          >
            <span className="text-3xl filter drop-shadow-lg">{r.emoji}</span>
            <span className="text-[10px] bg-black/70 text-white px-1.5 py-0.2 rounded font-semibold whitespace-nowrap border border-white/10">
              {r.username}
            </span>
          </div>
        ))}
      </div>

      {/* 4. SZÍNPAD */}
      <div className={`flex-1 min-h-0 mx-3 sm:mx-4 rounded-3xl overflow-hidden border border-white/[0.08] bg-black relative flex flex-col ${isSessionActive ? '' : 'mb-3'}`}>
        {!isSessionActive ? (
          <WatchPartyStartPanel inputUrl={inputUrl} setInputUrl={setInputUrl} onStartMedia={handleStartMedia} />
        ) : (
          <div ref={playerHostRef} className="w-full h-full max-h-full"></div>
        )}
      </div>

      {/* 5. ÜVEG VEZÉRLŐSÁV: szinkron állapot, videó csere, reakciók */}
      {isSessionActive && (
        <div className="m-3 mr-14 sm:ml-4 px-3 py-2 rounded-2xl bg-surface-1/55 border border-white/[0.08] backdrop-blur-xl flex items-center justify-between gap-3 text-xs text-fg-muted z-10 flex-shrink-0">
          <span className="flex items-center gap-1.5 text-online font-semibold truncate min-w-0" title="A Play, Pause és Seek műveletek valós időben szinkronizálódnak mindenkinek!">
            <Radio className="w-3.5 h-3.5 animate-pulse flex-shrink-0" />
            <span className="truncate">Szinkronban ({channelName || 'Szoba'})</span>
          </span>

          {/* Videó csere link */}
          <div className="hidden lg:flex items-center gap-2 flex-1 max-w-xl">
            <div className="flex-1 flex items-center h-9 bg-surface-2/70 border border-white/10 rounded-xl px-3 focus-within:border-accent-blue/60 transition">
              <input
                type="text"
                value={inputUrl}
                onChange={(e) => setInputUrl(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleStartMedia()}
                placeholder="Másolj be YouTube videó linket (pl. https://youtu.be/...)"
                aria-label="YouTube videó link"
                className="bg-transparent text-xs text-fg placeholder-fg-muted focus:outline-none flex-1 truncate"
              />
              {inputUrl && (
                <button onClick={() => setInputUrl('')} aria-label="Link törlése" className="text-fg-muted hover:text-fg text-xs px-1">
                  ×
                </button>
              )}
            </div>
            <Button onClick={() => handleStartMedia()} className="h-9 px-3 text-xs">
              <Play className="w-3.5 h-3.5 fill-current" />
              <span>Betöltés</span>
            </Button>
          </div>

          {/* Lebegő reakció gombok */}
          <div className="flex items-center gap-1 flex-shrink-0">
            {['🍿', '🔥', '😂', '❤️', '😱', '👏'].map((emoji) => (
              <button
                key={emoji}
                onClick={() => handleSendReaction(emoji)}
                className="w-9 h-9 sm:w-8 sm:h-8 rounded-full bg-white/5 hover:bg-white/20 active:scale-125 transition flex items-center justify-center text-sm"
                title={`Reakció küldése: ${emoji}`}
              >
                {emoji}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
