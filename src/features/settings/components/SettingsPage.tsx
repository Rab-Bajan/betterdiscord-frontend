// Placeholder from W0; W6 replaces it with the full page (Figma "09 · Settings", 22:965).
import React from 'react';
import type { SettingsPageProps } from '../types';
import { THEMES, setTheme, useTheme } from '../lib/themeStore';
import { Button, GlassPanel } from '../../../shared/ui/controls';

export default function SettingsPage({ onClose, onEditProfile }: SettingsPageProps) {
  const theme = useTheme();
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-void/80 backdrop-blur-sm p-4" role="dialog" aria-modal="true" aria-label="Beállítások">
      <GlassPanel className="w-full max-w-lg p-6 space-y-4">
        <h2 className="text-2xl font-extrabold text-fg">Beállítások</h2>
        <div className="flex flex-wrap gap-2">
          {THEMES.map((t) => (
            <Button key={t.id} kind={t.id === theme ? 'primary' : 'glass'} onClick={() => setTheme(t.id)}>{t.label}</Button>
          ))}
        </div>
        <div className="flex gap-2 justify-end">
          <Button kind="glass" onClick={onEditProfile}>Profil szerkesztése</Button>
          <Button onClick={onClose}>Bezárás</Button>
        </div>
      </GlassPanel>
    </div>
  );
}
