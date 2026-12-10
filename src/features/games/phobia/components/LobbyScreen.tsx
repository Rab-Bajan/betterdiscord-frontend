import React, { useEffect, useRef, useState } from 'react';
import { Crown, Play, Users, Skull, Ghost, LogOut, Loader2, Lock } from 'lucide-react';
import { Button } from '../../../../shared/ui/controls';
import { GameHubHeader } from '../../hub/components/GameHub';
import type { PhobiaPlayer, PhobiaSettings } from '../types.ts';

const EVIDENCE_OPTIONS = [
  { value: 3, label: '3', hint: 'Klasszikus: minden bizonyíték elérhető' },
  { value: 2, label: '2', hint: 'Nehéz: két bizonyíték, a viselkedés is számít' },
  { value: 1, label: '1', hint: 'Rémálom: egyetlen bizonyíték' }
];

const clampSanity = (n: unknown): number => Math.max(0, Math.min(100, Math.round(Number(n) || 0)));

interface LobbyScreenProps {
  players?: ReadonlyArray<PhobiaPlayer | null | undefined>;
  hostSocketId?: string | null;
  selfId?: string | null;
  settings?: Partial<PhobiaSettings> | null;
  connecting?: boolean;
  onChangeSettings?: (settings: PhobiaSettings) => void;
  onStart?: () => void;
  onClose?: () => void;
}

const EVIDENCE_COUNTS: readonly unknown[] = [1, 2, 3];

/**
 * Pre-game lobby: player list, host-only settings (evidence count, starting sanity), Start button.
 * Non-hosts see the same settings read-only.
 */
export default function LobbyScreen({
  players = [],
  hostSocketId = null,
  selfId = null,
  settings = null,
  connecting = false,
  onChangeSettings,
  onStart,
  onClose
}: LobbyScreenProps) {
  const isHost = !!selfId && selfId === hostSocketId;
  const requestedEvidence = settings?.evidenceCount;
  const evidenceCount = typeof requestedEvidence === 'number' && EVIDENCE_COUNTS.includes(requestedEvidence) ? requestedEvidence : 3;
  const startingSanity = clampSanity(settings?.startingSanity ?? 100);

  // Local slider value so dragging is smooth; commits (to the server) on release
  const [sanityDraft, setSanityDraft] = useState(startingSanity);
  const draggingRef = useRef(false);
  useEffect(() => {
    if (!draggingRef.current) setSanityDraft(startingSanity);
  }, [startingSanity]);

  const commitSanity = (v: string): void => {
    draggingRef.current = false;
    if (isHost && onChangeSettings) onChangeSettings({ evidenceCount, startingSanity: clampSanity(v) });
  };

  const list = Array.isArray(players) ? players.filter((p): p is PhobiaPlayer => Boolean(p)) : [];
  const sanityTone = sanityDraft > 50 ? 'text-emerald-400' : sanityDraft > 25 ? 'text-amber-400' : 'text-danger';

  return (
    <div className="absolute inset-0 z-40 select-none font-sans overflow-y-auto bg-void/95 backdrop-blur-sm">
      <div className="max-w-[1100px] mx-auto px-4 py-5 md:px-8 md:py-8 space-y-6">
        <GameHubHeader
          icon={<Ghost className="w-6 h-6" />}
          title="MiskolcPhobia"
          subtitle="MÉH Telep – előszoba"
          players={list.length}
          status={connecting ? { label: 'Csatlakozás…', tone: 'warn' } : { label: 'Előszoba', tone: 'online' }}
          actions={onClose && (
            <Button kind="glass" onClick={onClose} title="Vissza a szobába">
              <LogOut className="w-4 h-4" />Kilépés
            </Button>
          )}
        />

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Players */}
          <section className="rounded-2xl p-5 bg-surface-1/55 border border-white/[0.08] backdrop-blur-xl">
            <h2 className="text-[11px] font-semibold uppercase tracking-[0.18em] text-fg-muted flex items-center gap-2 mb-3">
              <Users className="w-4 h-4 text-accent-cyan" />
              Nyomozók
              <span className="ml-auto font-mono text-fg-faint normal-case">{list.length} / 4</span>
            </h2>
            <ul className="space-y-2 min-h-[96px]">
              {connecting && list.length === 0 && (
                <li className="flex items-center gap-2 text-xs text-fg-muted p-3 rounded-xl bg-surface-2/50 border border-line">
                  <Loader2 className="w-4 h-4 animate-spin text-accent-cyan" /> Csatlakozás a szerverhez...
                </li>
              )}
              {list.map((p) => {
                const id = p.id || p.socketId;
                const host = id && id === hostSocketId;
                const me = id && id === selfId;
                return (
                  <li
                    key={id || p.username}
                    className={`flex items-center gap-2.5 p-3 rounded-xl border ${me ? 'bg-accent-blue/15 border-accent-blue/50' : 'bg-surface-2/50 border-line'}`}
                  >
                    <span
                      className="w-3 h-3 rounded-full shrink-0 shadow"
                      style={{ background: p.avatarColor || 'rgb(var(--accent-blue))' }}
                    />
                    <span className="text-sm font-semibold text-fg truncate flex-1">{p.username || 'Nyomozó'}</span>
                    {me && <span className="text-[10px] font-semibold text-accent-cyan">te</span>}
                    {host && (
                      <span className="flex items-center gap-1 text-[10px] font-bold text-warn bg-warn/10 border border-warn/35 px-1.5 py-0.5 rounded-md">
                        <Crown className="w-3 h-3" /> Házigazda
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>

          {/* Settings */}
          <section className="space-y-5 rounded-2xl p-5 bg-surface-1/55 border border-white/[0.08] backdrop-blur-xl">
            <h2 className="text-[11px] font-semibold uppercase tracking-[0.18em] text-fg-muted flex items-center gap-2">
              <Skull className="w-4 h-4 text-danger" />
              Beállítások
              {!isHost && (
                <span className="ml-auto flex items-center gap-1 text-[10px] font-medium text-fg-faint normal-case">
                  <Lock className="w-3 h-3" /> csak a házigazda módosíthatja
                </span>
              )}
            </h2>

            <div>
              <div className="text-xs text-fg-muted mb-2">Elérhető bizonyítékok száma</div>
              <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Bizonyítékok száma">
                {EVIDENCE_OPTIONS.map((o) => {
                  const active = evidenceCount === o.value;
                  return (
                    <button
                      key={o.value}
                      role="radio"
                      aria-checked={active}
                      disabled={!isHost}
                      onClick={() => onChangeSettings && onChangeSettings({ evidenceCount: o.value, startingSanity: clampSanity(sanityDraft) })}
                      className={`py-2.5 rounded-xl border text-lg font-black transition ${
                        active
                          ? 'bg-accent-blue/20 border-accent-blue text-fg shadow-[0_0_18px_rgb(var(--accent-blue)/0.35)]'
                          : 'bg-surface-2/50 border-line text-fg-muted'
                      } ${isHost ? 'hover:border-accent-blue/60 cursor-pointer' : 'cursor-default opacity-80'}`}
                    >
                      {o.label}
                    </button>
                  );
                })}
              </div>
              <p className="text-[11px] text-fg-faint mt-1.5">{EVIDENCE_OPTIONS.find((o) => o.value === evidenceCount)?.hint}</p>
            </div>

            <div>
              <div className="flex items-center justify-between text-xs text-fg-muted mb-2">
                <span>Kezdő épelme</span>
                <span className={`font-mono font-bold text-sm ${sanityTone}`}>{sanityDraft}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                value={sanityDraft}
                disabled={!isHost}
                aria-label="Kezdő épelme"
                onPointerDown={() => { draggingRef.current = true; }}
                onChange={(e) => setSanityDraft(clampSanity(e.target.value))}
                onPointerUp={(e) => commitSanity(e.currentTarget.value)}
                onKeyUp={(e) => commitSanity(e.currentTarget.value)}
                onBlur={(e) => { if (draggingRef.current) commitSanity(e.currentTarget.value); }}
                className={`w-full accent-accent-blue ${isHost ? 'cursor-pointer' : 'cursor-default opacity-70'}`}
              />
              <div className="flex justify-between text-[10px] text-fg-faint font-mono mt-0.5">
                <span>0%</span><span>50%</span><span>100%</span>
              </div>
            </div>
          </section>
        </div>

        <div className="rounded-2xl p-5 bg-surface-1/55 border border-white/[0.08] backdrop-blur-xl flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <p className="text-[13px] text-fg-muted leading-snug">
            Szerelj fel a teherautónál, találd meg a szellem szobáját, gyűjts bizonyítékot és azonosítsd a szellemet.
          </p>
          {isHost ? (
            <Button
              onClick={onStart}
              disabled={connecting || list.length === 0}
              className="shrink-0 h-12 px-6 text-[15px]"
            >
              <Play className="w-4 h-4 fill-current" />
              Küldetés indítása
            </Button>
          ) : (
            <div className="shrink-0 px-4 py-2.5 rounded-2xl bg-surface-2/70 border border-line text-xs text-fg-muted flex items-center gap-2">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-accent-cyan" />
              Várakozás a házigazdára...
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
