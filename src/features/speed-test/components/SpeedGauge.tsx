import React from 'react';
import { Wifi } from 'lucide-react';
import type { SpeedTestState } from '../lib/SpeedTestRunner';

interface SpeedGaugeProps {
  testState: SpeedTestState;
  progress: number;
  currentSpeed: number;
  downloadResult: number | null;
}

// Kör alakú sebességmérő (Speedometer Gauge): haladás a körön, középen az aktuális érték
export default function SpeedGauge({ testState, progress, currentSpeed, downloadResult }: SpeedGaugeProps) {
  return (
    <div className="relative w-56 h-56 sm:w-64 sm:h-64 my-3 flex flex-col items-center justify-center">
      <div className="absolute inset-6 rounded-full bg-accent-blue/10 blur-2xl" />
      <svg viewBox="0 0 192 192" className="relative w-full h-full transform -rotate-90">
        <defs>
          <linearGradient id="speed-gauge-grad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" style={{ stopColor: 'rgb(var(--accent-cyan))' }} />
            <stop offset="100%" style={{ stopColor: 'rgb(var(--accent-blue))' }} />
          </linearGradient>
        </defs>
        <circle
          cx="96"
          cy="96"
          r="80"
          stroke="currentColor"
          className="text-surface-3"
          strokeWidth="10"
          fill="transparent"
        />
        <circle
          cx="96"
          cy="96"
          r="80"
          stroke="url(#speed-gauge-grad)"
          strokeWidth="10"
          fill="transparent"
          strokeDasharray={2 * Math.PI * 80}
          strokeDashoffset={2 * Math.PI * 80 * (1 - progress / 100)}
          strokeLinecap="round"
          className="transition-all duration-300 drop-shadow-[0_0_8px_rgb(var(--accent-blue)/0.6)]"
        />
      </svg>

      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        {testState === 'idle' ? (
          <>
            <Wifi className="w-10 h-10 mb-1" style={{ color: 'rgb(var(--accent-blue))' }} />
            <span className="text-xs font-medium" style={{ color: 'rgb(var(--text-muted))' }}>Készen áll</span>
          </>
        ) : testState === 'completed' ? (
          <>
            <span className="text-4xl font-extrabold text-fg tracking-tight">
              {downloadResult}
            </span>
            <span className="text-xs font-bold uppercase tracking-wider" style={{ color: 'rgb(var(--status-online))' }}>
              Mbps DL
            </span>
          </>
        ) : (
          <>
            <span className="text-4xl font-extrabold text-fg tracking-tight">
              {currentSpeed > 0 ? currentSpeed : '...'}
            </span>
            <span className="text-xs font-bold uppercase tracking-wider animate-pulse" style={{ color: 'rgb(var(--accent-blue))' }}>
              {testState === 'ping' ? 'Pingelés...' : 'Mbps'}
            </span>
          </>
        )}
      </div>
    </div>
  );
}
