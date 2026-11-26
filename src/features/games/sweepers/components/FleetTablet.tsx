// A PDA Géppark füle (115/145): robotonként állapot, energia, tartály, GPS és dokkoló, a parancsgombok, a
// kerületi térkép (a radar hexrajza) a robotokkal és a zónákkal, és a járművek sorai. Rómeó zónáját a térképen kell kihúzni.
import React, { useEffect, useRef, useState } from 'react';
import { Lock } from 'lucide-react';
import { SWEEPERS_THEME as T } from '../theme';
import { paintRadar } from './GpsRadar';
import { projectToRadar, type RadarView } from '../lib/hud/radar';
import { HEX_SIZE, GRID_RADIUS } from '../lib/world/hexGrid';
import { ROBOT } from '../lib/robots/tables';
import { dragZone, zoneCommand } from '../lib/robots/fleet';
import type { SweepersFleetHud, SweepersRadar } from '../lib/engine/SweepersGame';
import type { RobotCommandPayload } from '../lib/net/SweepersNet';

interface FleetTabletProps {
  fleet: SweepersFleetHud | null;
  radar: SweepersRadar | null;
  onCommand: (cmd: RobotCommandPayload) => void;
  /** Phase I: guests may not command robots (`guestRobots` off): the buttons are disabled. */
  locked?: boolean;
}

const MAP_PX = 260;
/** The whole 37-hex grid fits: radius 3 rings of 40 m hexes plus a margin. */
const MAP_RANGE_M = HEX_SIZE * Math.sqrt(3) * (GRID_RADIUS + 0.75);
const COLORS = ['#2F6FD6', '#2E7D32', '#E07A1F'];
type Pt = { readonly x: number; readonly z: number };

const view = (): RadarView => ({ cx: 0, cz: 0, yaw: 0, rangeM: MAP_RANGE_M, radiusPx: MAP_PX / 2, headingUp: false });
/** Canvas pixel (from its top-left) → world metres on the north-up map. */
const toWorld = (px: number, py: number): Pt => ({ x: ((px - MAP_PX / 2) * MAP_RANGE_M) / (MAP_PX / 2), z: ((py - MAP_PX / 2) * MAP_RANGE_M) / (MAP_PX / 2) });

export default function FleetTablet({ fleet, radar, onCommand, locked = false }: FleetTabletProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  /** Rómeó armed for a zone drag, and the drag in progress. */
  const [armed, setArmed] = useState<number | null>(null);
  const [drag, setDrag] = useState<{ press: Pt; at: Pt } | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const g = canvas?.getContext('2d');
    if (!canvas || !g) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = MAP_PX * dpr;
    canvas.height = MAP_PX * dpr;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (radar) paintRadar(g, { ...radar, x: 0, z: 0, yaw: 0, players: [], weighbridge: null }, MAP_PX, MAP_RANGE_M, false, false);
    else g.clearRect(0, 0, MAP_PX, MAP_PX);
    const v = view();
    const scale = MAP_PX / 2 / MAP_RANGE_M;
    const circle = (c: Pt, r: number, color: string, dashed: boolean): void => {
      const p = projectToRadar(v, c.x, c.z);
      g.beginPath();
      g.setLineDash(dashed ? [4, 3] : []);
      g.arc(MAP_PX / 2 + p.px, MAP_PX / 2 + p.py, Math.max(2, r * scale), 0, Math.PI * 2);
      g.strokeStyle = color;
      g.lineWidth = 1.5;
      g.stroke();
      g.setLineDash([]);
    };
    for (const r of fleet?.robots ?? []) {
      if (r.zone) circle(r.zone, r.zone.r, COLORS[r.type] ?? T.orange, true);
      const p = projectToRadar(v, r.x, r.z);
      g.beginPath();
      g.arc(MAP_PX / 2 + p.px, MAP_PX / 2 + p.py, 4, 0, Math.PI * 2);
      g.fillStyle = r.hazard ? T.red : COLORS[r.type] ?? T.text;
      g.fill();
      g.strokeStyle = '#fff';
      g.lineWidth = 1;
      g.stroke();
    }
    if (radar) {
      const p = projectToRadar(v, radar.x, radar.z);
      g.beginPath();
      g.arc(MAP_PX / 2 + p.px, MAP_PX / 2 + p.py, 3, 0, Math.PI * 2);
      g.fillStyle = '#fff';
      g.fill();
    }
    if (drag) {
      const z = dragZone(drag.press, drag.at);
      circle(z, z.r, T.orange, false);
    }
  }, [fleet, radar, drag]);

  const at = (e: React.PointerEvent<HTMLCanvasElement>): Pt => {
    const rect = e.currentTarget.getBoundingClientRect();
    return toWorld(((e.clientX - rect.left) / rect.width) * MAP_PX, ((e.clientY - rect.top) / rect.height) * MAP_PX);
  };
  const finish = (e: React.PointerEvent<HTMLCanvasElement>): void => {
    if (!drag || armed === null) return;
    onCommand(zoneCommand(armed, drag.press, at(e)));
    setDrag(null);
    setArmed(null);
  };

  const rows = fleet?.rows ?? [];
  const vehicles = fleet?.vehicles ?? [];
  return (
    <div>
        <div className="flex flex-col md:flex-row gap-3 p-4">
          <div className="flex flex-col items-center gap-1 shrink-0">
            <canvas
              ref={canvasRef}
              style={{ width: MAP_PX, height: MAP_PX, cursor: armed === null ? 'default' : 'crosshair', touchAction: 'none' }}
              role="img"
              aria-label="Kerületi térkép a robotokkal"
              onPointerDown={(e) => {
                if (armed === null) return;
                e.currentTarget.setPointerCapture(e.pointerId);
                const p = at(e);
                setDrag({ press: p, at: p });
              }}
              onPointerMove={(e) => {
                if (drag) setDrag({ press: drag.press, at: at(e) });
              }}
              onPointerUp={finish}
            />
            <div className="text-[11px] text-center max-w-[260px]" style={{ color: armed === null ? T.muted : T.orange }}>
              {armed === null ? (locked ? 'A robotokat most csak a gazda irányíthatja.' : 'Tab / Esc: bezárás') : `Húzd ki Rómeó zónáját a térképen (${ROBOT.zoneMinM}–${ROBOT.zoneMaxM} m)`}
            </div>
          </div>
          <div className="flex-1 min-w-0 space-y-1.5">
            {rows.length === 0 && <div className="text-xs" style={{ color: T.muted }}>Nincs robotja a csapatnak – a MÉH irodában vehettek (Csapatkassza).</div>}
            {rows.map((r) => (
              <div key={r.id} className="rounded-lg px-3 py-2 space-y-1" style={{ background: T.bg2, border: r.alarm ? `1px solid ${T.red}` : undefined }}>
                <div className="flex items-center justify-between gap-2">
                  <div className="text-sm font-semibold truncate">{r.name}</div>
                  <div className="text-xs font-bold" style={{ color: r.alarm ? T.red : T.green }}>{r.state}</div>
                </div>
                <div className="text-[11px] tabular-nums" style={{ color: T.muted }}>
                  Energia: {r.energy} · Tartály: {r.binPct} % · GPS: {r.gps} · Dokkoló #{r.dock}
                </div>
                <div className="flex gap-1">
                  {r.dispatch && (
                    <button type="button" onClick={() => (r.zone ? setArmed(armed === r.id ? null : r.id) : onCommand({ id: r.id, cmd: 'dispatch' }))} disabled={locked} className="px-2 py-1 rounded-md text-[11px] font-bold disabled:opacity-40" style={{ background: armed === r.id ? T.orange : T.violet, color: '#fff' }} aria-pressed={r.zone ? armed === r.id : undefined}>
                      Kiküldés
                    </button>
                  )}
                  {r.follow && (
                    <button type="button" disabled={locked} onClick={() => onCommand({ id: r.id, cmd: 'follow' })} className="px-2 py-1 rounded-md text-[11px] font-bold disabled:opacity-40" style={{ background: T.violet, color: '#fff' }}>Követés</button>
                  )}
                  <button type="button" disabled={locked} onClick={() => onCommand({ id: r.id, cmd: 'recall' })} className="px-2 py-1 rounded-md text-[11px] font-bold disabled:opacity-40" style={{ background: T.bg3, color: '#fff' }}>Hazahívás</button>
                </div>
              </div>
            ))}
          </div>
        </div>
        <div className="px-4 pb-4 space-y-1.5" aria-label="Járművek">
          <div className="text-[11px] font-bold tracking-wider" style={{ color: T.muted }}>JÁRMŰVEK</div>
          {vehicles.length === 0 && <div className="text-xs" style={{ color: T.muted }}>Nincs járműve a csapatnak – a MÉH irodában vehettek (Járműkulcsok).</div>}
          {vehicles.map((v) => (
            <div key={v.id} className="rounded-lg px-3 py-2 flex items-center gap-3 text-[11px]" style={{ background: T.bg2 }}>
              <div className="text-sm font-semibold flex-1 min-w-0 truncate flex items-center gap-1">
                {v.locked && <Lock className="w-3.5 h-3.5 shrink-0" style={{ color: T.orange }} aria-label="Gyújtászár" />}
                {v.name}
              </div>
              <div className="tabular-nums" style={{ color: T.muted }}>Üzemanyag: {v.fuel} · {v.state} · Sofőr: {v.driver ?? '–'} · Tulajdonos: {v.owner ?? 'nincs'}</div>
            </div>
          ))}
        </div>
    </div>
  );
}
