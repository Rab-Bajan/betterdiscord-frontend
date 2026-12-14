// Az admin műveletek socket-hívásai, Promise-ként és típusos válaszokkal. A szerver minden
// eseményt ellenőriz (csak admin futtathatja); itt csak a válaszok alakját ellenőrizzük.
import { isRecord, isString, type UnknownRecord } from '../../../shared/lib/guards';
import type { SocketLike } from '../../../shared/services/socket/SocketLike';
import { isChatMessage } from '../../chat/types';
import type {
  AdminResult, AdminRoleRow, AdminStats, AdminUserQuery, AdminUserRow, AuditEntry, CasinoPlayer, ChessAdminResult,
  DmReportContext, DmReportSummary, KickTarget, RolesInfo, SlotRig
} from '../types';
import type { ChatMessage } from '../../chat/types';

const NO_REPLY = 'Nincs válasz a szervertől.';
const BAD_REPLY = 'Hibás válasz a szervertől.';
/** Ack timeout: an old backend never answers the new events (plan §7). */
export const ACK_TIMEOUT_MS = 8000;

const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const numOrNull = (v: unknown): number | null => (isNumber(v) ? v : null);
const strOrNull = (v: unknown): string | null => (isString(v) ? v : null);
const list = <T>(v: unknown, ok: (x: unknown) => x is T): T[] => (Array.isArray(v) ? v.filter(ok) : []);
// Rows are trusted after a key check: the panel only renders them, the server re-checks every action.
const isUserRow = (v: unknown): v is AdminUserRow => isRecord(v) && isString(v.username) && Array.isArray(v.sessionIds);
const isRoleRow = (v: unknown): v is AdminRoleRow => isRecord(v) && isString(v.accountId) && isString(v.username);
const isAuditEntry = (v: unknown): v is AuditEntry => isRecord(v) && isNumber(v.id) && isString(v.action);
const fail = (): never => { throw new Error(BAD_REPLY); };

const isCasinoPlayer = (v: unknown): v is CasinoPlayer => isRecord(v) && isString(v.playerId);
const isReportSummary = (v: unknown): v is DmReportSummary => isRecord(v) && isString(v.id);

export class AdminClient {
  readonly #socket: SocketLike;

  constructor(socket: SocketLike) {
    this.#socket = socket;
  }

  listCasinoPlayers(): Promise<AdminResult<CasinoPlayer[]>> {
    return this.#request('admin:casino-list', {}, (r) => (Array.isArray(r.players) ? r.players.filter(isCasinoPlayer) : []));
  }

  setCasinoBalance(playerId: string, balance: number, freeSpins: number): Promise<AdminResult<null>> {
    return this.#request('admin:casino-set-balance', { playerId, balance, freeSpins }, () => null);
  }

  setCasinoRig(playerId: string, rig: SlotRig | null): Promise<AdminResult<null>> {
    return this.#request('admin:casino-set-rig', { playerId, rig }, () => null);
  }

  /** chess events: `admin:chess-force-move`, `admin:chess-put`, `admin:chess-set-turn` */
  chess(event: string, channelId: string, payload: Record<string, unknown>): Promise<AdminResult<ChessAdminResult>> {
    return this.#request(event, { channelId, ...payload }, (r) => ({
      turn: isString(r.turn) ? r.turn : undefined,
      status: isString(r.status) ? r.status : undefined
    }));
  }

  listDmReports(): Promise<AdminResult<DmReportSummary[]>> {
    return this.#request('admin:dm-reports', {}, (r) => (Array.isArray(r.reports) ? r.reports.filter(isReportSummary) : []));
  }

  openDmReport(reportId: string): Promise<AdminResult<DmReportContext>> {
    return this.#request('admin:dm-report-context', { reportId }, (r) => {
      const report = isRecord(r.report) ? r.report : {};
      return {
        report: {
          id: isString(report.id) ? report.id : '',
          reporter: isString(report.reporter) ? report.reporter : '',
          reason: isString(report.reason) ? report.reason : null,
          reportedMessageId: isString(report.reportedMessageId) ? report.reportedMessageId : ''
        },
        messages: Array.isArray(r.messages) ? r.messages.filter(isChatMessage) : []
      };
    });
  }

  removeDmMessage(reportId: string, messageId: string): Promise<AdminResult<null>> {
    return this.#request('admin:dm-remove-message', { reportId, messageId }, () => null);
  }

  resolveDmReport(reportId: string): Promise<AdminResult<null>> {
    return this.#request('admin:dm-resolve', { reportId }, () => null);
  }

  // --- Admin overhaul (plan §3.1) ---

  stats(): Promise<AdminResult<AdminStats>> {
    return this.#request('admin:stats', {}, (r) => {
      if (!isRecord(r.online) || !isRecord(r.messages) || !isRecord(r.moderation)) return fail();
      const messages = { ...(r.messages as AdminStats['messages']), perChannel: list(r.messages.perChannel, isRecord) as AdminStats['messages']['perChannel'] };
      return { ...(r as unknown as AdminStats), voice: list(r.voice, isRecord) as AdminStats['voice'], activities: list(r.activities, isRecord) as AdminStats['activities'], messages };
    });
  }

  users(query: AdminUserQuery = {}): Promise<AdminResult<{ users: AdminUserRow[]; total: number }>> {
    return this.#request('admin:users', query, (r) => ({ users: list(r.users, isUserRow), total: isNumber(r.total) ? r.total : 0 }));
  }

  kick(target: KickTarget, reason?: string): Promise<AdminResult<{ disconnected: number }>> {
    return this.#request('admin:kick', { ...target, reason }, (r) => ({ disconnected: isNumber(r.disconnected) ? r.disconnected : 0 }));
  }

  /** `minutes = 0` lifts the timeout. */
  timeout(accountId: string, minutes: number, reason?: string): Promise<AdminResult<{ mutedUntil: number | null }>> {
    return this.#request('admin:timeout', { accountId, minutes, reason }, (r) => ({ mutedUntil: numOrNull(r.mutedUntil) }));
  }

  ban(accountId: string, reason?: string): Promise<AdminResult<{ disconnected: number }>> {
    return this.#request('admin:ban', { accountId, reason }, (r) => ({ disconnected: isNumber(r.disconnected) ? r.disconnected : 0 }));
  }

  unban(accountId: string): Promise<AdminResult<null>> {
    return this.#request('admin:unban', { accountId }, () => null);
  }

  resetAvatar(accountId: string): Promise<AdminResult<null>> {
    return this.#request('admin:reset-avatar', { accountId }, () => null);
  }

  rename(accountId: string, username: string): Promise<AdminResult<{ username: string }>> {
    return this.#request('admin:rename', { accountId, username }, (r) => ({ username: isString(r.username) ? r.username : fail() }));
  }

  roles(): Promise<AdminResult<RolesInfo>> {
    return this.#request('admin:roles', {}, (r) => {
      if (!isRecord(r.me)) return fail();
      return {
        me: { accountId: strOrNull(r.me.accountId), username: isString(r.me.username) ? r.me.username : '', isOwner: r.me.isOwner === true },
        admins: list(r.admins, isRoleRow),
        adminCount: isNumber(r.adminCount) ? r.adminCount : 0
      };
    });
  }

  grantAdmin(accountId: string): Promise<AdminResult<null>> {
    return this.#request('admin:role-grant', { accountId }, () => null);
  }

  revokeAdmin(accountId: string): Promise<AdminResult<null>> {
    return this.#request('admin:role-revoke', { accountId }, () => null);
  }

  recentMessages(channelId: string, limit?: number): Promise<AdminResult<ChatMessage[]>> {
    return this.#request('admin:chat-recent', { channelId, limit }, (r) => list(r.messages, isChatMessage));
  }

  deleteMessage(channelId: string, messageId: string): Promise<AdminResult<string[]>> {
    return this.#request('admin:chat-delete', { channelId, messageId }, (r) => list(r.deleted, isString));
  }

  purgeMessages(channelId: string, count: number): Promise<AdminResult<string[]>> {
    return this.#request('admin:chat-purge', { channelId, count }, (r) => list(r.deleted, isString));
  }

  announce(text: string, level: 'info' | 'warn' = 'info'): Promise<AdminResult<{ id: string }>> {
    return this.#request('admin:announce', { text, level }, (r) => ({ id: isString(r.id) ? r.id : '' }));
  }

  audit(filter: { limit?: number; before?: number; action?: string; actor?: string } = {}): Promise<AdminResult<{ entries: AuditEntry[]; nextBefore: number | null }>> {
    return this.#request('admin:audit', filter, (r) => ({ entries: list(r.entries, isAuditEntry), nextBefore: numOrNull(r.nextBefore) }));
  }

  // socket.emit ack-kel, Promise-ként; 8 s után "Nincs válasz", hibás alakú válasz esetén "Hibás válasz"
  #request<T>(event: string, payload: object, read: (reply: UnknownRecord) => T): Promise<AdminResult<T>> {
    return new Promise((resolve) => {
      const timer = setTimeout(() => resolve({ ok: false, error: NO_REPLY }), ACK_TIMEOUT_MS);
      this.#socket.emit(event, payload, (reply: unknown) => {
        clearTimeout(timer);
        if (!isRecord(reply)) resolve({ ok: false, error: NO_REPLY });
        else if (!reply.ok) resolve({ ok: false, error: isString(reply.error) ? reply.error : '' });
        else {
          try { resolve({ ok: true, value: read(reply) }); } catch { resolve({ ok: false, error: BAD_REPLY }); }
        }
      });
    });
  }
}
