import React, { useEffect, useMemo, useState, type ReactNode } from 'react';
import { X, ShieldCheck, Dices, Crown, Flag, LayoutDashboard, Users, KeyRound, ScrollText, Megaphone } from 'lucide-react';
import type { SocketLike } from '../../../shared/services/socket/SocketLike';
import type { CurrentUser } from '../../../shared/types';
import { AdminClient } from '../lib/AdminClient';
import AnnouncementTab from './AnnouncementTab';
import AuditTab from './AuditTab';
import CasinoAdminTab from './CasinoAdminTab';
import ChessAdminTab from './ChessAdminTab';
import ModerationTab from './ModerationTab';
import OverviewTab from './OverviewTab';
import RolesTab from './RolesTab';
import UsersTab from './UsersTab';

type AdminTab = 'overview' | 'users' | 'roles' | 'moderation' | 'audit' | 'announce' | 'casino' | 'chess';

const TABS: ReadonlyArray<{ id: AdminTab; label: string; icon: ReactNode }> = [
  { id: 'overview', label: 'Áttekintés', icon: <LayoutDashboard className="w-4 h-4" /> },
  { id: 'users', label: 'Felhasználók', icon: <Users className="w-4 h-4" /> },
  { id: 'roles', label: 'Szerepek', icon: <KeyRound className="w-4 h-4" /> },
  { id: 'moderation', label: 'Moderáció', icon: <Flag className="w-4 h-4" /> },
  { id: 'audit', label: 'Napló', icon: <ScrollText className="w-4 h-4" /> },
  { id: 'announce', label: 'Közlemény', icon: <Megaphone className="w-4 h-4" /> },
  { id: 'casino', label: 'Kaszinó', icon: <Dices className="w-4 h-4" /> },
  { id: 'chess', label: 'Sakk', icon: <Crown className="w-4 h-4" /> }
];

interface AdminPanelProps {
  socket: SocketLike;
  channelId: string | null | undefined;
  currentUser: CurrentUser | null;
  onClose: () => void;
}

export default function AdminPanel({ socket, channelId, currentUser, onClose }: AdminPanelProps) {
  const [tab, setTab] = useState<AdminTab>('overview');
  const admin = useMemo(() => new AdminClient(socket), [socket]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 backdrop-blur-md sm:p-4" onClick={onClose}>
      <div
        role="dialog" aria-modal="true" aria-label="Admin menü"
        className="w-full h-full sm:h-auto sm:max-w-5xl sm:max-h-[90vh] flex flex-col sm:rounded-3xl shadow-2xl overflow-hidden select-text bg-surface-1/90 backdrop-blur-xl sm:border border-white/[0.08] pt-safe pb-safe sm:pt-0 sm:pb-0"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2.5 px-4 py-3 border-b border-white/[0.08]">
          <span className="w-9 h-9 rounded-xl flex items-center justify-center bg-warn/15 text-warn shrink-0"><ShieldCheck className="w-5 h-5" /></span>
          <div className="min-w-0">
            <strong className="block text-fg leading-tight">Admin menü</strong>
            <span className="block text-xs truncate text-fg-muted">{currentUser?.username}</span>
          </div>
          <button type="button" onClick={onClose} title="Bezárás" aria-label="Bezárás" className="ml-auto p-2 rounded-xl text-fg-muted hover:text-fg hover:bg-surface-2 transition"><X className="w-5 h-5" /></button>
        </div>

        <div role="tablist" aria-label="Admin fülek" className="flex gap-1 px-2 py-2 overflow-x-auto scrollbar-none border-b border-white/[0.08] shrink-0">
          {TABS.map((t) => (
            <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}
              className={`px-3 h-9 rounded-xl text-[13px] font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition border ${
                tab === t.id ? 'bg-accent-blue/20 text-accent-ice border-accent-blue/40 shadow-[0_2px_12px_-4px_rgb(var(--accent-blue)/0.5)]' : 'text-fg-muted border-transparent hover:text-fg hover:bg-surface-2'
              }`}>
              {t.icon}{t.label}
            </button>
          ))}
        </div>

        <div role="tabpanel" className="flex-1 p-3 sm:p-4 overflow-y-auto min-h-0 sm:min-h-[420px]">
          {tab === 'overview' && <OverviewTab admin={admin} />}
          {tab === 'users' && <UsersTab admin={admin} />}
          {tab === 'roles' && <RolesTab admin={admin} />}
          {tab === 'moderation' && <ModerationTab admin={admin} />}
          {tab === 'audit' && <AuditTab admin={admin} />}
          {tab === 'announce' && <AnnouncementTab admin={admin} />}
          {tab === 'casino' && <CasinoAdminTab admin={admin} />}
          {tab === 'chess' && <ChessAdminTab admin={admin} channelId={channelId} />}
        </div>
      </div>
    </div>
  );
}
