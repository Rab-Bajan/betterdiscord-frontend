import React from 'react';
import { Flag, ShieldOff } from 'lucide-react';
import Avatar from '../../../shared/ui/Avatar';
import CallEventMessage from '../../call/components/CallEventMessage';
import type { CallPartner } from '../../call/types';
import type { Attachment } from '../../../shared/types';
import type { ChatMessage } from '../types';
import MessageContent from './MessageContent';
import CopyButton from './CopyButton';
import MessageAttachment from './MessageAttachment';

interface MessageItemProps {
  msg: ChatMessage;
  /** Author is a (currently online) admin. */
  isAdmin?: boolean;
  isDm: boolean;
  currentUsername: string | null | undefined;
  dmPartner: CallPartner | null;
  onStartCall?: ((partner: CallPartner) => void) | undefined;
  callBusy: boolean;
  /** Set when the user may report messages (DMs only). */
  canReport: boolean;
  onReport: (msg: ChatMessage) => void;
  onOpenImage: (image: Attachment) => void;
}

// Egy csevegőüzenet: szerző, idő, tartalom, csatolmányok és műveletek
export default function MessageItem({
  msg,
  isAdmin = false,
  isDm,
  currentUsername,
  dmPartner,
  onStartCall,
  callBusy,
  canReport,
  onReport,
  onOpenImage
}: MessageItemProps) {
  const authorName = msg.username || msg.senderUsername || (msg.isSystem ? 'Rendszer' : 'Felhasználó');
  const authorAvatarUrl = msg.avatarUrl || msg.senderAvatarUrl || null;

  // Hívás-esemény: rendszerüzenet a beszélgetésben, "Hívás újra" gombbal
  if (msg.callEvent) {
    return (
      <CallEventMessage
        msg={{ callEvent: msg.callEvent, timestamp: msg.timestamp }}
        myUsername={currentUsername}
        partner={dmPartner}
        onCallAgain={onStartCall}
        callDisabled={callBusy}
      />
    );
  }

  // Megemlítés: az üzenet a saját @nevemet tartalmazza (meleg kiemelés)
  const isMention = !!currentUsername && !!msg.text && msg.text.toLowerCase().includes(`@${currentUsername.toLowerCase()}`);
  const accent = msg.isSystem ? 'rgb(var(--accent-blue))' : isMention ? 'rgb(var(--status-warn))' : 'transparent';
  const tint = msg.isSystem ? 'rgb(var(--accent-blue)/0.08)' : isMention ? 'rgb(var(--status-warn)/0.08)' : undefined;
  // Mobilon a saját üzenet jobbra igazított, színátmenetes buborék (avatar és név nélkül)
  const isOwn = !msg.isSystem && !!currentUsername && authorName.toLowerCase() === currentUsername.toLowerCase();

  return (
    <div
      className={`relative flex items-start gap-2.5 md:gap-3.5 px-1 md:px-4 py-1.5 md:py-2.5 rounded-2xl group transition-colors min-w-0 ${
        tint ? 'md:border-l-[3px]' : 'md:hover:bg-surface-2/35'
      } ${isOwn ? 'max-md:flex-row-reverse' : ''}`}
      style={tint ? { background: tint, borderColor: accent } : undefined}
    >
      {/* Üzenet műveletek */}
      {msg.text && !msg.removedByAdmin && (
        <div
          className="absolute -top-2 right-2 sm:right-3 z-10 rounded-lg shadow-lg opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition"
          style={{ background: 'rgb(var(--surface-1)/0.85)', border: '1px solid rgb(255 255 255/0.08)', color: 'rgb(var(--text-muted))' }}
        >
          <CopyButton text={msg.text} title="Üzenet másolása" className="p-1.5 rounded-lg hover:text-fg" />
        </div>
      )}

      {/* Avatar */}
      <Avatar username={authorName} avatarUrl={authorAvatarUrl} avatarColor={msg.avatarColor || msg.senderAvatarColor} size={40} className={`flex-shrink-0 ${isOwn ? 'max-md:hidden' : ''}`} />

      {/* Message Content (mobilon buborék) */}
      <div className={`min-w-0 max-md:max-w-[82%] max-md:rounded-2xl max-md:px-3 max-md:py-2 md:flex-1 ${
        isOwn
          ? 'max-md:bg-accent-grad max-md:text-on-accent max-md:shadow-[0_6px_20px_-8px_rgb(var(--accent-blue)/0.6)]'
          : 'max-md:bg-surface-1/80 max-md:border max-md:border-white/[0.08]'
      }`}>
        <div className={`flex items-baseline gap-x-2 gap-y-0 flex-wrap min-w-0 ${isOwn ? 'max-md:hidden' : ''}`}>
          <span
            className="font-bold text-[13px] md:text-[15px] hover:underline cursor-pointer truncate max-w-[60%] sm:max-w-xs text-fg max-md:text-accent-ice"
            title={authorName}
          >
            {authorName}
          </span>
          {isAdmin && !msg.isSystem && (
            <span className="text-[9px] font-bold px-1.5 py-px rounded-md text-accent-cyan bg-accent-cyan/15 border border-accent-cyan/30 uppercase tracking-[0.08em] whitespace-nowrap self-center">
              Admin
            </span>
          )}
          {msg.isSystem && (
            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded text-accent-cyan bg-accent-cyan/15 border border-accent-cyan/30 uppercase tracking-wider whitespace-nowrap">
              Rendszer
            </span>
          )}
          <span className="text-xs whitespace-nowrap text-fg-faint">{msg.timestamp}</span>
          {isDm && canReport && !msg.removedByAdmin && !msg.isSystem &&
            authorName.toLowerCase() !== (currentUsername || '').toLowerCase() && (
              <button
                type="button"
                onClick={() => onReport(msg)}
                title="Üzenet jelentése az adminoknak"
                className="ml-1 p-1 rounded opacity-0 group-hover:opacity-100 transition"
                style={{ color: 'rgb(var(--text-muted))' }}
                onMouseOver={(e) => (e.currentTarget.style.color = 'rgb(var(--status-danger))')}
                onMouseOut={(e) => (e.currentTarget.style.color = 'rgb(var(--text-muted))')}
              >
                <Flag className="w-3.5 h-3.5" />
              </button>
          )}
        </div>

        {/* Admin által eltávolított üzenet: látható jelzés a tartalom helyett */}
        {msg.removedByAdmin && (
          <p className="text-sm mt-0.5 italic flex items-center gap-1.5" style={{ color: 'rgb(var(--text-muted))' }}>
            <ShieldOff className="w-3.5 h-3.5" /> Ezt az üzenetet egy admin eltávolította.
          </p>
        )}

        {/* Szöveges tartalom ha van */}
        {msg.text && (
          <MessageContent text={msg.text} className="text-[15px] leading-relaxed md:mt-0.5" />
        )}

        {/* CSATOLT FÁJLOK MEGJELENÍTÉSE */}
        {msg.attachments && msg.attachments.length > 0 && (
          <div className="mt-2 space-y-2 max-w-xl min-w-0">
            {msg.attachments.map((att) => (
              <MessageAttachment key={att.id || att.filename} att={att} onOpenImage={onOpenImage} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
