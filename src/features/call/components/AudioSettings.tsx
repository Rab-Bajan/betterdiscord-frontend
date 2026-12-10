import React, { type CSSProperties, type ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { X, Bell, Mic, Headphones, AudioLines, Gauge } from 'lucide-react';
import RingtoneSelector from './RingtoneSelector';
import { useCallSettings, updateCallSettings, QUALITY_PRESETS, type CallQuality, type CallSettings } from '../lib/callSettings';
import type { CallApi } from '../hooks/useCall';
import { useAudioDevices } from '../hooks/useAudioDevices';
import { previewRingtone } from '../lib/callSounds';

const card: CSSProperties = { background: 'rgb(var(--surface-1))', border: '1px solid rgb(var(--accent-blue)/0.12)' };

interface ToggleProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  hint?: string;
}

function Toggle({ checked, onChange, label, hint }: ToggleProps) {
  return (
    <label className="flex items-center justify-between gap-4 py-2 cursor-pointer">
      <span className="min-w-0">
        <span className="block text-sm font-medium" style={{ color: 'rgb(var(--text-primary))' }}>{label}</span>
        {hint && <span className="block text-[11px]" style={{ color: 'rgb(var(--text-muted))' }}>{hint}</span>}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className="relative w-11 h-6 rounded-full flex-shrink-0 transition"
        style={{ background: checked ? 'linear-gradient(135deg, rgb(var(--accent-blue)), rgb(var(--accent-cyan)))' : 'rgb(var(--surface-3))' }}
      >
        <span
          className="absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-all"
          style={{ left: checked ? '22px' : '2px' }}
        />
      </button>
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
    <section className="rounded-2xl p-4" style={card}>
      <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider mb-2" style={{ color: 'rgb(var(--accent-blue))' }}>
        <Icon className="w-3.5 h-3.5" /> {title}
      </h3>
      {children}
    </section>
  );
}

const selectStyle: CSSProperties = { background: 'rgb(var(--bg-base))', color: 'rgb(var(--text-primary))', border: '1px solid rgb(var(--accent-blue)/0.35)' };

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
      className="fixed inset-0 z-[110] flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-md call-fade"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-label="Hívásbeállítások"
        onClick={(e) => e.stopPropagation()}
        className="call-pop w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl"
        style={{ background: 'rgb(var(--bg-base))', border: '1px solid rgb(var(--accent-blue)/0.15)', boxShadow: '0 8px 32px 0 rgba(0, 0, 0, 0.37)' }}
      >
        <div className="sticky top-0 z-10 flex items-center justify-between gap-3 px-4 sm:px-5 py-3" style={{ background: 'rgb(var(--bg-base))', borderBottom: '1px solid rgb(var(--accent-blue)/0.12)' }}>
          <h2 className="text-lg font-bold" style={{ color: 'rgb(var(--text-primary))' }}>Hívásbeállítások</h2>
          <button type="button" onClick={onClose} aria-label="Bezárás" className="p-2 min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl flex-shrink-0 transition hover:bg-surface-2" style={{ color: 'rgb(var(--text-muted))' }}>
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
            <div className="py-2">
              <div className="flex items-center justify-between text-sm mb-1.5" style={{ color: 'rgb(var(--text-primary))' }}>
                <span className="font-medium">Értesítési hangerő</span>
                <span style={{ color: 'rgb(var(--text-muted))' }}>{Math.round(settings.volume * 100)}%</span>
              </div>
              <input
                type="range" min="0" max="1" step="0.01" value={settings.volume}
                aria-label="Értesítési hangerő"
                onChange={(e) => updateCallSettings({ volume: Number(e.target.value) })}
                onPointerUp={() => previewRingtone(settings.ringtone)}
                onKeyUp={() => previewRingtone(settings.ringtone)}
                className="w-full accent-accent-blue"
              />
            </div>
            <div className="pt-1">
              <div className="text-sm font-medium mb-2" style={{ color: 'rgb(var(--text-primary))' }}>Csengőhang</div>
              <RingtoneSelector />
            </div>
            {notifSupported && Notification.permission !== 'granted' && (
              <button
                type="button"
                disabled={Notification.permission === 'denied'}
                onClick={() => Notification.requestPermission().then(() => updateCallSettings({}))}
                className="mt-3 w-full min-h-[40px] text-xs font-semibold py-2 px-3 rounded-xl transition disabled:opacity-50"
                style={{ background: 'rgb(var(--accent-blue)/0.18)', color: 'rgb(var(--text-primary))', border: '1px solid rgb(var(--accent-blue)/0.35)' }}
              >
                {Notification.permission === 'denied'
                  ? 'Az értesítések le vannak tiltva a böngészőben'
                  : 'Asztali értesítések engedélyezése bejövő híváshoz'}
              </button>
            )}
          </Section>

          <Section icon={Mic} title="Eszközök">
            <label className="block text-xs mb-1" style={{ color: 'rgb(var(--text-muted))' }}>Mikrofon</label>
            <select
              value={settings.inputDeviceId}
              onChange={(e) => {
                updateCallSettings({ inputDeviceId: e.target.value });
                if (inCall) call?.setInputDevice(e.target.value);
              }}
              className="w-full min-h-[40px] px-3 py-2 rounded-xl text-sm mb-3 outline-none"
              style={selectStyle}
            >
              <option value="default">Rendszer alapértelmezett</option>
              {devices.inputs.filter((d) => d.deviceId && d.deviceId !== 'default').map((d, i) => (
                <option key={d.deviceId} value={d.deviceId}>{d.label || `Mikrofon ${i + 1}`}</option>
              ))}
            </select>

            <label className="block text-xs mb-1" style={{ color: 'rgb(var(--text-muted))' }}>
              <Headphones className="inline w-3 h-3 mr-1" />Hangkimenet
            </label>
            {devices.supportsOutputSelection ? (
              <select
                value={settings.outputDeviceId}
                onChange={(e) => {
                  updateCallSettings({ outputDeviceId: e.target.value });
                  if (inCall) call?.setOutputDevice(e.target.value);
                }}
                className="w-full min-h-[40px] px-3 py-2 rounded-xl text-sm outline-none"
                style={selectStyle}
              >
                <option value="default">Rendszer alapértelmezett</option>
                {devices.outputs.filter((d) => d.deviceId && d.deviceId !== 'default').map((d, i) => (
                  <option key={d.deviceId} value={d.deviceId}>{d.label || `Kimenet ${i + 1}`}</option>
                ))}
              </select>
            ) : (
              <p className="text-xs" style={{ color: 'rgb(var(--text-muted))' }}>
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
                    className="px-2 py-2.5 rounded-xl text-center transition"
                    style={{
                      background: active ? 'rgb(var(--accent-blue)/0.2)' : 'rgb(var(--bg-base))',
                      border: `1px solid ${active ? 'rgb(var(--accent-blue)/0.65)' : 'rgb(var(--accent-blue)/0.12)'}`
                    }}
                  >
                    <div className="text-sm font-semibold" style={{ color: 'rgb(var(--text-primary))' }}>{q.label}</div>
                    <div className="text-[10px] mt-0.5" style={{ color: 'rgb(var(--text-muted))' }}>{q.hint}</div>
                  </button>
                );
              })}
            </div>
            <p className="text-[11px] mt-2" style={{ color: 'rgb(var(--text-muted))' }}>
              Opus kodek, hálózatfüggő adaptív bitrátával. A beállítás a következő hívástól érvényes teljesen;
              a hívás közbeni sávszélesség-szabályozás automatikus.
            </p>
          </Section>
        </div>
      </div>
    </div>
  );
}
