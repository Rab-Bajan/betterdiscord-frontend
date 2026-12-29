import { useEffect, useRef, useState, type CSSProperties, type MutableRefObject } from 'react';
import { createGlobe } from '../lib/globe/createGlobe';
import type { GlobeApi, GlobePoint, Place } from '../types';

interface GlobeStageProps {
  apiRef: MutableRefObject<GlobeApi | null>;
  points: GlobePoint[];
  activeId: string | null;
  playing: boolean;
  /** The town the reticle is locked onto. */
  locked: Place | undefined;
  start: { lat: number; lon: number; zoom?: number };
  getPlace: (id: string) => Place | undefined;
  style: CSSProperties;
  onPick: (placeId: string) => void;
  onAim: (placeId: string | null) => void;
  /** The user drags the globe. */
  onMove: () => void;
  /** A press or the wheel stopped the globe where it was, maybe in mid-flight. */
  onInterrupt: () => void;
  onView: (lat: number, lon: number) => void;
  onUnavailable: () => void;
}

export default function GlobeStage(props: GlobeStageProps) {
  const { apiRef, points, activeId, playing, locked, getPlace, style, onMove, onInterrupt } = props;
  const latest = useRef(props);
  latest.current = props;
  const containerRef = useRef<HTMLDivElement>(null);
  const press = useRef<{ x: number; y: number } | null>(null);
  const [globe, setGlobe] = useState<GlobeApi | null>(null);
  const [hover, setHover] = useState<{ id: string; x: number; y: number } | null>(null);

  useEffect(() => {
    let api: GlobeApi;
    try {
      api = createGlobe(containerRef.current!, {
        onPick: (id) => latest.current.onPick(id),
        onAim: (id) => latest.current.onAim(id),
        onView: (lat, lon) => latest.current.onView(lat, lon),
        onHover: (id, x, y) => setHover(id ? { id, x, y } : null)
      });
    } catch (error) {
      console.warn('[radio] a földgömb nem indult el', error);
      latest.current.onUnavailable();
      return;
    }
    const { lat, lon, zoom } = latest.current.start;
    api.flyTo(lat, lon, { instant: true, ...(zoom === undefined ? {} : { zoom }) });
    latest.current.onView(lat, lon);
    apiRef.current = api;
    setGlobe(api);
    return () => { apiRef.current = null; api.dispose(); };
  }, [apiRef]);

  useEffect(() => globe?.setPoints(points), [globe, points]);
  useEffect(() => globe?.setActive(activeId), [globe, activeId]);
  useEffect(() => globe?.setPlaying(playing), [globe, playing]);

  const hovered = hover && getPlace(hover.id);
  return (
    <div className="absolute transition-transform duration-500 ease-out motion-reduce:transition-none" style={style}
      onWheel={onInterrupt}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        press.current = { x: e.clientX, y: e.clientY };
        onInterrupt();
      }}
      onPointerMove={(e) => {
        const from = press.current;
        if (from && Math.hypot(e.clientX - from.x, e.clientY - from.y) > 9) { press.current = null; onMove(); }
      }}
      onPointerUp={() => { press.current = null; }}
      onPointerCancel={() => { press.current = null; }}>
      <div ref={containerRef} className="absolute inset-0" aria-hidden="true" />

      <div className={`absolute left-1/2 top-1/2 pointer-events-none ${locked ? 'radio-locked' : ''}`}>
        <svg key={locked?.id ?? 'seek'} viewBox="0 0 100 100" className="radio-reticle absolute w-24 h-24 -translate-x-1/2 -translate-y-1/2" fill="none" stroke="currentColor" aria-hidden="true">
          <circle className="radio-reticle-ping" cx="50" cy="50" r="30" strokeWidth="1.5" />
          <g className="radio-reticle-ticks"><circle cx="50" cy="50" r="44" strokeWidth="1.5" strokeDasharray="1.5 7.7" /></g>
          <g className="radio-reticle-brackets" strokeWidth="2.5" strokeLinecap="round">
            <path d="M22 34V26a4 4 0 0 1 4-4h8M66 22h8a4 4 0 0 1 4 4v8M78 66v8a4 4 0 0 1-4 4h-8M34 78h-8a4 4 0 0 1-4-4v-8" />
          </g>
          <path d="M50 38v6M50 56v6M38 50h6M56 50h6" strokeWidth="1.5" />
        </svg>
        {locked && (
          <div key={`label-${locked.id}`} className="absolute top-14 -translate-x-1/2">
            <div className="call-pop px-3 py-1 rounded-full bg-surface-1/70 border border-accent-cyan/35 backdrop-blur-md text-center whitespace-nowrap text-xs">
              <b className="text-fg">{locked.name}</b> <span className="text-fg-muted">{locked.stations.length} állomás</span>
            </div>
          </div>
        )}
      </div>

      {hover && hovered && hovered.id !== locked?.id && (
        <div className="absolute pointer-events-none -translate-x-1/2 -translate-y-full pb-3" style={{ left: hover.x, top: hover.y }}>
          <div className="px-2.5 py-1.5 rounded-xl bg-surface-2/90 border border-white/10 text-xs whitespace-nowrap leading-tight">
            <div className="font-semibold text-fg">{hovered.name}</div>
            <div className="text-fg-muted">{hovered.country} · {hovered.stations.length} állomás</div>
          </div>
        </div>
      )}
    </div>
  );
}
