import React, { useEffect } from 'react';
import { Megaphone, AlertTriangle, X, LogOut, MicOff } from 'lucide-react';
import type { SocketLike } from '../../../shared/services/socket/SocketLike';
import { Button, GlassPanel } from '../../../shared/ui/controls';
import { useServerNotices } from '../hooks/useServerNotices';

const MUTE_TOAST_MS = 6000;
const clock = (ms: number) => new Date(ms).toLocaleTimeString('hu-HU', { hour: '2-digit', minute: '2-digit' });

// Közlemény-sáv, kiléptetés/kitiltás ablak és némítás-értesítő. Minden bejelentkezett felhasználónak.
export default function ServerNotices({ socket }: { socket: SocketLike }) {
  const { announcements, dismissAnnouncement, terminated, muted, dismissMuted } = useServerNotices(socket);

  useEffect(() => {
    if (!muted) return undefined;
    const t = setTimeout(dismissMuted, MUTE_TOAST_MS);
    return () => clearTimeout(t);
  }, [muted]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <>
      {announcements.length > 0 && (
        <div className="fixed top-0 inset-x-0 z-[70] flex flex-col items-center gap-2 p-3 pt-safe pointer-events-none">
          {announcements.map((a) => {
            const warn = a.level === 'warn';
            return (
              <div key={a.id} role="status"
                className={`pointer-events-auto w-full max-w-2xl flex items-start gap-3 px-4 py-3 rounded-2xl border backdrop-blur-xl shadow-2xl ${
                  warn ? 'bg-warn/15 border-warn/40' : 'bg-surface-1/85 border-glow/40'}`}>
                {warn ? <AlertTriangle className="w-5 h-5 mt-0.5 shrink-0 text-warn" /> : <Megaphone className="w-5 h-5 mt-0.5 shrink-0 text-accent-cyan" />}
                <div className="flex-1 min-w-0">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-fg-muted">Közlemény · {a.by} · {clock(a.at)}</div>
                  <div className="text-sm text-fg whitespace-pre-wrap break-words">{a.text}</div>
                </div>
                <button type="button" onClick={() => dismissAnnouncement(a.id)} aria-label="Közlemény bezárása" title="Bezárás"
                  className="p-1.5 -m-1 rounded-lg text-fg-muted hover:text-fg hover:bg-surface-2 transition shrink-0">
                  <X className="w-4 h-4" />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {muted && !terminated && (
        <div role="status" className="fixed bottom-24 left-1/2 -translate-x-1/2 z-[70] w-[calc(100%-1.5rem)] max-w-md flex items-start gap-3 px-4 py-3 rounded-2xl border border-warn/40 bg-surface-1/90 backdrop-blur-xl shadow-2xl">
          <MicOff className="w-5 h-5 mt-0.5 shrink-0 text-warn" />
          <div className="flex-1 min-w-0 text-sm text-fg">
            {muted.until && muted.until > Date.now() ? `Le vagy némítva eddig: ${clock(muted.until)}.` : 'A némításod feloldva.'}
            {muted.reason && <div className="text-xs text-fg-muted mt-0.5">Indok: „{muted.reason}”</div>}
          </div>
          <button type="button" onClick={dismissMuted} aria-label="Értesítés bezárása" className="p-1.5 -m-1 rounded-lg text-fg-muted hover:text-fg transition shrink-0">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {terminated && (
        <div className="fixed inset-0 z-[90] flex items-center justify-center p-4 bg-black/70 backdrop-blur-md" role="alertdialog" aria-modal="true" aria-labelledby="session-terminated-title">
          <GlassPanel className="w-full max-w-sm p-6 text-center space-y-3 bg-surface-1/90">
            <div className="mx-auto w-12 h-12 rounded-2xl flex items-center justify-center bg-danger/15 text-danger"><LogOut className="w-6 h-6" /></div>
            <h2 id="session-terminated-title" className="text-lg font-bold text-fg">
              {terminated.reason === 'ban' ? 'Ki lettél tiltva' : 'Kiléptettek a szerverről'}
            </h2>
            {terminated.by && (
              <p className="text-sm text-fg-muted">{terminated.by} {terminated.reason === 'ban' ? 'kitiltotta a fiókodat.' : 'kiléptetett.'}</p>
            )}
            {terminated.message && <p className="text-sm text-fg">Indok: „{terminated.message}”</p>}
            <Button className="w-full" onClick={() => window.location.reload()}>Újracsatlakozás</Button>
          </GlassPanel>
        </div>
      )}
    </>
  );
}
