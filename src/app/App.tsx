import React, { useState, useEffect, lazy, Suspense } from 'react';
import { socket } from '../shared/services/socket';
import ChannelSidebar from './layout/ChannelSidebar';
import IconRail, { type RailItem } from './layout/IconRail';
import ChatArea from '../features/chat/components/ChatArea';
import VoiceRoomView from '../features/voice-room/components/VoiceRoomView';
import UserListSidebar from './layout/UserListSidebar';
import LoginModal from '../features/auth/components/LoginModal';
import EditProfileModal from '../features/auth/components/EditProfileModal';
import SpeedTestModal from '../features/speed-test/components/SpeedTestModal';
import AutoplayBanner from '../shared/ui/AutoplayBanner';
import SpeedTestRequestToast from '../features/speed-test/components/SpeedTestRequestToast';
import AdminPanel from '../features/admin/components/AdminPanel';
import ServerNotices from '../features/admin/components/ServerNotices';
import GameAnalysisView from '../features/games/analysis/components/GameAnalysisView';
const MiskolcEmpireView = lazy(() => import('../features/games/empire/components/MiskolcEmpireView'));
const MiskolcPhobiaView = lazy(() => import('../features/games/phobia/components/MiskolcPhobiaView'));
const MiskolcRiderView = lazy(() => import('../features/games/rider/components/MiskolcRiderView'));
const RadioView = lazy(() => import('../features/radio/components/RadioView'));
const SettingsPage = lazy(() => import('../features/settings/components/SettingsPage'));
import { ShieldCheck, MessageSquare, AtSign, Gamepad2, Swords, Ghost, Sparkles, Footprints, Radio } from 'lucide-react';
import { useAuth } from '../features/auth/hooks/useAuth';
import { useServerData } from '../features/chat/hooks/useServerData';
import { useDirectMessages, dmKeyFor } from '../features/dm/hooks/useDirectMessages';
import { useVoice } from '../features/voice-room/hooks/useVoice';
import { useRoomActivities } from '../features/voice-room/hooks/useRoomActivities';
import { useSpeedTest } from '../features/speed-test/hooks/useSpeedTest';
import { useCall } from '../features/call/hooks/useCall';
import IncomingCallModal from '../features/call/components/IncomingCallModal';
import CallScreen from '../features/call/components/CallScreen';
import AudioSettings from '../features/call/components/AudioSettings';
import CallHistory from '../features/call/components/CallHistory';
import { radioPlayer } from '../features/radio/lib/radioPlayer';
import { roomRadio } from '../features/radio/lib/roomRadio';
import { useStopRadioOnLogout } from '../features/radio/hooks/useStopRadioOnLogout';
import type { DmPartner } from '../features/dm/types';
import type { RoomSubView } from '../features/voice-room/types';

type ViewMode = 'chat' | 'voice' | 'analysis' | 'empire' | 'phobia' | 'rider' | 'radio';

export default function App() {
  const [viewMode, setViewMode] = useState<ViewMode>('chat');
  const [showUserList, setShowUserList] = useState(window.innerWidth >= 1024);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [isAdminOpen, setIsAdminOpen] = useState(false);
  const [callMinimized, setCallMinimized] = useState(false);
  const [showCallSettings, setShowCallSettings] = useState(false);
  // W0: settings page entry (Abyss redesign); W1 must not edit these lines.
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [showCallHistory, setShowCallHistory] = useState(false);
  // Sidebar activity tiles ask the voice room to open a sub-view (seq re-triggers repeat clicks)
  const [openView, setOpenView] = useState<{ view: RoomSubView; seq: number } | null>(null);
  // Messages already seen per text channel; the difference is the unread badge
  const [seenCounts, setSeenCounts] = useState<Record<string, number>>({});

  const auth = useAuth(socket);
  const { currentUser } = auth;
  const server = useServerData(socket, auth.currentUserRef);
  const dm = useDirectMessages(socket, auth.currentUserRef);
  const speedTest = useSpeedTest(socket);

  const voice = useVoice(socket, {
    onScreenShareStart: () => setViewMode('voice'),
    onLeft: () => {
      activities.resetRoomState();
      setViewMode((mode) => (mode === 'voice' ? 'chat' : mode));
    }
  });
  const { activeVoiceChannel } = voice;

  // DM hanghívás. A hangszobából automatikusan kilépünk, mert egyszerre csak egy mikrofon-munkamenet él.
  const callApi = useCall(socket, auth.currentUserRef, {
    onBeforeCall: () => { if (activeVoiceChannel) voice.leaveChannel(); }
  });
  const { call } = callApi;
  // Hívás közben nem lehet hangszobába lépni (egy mikrofon, egy aktív hangkapcsolat)
  const joinVoiceChannel = (id: string) => {
    if (callApi.isInCall) {
      window.alert('Hívás közben nem csatlakozhatsz hangcsatornához. Fejezd be a hívást először.');
      return;
    }
    void voice.joinChannel(id);
  };
  useEffect(() => { if (!call) setCallMinimized(false); }, [call]);
  // A rádió elhallgat hívás és süketítés közben, utána magától folytatja
  const hasCall = !!call;
  useEffect(() => radioPlayer.setSuspended('call', hasCall), [hasCall]);
  useEffect(() => radioPlayer.setSuspended('deafen', voice.isDeafened), [voice.isDeafened]);
  useStopRadioOnLogout(socket, auth.isLoggedIn);
  // Hangszobában a rádió közös: mindenki ugyanazt az adót hallja
  useEffect(() => (activeVoiceChannel ? roomRadio.join(socket, activeVoiceChannel) : undefined), [activeVoiceChannel]);
  const activities = useRoomActivities(socket, currentUser, activeVoiceChannel);

  const viewingChannel = viewMode === 'chat' && !dm.activeDmPartner ? server.activeTextChannel : null;
  useEffect(() => {
    setSeenCounts((prev) => {
      const next = { ...prev };
      // shortcut: a channel's first-ever load counts as seen (no server read state), so history is never "unread"
      for (const [id, list] of Object.entries(server.messages)) {
        if (next[id] === undefined || id === viewingChannel) next[id] = list.length;
      }
      return next;
    });
  }, [server.messages, viewingChannel]);
  const unreadCounts = Object.fromEntries(
    Object.entries(server.messages).map(([id, list]) => [id, Math.max(0, list.length - (seenCounts[id] ?? list.length))])
  );

  // Minden eseménykezelő bekötése UTÁN csatlakozunk, így nem veszhet el az első üzenet
  useEffect(() => {
    socket.connect();
    return () => {
      socket.disconnect();
    };
  }, []);

  const handleLogout = () => {
    if (activeVoiceChannel) voice.leaveChannel();
    radioPlayer.stop();
    auth.logout();
  };

  const handleStartDm = (partner: DmPartner | null | undefined) => {
    if (!partner) return;
    dm.startDm(partner);
    setViewMode('chat');
  };

  const closeMobileSidebar = () => setMobileSidebarOpen(false);
  const openSpeedTest = () => speedTest.setIsOpen(true);

  const currentChannel = server.textChannels.find((ch) => ch.id === server.activeTextChannel);
  const currentVoiceChannel = server.voiceChannels.find((vc) => vc.id === activeVoiceChannel);
  const voiceParticipants = activeVoiceChannel ? server.voiceStates[activeVoiceChannel] || [] : [];

  const chatMessages =
    dm.activeDmPartner && currentUser
      ? dm.dmMessages[dmKeyFor(currentUser.username, dm.activeDmPartner.username)] || []
      : server.messages[server.activeTextChannel] || [];

  const go = (fn: () => void) => () => { fn(); closeMobileSidebar(); };
  const dmTarget = dm.dmPartners.find((p) => p.hasUnread) || dm.dmPartners[0];
  const railItems: RailItem[] = [
    {
      id: 'chat', title: 'Csevegés', icon: <MessageSquare className="w-5 h-5" />,
      active: viewMode === 'chat' && !dm.activeDmPartner,
      onClick: go(() => { dm.setActiveDmPartner(null); setViewMode('chat'); })
    },
    ...(dmTarget ? [{
      id: 'dm', title: 'Privát üzenetek', icon: <AtSign className="w-5 h-5" />,
      active: viewMode === 'chat' && !!dm.activeDmPartner, dot: dm.dmPartners.some((p) => p.hasUnread),
      onClick: go(() => handleStartDm(dmTarget))
    }] : []),
    { id: 'analysis', title: 'Játszma elemzés', icon: <Gamepad2 className="w-5 h-5" />, active: viewMode === 'analysis', onClick: go(() => setViewMode('analysis')) },
    { id: 'empire', title: 'MiskolcEmpire', icon: <Swords className="w-5 h-5" />, tone: 'text-warn', active: viewMode === 'empire', onClick: go(() => setViewMode('empire')) },
    { id: 'phobia', title: 'MiskolcPhobia', icon: <Ghost className="w-5 h-5" />, tone: 'text-accent-indigo', active: viewMode === 'phobia', onClick: go(() => setViewMode('phobia')) },
    { id: 'rider', title: 'MiskolcRider', icon: <Footprints className="w-5 h-5" />, tone: 'text-online', active: viewMode === 'rider', onClick: go(() => setViewMode('rider')) },
    { id: 'radio', title: 'Földgömb rádió', icon: <Radio className="w-5 h-5" />, tone: 'text-accent-cyan', active: viewMode === 'radio', onClick: go(() => setViewMode('radio')) },
    ...(activeVoiceChannel ? [{
      id: 'room', title: 'Hangszoba és tevékenységek', icon: <Sparkles className="w-5 h-5" />, tone: 'text-accent-cyan',
      active: viewMode === 'voice', onClick: go(() => setViewMode('voice'))
    }] : [])
  ];
  const railBottom: RailItem[] = currentUser?.isAdmin
    ? [{ id: 'admin', title: 'Admin menü', icon: <ShieldCheck className="w-5 h-5" />, tone: 'text-warn', active: isAdminOpen, onClick: go(() => setIsAdminOpen(true)) }]
    : [];

  return (
    <div className="flex flex-col h-screen w-screen overflow-hidden select-none" style={{ background: 'rgb(var(--bg-void))', color: 'rgb(var(--text-primary))' }}>
      {voice.autoplayBlocked && <AutoplayBanner onUnlock={voice.unlockAllAudio} />}

      <div className="flex flex-1 w-full overflow-hidden relative">
        {!auth.isLoggedIn && <LoginModal onLogin={auth.login} authError={auth.authError} />}
        <ServerNotices socket={socket} />

        {auth.isProfileModalOpen && (
          <EditProfileModal
            currentUser={currentUser}
            onSave={auth.updateProfile}
            onClose={() => auth.setIsProfileModalOpen(false)}
            error={auth.profileError}
          />
        )}

        {/* Ikonsáv + csatornasáv (mobilon teljes képernyős panel, asztali nézetben két oszlop) */}
        {currentUser && (
          <div className={`bg-void fixed inset-0 z-40 flex flex-col md:flex-row pt-safe md:pt-0 md:relative md:inset-auto transform transition-transform duration-200 ease-in-out md:translate-x-0 ${
            mobileSidebarOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'
          }`}>
            <IconRail items={railItems} bottom={railBottom} />
            <ChannelSidebar
              user={currentUser}
              textChannels={server.textChannels}
              voiceChannels={server.voiceChannels}
              activeTextChannel={dm.activeDmPartner ? null : server.activeTextChannel}
              onSelectTextChannel={(id) => {
                server.setActiveTextChannel(id);
                dm.setActiveDmPartner(null);
                setViewMode('chat');
                closeMobileSidebar();
              }}
              activeVoiceChannel={activeVoiceChannel}
              onJoinVoiceChannel={(id) => {
                joinVoiceChannel(id);
                closeMobileSidebar();
              }}
              onLeaveVoiceChannel={voice.leaveChannel}
              voiceStates={server.voiceStates}
              isMuted={voice.isMuted}
              isDeafened={voice.isDeafened}
              onToggleMute={voice.toggleMute}
              onToggleDeafen={voice.toggleDeafen}
              isScreenSharing={voice.isScreenSharing}
              onToggleScreenShare={voice.toggleScreenShare}
              onOpenVoiceView={() => {
                setViewMode('voice');
                closeMobileSidebar();
              }}
              isAnalysisActive={viewMode === 'analysis'}
              onOpenAnalysis={() => {
                setViewMode('analysis');
                closeMobileSidebar();
              }}
              isEmpireActive={viewMode === 'empire'}
              onOpenEmpire={() => {
                setViewMode('empire');
                closeMobileSidebar();
              }}
              empireSessions={activities.empireSessions}
              isPhobiaActive={viewMode === 'phobia'}
              onOpenPhobia={() => {
                setViewMode('phobia');
                closeMobileSidebar();
              }}
              phobiaSessions={activities.phobiaSessions}
              isRiderActive={viewMode === 'rider'}
              onOpenRider={() => {
                setViewMode('rider');
                closeMobileSidebar();
              }}
              isRadioActive={viewMode === 'radio'}
              onOpenRadio={go(() => setViewMode('radio'))}
              casinoSessions={activities.casinoSessions}
              watchSessions={activities.watchSessions}
              chessSessions={activities.chessSessions}
              browserSessions={activities.browserSessions}
              dmPartners={dm.dmPartners}
              activeDmPartnerId={dm.activeDmPartner?.id}
              onSelectDmPartner={(partner) => {
                handleStartDm(partner);
                closeMobileSidebar();
              }}
              onOpenProfile={() => setSettingsOpen(true)}
              onCloseMobile={closeMobileSidebar}
              onlineCount={server.onlineUsers.length}
              unreadCounts={unreadCounts}
              voiceJoinedAt={voice.joinedAt}
              onOpenActivity={activeVoiceChannel ? (view) => {
                setOpenView((prev) => ({ view, seq: (prev?.seq || 0) + 1 }));
                setViewMode('voice');
                closeMobileSidebar();
              } : undefined}
            />
          </div>
        )}

        {/* Központi nézet: hangszoba vagy csevegés */}
        {viewMode === 'analysis' ? (
          <GameAnalysisView onClose={() => setViewMode('chat')} />
        ) : viewMode === 'empire' ? (
          <Suspense fallback={<div className="flex-1 flex items-center justify-center text-sm" style={{ color: 'rgb(var(--text-muted))' }}>MiskolcEmpire betöltése...</div>}>
            <MiskolcEmpireView socket={socket} currentUser={currentUser} onClose={() => setViewMode('chat')} />
          </Suspense>
        ) : viewMode === 'phobia' ? (
          <Suspense fallback={<div className="flex-1 flex items-center justify-center text-sm" style={{ color: 'rgb(var(--text-muted))' }}>A MÉH Telep betöltése (MiskolcPhobia)...</div>}>
            <MiskolcPhobiaView
              socket={socket}
              channelId={activeVoiceChannel || 'phobia_lobby'}
              currentUser={currentUser}
              session={activities.phobiaSessions[activeVoiceChannel || 'phobia_lobby']}
              setPeerSpatial={voice.setPeerSpatial}
              onClose={() => setViewMode(activeVoiceChannel ? 'voice' : 'chat')}
            />
          </Suspense>
        ) : viewMode === 'rider' ? (
          <Suspense fallback={<div className="flex-1 flex items-center justify-center text-sm" style={{ color: 'rgb(var(--text-muted))' }}>MiskolcRider betöltése...</div>}>
            <MiskolcRiderView onClose={() => setViewMode('chat')} />
          </Suspense>
        ) : viewMode === 'radio' ? (
          <Suspense fallback={<div className="flex-1 flex items-center justify-center text-sm" style={{ color: 'rgb(var(--text-muted))' }}>Földgömb rádió betöltése...</div>}>
            <RadioView inVoiceRoom={!!activeVoiceChannel} onClose={() => setViewMode(activeVoiceChannel ? 'voice' : 'chat')} onOpenMobileSidebar={() => setMobileSidebarOpen(true)} />
          </Suspense>
        ) : viewMode === 'voice' && activeVoiceChannel ? (
          <VoiceRoomView
            channel={currentVoiceChannel}
            roomId={activeVoiceChannel}
            participants={voiceParticipants}
            currentUser={currentUser}
            socket={socket}
            voice={voice}
            activities={activities}
            onOpenSpeedTest={openSpeedTest}
            openView={openView}
            onOpenSettings={() => setSettingsOpen(true)}
            onClose={() => setViewMode('chat')}
            onOpenMobileSidebar={() => setMobileSidebarOpen(true)}
          />
        ) : (
          <ChatArea
            isDm={!!dm.activeDmPartner}
            dmPartner={dm.activeDmPartner}
            channel={dm.activeDmPartner ? null : currentChannel}
            messages={chatMessages}
            onSendMessage={dm.activeDmPartner ? dm.sendDmMessage : server.sendMessage}
            onReportMessage={dm.activeDmPartner ? dm.reportMessage : undefined}
            currentUsername={currentUser?.username}
            onToggleUserList={() => setShowUserList((v) => !v)}
            showUserList={showUserList}
            onJoinVoiceChannel={joinVoiceChannel}
            activeVoiceChannel={activeVoiceChannel}
            onOpenSpeedTest={openSpeedTest}
            onOpenMobileSidebar={() => setMobileSidebarOpen(true)}
            onStartCall={dm.activeDmPartner ? callApi.startCall : undefined}
            callBusy={callApi.isInCall}
            onOpenCallSettings={() => setShowCallSettings(true)}
            onOpenCallHistory={() => setShowCallHistory(true)}
            onlineUsers={server.onlineUsers}
            voiceStates={server.voiceStates}
            voiceChannels={server.voiceChannels}
          />
        )}

        {/* Jobb oldali felhasználólista */}
        {showUserList && (
          <>
            <div
              onClick={() => setShowUserList(false)}
              className="fixed inset-0 bg-black/60 backdrop-blur-sm z-30 lg:hidden transition-opacity animate-in fade-in"
            />
            <div className="fixed inset-y-0 right-0 z-40 max-w-[85vw] pt-safe pb-safe lg:pt-0 lg:pb-0 lg:max-w-none lg:relative lg:translate-x-0 shadow-2xl lg:shadow-none animate-in slide-in-from-right duration-200 bg-ground">
              <UserListSidebar
                users={server.onlineUsers}
                currentUserId={currentUser?.id}
                onStartDm={handleStartDm}
                onOpenProfile={() => auth.setIsProfileModalOpen(true)}
                onOpenSpeedTest={openSpeedTest}
                onClose={() => setShowUserList(false)}
              />
            </div>
          </>
        )}

        {/* Admin menü: az ikonsáv pajzsa csak admin jogú felhasználónak jelenik meg (a szerver is ellenőrzi) */}
        {currentUser?.isAdmin && (
          <>
            {isAdminOpen && (
              <AdminPanel
                socket={socket}
                channelId={activeVoiceChannel}
                currentUser={currentUser}
                onClose={() => setIsAdminOpen(false)}
              />
            )}
          </>
        )}

        {/* DM hanghívás: bejövő hívás, kimenő/aktív hívás, beállítások, előzmények */}
        {call && call.direction === 'incoming' && call.status === 'ringing' && (
          <IncomingCallModal call={call} onAccept={callApi.acceptCall} onDecline={callApi.declineCall} />
        )}
        {call && !(call.direction === 'incoming' && call.status === 'ringing') && (
          <CallScreen
            call={call}
            minimized={callMinimized}
            onToggleMinimize={() => setCallMinimized((v) => !v)}
            onOpenSettings={() => setShowCallSettings(true)}
            onDismiss={callApi.dismiss}
            controls={{
              callApi,
              onToggleMute: callApi.toggleMute,
              onEnd: callApi.endCall,
              onRetryAudio: callApi.retryAudio
            }}
          />
        )}
        {settingsOpen && (
          <Suspense fallback={null}>
            <SettingsPage
              currentUser={currentUser}
              onSaveProfile={auth.updateProfile}
              profileError={auth.profileError}
              onEditProfile={() => auth.setIsProfileModalOpen(true)}
              callApi={callApi}
              onOpenSpeedTest={openSpeedTest}
              lastSpeedTest={server.onlineUsers.find((u) => u.id === currentUser?.id)?.speedTest}
              onOpenAdmin={currentUser?.isAdmin ? () => setIsAdminOpen(true) : undefined}
              onLogout={() => { setSettingsOpen(false); handleLogout(); }}
              onClose={() => { if (!auth.isProfileModalOpen && !speedTest.isOpen && !isAdminOpen) setSettingsOpen(false); }}
            />
          </Suspense>
        )}
        {showCallSettings && <AudioSettings call={callApi} onClose={() => setShowCallSettings(false)} />}
        {showCallHistory && dm.activeDmPartner && (
          <CallHistory
            socket={socket}
            partner={dm.activeDmPartner}
            myUsername={currentUser?.username}
            onCallAgain={callApi.startCall}
            callDisabled={callApi.isInCall}
            onClose={() => setShowCallHistory(false)}
          />
        )}

        <SpeedTestModal
          isOpen={speedTest.isOpen}
          onClose={() => speedTest.setIsOpen(false)}
          socket={socket}
          currentUser={currentUser}
          onlineUsers={server.onlineUsers}
          onRequestUserTest={speedTest.requestUserTest}
          onShareResultToChat={(text) => server.sendMessage(text)}
        />

        {speedTest.requestToast && (
          <SpeedTestRequestToast
            requesterName={speedTest.requestToast.requesterName}
            onAccept={() => {
              speedTest.setRequestToast(null);
              openSpeedTest();
            }}
            onDismiss={() => speedTest.setRequestToast(null)}
          />
        )}
      </div>
    </div>
  );
}
