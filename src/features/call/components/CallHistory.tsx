import React, { useEffect, useState } from 'react';
import { X, Phone } from 'lucide-react';
import { describeCallEvent, formatDuration } from '../lib/callFormat';
import type { SocketLike } from '../../../shared/services/socket/SocketLike';
import { parseCallHistoryAck, type CallHistoryEntry, type CallPartner } from '../types';

interface CallHistoryProps {
  socket: SocketLike;
  partner: CallPartner;
  myUsername: string | null | undefined;
  onCallAgain: (partner: CallPartner) => void;
  callDisabled: boolean;
  onClose: () => void;
}

// Hívásnapló egy beszélgetőpartnerrel (szerver: calls tábla). Innen is újra lehet hívni.
export default function CallHistory({ socket, partner, myUsername, onCallAgain, callDisabled, onClose }: CallHistoryProps) {
  const [calls, setCalls] = useState<CallHistoryEntry[] | null>(null);

  useEffect(() => {
    socket.emit('call:history', { targetUsername: partner.username }, (res: unknown) => setCalls(parseCallHistoryAck(res)));
  }, [socket, partner.username]);

  return (
    <div className="fixed inset-0 z-[110] flex items-center justify-center p-3 sm:p-4 bg-void/70 backdrop-blur-md call-fade"
      onClick={onClose}>
      <div role="dialog" aria-label="Híváselőzmények" onClick={(e) => e.stopPropagation()}
        className="call-pop w-full max-w-lg max-h-[90vh] overflow-y-auto flex flex-col rounded-3xl bg-surface-1/90 border border-white/[0.08] backdrop-blur-xl shadow-[0_24px_60px_-12px_rgb(var(--bg-void)/0.8)]">
        <div className="flex items-center justify-between gap-3 px-4 sm:px-5 py-3 flex-shrink-0 border-b border-white/[0.08]">
          <h2 className="font-bold truncate min-w-0" style={{ color: 'rgb(var(--text-primary))' }}>Hívások · @{partner.username}</h2>
          <button type="button" onClick={onClose} aria-label="Bezárás" className="p-2 min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl flex-shrink-0 transition hover:bg-surface-2" style={{ color: 'rgb(var(--text-muted))' }}><X className="w-5 h-5" /></button>
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-1.5">
          {calls === null && <p className="text-sm text-center py-8" style={{ color: 'rgb(var(--text-muted))' }}>Betöltés…</p>}
          {calls && calls.length === 0 && <p className="text-sm text-center py-8" style={{ color: 'rgb(var(--text-muted))' }}>Még nem volt hívás ezzel a személlyel.</p>}
          {calls && calls.map((c) => {
            const { Icon, color, title, sub } = describeCallEvent({ ...c, endReason: null }, myUsername);
            return (
              <div key={c.id} className="flex items-center gap-3 px-3 py-2.5 rounded-xl bg-surface-2/50 border border-white/[0.06]">
                <div className="w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0" style={{ background: `color-mix(in srgb, ${color} 13%, transparent)`, color }}>
                  <Icon style={{ width: 16, height: 16 }} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-medium truncate" style={{ color: 'rgb(var(--text-primary))' }}>
                    {c.status === 'completed' ? `Hanghívás · ${formatDuration(c.durationSec)}` : title}
                  </div>
                  <div className="text-[11px] truncate" style={{ color: 'rgb(var(--text-muted))' }}>
                    {sub} · {new Date(c.createdAt).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
        <div className="p-3 flex-shrink-0 border-t border-white/[0.08]">
          <button type="button" disabled={callDisabled} onClick={() => { onClose(); onCallAgain(partner); }}
            className="w-full flex items-center justify-center gap-2 py-2.5 min-h-[40px] rounded-xl text-sm font-semibold text-on-accent disabled:opacity-45 bg-accent-grad shadow-[0_6px_20px_-6px_rgb(var(--accent-blue)/0.6)]">
            <Phone className="w-4 h-4" /> Hívás újra
          </button>
        </div>
      </div>
    </div>
  );
}
