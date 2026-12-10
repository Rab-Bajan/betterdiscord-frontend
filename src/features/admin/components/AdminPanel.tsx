import React, { useEffect, useMemo, useState, type ReactNode } from 'react';
import { X, ShieldCheck, Dices, Crown, Flag } from 'lucide-react';
import type { SocketLike } from '../../../shared/services/socket/SocketLike';
import type { CurrentUser } from '../../../shared/types';
import { AdminClient } from '../lib/AdminClient';
import CasinoAdminTab from './CasinoAdminTab';
import ChessAdminTab from './ChessAdminTab';
import ModerationTab from './ModerationTab';

type AdminTab = 'casino' | 'chess' | 'moderation';

interface AdminPanelProps {
  socket: SocketLike;
  channelId: string | null | undefined;
  currentUser: CurrentUser | null;
  onClose: () => void;
}

export default function AdminPanel({ socket, channelId, currentUser, onClose }: AdminPanelProps) {
  const [tab, setTab] = useState<AdminTab>('casino');
  const admin = useMemo(() => new AdminClient(socket), [socket]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const tabBtn = (id: AdminTab, icon: ReactNode, label: string) => (
    <button
      onClick={() => setTab(id)}
      className={`px-3 py-2 min-h-[36px] rounded-xl text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap flex-shrink-0 transition border ${
        tab === id ? 'bg-warn/15 text-warn border-warn/40' : 'text-fg-muted border-transparent hover:text-fg hover:bg-surface-2'
      }`}
    >
      {icon}{label}
    </button>
  );

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 backdrop-blur-md p-3 pt-safe pb-safe" onClick={onClose}>
      <div
        className="w-full max-w-3xl max-h-[90vh] flex flex-col rounded-3xl shadow-2xl overflow-hidden select-text bg-surface-1/90 backdrop-blur-xl border border-white/[0.08]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2 px-4 py-3" style={{ borderBottom: '1px solid rgb(255 255 255/0.08)' }}>
          <ShieldCheck className="w-5 h-5" style={{ color: 'rgb(var(--status-warn))' }} />
          <strong style={{ color: 'rgb(var(--text-primary))' }}>Admin menü</strong>
          <span className="text-xs truncate min-w-0" style={{ color: 'rgb(var(--text-muted))' }}>({currentUser?.username})</span>
          <button onClick={onClose} title="Bezárás" className="ml-auto p-2 rounded-xl hover:bg-surface-2 transition" style={{ color: 'rgb(var(--text-muted))' }}><X className="w-5 h-5" /></button>
        </div>

        <div className="flex gap-1 p-2 overflow-x-auto scrollbar-none" style={{ borderBottom: '1px solid rgb(255 255 255/0.08)' }}>
          {tabBtn('casino', <Dices className="w-3.5 h-3.5" />, 'Kaszinó')}
          {tabBtn('chess', <Crown className="w-3.5 h-3.5" />, 'Sakk')}
          {tabBtn('moderation', <Flag className="w-3.5 h-3.5" />, 'Moderáció')}
        </div>

        <div className="p-3 sm:p-4 overflow-y-auto">
          {tab === 'casino' && <CasinoAdminTab admin={admin} />}
          {tab === 'chess' && <ChessAdminTab admin={admin} channelId={channelId} />}
          {tab === 'moderation' && <ModerationTab admin={admin} />}
        </div>
      </div>
    </div>
  );
}
