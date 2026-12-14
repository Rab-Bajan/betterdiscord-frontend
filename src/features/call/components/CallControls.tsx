import React, { useState, useRef, useEffect, type ReactNode } from 'react';
import { Mic, MicOff, PhoneOff, AudioLines, SlidersHorizontal, Headphones, ChevronUp } from 'lucide-react';
import { useCallSettings, updateCallSettings } from '../lib/callSettings';
import { useAudioDevices } from '../hooks/useAudioDevices';
import type { CallApi } from '../hooks/useCall';

/** The call actions the device controls use. */
type DeviceControls = Pick<CallApi, 'setInputDevice' | 'setOutputDevice' | 'reapplyProcessing'>;

interface RoundButtonProps {
  onClick: () => void;
  active?: boolean;
  danger?: boolean;
  accent?: boolean;
  label: string;
  children: ReactNode;
  size?: 'md' | 'lg';
}

function RoundButton({ onClick, active, danger, accent, label, children, size = 'md' }: RoundButtonProps) {
  const dim = size === 'lg' ? 'w-14 h-14 sm:w-16 sm:h-16' : 'w-12 h-12 sm:w-14 sm:h-14';
  return (
    <div className="flex flex-col items-center gap-1.5 min-w-0">
      <button
        type="button"
        onClick={onClick}
        aria-label={label}
        aria-pressed={active}
        className={`${dim} flex-shrink-0 rounded-full flex items-center justify-center transition active:scale-90 hover:scale-105`}
        style={
          danger
            ? { background: 'rgb(var(--status-danger))', color: 'rgb(var(--on-accent))', boxShadow: '0 10px 28px -6px rgb(var(--status-danger)/0.6)' }
            : accent
              ? { background: 'linear-gradient(135deg, rgb(var(--accent-blue)), rgb(var(--accent-cyan)))', color: 'rgb(var(--on-accent))', boxShadow: '0 6px 20px -6px rgb(var(--accent-blue)/0.6)' }
              : active
              ? { background: 'rgb(var(--text-primary))', color: 'rgb(var(--bg-base))' }
              : { background: 'rgb(var(--surface-2)/0.7)', color: 'rgb(var(--text-primary))', border: '1px solid rgb(var(--border-glow)/0.2)', backdropFilter: 'blur(12px)' }
        }
      >
        {children}
      </button>
      <span className="text-[10px] sm:text-[11px] font-medium truncate max-w-full" style={{ color: 'rgb(var(--text-muted))' }}>{label}</span>
    </div>
  );
}

// Gyors eszközválasztó (hangkimenet + mikrofon) a vezérlők fölött
interface DeviceMenuProps {
  call: DeviceControls;
  onOpenSettings: () => void;
  onClose: () => void;
}

function DeviceMenu({ call, onOpenSettings, onClose }: DeviceMenuProps) {
  const settings = useCallSettings();
  const devices = useAudioDevices();
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDown = (e: PointerEvent) => { if (ref.current && e.target instanceof Node && !ref.current.contains(e.target)) onClose(); };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [onClose]);

  const row = (active: boolean, label: string, onPick: () => void) => (
    <button
      key={label}
      type="button"
      onClick={onPick}
      className="w-full min-h-[40px] text-left text-sm px-3 py-2 rounded-lg truncate transition"
      style={{ background: active ? 'rgb(var(--accent-blue)/0.22)' : 'transparent', color: active ? 'rgb(var(--text-primary))' : 'rgb(var(--text-muted))' }}
    >
      {active ? '● ' : '○ '}{label}
    </button>
  );

  return (
    <div
      ref={ref}
      className="call-pop absolute bottom-full mb-3 left-1/2 -translate-x-1/2 w-72 max-w-[calc(100vw-1.5rem)] max-h-[60vh] overflow-y-auto rounded-2xl p-2 text-left"
      style={{ background: 'rgb(var(--surface-1)/0.8)', backdropFilter: 'blur(20px)', border: '1px solid rgb(var(--border-glow)/0.25)', boxShadow: '0 20px 50px -10px rgb(var(--bg-void)/0.8)' }}
    >
      <div className="px-3 pt-1 pb-1 text-[10px] font-bold uppercase tracking-wider" style={{ color: 'rgb(var(--accent-blue))' }}>
        <Headphones className="inline w-3 h-3 mr-1" />Hangkimenet
      </div>
      {devices.supportsOutputSelection ? (
        <>
          {row(settings.outputDeviceId === 'default', 'Rendszer alapértelmezett', () => { updateCallSettings({ outputDeviceId: 'default' }); call.setOutputDevice('default'); })}
          {devices.outputs.filter((d) => d.deviceId && d.deviceId !== 'default').map((d, i) =>
            row(settings.outputDeviceId === d.deviceId, d.label || `Kimenet ${i + 1}`, () => { updateCallSettings({ outputDeviceId: d.deviceId }); call.setOutputDevice(d.deviceId); }))}
        </>
      ) : (
        <p className="px-3 pb-2 text-xs" style={{ color: 'rgb(var(--text-muted))' }}>Ez a böngésző nem engedi a kimenet váltását.</p>
      )}
      <div className="px-3 pt-2 pb-1 text-[10px] font-bold uppercase tracking-wider" style={{ color: 'rgb(var(--accent-blue))' }}>
        <Mic className="inline w-3 h-3 mr-1" />Mikrofon
      </div>
      {row(settings.inputDeviceId === 'default', 'Rendszer alapértelmezett', () => { updateCallSettings({ inputDeviceId: 'default' }); call.setInputDevice('default'); })}
      {devices.inputs.filter((d) => d.deviceId && d.deviceId !== 'default').map((d, i) =>
        row(settings.inputDeviceId === d.deviceId, d.label || `Mikrofon ${i + 1}`, () => { updateCallSettings({ inputDeviceId: d.deviceId }); call.setInputDevice(d.deviceId); }))}
      <button
        type="button"
        onClick={() => { onClose(); onOpenSettings(); }}
        className="w-full min-h-[40px] mt-1 text-xs font-semibold px-3 py-2 rounded-lg"
        style={{ background: 'rgb(var(--accent-blue)/0.15)', color: 'rgb(var(--text-primary))' }}
      >
        További hangbeállítások…
      </button>
    </div>
  );
}

interface CallControlsProps {
  call: DeviceControls;
  muted: boolean;
  onToggleMute: () => void;
  onEnd: () => void;
  onOpenSettings: () => void;
  showDevices?: boolean;
}

export default function CallControls({ call, muted, onToggleMute, onEnd, onOpenSettings, showDevices = true }: CallControlsProps) {
  const settings = useCallSettings();
  const [menuOpen, setMenuOpen] = useState(false);

  const toggleNoise = () => {
    updateCallSettings({ noiseSuppression: !settings.noiseSuppression });
    call.reapplyProcessing();
  };

  return (
    <div className="relative flex items-end justify-center gap-2 min-[400px]:gap-3 sm:gap-5 max-w-full">
      <RoundButton onClick={onToggleMute} active={muted} label={muted ? 'Némítva' : 'Mikrofon'}>
        {muted ? <MicOff className="w-5 h-5 sm:w-6 sm:h-6" /> : <Mic className="w-5 h-5 sm:w-6 sm:h-6" />}
      </RoundButton>

      <RoundButton onClick={toggleNoise} accent={settings.noiseSuppression} label={settings.noiseSuppression ? 'Zajszűrés be' : 'Zajszűrés ki'}>
        <AudioLines className="w-5 h-5 sm:w-6 sm:h-6" />
      </RoundButton>

      {showDevices && (
        <div className="relative">
          {menuOpen && <DeviceMenu call={call} onOpenSettings={onOpenSettings} onClose={() => setMenuOpen(false)} />}
          <RoundButton onClick={() => setMenuOpen((v) => !v)} active={menuOpen} label="Eszközök">
            <ChevronUp className="w-5 h-5 sm:w-6 sm:h-6" />
          </RoundButton>
        </div>
      )}

      <RoundButton onClick={onOpenSettings} label="Beállítások">
        <SlidersHorizontal className="w-5 h-5 sm:w-6 sm:h-6" />
      </RoundButton>

      <RoundButton onClick={onEnd} danger size="lg" label="Befejezés">
        <PhoneOff className="w-7 h-7" />
      </RoundButton>
    </div>
  );
}
