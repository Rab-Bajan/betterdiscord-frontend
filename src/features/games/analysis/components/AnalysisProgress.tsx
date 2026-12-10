import React from 'react';
import { Loader2, X } from 'lucide-react';
import type { AnalysisProgressInfo, ImportedGameInfo } from '../types';

interface AnalysisProgressProps {
  progress: AnalysisProgressInfo | null;
  game: ImportedGameInfo | undefined;
  onCancel: () => void;
}

export default function AnalysisProgress({ progress, game, onCancel }: AnalysisProgressProps) {
  const queued = (progress?.queuePosition ?? 0) > 0;
  const percent = progress?.percent ?? 0;

  return (
    <div className="max-w-xl w-full mx-auto rounded-2xl p-5 space-y-3" style={{ background: 'rgb(var(--surface-1))', border: '1px solid rgb(var(--accent-blue)/0.15)' }} role="status" aria-live="polite">
      <div className="flex items-center gap-2">
        <Loader2 className="w-5 h-5 animate-spin" style={{ color: 'rgb(var(--accent-blue))' }} />
        <strong style={{ color: 'rgb(var(--text-primary))' }}>{queued ? 'Várakozás a sorban…' : 'Elemzés folyamatban…'}</strong>
      </div>
      {game && <div className="text-xs" style={{ color: 'rgb(var(--text-muted))' }}>{game.white.name} vs {game.black.name}</div>}

      <div
        className="h-3 rounded-full overflow-hidden"
        style={{ background: 'rgb(var(--bg-base))' }}
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        aria-label="Elemzés haladása"
      >
        <div className="h-full rounded-full transition-[width] duration-300" style={{ width: `${percent}%`, background: 'linear-gradient(90deg, rgb(var(--accent-blue)), rgb(var(--accent-cyan)))' }} />
      </div>

      <div className="flex items-center justify-between text-xs" style={{ color: 'rgb(var(--text-muted))' }}>
        <span>
          {queued
            ? `${progress?.queuePosition}. a sorban`
            : `${progress?.done ?? 0} / ${progress?.total ?? '?'} állás (${percent}%)`}
        </span>
        {progress?.etaSeconds != null && !queued && <span>kb. {progress.etaSeconds} mp van hátra</span>}
      </div>

      <button
        type="button"
        onClick={onCancel}
        className="px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition"
        style={{ background: 'rgb(var(--surface-2))', color: 'rgb(var(--text-primary))', border: '1px solid rgb(var(--accent-blue)/0.25)' }}
      >
        <X className="w-3.5 h-3.5" /> Megszakítás
      </button>
    </div>
  );
}
