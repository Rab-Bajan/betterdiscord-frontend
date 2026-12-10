import React, { type ReactNode } from 'react';
import { Undo2 } from 'lucide-react';
import Avatar from '../../shared/ui/Avatar';
import { IconButton } from '../../shared/ui/controls';
import type { PresenceUser } from '../../shared/types';

interface ActivityHeaderProps {
  icon: ReactNode;
  title: ReactNode;
  /** The status line under the title; a green dot leads it. */
  subtitle?: ReactNode;
  onBack: () => void;
  backLabel?: string;
  /** People in the room, shown as an avatar stack (Figma: header right). */
  participants?: PresenceUser[] | undefined;
  children?: ReactNode;
}

const MAX_AVATARS = 3;

// Figma 04/05 header: back button, icon tile, title + live status line, avatar stack, actions
export default function ActivityHeader({ icon, title, subtitle, onBack, backLabel = 'Vissza a szobába', participants = [], children }: ActivityHeaderProps) {
  const shown = participants.slice(0, MAX_AVATARS);
  const extra = participants.length - shown.length;
  return (
    <div className="flex items-center gap-3 px-3 sm:px-4 py-3 flex-shrink-0 z-20 min-w-0">
      <IconButton label={backLabel} onClick={onBack} className="flex-shrink-0">
        <Undo2 className="w-4 h-4" />
      </IconButton>
      <div className="hidden sm:flex w-11 h-11 rounded-2xl bg-accent-blue/15 border border-accent-blue/40 text-accent-blue items-center justify-center flex-shrink-0 shadow-[0_6px_20px_-8px_rgb(var(--accent-blue)/0.7)] [&>svg]:w-5 [&>svg]:h-5">
        {icon}
      </div>
      <div className="min-w-0 flex-1">
        <h2 className="text-base sm:text-lg font-bold text-fg leading-tight truncate">{title}</h2>
        {subtitle && (
          <div className="flex items-center gap-1.5 text-xs text-fg-muted min-w-0">
            <span className="w-1.5 h-1.5 rounded-full bg-online flex-shrink-0" />
            <span className="truncate">{subtitle}</span>
          </div>
        )}
      </div>
      {shown.length > 0 && (
        <div className="hidden sm:flex items-center -space-x-2 flex-shrink-0" title={participants.map((p) => p.username).join(', ')}>
          {shown.map((p) => (
            <Avatar key={p.id} user={p} size={30} className="ring-2 ring-[rgb(var(--bg-void))] rounded-full" />
          ))}
          {extra > 0 && (
            <span className="w-[30px] h-[30px] rounded-full bg-surface-3 text-fg text-[11px] font-bold flex items-center justify-center ring-2 ring-[rgb(var(--bg-void))]">+{extra}</span>
          )}
        </div>
      )}
      {children && <div className="flex items-center gap-2 flex-shrink-0">{children}</div>}
    </div>
  );
}
