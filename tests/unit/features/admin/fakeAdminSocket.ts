// A SocketLike that answers every admin contract event (plan §3.1) with canned payloads and can
// fire server → client events (§3.2). Override any reply per test.
import type { SocketLike, SocketListener } from '../../../../src/shared/services/socket/SocketLike';
import type { AdminUserRow } from '../../../../src/features/admin/types';

const now = 1_765_400_000_000;

export const userRow = (over: Partial<AdminUserRow>): AdminUserRow => ({
  kind: 'account', accountId: 'acc-x', sessionIds: [], username: 'X', avatarColor: 'blue', avatarUrl: null, role: 'user',
  guestAccount: false, online: false, voiceChannel: null, createdAt: now, lastSeenAt: now, banned: false, bannedReason: null, mutedUntil: null,
  ...over
});

export const defaultReplies = (): Record<string, unknown> => ({
  'admin:stats': {
    ok: true, at: now, uptimeSec: 3725,
    online: { sockets: 3, sessions: 3, authenticated: 2, guests: 1, admins: 1 },
    voice: [{ channelId: 'hang-altalanos', name: 'Általános Hang', members: [{ id: 's1', username: 'Owner', isMuted: false }] }],
    activities: [{ kind: 'chess', channelId: 'hang-altalanos', label: 'Sakk parti' }],
    messages: { total: 120, last24h: 7, perChannel: [{ channelId: 'altalanos', name: 'általános', count: 100 }, { channelId: 'gaming', name: 'gaming', count: 20 }] },
    moderation: { banned: 1, muted: 1, openDmReports: 0 }
  },
  'admin:roles': {
    ok: true, me: { accountId: 'acc-owner', username: 'Owner', isOwner: true }, adminCount: 2,
    admins: [
      { accountId: 'acc-owner', username: 'Owner', role: 'owner', grantedBy: null, grantedAt: null, online: true },
      { accountId: 'acc-admin', username: 'Mod', role: 'admin', grantedBy: 'Owner', grantedAt: now, online: false }
    ]
  },
  'admin:users': {
    ok: true, total: 5,
    users: [
      userRow({ accountId: 'acc-owner', username: 'Owner', role: 'owner', online: true, sessionIds: ['s1'] }),
      userRow({ accountId: 'acc-admin', username: 'Mod', role: 'admin' }),
      userRow({ accountId: 'acc-anna', username: 'Anna', online: true, sessionIds: ['s2'], mutedUntil: now + 60_000 }),
      userRow({ accountId: 'acc-bad', username: 'Bad', banned: true, bannedReason: 'spam' }),
      userRow({ kind: 'guest', accountId: null, username: 'Vendeg', online: true, sessionIds: ['s3'] })
    ]
  },
  'admin:audit': {
    ok: true, nextBefore: null,
    entries: [{ id: 2, at: now, actor: 'Owner', actorAccountId: 'acc-owner', action: 'ban', targetType: 'account', targetId: 'acc-bad', targetLabel: 'Bad', details: { reason: 'spam' }, outcome: 'ok' }]
  },
  'admin:chat-recent': { ok: true, messages: [{ id: 'm1', channelId: 'altalanos', username: 'Anna', text: 'szia', timestamp: '10:00' }] },
  'admin:chat-delete': { ok: true, deleted: ['m1'] },
  'admin:chat-purge': { ok: true, deleted: ['m1'] },
  'admin:announce': { ok: true, id: 'a1' },
  'admin:kick': { ok: true, disconnected: 1 },
  'admin:timeout': { ok: true, mutedUntil: now + 300_000 },
  'admin:ban': { ok: true, disconnected: 0 },
  'admin:unban': { ok: true },
  'admin:reset-avatar': { ok: true },
  'admin:rename': { ok: true, username: 'Uj' },
  'admin:role-grant': { ok: true, admin: { accountId: 'acc-anna', username: 'Anna', role: 'admin', grantedBy: 'Owner', grantedAt: now } },
  'admin:role-revoke': { ok: true, accountId: 'acc-admin' },
  'admin:casino-list': { ok: true, players: [] },
  'admin:dm-reports': { ok: true, reports: [] }
});

export function fakeAdminSocket(overrides: Record<string, unknown> = {}) {
  const replies = { ...defaultReplies(), ...overrides };
  const sent: Array<[string, unknown]> = [];
  const listeners = new Map<string, Set<SocketListener>>();
  const socket: SocketLike = {
    on: (event, fn) => { (listeners.get(event) ?? listeners.set(event, new Set()).get(event)!).add(fn); },
    off: (event, fn) => { if (fn) listeners.get(event)?.delete(fn); },
    emit: (event, payload, ack) => {
      sent.push([event, payload]);
      if (typeof ack === 'function' && event in replies) ack(replies[event]);
    }
  };
  const fire = (event: string, payload: unknown) => listeners.get(event)?.forEach((fn) => fn(payload));
  return { socket, sent, fire, replies };
}
