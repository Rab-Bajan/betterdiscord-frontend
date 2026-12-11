// Szerver-értesítések minden felhasználónak: közlemény, kiléptetés/kitiltás, némítás (plan §3.2).
import { useState } from 'react';
import { TOKEN_KEY } from '../../../config';
import { useSocketEvents } from '../../../shared/hooks/useSocketEvents';
import { isRecord, isString } from '../../../shared/lib/guards';
import type { SocketLike } from '../../../shared/services/socket/SocketLike';
import { setMutedUntil } from '../lib/muteState';

export interface Announcement { id: string; text: string; level: 'info' | 'warn'; by: string; at: number }
export interface Termination { reason: 'kick' | 'ban'; message: string | null; by: string }
export interface MuteNotice { until: number | null; reason: string | null }

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

export function useServerNotices(socket: SocketLike) {
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [terminated, setTerminated] = useState<Termination | null>(null);
  const [muted, setMuted] = useState<MuteNotice | null>(null);

  useSocketEvents(socket, {
    'server:announcement': (p) => {
      if (!isRecord(p) || !isString(p.id) || !isString(p.text)) return;
      const a: Announcement = { id: p.id, text: p.text, level: p.level === 'warn' ? 'warn' : 'info', by: isString(p.by) ? p.by : '', at: num(p.at) ?? Date.now() };
      setAnnouncements((prev) => (prev.some((x) => x.id === a.id) ? prev : [...prev, a]));
    },
    'session:terminated': (p) => {
      if (!isRecord(p)) return;
      // Kijelentkezés: a mentett tokent eldobjuk, így az újratöltés a belépő képernyőre visz.
      try { localStorage.removeItem(TOKEN_KEY); } catch { /* nincs tárhely */ }
      setTerminated({ reason: p.reason === 'ban' ? 'ban' : 'kick', message: isString(p.message) ? p.message : null, by: isString(p.by) ? p.by : '' });
    },
    'moderation:muted': (p) => {
      if (!isRecord(p)) return;
      const until = num(p.until);
      setMutedUntil(until);
      setMuted({ until, reason: isString(p.reason) ? p.reason : null });
    }
  });

  return {
    announcements,
    dismissAnnouncement: (id: string) => setAnnouncements((prev) => prev.filter((a) => a.id !== id)),
    terminated,
    muted,
    dismissMuted: () => setMuted(null)
  };
}
