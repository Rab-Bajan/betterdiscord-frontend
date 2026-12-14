import React, { useState } from 'react';
import {
  Activity,
  ArrowDown,
  ArrowUp,
  Play,
  RotateCcw,
  Share2,
  X,
  Users,
  Gauge,
  CheckCircle2,
  AlertCircle,
  Clock
} from 'lucide-react';
import type { SocketLike } from '../../../shared/services/socket/SocketLike';
import type { CurrentUser, PresenceUser } from '../../../shared/types';
import { SpeedTestRunner, type SpeedTestState } from '../lib/SpeedTestRunner';
import SpeedTestUsersList from './SpeedTestUsersList';
import SpeedGauge from './SpeedGauge';
import { Button, IconButton } from '../../../shared/ui/controls';

interface SpeedTestModalProps {
  isOpen: boolean;
  onClose: () => void;
  socket: SocketLike | null | undefined;
  currentUser: CurrentUser | null;
  onlineUsers?: PresenceUser[];
  onRequestUserTest: (targetUserId: string, targetUsername: string) => void;
  onShareResultToChat: (text: string) => void;
}

export default function SpeedTestModal({
  isOpen,
  onClose,
  socket,
  currentUser,
  onlineUsers = [],
  onRequestUserTest,
  onShareResultToChat
}: SpeedTestModalProps) {
  const [activeTab, setActiveTab] = useState<'test' | 'users'>('test');
  const [testState, setTestState] = useState<SpeedTestState>('idle');

  const [currentSpeed, setCurrentSpeed] = useState(0); // Live speed during measurement
  const [pingResult, setPingResult] = useState<number | null>(null);
  const [jitterResult, setJitterResult] = useState<number | null>(null);
  const [downloadResult, setDownloadResult] = useState<number | null>(null);
  const [uploadResult, setUploadResult] = useState<number | null>(null);
  const [progress, setProgress] = useState(0);

  if (!isOpen) return null;

  // Teszt futtatása
  const runSpeedTest = async () => {
    setTestState('ping');
    setProgress(5);
    setCurrentSpeed(0);
    setPingResult(null);
    setJitterResult(null);
    setDownloadResult(null);
    setUploadResult(null);

    try {
      const result = await new SpeedTestRunner(socket).run({
        onPhase: setTestState,
        onProgress: setProgress,
        onPing: (ping, jitter) => {
          setPingResult(ping);
          setJitterResult(jitter);
        },
        onDownload: (mbps) => {
          setDownloadResult(mbps);
          setCurrentSpeed(mbps);
        }
      });
      setUploadResult(result.upload);
      setCurrentSpeed(result.upload);
      setTestState('completed');
    } catch (err) {
      if (!(err instanceof Error && err.name === 'AbortError')) {
        console.error('Sebességteszt hiba:', err);
      }
      setTestState('idle');
    }
  };

  const handleShare = () => {
    if (testState !== 'completed' || !downloadResult) return;
    const msg = `⚡ **SharkVoic Sebességteszt Eredményem:**\n` +
      `🏓 Ping: **${pingResult} ms** (Jitter: ${jitterResult} ms)\n` +
      `⬇️ Letöltés: **${downloadResult} Mbps**\n` +
      `⬆️ Feltöltés: **${uploadResult} Mbps**`;
    onShareResultToChat(msg);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 pt-safe pb-safe select-none bg-black/60 backdrop-blur-md">
      <div className="rounded-3xl max-w-lg w-full overflow-hidden flex flex-col max-h-[90vh] bg-surface-1/80 backdrop-blur-xl border border-white/[0.08] shadow-[0_30px_80px_-20px_rgb(var(--bg-void)/0.9),0_0_60px_-20px_rgb(var(--accent-blue)/0.35)]">
        {/* Modal Fejléc */}
        <div className="px-5 sm:px-6 pt-5 pb-3 flex items-center justify-between gap-2 flex-shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 bg-accent-blue/15 border border-accent-blue/30 text-accent-cyan">
              <Gauge className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-lg font-bold leading-tight text-fg">
                Net Sebességteszt
              </h2>
              <p className="text-[12px] leading-tight text-fg-muted">
                Ping, Letöltés és Feltöltés valós idejű mérése
              </p>
            </div>
          </div>

          <IconButton label="Bezárás" onClick={onClose}>
            <X className="w-5 h-5" />
          </IconButton>
        </div>

        {/* Fülek (Tabs) */}
        <div className="px-5 sm:px-6 flex-shrink-0">
          <div role="tablist" className="flex gap-1 p-1 rounded-xl bg-surface-2 border border-line">
            {([['test', Gauge, 'Saját mérés'], ['users', Users, `Felhasználók (${onlineUsers.length})`]] as const).map(([id, Icon, text]) => (
              <button key={id} type="button" role="tab" aria-selected={activeTab === id} onClick={() => setActiveTab(id)}
                className={`flex-1 px-3 py-2 rounded-[9px] text-[13px] flex items-center justify-center gap-1.5 transition whitespace-nowrap ${activeTab === id
                  ? 'font-semibold text-on-accent bg-gradient-to-br from-accent-blue to-accent-indigo shadow-[0_2px_12px_-2px_rgb(var(--accent-blue)/0.4)]'
                  : 'font-medium text-fg-muted hover:text-fg'}`}>
                <Icon className="w-4 h-4" />{text}
              </button>
            ))}
          </div>
        </div>

        {/* Modal Tartalom */}
        <div className="p-4 sm:p-6 overflow-y-auto flex-1">
          {activeTab === 'test' ? (
            /* TAB 1: SAJÁT SEBESSÉGMÉRŐ */
            <div className="flex flex-col items-center">
              {/* Kör alakú sebességmérő (Speedometer Gauge) */}
              <SpeedGauge testState={testState} progress={progress} currentSpeed={currentSpeed} downloadResult={downloadResult} />

              {/* Fázis szöveges jelzése */}
              <div className="h-6 mb-4 flex items-center justify-center">
                {testState === 'ping' && (
                  <span className="text-xs font-semibold flex items-center gap-1.5 animate-pulse" style={{ color: 'rgb(var(--status-warn))' }}>
                    <Activity className="w-3.5 h-3.5" /> 1/3: Ping & Jitter mérése...
                  </span>
                )}
                {testState === 'download' && (
                  <span className="text-xs font-semibold flex items-center gap-1.5 animate-pulse" style={{ color: 'rgb(var(--accent-blue))' }}>
                    <ArrowDown className="w-3.5 h-3.5" /> 2/3: Letöltési sebesség mérése...
                  </span>
                )}
                {testState === 'upload' && (
                  <span className="text-xs font-semibold flex items-center gap-1.5 animate-pulse" style={{ color: 'rgb(var(--status-online))' }}>
                    <ArrowUp className="w-3.5 h-3.5" /> 3/3: Feltöltési sebesség mérése...
                  </span>
                )}
                {testState === 'completed' && (
                  <span className="text-xs font-semibold flex items-center gap-1.5" style={{ color: 'rgb(var(--status-online))' }}>
                    <CheckCircle2 className="w-3.5 h-3.5" /> Mérés sikeresen befejeződött!
                  </span>
                )}
              </div>

              {/* LE / FEL / PING csempék (01-chat "Net Teszt") */}
              <div className="grid grid-cols-3 gap-2.5 w-full mb-2">
                {([
                  ['LE', downloadResult, 'Mbps', 'text-fg'],
                  ['FEL', uploadResult, 'Mbps', 'text-fg'],
                  ['PING', pingResult, 'ms', pingResult === null ? 'text-fg' : pingResult < 40 ? 'text-online' : pingResult < 90 ? 'text-warn' : 'text-danger']
                ] as const).map(([label, value, unit, tone]) => (
                  <div key={label} className="p-3.5 rounded-2xl bg-surface-2/50 border border-white/[0.06]">
                    <div className="flex items-baseline gap-1">
                      <span className={`text-2xl font-bold tabular-nums ${tone}`}>{value ?? '—'}</span>
                      {value !== null && <span className="text-[11px] text-fg-muted">{unit}</span>}
                    </div>
                    <div className="mt-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-fg-faint">{label}</div>
                  </div>
                ))}
              </div>
              <div className="w-full mb-6 text-[11px] text-fg-faint flex items-center gap-1.5">
                <Clock className="w-3 h-3" /> Jitter: <span className="text-fg-muted font-semibold">{jitterResult !== null ? `${jitterResult} ms` : '—'}</span>
              </div>

              {/* Akciógombok */}
              <div className="flex items-center gap-3 w-full">
                <Button
                  onClick={runSpeedTest}
                  disabled={testState !== 'idle' && testState !== 'completed'}
                  className="flex-1 h-12 text-[15px]"
                >
                  {testState === 'completed' ? (
                    <>
                      <RotateCcw className="w-4 h-4" />
                      <span>Újramérés</span>
                    </>
                  ) : (
                    <>
                      <Play className="w-4 h-4" />
                      <span>{testState === 'idle' ? 'Mérés Indítása' : 'Mérés folyamatban...'}</span>
                    </>
                  )}
                </Button>

                {testState === 'completed' && (
                  <Button
                    kind="glass"
                    onClick={handleShare}
                    title="Eredmény megosztása a szöveges csevegőben"
                    className="h-12"
                  >
                    <Share2 className="w-4 h-4" style={{ color: 'rgb(var(--status-warn))' }} />
                    <span className="hidden sm:inline">Megosztás Chatben</span>
                  </Button>
                )}
              </div>
            </div>
          ) : (
            /* TAB 2: ÖSSZES FELHASZNÁLÓ SEBESSÉGE */
            <SpeedTestUsersList onlineUsers={onlineUsers} currentUserId={currentUser?.id} onRequestUserTest={onRequestUserTest} />
          )}
        </div>
      </div>
    </div>
  );
}
