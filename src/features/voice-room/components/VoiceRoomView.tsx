import React, { useState, useEffect, useRef, lazy, Suspense } from 'react';
import { Minimize } from 'lucide-react';
import { IconButton } from '../../../shared/ui/controls';
import WhiteboardView from '../../activities/whiteboard/components/WhiteboardView';
import CodeEditorView from '../../activities/code-editor/components/CodeEditorView';
import CasinoView from '../../games/casino/components/CasinoView';
import WatchPartyView from '../../activities/watch-party/components/WatchPartyView';
import ChessView from '../../games/chess/components/ChessView';
import BrowserView from '../../activities/browser/components/BrowserView';

// A 3D motor csak a játék megnyitásakor töltődik le
const GameView = lazy(() => import('../../games/arena/components/GameView'));
const MiskolcEmpireView = lazy(() => import('../../games/empire/components/MiskolcEmpireView'));
const MiskolcPhobiaView = lazy(() => import('../../games/phobia/components/MiskolcPhobiaView'));
const MiskolcSweepersView = lazy(() => import('../../games/sweepers/components/MiskolcSweepersView'));
// A pptx-olvasó is csak megnyitáskor
const SlidesView = lazy(() => import('../../activities/slides/components/SlidesView'));
import RoomTopBar from './RoomTopBar';
import RoomControlBar from './RoomControlBar';
import ActivityBanners from './ActivityBanners';
import ParticipantGrid from './ParticipantGrid';
import ScreenShareStage from './ScreenShareStage';
import { useScreenSharers } from '../hooks/useScreenSharers';
import type { Socket } from 'socket.io-client';
import type { CurrentUser, PresenceUser } from '../../../shared/types';
import type { VoiceChannel } from '../../chat/types';
import type { VoiceApi } from '../hooks/useVoice';
import type { RoomActivitiesApi } from '../hooks/useRoomActivities';
import type { RoomSubView } from '../types';

interface VoiceRoomViewProps {
  channel: VoiceChannel | undefined;
  /** The room the user is in; sessions are looked up by it. */
  roomId: string;
  participants?: PresenceUser[];
  currentUser: CurrentUser | null;
  socket: Socket;
  voice: VoiceApi;
  activities: RoomActivitiesApi;
  onOpenSpeedTest: () => void;
  /** Optional: the control bar shows a settings button only when given. */
  onOpenSettings?: (() => void) | undefined;
  /** Opens a sub-view from outside (sidebar tiles); seq makes repeat clicks re-trigger. */
  openView?: { view: RoomSubView; seq: number } | null | undefined;
  onClose: () => void;
  onOpenMobileSidebar: () => void;
}

export default function VoiceRoomView({
  channel,
  roomId,
  participants = [],
  currentUser,
  socket,
  voice,
  activities,
  onOpenSpeedTest,
  onOpenSettings,
  openView,
  onClose,
  onOpenMobileSidebar
}: VoiceRoomViewProps) {
  const currentUserId = currentUser?.id;
  const {
    isMuted, isDeafened, isScreenSharing, localScreenStream, remoteScreenStreams,
    isCameraOn, localCameraStream, remoteCameraStreams, setPeerVolume, setPeerSpatial
  } = voice;
  const { whiteboards } = activities;
  const casinoSession = activities.casinoSessions[roomId];
  const watchState = activities.watchSessions[roomId];
  const chessSession = activities.chessSessions[roomId];
  const empireSession = activities.empireSessions[roomId];
  const phobiaSession = activities.phobiaSessions[roomId];
  const sweepersSession = activities.sweepersSessions[roomId];
  const gameSession = activities.gameSessions[roomId];
  const browserSession = activities.browserSessions[roomId];

  const [subView, setSubView] = useState<RoomSubView>('stage');
  const backToStage = () => setSubView('stage');
  useEffect(() => { if (openView) setSubView(openView.view); }, [openView]);

  // Teljes képernyő a játékokhoz / aktivitásokhoz (a böngészőnek és a MiskolcSweepersnek saját gombja van)
  const mainRef = useRef<HTMLDivElement>(null);
  const [isMainFullscreen, setIsMainFullscreen] = useState(false);
  const canFullscreen = subView !== 'stage' && subView !== 'browser' && subView !== 'sweepers';

  useEffect(() => {
    const onChange = () => setIsMainFullscreen(document.fullscreenElement === mainRef.current);
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  const toggleMainFullscreen = () => {
    if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
    else mainRef.current?.requestFullscreen?.().catch(() => {});
  };

  // Ha elhagyjuk a nézetet, kilépünk a teljes képernyőből
  useEffect(() => {
    if (!canFullscreen && document.fullscreenElement === mainRef.current) {
      document.exitFullscreen?.().catch(() => {});
    }
  }, [canFullscreen]);

  // A MiskolcPhobia megnyitásakor megpróbálunk teljes képernyőre váltani (a böngésző elutasíthatja)
  useEffect(() => {
    if (subView === 'phobia' && !document.fullscreenElement) {
      mainRef.current?.requestFullscreen?.().catch(() => {});
    }
  }, [subView]);
  const toggleView = (view: RoomSubView) => setSubView((current) => (current === view ? 'stage' : view));

  const sharers = useScreenSharers({
    participants,
    currentUserId,
    isScreenSharing,
    localScreenStream,
    remoteScreenStreams
  });

  // A saját kamera tükrözve, a többieké a beérkező stream
  const getCameraStream = (p: PresenceUser): MediaStream | null =>
    p.id === currentUserId ? (isCameraOn ? localCameraStream : null) : remoteCameraStreams.get(p.id) || null;

  const channelId = channel?.id;
  const channelName = channel?.name;

  const renderMain = () => {
    switch (subView) {
      case 'game':
        return (
          <Suspense fallback={<div className="flex-1 flex items-center justify-center text-sm" style={{ color: 'rgb(var(--text-muted))' }}>Játék betöltése...</div>}>
            <GameView socket={socket} channelId={channelId} isAdmin={currentUser?.isAdmin === true} participants={participants} setPeerVolume={setPeerVolume} />
          </Suspense>
        );
      case 'browser':
        return (
          <BrowserView
            participants={participants}
            channelId={channelId}
            channelName={channelName}
            currentUser={currentUser}
            socket={socket}
            session={browserSession}
            onClose={backToStage}
            onStart={activities.startBrowser}
            onNavigate={activities.navigateBrowser}
            onBack={activities.browserBack}
            onForward={activities.browserForward}
            onReload={activities.browserReload}
            onReset={activities.browserReset}
            onSetMode={activities.setBrowserMode}
            onTakeControl={activities.takeBrowserControl}
            onReleaseControl={activities.releaseBrowserControl}
            onStop={activities.stopBrowser}
          />
        );
      case 'empire':
        return (
          <Suspense fallback={<div className="flex-1 flex items-center justify-center text-sm" style={{ color: 'rgb(var(--text-muted))' }}>MiskolcEmpire betöltése...</div>}>
            <MiskolcEmpireView socket={socket} currentUser={currentUser} channelId={channelId} channelSession={empireSession} onClose={backToStage} />
          </Suspense>
        );
      case 'phobia':
        return (
          <Suspense fallback={<div className="flex-1 flex items-center justify-center text-sm" style={{ color: 'rgb(var(--text-muted))' }}>A MÉH Telep betöltése (MiskolcPhobia)...</div>}>
            <MiskolcPhobiaView
              socket={socket}
              channelId={channelId}
              currentUser={currentUser}
              session={phobiaSession}
              setPeerSpatial={setPeerSpatial}
              onClose={backToStage}
            />
          </Suspense>
        );
      case 'sweepers':
        return (
          <Suspense fallback={<div className="flex-1 flex items-center justify-center text-sm" style={{ color: 'rgb(var(--text-muted))' }}>MVK Zrt. Járatbetöltés...</div>}>
            <MiskolcSweepersView
              socket={socket}
              channelId={channelId}
              voice={{
                isMuted,
                isDeafened,
                onToggleMute: voice.toggleMute,
                onToggleDeafen: voice.toggleDeafen,
                onDisconnect: voice.leaveChannel
              }}
              onClose={backToStage}
            />
          </Suspense>
        );
      case 'chess':
        return (
          <ChessView
            session={chessSession}
            currentUser={currentUser}
            channelId={channelId}
            channelName={channelName}
            onStart={activities.startChess}
            onJoin={activities.joinChess}
            onMove={activities.moveChess}
            onResign={activities.resignChess}
            onRematch={activities.rematchChess}
            onStop={activities.stopChess}
            onClose={backToStage}
          />
        );
      case 'watch':
        return (
          <WatchPartyView
            participants={participants}
            channelId={channelId}
            channelName={channelName}
            currentUser={currentUser}
            socket={socket}
            watchState={watchState}
            onClose={backToStage}
          />
        );
      case 'casino':
        return (
          <CasinoView
            channelId={channelId}
            channelName={channelName}
            currentUser={currentUser}
            session={casinoSession}
            onStartSession={activities.startCasino}
            onStopSession={activities.stopCasino}
            onClose={backToStage}
          />
        );
      case 'code':
        return (
          <CodeEditorView
            participants={participants}
            channelId={channelId}
            socket={socket}
            currentUser={currentUser}
            treeData={activities.codeTreeData}
            onLocalChange={activities.applyLocalCodeChange}
            onClose={backToStage}
          />
        );
      case 'slides':
        return (
          <Suspense fallback={<div className="flex-1 flex items-center justify-center text-sm" style={{ color: 'rgb(var(--text-muted))' }}>Diák betöltése...</div>}>
            <SlidesView key={roomId} channelId={roomId} socket={socket} participants={participants} onClose={backToStage} />
          </Suspense>
        );
      case 'whiteboard':
        return (
          <WhiteboardView
            participants={participants}
            channelId={channelId}
            socket={socket}
            currentUser={currentUser}
            whiteboards={whiteboards}
            activeBoardId={activities.activeWhiteboardId}
            onSelectBoard={activities.selectWhiteboard}
            onCreateBoard={activities.createWhiteboard}
            onDeleteBoard={activities.deleteWhiteboard}
            onClose={backToStage}
          />
        );
      default:
        return (
          <div className="flex-1 flex flex-col min-h-0 overflow-hidden px-3 pb-2 sm:px-7 sm:pb-0">
            {sharers.activeStream ? (
              <ScreenShareStage
                participants={participants}
                currentUserId={currentUserId}
                stream={sharers.activeStream}
                sharer={sharers.activeSharer}
                selectedSharerId={sharers.selectedSharerId}
                onSelectSharer={sharers.setSelectedSharerId}
                isSharing={sharers.isSharing}
                isDeafened={isDeafened}
                getCameraStream={getCameraStream}
              />
            ) : (
              <ParticipantGrid
                participants={participants}
                currentUserId={currentUserId}
                onOpenSpeedTest={onOpenSpeedTest}
                getCameraStream={getCameraStream}
              />
            )}
          </div>
        );
    }
  };

  return (
    <div className="flex-1 flex flex-col h-full relative select-none min-w-0 max-w-full overflow-hidden" style={{ background: 'radial-gradient(60% 50% at 20% 0%, rgb(var(--accent-blue)/0.18), transparent 70%), radial-gradient(50% 45% at 90% 100%, rgb(var(--accent-cyan)/0.12), transparent 70%), rgb(var(--bg-void))' }}>
      <RoomTopBar
        channel={channel}
        participantCount={participants.length}
        sharerCount={sharers.screenSharers.length}
        joinedAt={voice.joinedAt}
        ping={participants.find((p) => p.id === currentUserId)?.speedTest?.ping}
        onStartCasino={activities.startCasino}
        subView={subView}
        onChangeView={setSubView}
        whiteboardCount={whiteboards.length}
        casinoActive={!!casinoSession?.active}
        watchActive={!!watchState?.active}
        chessActive={!!chessSession?.active}
        empireActive={!!empireSession?.active}
        phobiaActive={!!phobiaSession?.active}
        sweepersActive={!!sweepersSession?.active}
        browserActive={!!browserSession?.active}
        gameActive={!!gameSession}
        onClose={onClose}
        onOpenMobileSidebar={onOpenMobileSidebar}
        onToggleFullscreen={canFullscreen ? toggleMainFullscreen : undefined}
      />

      <ActivityBanners
        subView={subView}
        phobiaSession={phobiaSession}
        sweepersSession={sweepersSession}
        watchState={watchState}
        casinoSession={casinoSession}
        chessSession={chessSession}
        empireSession={empireSession}
        browserSession={browserSession}
        gameSession={gameSession}
        onOpen={setSubView}
      />

      <div
        ref={mainRef}
        className="flex-1 flex flex-col min-h-0 min-w-0 relative overflow-hidden"
        style={{ background: 'transparent' }}
      >
        {/* Kilépés gomb csak teljes képernyőben, saját sávban, hogy ne takarja a panelt */}
        {isMainFullscreen && (
          <div className="flex justify-end px-3 pt-3 flex-shrink-0">
            <IconButton label="Kilépés a teljes képernyőből" onClick={toggleMainFullscreen}>
              <Minimize className="w-4 h-4" />
            </IconButton>
          </div>
        )}
        {renderMain()}
      </div>

      <RoomControlBar
        subView={subView}
        onToggleView={toggleView}
        isMuted={isMuted}
        isDeafened={isDeafened}
        isScreenSharing={isScreenSharing}
        isCameraOn={isCameraOn}
        onToggleCamera={voice.toggleCamera}
        whiteboardCount={whiteboards.length}
        watchActive={!!watchState?.active}
        onToggleMute={voice.toggleMute}
        onToggleDeafen={voice.toggleDeafen}
        onToggleScreenShare={voice.toggleScreenShare}
        onOpenSpeedTest={onOpenSpeedTest}
        onOpenSettings={onOpenSettings}
        onDisconnect={voice.leaveChannel}
      />
    </div>
  );
}
