// Napelválasztó a csevegésben. A szerver csak "óó:pp" időt küld, a nap az üzenet-azonosítóba
// ágyazott Date.now() értékből jön (`1733…-abc`, `dm_1733…_abc`).

/** Local midnight of the day the message was created, or null when the id carries no timestamp. */
export function messageDay(id: string): number | null {
  const ms = /(?:^|_)(\d{13})(?:[-_]|$)/.exec(id)?.[1];
  if (!ms) return null;
  const d = new Date(Number(ms));
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

/** "MA", "TEGNAP" or a short Hungarian date for the divider pill. */
export function dayLabel(day: number, now = new Date()): string {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  if (day === today) return 'MA';
  if (day === new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1).getTime()) return 'TEGNAP';
  const d = new Date(day);
  return d.toLocaleDateString('hu-HU', { ...(d.getFullYear() !== now.getFullYear() && { year: 'numeric' }), month: 'short', day: 'numeric' }).toUpperCase();
}
