import { describe, it, expect, vi } from 'vitest';
import { ACK_TIMEOUT_MS, AdminClient } from '../../../../src/features/admin/lib/AdminClient';
import { userActions } from '../../../../src/features/admin/lib/adminRank';
import { fakeAdminSocket, userRow } from './fakeAdminSocket';
import { buildRig, rigSelectValue } from '../../../../src/features/admin/lib/slotRig';
import type { SocketLike } from '../../../../src/shared/services/socket/SocketLike';

/** Replies to every emit with the configured ack. */
function ackSocket(replies: Record<string, unknown>) {
  const sent: Array<[string, unknown]> = [];
  const socket: SocketLike = {
    on: () => {},
    off: () => {},
    emit: (event, payload, ack) => {
      sent.push([event, payload]);
      if (typeof ack === 'function') ack(replies[event]);
    }
  };
  return { socket, sent };
}

describe('AdminClient', () => {
  it('lists casino players and drops malformed rows', async () => {
    const { socket } = ackSocket({ 'admin:casino-list': { ok: true, players: [{ playerId: 'p1', balance: 5, freeSpins: 0 }, { name: 'x' }] } });
    await expect(new AdminClient(socket).listCasinoPlayers()).resolves.toEqual({ ok: true, value: [{ playerId: 'p1', balance: 5, freeSpins: 0 }] });
  });

  it('passes server errors through and reports a missing reply', async () => {
    const { socket } = ackSocket({ 'admin:dm-reports': { ok: false, error: 'Nincs jogosultság.' } });
    const admin = new AdminClient(socket);
    await expect(admin.listDmReports()).resolves.toEqual({ ok: false, error: 'Nincs jogosultság.' });
    await expect(admin.resolveDmReport('r1')).resolves.toEqual({ ok: false, error: 'Nincs válasz a szervertől.' });
  });

  it('sends the channel with chess commands and reads the new turn', async () => {
    const { socket, sent } = ackSocket({ 'admin:chess-set-turn': { ok: true, turn: 'b', status: 'playing' } });
    await expect(new AdminClient(socket).chess('admin:chess-set-turn', 'ch1', { turn: 'b' }))
      .resolves.toEqual({ ok: true, value: { turn: 'b', status: 'playing' } });
    expect(sent).toEqual([['admin:chess-set-turn', { channelId: 'ch1', turn: 'b' }]]);
  });

  it('opens a report context with defaults for missing fields', async () => {
    const { socket } = ackSocket({ 'admin:dm-report-context': { ok: true, report: { id: 'r1', reporter: 'Anna', reportedMessageId: 'm2' }, messages: [{ id: 'm2', text: 'x' }, 7] } });
    await expect(new AdminClient(socket).openDmReport('r1')).resolves.toEqual({
      ok: true,
      value: { report: { id: 'r1', reporter: 'Anna', reason: null, reportedMessageId: 'm2' }, messages: [{ id: 'm2', text: 'x' }] }
    });
  });
});

describe('slot rig', () => {
  it('round-trips select values', () => {
    expect(rigSelectValue(null)).toBe('');
    expect(rigSelectValue({ mode: 'jackpot', symbols: ['💎'], spins: 2 })).toBe('jackpot:💎');
    expect(rigSelectValue({ mode: 'lose', spins: 1 })).toBe('lose');
    expect(buildRig('jackpot:⭐', 3)).toEqual({ mode: 'jackpot', symbols: ['⭐'], spins: 3 });
    expect(buildRig('bonus', 1)).toEqual({ mode: 'bonus', spins: 1 });
    expect(buildRig('', 5)).toBeNull();
  });
});

describe('AdminClient (overhaul)', () => {
  it('times out after 8 s without an ack', async () => {
    vi.useFakeTimers();
    try {
      const socket: SocketLike = { on: () => {}, off: () => {}, emit: () => {} };
      const pending = new AdminClient(socket).stats();
      vi.advanceTimersByTime(ACK_TIMEOUT_MS - 1);
      let done = false;
      void pending.then(() => { done = true; });
      await Promise.resolve();
      expect(done).toBe(false);
      vi.advanceTimersByTime(1);
      await expect(pending).resolves.toEqual({ ok: false, error: 'Nincs válasz a szervertől.' });
    } finally { vi.useRealTimers(); }
  });

  it('parses every contract reply from the fake socket', async () => {
    const { socket, sent } = fakeAdminSocket();
    const a = new AdminClient(socket);
    const stats = await a.stats();
    expect(stats.ok && stats.value.online.sessions).toBe(3);
    const users = await a.users({ filter: 'online', query: 'an' });
    expect(users.ok && users.value.users.map((u) => u.username)).toEqual(['Owner', 'Mod', 'Anna', 'Bad', 'Vendeg']);
    const roles = await a.roles();
    expect(roles.ok && roles.value.me).toEqual({ accountId: 'acc-owner', username: 'Owner', isOwner: true });
    await expect(a.kick({ sessionId: 's3' }, 'x')).resolves.toEqual({ ok: true, value: { disconnected: 1 } });
    await expect(a.timeout('acc-anna', 5)).resolves.toMatchObject({ ok: true });
    await expect(a.rename('acc-anna', 'Uj')).resolves.toEqual({ ok: true, value: { username: 'Uj' } });
    await expect(a.purgeMessages('altalanos', 3)).resolves.toEqual({ ok: true, value: ['m1'] });
    await expect(a.recentMessages('altalanos')).resolves.toMatchObject({ ok: true, value: [{ id: 'm1' }] });
    const audit = await a.audit({ action: 'ban' });
    expect(audit.ok && audit.value).toMatchObject({ nextBefore: null, entries: [{ id: 2, outcome: 'ok' }] });
    await expect(a.announce('Hello', 'warn')).resolves.toEqual({ ok: true, value: { id: 'a1' } });
    expect(sent.find(([e]) => e === 'admin:kick')).toEqual(['admin:kick', { sessionId: 's3', reason: 'x' }]);
    expect(sent.find(([e]) => e === 'admin:announce')).toEqual(['admin:announce', { text: 'Hello', level: 'warn' }]);
  });

  it('reports a malformed ok reply instead of crashing', async () => {
    const { socket } = fakeAdminSocket({ 'admin:stats': { ok: true }, 'admin:roles': { ok: true, admins: [] } });
    const a = new AdminClient(socket);
    await expect(a.stats()).resolves.toEqual({ ok: false, error: 'Hibás válasz a szervertől.' });
    await expect(a.roles()).resolves.toEqual({ ok: false, error: 'Hibás válasz a szervertől.' });
  });
});

describe('userActions (plan D2)', () => {
  const owner = { accountId: 'acc-owner', isOwner: true };
  const admin = { accountId: 'acc-admin', isOwner: false };
  it('hides ban for admin/owner rows and follows the rank', () => {
    expect(userActions(admin, userRow({ accountId: 'o', role: 'owner', online: true }))).toEqual([]);
    expect(userActions(admin, userRow({ accountId: 'a2', role: 'admin', online: true }))).toEqual([]);
    expect(userActions(owner, userRow({ accountId: 'a2', role: 'admin', online: true }))).toEqual(['kick', 'timeout', 'avatar', 'rename']);
    expect(userActions(owner, userRow({ accountId: 'o2', role: 'owner', online: true }))).toEqual(['kick']);
    expect(userActions(admin, userRow({ accountId: 'u', online: false }))).toEqual(['timeout', 'avatar', 'rename', 'ban']);
    expect(userActions(admin, userRow({ accountId: 'u', banned: true }))).toEqual(['timeout', 'avatar', 'rename', 'unban']);
    expect(userActions(admin, userRow({ kind: 'guest', accountId: null, online: true, sessionIds: ['s'] }))).toEqual(['kick']);
    expect(userActions(owner, userRow({ accountId: 'acc-owner', role: 'owner', online: true }))).toEqual([]);
  });
});
