// Admin menü: a szerver admin-eseményeinek válaszai.
import type { ChatMessage } from '../chat/types';

/** A forced slot result for a casino player's next spins. */
export interface SlotRig {
  mode: string;
  symbols?: string[];
  spins: number;
}

export interface CasinoPlayer {
  playerId: string;
  name?: string | null;
  online?: boolean;
  balance: number;
  freeSpins: number;
  rig?: SlotRig | null;
}

export interface ChessAdminResult {
  turn?: string;
  status?: string;
}

export interface DmReportSummary {
  id: string;
  reporter: string;
  reportedUser: string;
  reason: string | null;
  createdAt: number | null;
}

/** A reported DM with the messages around it. */
export interface DmReportContext {
  report: { id: string; reporter: string; reason: string | null; reportedMessageId: string };
  messages: ChatMessage[];
}

/** Server reply of an admin event: success with data, or a Hungarian error text. */
export type AdminResult<T> = { ok: true; value: T } | { ok: false; error: string };

// --- Admin overhaul (plan §3) ---

export type Role = 'owner' | 'admin' | 'user';

export interface AdminUserRow {
  kind: 'account' | 'guest';
  accountId: string | null;
  sessionIds: string[];
  username: string;
  avatarColor: string;
  avatarUrl: string | null;
  role: Role;
  guestAccount: boolean;
  online: boolean;
  voiceChannel: string | null;
  createdAt: number | null;
  lastSeenAt: number | null;
  banned: boolean;
  bannedReason: string | null;
  mutedUntil: number | null;
}

export type UserFilter = 'all' | 'online' | 'admins' | 'banned' | 'muted';

export interface AdminUserQuery {
  query?: string;
  filter?: UserFilter;
  limit?: number;
  offset?: number;
}

export interface AuditEntry {
  id: number;
  at: number;
  actor: string;
  actorAccountId: string | null;
  action: string;
  targetType: string | null;
  targetId: string | null;
  targetLabel: string | null;
  details: Record<string, unknown> | null;
  outcome: 'ok' | 'refused';
}

export interface AdminRoleRow {
  accountId: string;
  username: string;
  role: 'owner' | 'admin';
  grantedBy: string | null;
  grantedAt: number | null;
  online: boolean;
}

export interface RolesInfo {
  me: { accountId: string | null; username: string; isOwner: boolean };
  admins: AdminRoleRow[];
  adminCount: number;
}

export interface AdminStats {
  at: number;
  uptimeSec: number;
  online: { sockets: number; sessions: number; authenticated: number; guests: number; admins: number };
  voice: Array<{ channelId: string; name: string; members: Array<{ id: string; username: string; isMuted: boolean }> }>;
  activities: Array<{ kind: string; channelId: string | null; label: string }>;
  messages: { total: number; last24h: number; perChannel: Array<{ channelId: string; name: string; count: number }> };
  moderation: { banned: number; muted: number; openDmReports: number };
}

/** Kick target: a whole account, or one guest session. */
export type KickTarget = { accountId: string } | { sessionId: string };
