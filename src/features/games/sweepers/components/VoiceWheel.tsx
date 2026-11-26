import React from 'react';
import { SWEEPERS_THEME as T } from '../theme';
import { SHOUT_LINES } from '../lib/audio/voiceLines';

const RADIUS = 150;

/** V held (130): 8 shouts around the crosshair, clockwise from the top; the mouse direction selects one. */
export default function VoiceWheel({ sector }: { sector: number | null }) {
  return (
    <div className="absolute inset-0 z-30 pointer-events-none flex items-center justify-center" role="dialog" aria-label="Kiáltások">
      <div className="relative" style={{ width: RADIUS * 2 + 180, height: RADIUS * 2 + 80 }}>
        <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full text-[10px] font-bold px-2 py-1" style={{ background: 'rgba(16, 19, 41, 0.85)', color: T.muted }}>
          V – kiáltás
        </div>
        {SHOUT_LINES.map((line, i) => {
          const a = (i * Math.PI) / 4;
          const active = i === sector;
          return (
            <div
              key={line}
              className="absolute -translate-x-1/2 -translate-y-1/2 rounded-lg px-2 py-1 text-[11px] font-semibold text-center w-44"
              style={{
                left: `calc(50% + ${Math.sin(a) * RADIUS}px)`,
                top: `calc(50% - ${Math.cos(a) * RADIUS}px)`,
                background: active ? T.violet : 'rgba(16, 19, 41, 0.85)',
                border: `1px solid ${active ? T.violet : T.border}`,
                color: active ? '#fff' : T.text
              }}
            >
              {i + 1}. {line}
            </div>
          );
        })}
      </div>
    </div>
  );
}
