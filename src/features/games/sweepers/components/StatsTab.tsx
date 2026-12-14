// A PDA Statisztika füle (145): megnyitáskor egy `fleet_stats` – a csapat eladott kg-ja osztályonként,
// a saját összes kg, és a 10 napos Kézi / Robot diagram (FleetStats) ugyanabból a válaszból.
import React, { useCallback, useState } from 'react';
import { SWEEPERS_THEME as T } from '../theme';
import FleetStats from './FleetStats';
import type { FleetStatsAck } from '../robotTypes';
import type { SoldKg } from '../coopTypes';

const KG = new Intl.NumberFormat('hu-HU', { maximumFractionDigits: 2 });
const N = new Intl.NumberFormat('hu-HU', { maximumFractionDigits: 0 });

/** Copper, iron, cans, dust, seed (I.7 order); `sold` = [dust, seed, cans, iron, copper]. */
export function soldRows(sold: SoldKg): readonly (readonly [string, string])[] {
  const [dust, seed, cans, iron, copper] = sold;
  return [['Vörösréz', `${KG.format(copper)} kg`], ['Ócskavas', `${KG.format(iron)} kg`], ['Alumínium doboz', `${N.format(cans)} db`], ['Por', `${KG.format(dust)} kg`], ['Napraforgóhéj', `${KG.format(seed)} kg`]];
}

interface StatsTabProps {
  request: (onAck: (ack: FleetStatsAck) => void) => boolean;
  totalKg: number;
}

export default function StatsTab({ request, totalKg }: StatsTabProps) {
  const [sold, setSold] = useState<SoldKg | null>(null);
  const shared = useCallback((onAck: (ack: FleetStatsAck) => void) => request((ack) => {
    if (ack.ok) setSold(ack.sold);
    onAck(ack);
  }), [request]);
  return (
    <div aria-label="Statisztika">
      <div className="px-4 pt-3 space-y-1">
        <div className="text-[11px] font-bold tracking-wider" style={{ color: T.muted }}>A CSAPAT ELADOTT MENNYISÉGE</div>
        {sold === null ? (
          <div className="text-xs" style={{ color: T.muted }}>Nincs adat a mérlegről.</div>
        ) : soldRows(sold).map(([label, value]) => (
          <div key={label} className="flex justify-between text-xs rounded-md px-3 py-1" style={{ background: T.bg2 }}>
            <span>{label}</span>
            <strong className="tabular-nums">{value}</strong>
          </div>
        ))}
        <div className="flex justify-between text-xs px-3 pt-1">
          <span style={{ color: T.muted }}>Saját összes gyűjtés</span>
          <strong className="tabular-nums">{KG.format(totalKg)} kg</strong>
        </div>
      </div>
      <FleetStats request={shared} />
    </div>
  );
}
