import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { RiderGame, initialState } from '../lib/game';
import RiderHud from './RiderHud';
import RiderShop from './RiderShop';
import './rider.css';

const LOADING = initialState();
const noSubscribe = () => () => {};
const loadingSnapshot = () => LOADING;

const CONTROLS: [string, string][] = [
  ['W / S', 'vágta / fékezés'], ['A / D', 'fordulás'], ['Egér', 'körbenézés'],
  ['Space', 'ugrás, nyomva tartva repülés (szárnyas ló)'], ['Shift', 'sprint (+40%)'], ['Q', 'nitró (nyomva tartva)'], ['R', 'szuperképesség'], ['E', 'istálló (lovak, felszerelés, konyha, labor)'],
  ['1 / 2 / 3', 'fegyver elő / el'], ['Bal klikk', 'támadás'], ['M', 'térkép: kicsi / nagy / ki'], ['F3', 'FPS kijelzés'],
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
      {started && game && <RiderHud state={state} game={game} onShop={() => game.openShop()} />}

      {state.stats && (
        <div className="pointer-events-none absolute left-1/2 top-2 -translate-x-1/2 rounded-lg max-sm:top-36 bg-black/60 px-2 py-1 text-center font-mono text-[11px] leading-tight tabular-nums">
          <b className="block text-sm">{state.stats.fps} FPS</b>
          {state.stats.calls} hívás<br />{(state.stats.triangles / 1000).toFixed(0)}k háromszög
        </div>
      )}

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
            <p className="mb-5 text-xs opacity-75">Gázold el a járókelőket pénzért, gyors egymásutánban kombó ×2 / ×3! Diósgyőrtől felfelé (páncélban már Tapolcával is) a parkoló autókat is fellökheted. Q: nitró, amit a találatok töltenek vissza. Az istállóban fegyvert, felszerelést és erősebb nitrót is vehetsz, a konyhában gyorsító ételt főzhetsz, a laborban pedig fejlesztheted a lovad: íjjal vagy tűzijátékkal a repülőket is lelőheted, értük jár a legtöbb pénz. Szentlélek és Garadna szárnyas ló: repülni is tud, és nekirepülve is lehozza a gépeket. Ha egy lovad minden DNS-kutatása kész a laborban, R-rel használhatod a szuperképességét. Nézd meg az Avast a tévétoronnyal, a Diósgyőri várat és Lillafüredet is: a térképen megtalálod őket.</p>
            <div className="flex flex-wrap justify-center gap-3">
              <button type="button" className="rider-btn px-8 py-3 text-lg" disabled={!!error || phase === 'loading'} onClick={play}>
                {error ? 'Hiba' : phase === 'loading' ? 'Betöltés…' : phase === 'paused' ? 'Folytatás' : 'Nyeregbe!'}
              </button>
              <button type="button" className="rider-ghost px-4 py-3 text-sm" disabled={!game || phase === 'loading'} onClick={() => game?.setQuality(state.quality === 'high' ? 'low' : 'high')}>
                Grafika: {state.quality === 'high' ? 'magas' : 'alacsony'}
              </button>
              <button type="button" className="rider-ghost px-4 py-3 text-sm" aria-pressed={!!state.stats} disabled={!game} onClick={() => game?.toggleStats()}>
                FPS: {state.stats ? 'be' : 'ki'}
              </button>
              <button type="button" className="rider-ghost px-4 py-3 text-sm" onClick={onClose}>Kilépés</button>
            </div>
            {error && <p role="alert" className="mt-3 whitespace-pre-wrap text-sm text-[#ff8a80]">Nem sikerült betölteni a játékot: {error}</p>}
          </div>
        </div>
      )}

      {phase === 'shop' && game && <RiderShop state={state} game={game} />}
    </div>
  );
}
