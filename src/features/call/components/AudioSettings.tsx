import React, { type ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { X, Bell, Mic, Headphones, AudioLines, Gauge } from 'lucide-react';
import { Toggle as SwitchControl, Select, Slider } from '../../../shared/ui/controls';
import RingtoneSelector from './RingtoneSelector';
import { useCallSettings, updateCallSettings, QUALITY_PRESETS, type CallQuality, type CallSettings } from '../lib/callSettings';
import type { CallApi } from '../hooks/useCall';
import { useAudioDevices } from '../hooks/useAudioDevices';
import { previewRingtone } from '../lib/callSounds';

interface ToggleRowProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  hint?: string;
}

function Toggle({ checked, onChange, label, hint }: ToggleRowProps) {
  return (
    <label className="flex items-center justify-between gap-4 py-2 cursor-pointer">
      <span className="min-w-0">
        <span className="block text-sm font-medium text-fg">{label}</span>
        {hint && <span className="block text-[11px] text-fg-muted">{hint}</span>}
      </span>
      <SwitchControl checked={checked} onChange={onChange} label={label} />
    </label>
  );
}

interface SectionProps {
  icon: LucideIcon;
  title: string;
  children: ReactNode;
}

function Section({ icon: Icon, title, children }: SectionProps) {
  return (
    <section className="rounded-2xl p-4 bg-surface-2/50 border border-white/[0.08]">
      <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider mb-2 text-accent-ice">
        <Icon className="w-3.5 h-3.5" /> {title}
      </h3>
      {children}
    </section>
  );
}

// Haladó hang- és hívásbeállítások. Hívás közben a módosítások azonnal érvényesülnek.
interface AudioSettingsProps {
  onClose: () => void;
  call: CallApi | null | undefined;
}

export default function AudioSettings({ onClose, call }: AudioSettingsProps) {
  const settings = useCallSettings();
  const devices = useAudioDevices();
  const inCall = !!call?.isInCall;
  const notifSupported = typeof Notification !== 'undefined';

  const processing = (patch: Partial<CallSettings>) => {
    updateCallSettings(patch);
    if (inCall) setTimeout(() => call?.reapplyProcessing(), 0);
  };

  return (
    <div
      className="fixed inset-0 z-[110] flex items-center justify-center p-3 sm:p-4 bg-void/70 backdrop-blur-md call-fade"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-label="Hívásbeállítások"
        onClick={(e) => e.stopPropagation()}
        className="call-pop w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-3xl bg-surface-1/90 border border-white/[0.08] backdrop-blur-xl shadow-[0_24px_60px_-12px_rgb(var(--bg-void)/0.8)]"
      >
        <div className="sticky top-0 z-10 flex items-center justify-between gap-3 px-4 sm:px-5 py-3 bg-surface-1/90 backdrop-blur-xl border-b border-white/[0.08]">
          <h2 className="text-lg font-bold text-fg">Hívásbeállítások</h2>
          <button type="button" onClick={onClose} aria-label="Bezárás" className="p-2 min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl flex-shrink-0 transition hover:bg-surface-2 text-fg-muted">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 space-y-3">
          <Section icon={Bell} title="Hívás-hangok">
            <Toggle
              checked={settings.soundsEnabled}
              onChange={(v) => updateCallSettings({ soundsEnabled: v })}
              label="Hívás-hangok engedélyezése"
              hint="Csengőhang, kicsengés, kapcsolódás, befejezés. Beszélgetés közben nem szól semmi zavaró."
            />
            <div className="py-2" onPointerUp={() => previewRingtone(settings.ringtone)} onKeyUp={() => previewRingtone(settings.ringtone)}>
              <Slider
                label="Értesítési hangerő" value={settings.volume} min={0} max={1} step={0.01}
                format={(v) => `${Math.round(v * 100)}%`}
                onChange={(v) => updateCallSettings({ volume: v })}
              />
            </div>
            <div className="pt-1">
              <div className="text-sm font-medium mb-2 text-fg">Csengőhang</div>
              <RingtoneSelector />
            </div>
            {notifSupported && Notification.permission !== 'granted' && (
              <button
                type="button"
                disabled={Notification.permission === 'denied'}
                onClick={() => Notification.requestPermission().then(() => updateCallSettings({}))}
                className="mt-3 w-full min-h-[40px] text-xs font-semibold py-2 px-3 rounded-xl transition disabled:opacity-50 bg-accent-blue/15 text-fg border border-glow/40 hover:bg-accent-blue/25"
              >
                {Notification.permission === 'denied'
                  ? 'Az értesítések le vannak tiltva a böngészőben'
                  : 'Asztali értesítések engedélyezése bejövő híváshoz'}
              </button>
            )}
          </Section>

          <Section icon={Mic} title="Eszközök">
            <label className="block text-xs mb-1 text-fg-muted">Mikrofon</label>
            <Select
              className="mb-3"
              value={settings.inputDeviceId}
              onChange={(e) => {
                updateCallSettings({ inputDeviceId: e.target.value });
                if (inCall) call?.setInputDevice(e.target.value);
              }}
            >
              <option value="default">Rendszer alapértelmezett</option>
              {devices.inputs.filter((d) => d.deviceId && d.deviceId !== 'default').map((d, i) => (
                <option key={d.deviceId} value={d.deviceId}>{d.label || `Mikrofon ${i + 1}`}</option>
              ))}
            </Select>

            <label className="block text-xs mb-1 text-fg-muted">
              <Headphones className="inline w-3 h-3 mr-1" />Hangkimenet
            </label>
            {devices.supportsOutputSelection ? (
              <Select
                value={settings.outputDeviceId}
                onChange={(e) => {
                  updateCallSettings({ outputDeviceId: e.target.value });
                  if (inCall) call?.setOutputDevice(e.target.value);
                }}
              >
                <option value="default">Rendszer alapértelmezett</option>
                {devices.outputs.filter((d) => d.deviceId && d.deviceId !== 'default').map((d, i) => (
                  <option key={d.deviceId} value={d.deviceId}>{d.label || `Kimenet ${i + 1}`}</option>
                ))}
              </Select>
            ) : (
              <p className="text-xs text-fg-muted">
                Ez a böngésző nem támogatja a hangkimenet választását – a rendszer alapértelmezett kimenete szól.
              </p>
            )}
          </Section>

          <Section icon={AudioLines} title="Hangfeldolgozás">
            <Toggle checked={settings.noiseSuppression} onChange={(v) => processing({ noiseSuppression: v })}
              label="Zajszűrés" hint="Csökkenti a háttérzajt (ventilátor, billentyűzet)." />
            <Toggle checked={settings.echoCancellation} onChange={(v) => processing({ echoCancellation: v })}
              label="Visszhangszűrés" hint="Megakadályozza, hogy a hangszóró hangja visszajusson a mikrofonba. Fejhallgató nélkül érdemes bekapcsolva hagyni." />
            <Toggle checked={settings.autoGainControl} onChange={(v) => processing({ autoGainControl: v })}
              label="Automatikus mikrofonszint" hint="Egyenletes hangerő, torzítás nélkül." />
          </Section>

          <Section icon={Gauge} title="Hangminőség">
            <div className="grid grid-cols-3 gap-2">
              {(Object.entries(QUALITY_PRESETS) as Array<[CallQuality, (typeof QUALITY_PRESETS)[CallQuality]]>).map(([id, q]) => {
                const active = settings.quality === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => updateCallSettings({ quality: id })}
                    aria-pressed={active}
                    className={`px-2 py-2.5 rounded-xl text-center transition border ${active ? 'bg-accent-blue/20 border-glow shadow-[0_0_16px_-4px_rgb(var(--accent-blue)/0.5)]' : 'bg-surface-2/50 border-white/[0.08] hover:bg-surface-3/60'}`}
                  >
                    <div className="text-sm font-semibold text-fg">{q.label}</div>
                    <div className="text-[10px] mt-0.5 text-fg-muted">{q.hint}</div>
                  </button>
                );
              })}
            </div>
            <p className="text-[11px] mt-2 text-fg-muted">
              Opus kodek, hálózatfüggő adaptív bitrátával. A beállítás a következő hívástól érvényes teljesen;
              a hívás közbeni sávszélesség-szabályozás automatikus.
            </p>
          </Section>
        </div>
      </div>
    </div>
  );
}
