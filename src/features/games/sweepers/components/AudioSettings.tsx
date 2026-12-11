import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { SWEEPERS_THEME as T } from '../theme';
import { DEFAULT_AUDIO_SETTINGS, VOLUME_KEYS, VOLUME_LABELS, type AudioSettings as Settings } from '../lib/audio/settings';
import { QUALITY_PRESETS, SWEEPERS_QUALITIES, isSweepersQuality, loadSweepersQuality, saveSweepersQuality } from '../lib/engine/quality';

interface AudioSettingsProps {
  settings: Settings;
  onChange: (settings: Settings) => void;
  onClose: () => void;
}

/** Hangbeállítások (134): seven sliders, mute and defaults; O or Esc closes. Changes apply live. */
export default function AudioSettings({ settings, onChange, onClose }: AudioSettingsProps) {
  const [quality, setQuality] = useState(loadSweepersQuality);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape' || e.code === 'KeyO') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="absolute inset-0 z-30 flex items-center justify-center p-4" style={{ background: 'rgba(9, 10, 24, 0.6)' }}>
      <div className="rounded-xl w-full max-w-sm" style={{ background: T.bg1, border: `1px solid ${T.border}`, color: T.text }} role="dialog" aria-label="Hangbeállítások">
        <div className="flex items-center justify-between px-4 py-3" style={{ borderBottom: `1px solid ${T.border}` }}>
          <div className="font-black">Hangbeállítások</div>
          <button type="button" onClick={onClose} aria-label="Bezárás" className="p-1 rounded" style={{ background: T.bg3 }}>
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="px-4 py-3 space-y-2">
          {VOLUME_KEYS.map((key) => (
            <label key={key} className="flex items-center gap-3 text-xs">
              <span className="w-28 shrink-0">{VOLUME_LABELS[key]}</span>
              <input
                type="range"
                min={0}
                max={100}
                step={1}
                value={settings[key]}
                onChange={(e) => onChange({ ...settings, [key]: Number(e.currentTarget.value) })}
                className="flex-1"
                aria-label={VOLUME_LABELS[key]}
              />
              <span className="w-8 text-right tabular-nums" style={{ color: T.muted }}>{settings[key]}</span>
            </label>
          ))}
          <label className="flex items-center gap-2 text-xs pt-1">
            <input type="checkbox" checked={settings.muted} onChange={(e) => onChange({ ...settings, muted: e.currentTarget.checked })} />
            Némítás
          </label>
          <label className="flex items-center gap-3 text-xs pt-1">
            <span className="w-28 shrink-0">Grafikai minőség</span>
            <select value={quality} aria-label="Grafikai minőség" className="flex-1 rounded px-1 py-0.5" style={{ background: T.bg3, color: T.text }}
              onChange={(e) => {
                const q = e.currentTarget.value;
                if (!isSweepersQuality(q)) return;
                saveSweepersQuality(q);
                setQuality(q);
              }}>
              {SWEEPERS_QUALITIES.map((q) => <option key={q} value={q}>{QUALITY_PRESETS[q].label}</option>)}
            </select>
          </label>
          <div className="text-[10px]" style={{ color: T.muted }}>A grafika a következő belépéskor vált.</div>
          <button type="button" onClick={() => onChange(DEFAULT_AUDIO_SETTINGS)} className="w-full mt-2 px-3 py-1.5 rounded-lg text-xs font-semibold" style={{ background: T.bg3, color: T.text }}>
            Alapértékek
          </button>
        </div>
      </div>
    </div>
  );
}
