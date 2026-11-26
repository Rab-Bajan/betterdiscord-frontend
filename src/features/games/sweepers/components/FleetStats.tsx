// Az iroda Flotta füle (120): megnyitáskor `fleet_stats`, 10 napos csoportos oszlopdiagram (Kézi vs Robot kg).
import React, { useEffect, useState } from 'react';
import { SWEEPERS_THEME as T } from '../theme';
import { statBars, type StatBar } from '../lib/robots/fleet';
import type { FleetStatsAck } from '../robotTypes';

const KG = new Intl.NumberFormat('hu-HU', { maximumFractionDigits: 0 });
const MANUAL = T.blue;
const ROBOT = T.orange;

interface FleetStatsProps {
  /** Sends `fleet_stats`; false when nothing was sent. */
  request: (onAck: (ack: FleetStatsAck) => void) => boolean;
}

export default function FleetStats({ request }: FleetStatsProps) {
  const [bars, setBars] = useState<readonly StatBar[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    const sent = request((ack) => {
      if (!live) return;
      if (ack.ok) setBars(statBars(ack.days));
      else setError(ack.error);
    });
    if (!sent) setError('Nincs kapcsolat a szerverrel.');
    return () => {
      live = false;
    };
  }, [request]);
  return (
    <div className="px-4 py-3 space-y-2" aria-label="Flotta">
      <div className="flex gap-3 text-[11px]">
        <span className="flex items-center gap-1"><span className="inline-block w-2.5 h-2.5 rounded-sm" style={{ background: MANUAL }} />Kézi</span>
        <span className="flex items-center gap-1"><span className="inline-block w-2.5 h-2.5 rounded-sm" style={{ background: ROBOT }} />Robot</span>
      </div>
      {error !== null ? (
        <div className="text-xs" style={{ color: T.red }}>{error}</div>
      ) : bars === null ? (
        <div className="text-xs" style={{ color: T.muted }}>Statisztika betöltése…</div>
      ) : bars.length === 0 ? (
        <div className="text-xs" style={{ color: T.muted }}>Még nincs adat.</div>
      ) : (
        <div className="flex items-end gap-2 h-40 rounded-lg px-2 pt-2" style={{ background: T.bg2 }} role="img" aria-label="Összegyűjtött kg naponta">
          {bars.map((b) => (
            <div key={b.label} className="flex-1 flex flex-col items-center gap-1 h-full min-w-0">
              <div className="flex-1 w-full flex items-end justify-center gap-0.5">
                <div className="w-1/3 rounded-t" style={{ height: `${b.manualPct}%`, background: MANUAL }} title={`Kézi: ${KG.format(b.manualKg)} kg`} />
                <div className="w-1/3 rounded-t" style={{ height: `${b.robotPct}%`, background: ROBOT }} title={`Robot: ${KG.format(b.robotKg)} kg`} />
              </div>
              <div className="text-[10px] truncate" style={{ color: T.muted }}>{b.label}</div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
