// Az M teljes képernyős kerületi térkép (144): északkal felfelé, 4 Hz-en újrarajzolva – hexek tisztaság
// szerint színezve (zárt hex vonalkázva), kerületnevek %-kal, csapattársak, járművek, robotok, szalagok.
import React, { useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import { SWEEPERS_THEME as T, cleanlinessTone } from '../theme';
import { projectToRadar, type RadarView } from '../lib/hud/radar';
import { GRID_RADIUS, HEX_SIZE, hexCorner, hexToWorld } from '../lib/world/hexGrid';
import { DISTRICT_NAMES } from '../types';
import type { SweepersMapData, SweepersRadar } from '../lib/engine/SweepersGame';

export const MAP_REDRAW_MS = 250;
const RANGE_M = HEX_SIZE * Math.sqrt(3) * (GRID_RADIUS + 0.75);
const LOCKED = '#475569';
const VEHICLE = '#F5C542';
const ROBOT = '#E07A1F';
const BELT_ON = '#7655F5';
const BELT_OFF = '#64748B';

/** Legend (I.8). */
export const MAP_LEGEND: readonly (readonly [string, string])[] = [
  ['Piszkos', T.red], ['Közepes', T.orange], ['Ragyogó', T.green], ['Csapattárs', '#FFFFFF'], ['Jármű', VEHICLE], ['Robot', ROBOT], ['Szalag', BELT_ON]
];

/** Mean cleanliness (%) and label position of each district with hexes. */
export function districtLabels(hexes: SweepersRadar['hexes']): { readonly district: number; readonly name: string; readonly pct: number; readonly x: number; readonly z: number }[] {
  return DISTRICT_NAMES.flatMap((name, district) => {
    const own = hexes.filter((h) => h.district === district);
    if (own.length === 0) return [];
    const c = own.map((h) => hexToWorld(h.q, h.r));
    return [{ district, name, pct: own.reduce((s, h) => s + h.cleanliness, 0) / own.length, x: c.reduce((s, p) => s + p.x, 0) / c.length, z: c.reduce((s, p) => s + p.z, 0) / c.length }];
  });
}

/** Pins in draw order: belts, vehicles, robots, team members (self last, bigger). */
export function mapPins(radar: SweepersRadar, data: SweepersMapData): { readonly kind: 'vehicle' | 'robot' | 'player' | 'self'; readonly x: number; readonly z: number; readonly color: string }[] {
  return [
    ...data.vehicles.map((v) => ({ kind: 'vehicle' as const, x: v.x, z: v.z, color: VEHICLE })),
    ...data.robots.map((r) => ({ kind: 'robot' as const, x: r.x, z: r.z, color: ROBOT })),
    ...radar.players.map((p) => ({ kind: 'player' as const, x: p.x, z: p.z, color: p.color })),
    { kind: 'self' as const, x: radar.x, z: radar.z, color: radar.selfColor }
  ];
}

export const beltColor = (powered: boolean): string => (powered ? BELT_ON : BELT_OFF);

function paint(g: CanvasRenderingContext2D, size: number, radar: SweepersRadar, data: SweepersMapData): void {
  const view: RadarView = { cx: 0, cz: 0, yaw: 0, rangeM: RANGE_M, radiusPx: size / 2, headingUp: false };
  const at = (x: number, z: number): { px: number; py: number } => {
    const p = projectToRadar(view, x, z);
    return { px: size / 2 + p.px, py: size / 2 + p.py };
  };
  g.clearRect(0, 0, size, size);
  g.fillStyle = 'rgba(9, 10, 24, 0.92)';
  g.fillRect(0, 0, size, size);
  for (const hex of radar.hexes) {
    const c = hexToWorld(hex.q, hex.r);
    const locked = !radar.unlocked.has(hex.district);
    g.beginPath();
    for (let i = 0; i < 6; i++) {
      const k = hexCorner(c.x, c.z, i);
      const p = at(k.x, k.z);
      if (i === 0) g.moveTo(p.px, p.py);
      else g.lineTo(p.px, p.py);
    }
    g.closePath();
    const tone = locked ? LOCKED : cleanlinessTone(hex.cleanliness);
    g.fillStyle = `${tone}66`;
    g.fill();
    g.strokeStyle = `${tone}dd`;
    g.lineWidth = 1;
    g.stroke();
    if (locked) {
      g.save();
      g.clip();
      g.strokeStyle = 'rgba(226, 232, 240, 0.25)';
      const p = at(c.x, c.z);
      const r = (HEX_SIZE * size) / 2 / RANGE_M;
      for (let d = -r; d <= r; d += 6) {
        g.beginPath();
        g.moveTo(p.px + d - r, p.py + r);
        g.lineTo(p.px + d + r, p.py - r);
        g.stroke();
      }
      g.restore();
    }
  }
  g.strokeStyle = beltColor(data.powered);
  g.lineWidth = 2;
  for (const b of data.belts) {
    const a = at(b.x0, b.z0);
    const c = at(b.x1, b.z1);
    g.beginPath();
    g.moveTo(a.px, a.py);
    g.lineTo(c.px, c.py);
    g.stroke();
  }
  for (const pin of mapPins(radar, data)) {
    const p = at(pin.x, pin.z);
    g.beginPath();
    if (pin.kind === 'vehicle') g.rect(p.px - 4, p.py - 3, 8, 6);
    else g.arc(p.px, p.py, pin.kind === 'self' ? 5 : pin.kind === 'robot' ? 3 : 4, 0, Math.PI * 2);
    g.fillStyle = pin.color;
    g.fill();
    if (pin.kind === 'self' || pin.kind === 'player') {
      g.strokeStyle = '#fff';
      g.lineWidth = pin.kind === 'self' ? 2 : 1;
      g.stroke();
    }
  }
  g.font = '700 12px Inter, system-ui, sans-serif';
  g.textAlign = 'center';
  for (const l of districtLabels(radar.hexes)) {
    const p = at(l.x, l.z);
    g.fillStyle = radar.unlocked.has(l.district) ? '#E2E8F0' : '#94A3B8';
    g.fillText(l.name, p.px, p.py - 4);
    g.fillText(`${l.pct.toFixed(1)}%`, p.px, p.py + 11);
  }
}

interface DistrictMapProps {
  radar: SweepersRadar | null;
  data: () => SweepersMapData | null;
  onClose: () => void;
}

export default function DistrictMap({ radar, data, onClose }: DistrictMapProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const radarRef = useRef(radar);
  radarRef.current = radar;

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.code !== 'KeyM' && e.code !== 'Escape') return;
      e.preventDefault();
      onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  useEffect(() => {
    const draw = (): void => {
      const canvas = canvasRef.current;
      const g = canvas?.getContext('2d');
      const r = radarRef.current;
      const d = data();
      if (!canvas || !g || !r || !d) return;
      const size = Math.max(200, Math.floor(Math.min(canvas.clientWidth, canvas.clientHeight)));
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      if (canvas.width !== size * dpr) {
        canvas.width = size * dpr;
        canvas.height = size * dpr;
      }
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      paint(g, size, r, d);
    };
    draw();
    const timer = setInterval(draw, MAP_REDRAW_MS);
    return () => clearInterval(timer);
  }, [data]);

  return (
    <div className="absolute inset-0 z-30 flex flex-col items-center justify-center gap-2 p-4" style={{ background: 'rgba(9, 10, 24, 0.85)', color: T.text }} role="dialog" aria-label="Térkép">
      <div className="flex items-center gap-3">
        <div className="font-black">Térkép</div>
        <div className="flex flex-wrap gap-2 text-[11px]">
          {MAP_LEGEND.map(([label, color]) => (
            <span key={label} className="flex items-center gap-1"><span className="inline-block w-2.5 h-2.5 rounded-sm" style={{ background: color }} />{label}</span>
          ))}
        </div>
        <button type="button" onClick={onClose} aria-label="Bezárás" className="p-1 rounded" style={{ background: T.bg3 }}>
          <X className="w-4 h-4" />
        </button>
      </div>
      <canvas ref={canvasRef} className="flex-1 w-full min-h-0" style={{ maxWidth: '85vh', aspectRatio: '1 / 1' }} role="img" aria-label="Kerületi térkép" />
      <div className="text-[11px]" style={{ color: T.muted }}>M / Esc: bezárás</div>
    </div>
  );
}
