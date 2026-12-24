import { useEffect, useRef } from 'react';
import type { MapView, RiderGame } from '../lib/game';
import { LANDMARKS, lakeShore } from '../lib/world/landmarks';

type Ctx = CanvasRenderingContext2D;

/** Buildings, landmarks and their names; `k` is pixels per metre and north is up. */
function drawCity(c: Ctx, { half, buildings }: MapView, k: number, font: number): void {
  const rect = (x0: number, z0: number, x1: number, z1: number) => c.fillRect((x0 + half) * k, (z0 + half) * k, (x1 - x0) * k, (z1 - z0) * k);
  c.fillStyle = '#4f7a45';
  for (const l of LANDMARKS) rect(l.x0, l.z0, l.x1, l.z1);
  c.fillStyle = '#4aa3c7';
  c.beginPath();
  for (const [x, z] of lakeShore()) c.lineTo((x + half) * k, (z + half) * k);
  c.fill();
  c.fillStyle = 'rgb(255 255 255 / 0.4)'; // see-through, so terraces and towers get lighter with every storey
  for (const { box: { min, max } } of buildings) rect(min.x, min.z, max.x, max.z);
  c.font = `700 ${font}px sans-serif`;
  c.textAlign = 'center';
  c.lineWidth = 3;
  c.strokeStyle = 'rgb(10 14 22 / 0.85)';
  c.fillStyle = '#ffd75e';
  for (const { name, x0, x1, z1 } of LANDMARKS) {
    const room = c.measureText(name).width / 2 + 3, x = Math.max(room, ((x0 + x1) / 2 + half) * k), y = (z1 + half) * k + font;
    c.strokeText(name, x, y);
    c.fillText(name, x, y);
  }
}

function drawLive(c: Ctx, { half, pos, heading, planes }: MapView, k: number, size: number): void {
  c.clearRect(0, 0, size, size);
  c.fillStyle = '#ff6a3d';
  for (const p of planes) {
    c.beginPath();
    c.arc((p.x + half) * k, (p.z + half) * k, 2.5, 0, Math.PI * 2);
    c.fill();
  }
  c.save();
  c.translate((pos.x + half) * k, (pos.z + half) * k);
  c.rotate(Math.atan2(heading.x, -heading.z)); // the arrow is drawn pointing north, -z
  c.beginPath();
  c.moveTo(0, -8); c.lineTo(5.5, 6); c.lineTo(0, 3); c.lineTo(-5.5, 6); c.closePath();
  c.fillStyle = '#fff';
  c.strokeStyle = '#10151f';
  c.lineWidth = 1.5;
  c.fill();
  c.stroke();
  c.restore();
}

/** Remount it to change size. The rider moves without React renders. */
export default function RiderMap({ game, large }: { game: RiderGame; large: boolean }) {
  const cityRef = useRef<HTMLCanvasElement>(null);
  const liveRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const city = cityRef.current?.getContext('2d'), live = liveRef.current?.getContext('2d');
    if (!city || !live) return;
    let size = 0, frame = 0;
    const draw = () => {
      frame = requestAnimationFrame(draw);
      const view = game.mapView(), now = live.canvas.clientWidth;
      if (!view || !now) return;
      const k = now / (2 * view.half);
      if (now !== size) { // first frame, or the window was resized
        size = now;
        for (const c of [city, live]) {
          c.canvas.width = c.canvas.height = size * devicePixelRatio;
          c.scale(devicePixelRatio, devicePixelRatio);
        }
        drawCity(city, view, k, large ? 15 : 10);
      }
      drawLive(live, view, k, size);
    };
    draw();
    return () => cancelAnimationFrame(frame);
  }, [game, large]);

  const place = large
    ? 'left-1/2 top-1/2 w-[min(92%,75vh)] -translate-x-1/2 -translate-y-1/2'
    : 'left-4 top-28 w-44 max-sm:top-36 max-sm:w-[7.5rem]';
  return (
    <div role="img" aria-label="Térkép" className={`rider-panel absolute aspect-square overflow-hidden ${place}`}>
      <canvas ref={cityRef} className="absolute inset-0 h-full w-full" />
      <canvas ref={liveRef} className="absolute inset-0 h-full w-full" />
    </div>
  );
}
