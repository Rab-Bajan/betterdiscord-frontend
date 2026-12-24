import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { RiderGame, type RiderState } from '../lib/game';
import RiderHud from './RiderHud';
import RiderShop from './RiderShop';
import './rider.css';

const LOADING: RiderState = { phase: 'loading', error: '', money: 0, owned: [], current: 'szinva', weapons: [], weapon: null, kmh: 0, combo: 0, hits: 0, hint: '', quality: 'high' };
const noSubscribe = () => () => {};
const loadingSnapshot = () => LOADING;

const CONTROLS: [string, string][] = [
  ['W / S', 'vágta / fékezés'], ['A / D', 'fordulás'], ['Egér', 'körbenézés'],
  ['Space', 'ugrás'], ['Shift', 'sprint (+40%)'], ['E', 'istálló (lovak, fegyverek)'],
  ['1 / 2 / 3', 'fegyver elő / el'], ['Bal klikk', 'támadás'],
];

export default function MiskolcRiderView({ onClose }: { onClose: () => void }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const floatersRef = useRef<HTMLDivElement>(null);
  const [game, setGame] = useState<RiderGame | null>(null);
  const [initError, setInitError] = useState('');
  const state = useSyncExternalStore(game?.subscribe ?? noSubscribe, game?.getSnapshot ?? loadingSnapshot);

  useEffect(() => {
    if (!hostRef.current || !floatersRef.current) return;
    let instance: RiderGame;
    try {
      instance = new RiderGame(hostRef.current, floatersRef.current);
    } catch (err) {
      setInitError(err instanceof Error ? err.message : String(err));
      return;
    }
    setGame(instance);
    // Let the loading screen paint before the synchronous world build.
    const timer = setTimeout(() => void instance.start(), 50);
    return () => { clearTimeout(timer); instance.destroy(); };
  }, []);

  const { phase } = state;
  const error = initError || state.error;
  const started = phase === 'playing' || phase === 'paused' || phase === 'shop';

  const play = () => {
    // A refused or unsupported fullscreen still starts the game in the panel.
    if (!document.fullscreenElement) rootRef.current?.requestFullscreen?.().catch(() => {});
    game?.play();
  };

  return (
    <div ref={rootRef} className="relative isolate h-full min-h-0 w-full min-w-0 flex-1 select-none overflow-hidden bg-[#0d1117] text-white">
      <div ref={hostRef} className="absolute inset-0 overflow-hidden" />
      <div className="rider-vignette pointer-events-none absolute inset-0" />
      <div ref={floatersRef} className="pointer-events-none absolute inset-0 overflow-hidden" />
      {started && <RiderHud state={state} onShop={() => game?.openShop()} />}

      {phase !== 'playing' && phase !== 'shop' && (
        <div className="absolute inset-0 flex overflow-y-auto bg-black/45 p-3">
          <div className="rider-panel m-auto w-full max-w-lg p-7 text-center">
            <h1 className="text-5xl font-black tracking-tight">Miskolc<span className="text-[#ffd75e]">Rider</span></h1>
            <p className="mb-5 mt-2 text-sm opacity-85">
              {phase === 'paused' ? 'Szünet' : 'Vágtass át a panelvároson – falon fel, tetőn át, le a túloldalon.'}
            </p>
            <div className="mb-4 grid grid-cols-2 gap-x-5 gap-y-2 text-left text-sm">
              {CONTROLS.map(([key, text]) => (
                <div key={key}><kbd className="mr-1.5 rounded-md border border-white/25 bg-white/15 px-1.5 py-0.5 font-sans text-xs font-semibold">{key}</kbd>{text}</div>
              ))}
            </div>
            <p className="mb-5 text-xs opacity-75">Gázold el a járókelőket pénzért, 3 mp-en belül kombó ×2 / ×3! Diósgyőrtől felfelé a parkoló autókat is fellökheted. Az istállóban fegyvert is vehetsz: íjjal vagy tűzijátékkal a repülőket is lelőheted, értük jár a legtöbb pénz.</p>
            <div className="flex flex-wrap justify-center gap-3">
              <button type="button" className="rider-btn px-8 py-3 text-lg" disabled={!!error || phase === 'loading'} onClick={play}>
                {error ? 'Hiba' : phase === 'loading' ? 'Betöltés…' : phase === 'paused' ? 'Folytatás' : 'Nyeregbe!'}
              </button>
              <button type="button" className="rider-ghost px-4 py-3 text-sm" disabled={!game || phase === 'loading'} onClick={() => game?.setQuality(state.quality === 'high' ? 'low' : 'high')}>
                Grafika: {state.quality === 'high' ? 'magas' : 'alacsony'}
              </button>
              <button type="button" className="rider-ghost px-4 py-3 text-sm" onClick={onClose}>Kilépés</button>
            </div>
            {error && <p role="alert" className="mt-3 whitespace-pre-wrap text-sm text-[#ff8a80]">Nem sikerült betölteni a játékot: {error}</p>}
          </div>
        </div>
      )}

      {phase === 'shop' && <RiderShop state={state} onBuy={(h) => game?.buy(h)} onBuyWeapon={(w) => game?.buyWeapon(w)} onClose={() => game?.closeShop()} />}
    </div>
  );
}
