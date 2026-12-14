import React, { Fragment, useState, useRef, useEffect, type DragEvent } from 'react';
import { Hash, UploadCloud, Volume2 } from 'lucide-react';
import Avatar from '../../../shared/ui/Avatar';
import type { CallPartner } from '../../call/types';
import type { Ack, Attachment, PresenceUser, VoiceStates } from '../../../shared/types';
import { dayLabel, messageDay } from '../lib/messageDay';
import { useAttachmentUpload } from '../hooks/useAttachmentUpload';
import type { ChatMessage, TextChannel, VoiceChannel } from '../types';
import ChatHeader from './ChatHeader';
import ImageLightbox from './ImageLightbox';
import MessageItem from './MessageItem';
import MessageComposer from './MessageComposer';

interface ChatAreaProps {
  channel: TextChannel | null | undefined;
  messages?: ChatMessage[];
  onSendMessage: (text: string, attachments: Attachment[]) => void;
  onToggleUserList: () => void;
  showUserList: boolean;
  onJoinVoiceChannel: (channelId: string) => void;
  activeVoiceChannel: string | null | undefined;
  onOpenSpeedTest?: () => void;
  onOpenMobileSidebar?: () => void;
  isDm?: boolean;
  dmPartner?: CallPartner | null;
  onReportMessage?: ((messageId: string, reason: string) => Promise<Ack>) | undefined;
  currentUsername: string | null | undefined;
  onStartCall?: ((partner: CallPartner) => void) | undefined;
  callBusy?: boolean;
  onOpenCallSettings?: () => void;
  onOpenCallHistory?: () => void;
  /** Header avatar stack, "N online" and ADMIN chips. */
  onlineUsers?: PresenceUser[];
  /** Mobile "who is in voice" banner and the "N hangban" count. */
  voiceStates?: VoiceStates;
  voiceChannels?: VoiceChannel[];
}

const NO_USERS: PresenceUser[] = [];

export default function ChatArea({
  channel,
  messages = [],
  onSendMessage,
  onToggleUserList,
  showUserList,
  onJoinVoiceChannel,
  activeVoiceChannel,
  onOpenSpeedTest,
  onOpenMobileSidebar,
  isDm = false,
  dmPartner = null,
  onReportMessage,
  currentUsername,
  onStartCall,
  callBusy = false,
  onOpenCallSettings,
  onOpenCallHistory,
  onlineUsers = NO_USERS,
  voiceStates = {},
  voiceChannels = []
}: ChatAreaProps) {
  const [isDragging, setIsDragging] = useState(false);
  const [lightboxImage, setLightboxImage] = useState<Attachment | null>(null);
  const upload = useAttachmentUpload();

  // Admin jelvény: csak az éppen online adminokról tudjuk, hogy adminok
  const adminNames = new Set(onlineUsers.filter((u) => u.isAdmin).map((u) => u.username.toLowerCase()));
  const inVoiceCount = Object.values(voiceStates).reduce((n, list) => n + list.length, 0);
  // Mobil sáv: a legnépesebb hangszoba, amelyben még nem vagyok benne
  const busiestRoom = isDm ? null : voiceChannels
    .map((vc) => ({ vc, users: voiceStates[vc.id] || [] }))
    .filter((r) => r.users.length > 0 && r.vc.id !== activeVoiceChannel)
    .sort((a, b) => b.users.length - a.users.length)[0];
  let lastDay: number | null = null;

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const dragCounterRef = useRef(0);

  const handleReport = async (msg: ChatMessage) => {
    if (!onReportMessage) return;
    const reason = window.prompt('Miért jelented ezt az üzenetet? (Az adminok csak ennek az üzenetnek a környezetét látják.)');
    if (reason === null) return;
    const res = await onReportMessage(msg.id, reason);
    alert(res.ok ? 'Köszönjük, a jelentést elküldtük az adminoknak.' : res.error);
  };

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  // Drag & Drop események kezelése
  const handleDragEnter = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    dragCounterRef.current += 1;
    if (e.dataTransfer.items && e.dataTransfer.items.length > 0) {
      setIsDragging(true);
    }
  };

  const handleDragLeave = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    dragCounterRef.current -= 1;
    if (dragCounterRef.current <= 0) {
      dragCounterRef.current = 0;
      setIsDragging(false);
    }
  };

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    dragCounterRef.current = 0;

    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      void upload.uploadFiles(e.dataTransfer.files);
    }
  };

  return (
    <div
      onDragEnter={handleDragEnter}
      onDragLeave={handleDragLeave}
      onDragOver={handleDragOver}
      onDrop={handleDrop}
      className="flex-1 flex flex-col h-full relative min-w-0"
      style={{ background: 'rgb(var(--bg-void))' }}
    >
      {/* DRAG & DROP OVERLAY */}
      {isDragging && (
        <div className="absolute inset-0 z-50 backdrop-blur-md border-4 border-dashed rounded-2xl m-3 flex flex-col items-center justify-center pointer-events-none animate-in fade-in duration-150" style={{ background: 'rgb(var(--bg-void)/0.9)', borderColor: 'rgb(var(--accent-blue))' }}>
          <div className="w-20 h-20 rounded-2xl flex items-center justify-center mb-4 animate-bounce" style={{ background: 'rgb(var(--accent-blue)/0.2)', color: 'rgb(var(--accent-blue))' }}>
            <UploadCloud className="w-10 h-10" />
          </div>
          <h2 className="text-xl font-extrabold text-fg tracking-wide">
            Húzd ide a fájlokat a feltöltéshez!
          </h2>
          <p className="text-xs mt-1" style={{ color: 'rgb(var(--text-muted))' }}>
            Képek, videók, archívumok vagy dokumentumok (max 100 MB)
          </p>
        </div>
      )}

      {/* KÉP NAGYÍTÓ LIGHTBOX MODAL */}
      {lightboxImage && <ImageLightbox image={lightboxImage} onClose={() => setLightboxImage(null)} />}

      <ChatHeader
        channel={channel}
        isDm={isDm}
        dmPartner={dmPartner}
        onOpenMobileSidebar={onOpenMobileSidebar}
        onStartCall={onStartCall}
        callBusy={callBusy}
        onOpenCallHistory={onOpenCallHistory}
        onOpenCallSettings={onOpenCallSettings}
        onOpenSpeedTest={onOpenSpeedTest}
        activeVoiceChannel={activeVoiceChannel}
        onJoinVoiceChannel={onJoinVoiceChannel}
        showUserList={showUserList}
        onToggleUserList={onToggleUserList}
        onlineUsers={isDm ? NO_USERS : onlineUsers}
        inVoiceCount={inVoiceCount}
      />

      {busiestRoom && (
        <div className="md:hidden mx-3 mt-2 flex items-center gap-2.5 rounded-2xl px-3 py-2 bg-online/10 border border-online/30 backdrop-blur-xl">
          <div className="flex items-center flex-shrink-0">
            {busiestRoom.users.slice(0, 3).map((u) => (
              <Avatar key={u.id} user={u} size={24} className="-ml-1.5 first:ml-0 rounded-full ring-2 ring-[rgb(var(--surface-1))]" />
            ))}
          </div>
          <span className="flex-1 min-w-0 truncate text-sm font-semibold text-online flex items-center gap-1.5">
            <Volume2 className="w-3.5 h-3.5 flex-shrink-0" />{busiestRoom.vc.name}
          </span>
          <button
            type="button"
            onClick={() => onJoinVoiceChannel(busiestRoom.vc.id)}
            className="flex-shrink-0 px-3.5 h-8 rounded-xl text-sm font-bold bg-online text-[rgb(var(--bg-void))]"
          >
            Belépés
          </button>
        </div>
      )}

      {/* Messages Scroll Area */}
      <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden px-2 sm:px-5 py-4 space-y-1">
        {/* Welcome block */}
        <div className="pt-6 pb-4" style={{ borderBottom: '1px solid rgb(var(--accent-blue)/0.12)' }}>
          <div className="w-14 h-14 rounded-2xl flex items-center justify-center mb-3 shadow-lg" style={{ background: 'rgb(var(--accent-blue)/0.15)', border: '1px solid rgb(var(--accent-blue)/0.3)', color: 'rgb(var(--accent-blue))' }}>
            {isDm ? <span className="text-2xl">💬</span> : <Hash className="w-7 h-7" />}
          </div>
          <h1 className="text-xl sm:text-2xl font-bold break-words" style={{ color: 'rgb(var(--text-primary))' }}>
            {isDm ? `Beszélgetés vele: @${dmPartner?.username || 'Partner'}` : `Üdv a #${channel ? channel.name : 'csatornában'}!`}
          </h1>
          <p className="text-sm mt-1" style={{ color: 'rgb(var(--text-muted))' }}>
            {isDm 
              ? `Ez a közvetlen, privát beszélgetésed vele: @${dmPartner?.username}. Az itt küldött üzeneteket és csatolmányokat csak ti ketten látjátok.`
              : `Ez a #${channel ? channel.name : 'csatorna'} kezdete. Küldj üzenetet vagy húzz ide fájlokat a megosztáshoz!`}
          </p>
        </div>

        {messages.map((msg) => {
          const day = messageDay(msg.id);
          const showDay = day !== null && day !== lastDay;
          if (day !== null) lastDay = day;
          return (
          <Fragment key={msg.id}>
          {showDay && (
            <div className="flex items-center gap-3 py-2" role="separator">
              <div className="flex-1 h-px bg-accent-blue/20" />
              <span className="px-3 py-0.5 rounded-full text-[11px] font-bold tracking-[0.12em] text-accent-ice bg-surface-1/80 border border-accent-blue/30">
                {dayLabel(day)}
              </span>
              <div className="flex-1 h-px bg-accent-blue/20" />
            </div>
          )}
          <MessageItem
            msg={msg}
            isAdmin={adminNames.has((msg.username || msg.senderUsername || '').toLowerCase())}
            isDm={isDm}
            currentUsername={currentUsername}
            dmPartner={dmPartner}
            onStartCall={onStartCall}
            callBusy={callBusy}
            canReport={!!onReportMessage}
            onReport={handleReport}
            onOpenImage={setLightboxImage}
          />
          </Fragment>
          );
        })}

        <div ref={messagesEndRef} />
      </div>

      <MessageComposer channel={channel} isDm={isDm} dmPartner={dmPartner} upload={upload} onSendMessage={onSendMessage} />
    </div>
  );
}
