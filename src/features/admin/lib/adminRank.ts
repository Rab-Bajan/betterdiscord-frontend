// Melyik művelet ajánlható fel egy sorra (plan D2). Csak a felületet szűri, a szerver újra ellenőriz.
import type { AdminUserRow, Role } from '../types';

export type UserAction = 'kick' | 'timeout' | 'ban' | 'unban' | 'avatar' | 'rename';

export const rankOf = (role: Role): number => (role === 'owner' ? 2 : role === 'admin' ? 1 : 0);

export function userActions(me: { accountId: string | null; isOwner: boolean }, row: AdminUserRow): UserAction[] {
  if (row.kind === 'guest') return row.online && row.sessionIds.length ? ['kick'] : [];
  if (!row.accountId || row.accountId === me.accountId) return [];
  const mine = me.isOwner ? 2 : 1;
  const theirs = rankOf(row.role);
  const above = mine > theirs;
  const actions: UserAction[] = [];
  // tulajdonos egy másik tulajdonos munkamenetét is bonthatja
  if (row.online && (above || (mine === 2 && theirs === 2))) actions.push('kick');
  if (above) actions.push('timeout', 'avatar', 'rename');
  if (theirs === 0) actions.push(row.banned ? 'unban' : 'ban');
  return actions;
}
