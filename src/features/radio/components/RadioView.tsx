import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { Crosshair, Dices, Home, Menu, Minus, Plus, Radio, X } from 'lucide-react';
import { Button, GlassPanel, IconButton, Toggle } from '../../../shared/ui/controls';
import { radioLibrary } from '../lib/library';
import { radioPlayer } from '../lib/radioPlayer';
import { KLUBRADIO } from '../lib/klubradio';
import { roomRadio } from '../lib/roomRadio';
import { useRoomRadio } from '../hooks/useRoomRadio';
import { useDirectory } from '../hooks/useDirectory';
import { useElementSize } from '../hooks/useElementSize';
import { useRadioLibrary } from '../hooks/useRadioLibrary';
import { useRadioPlayer } from '../hooks/useRadioPlayer';
import type { GlobeApi, SearchHit, Station } from '../types';
import { formatCoords, isTyping, readAutoTune, saveAutoTune, stationOnAim, stationOnPick, usesSpace } from './radioUi';
import GlobeStage from './GlobeStage';
import PlayerBar from './PlayerBar';
import RadioPanel, { type PanelTab } from './RadioPanel';

const HUNGARY = { lat: 47.16, lon: 19.5, zoom: 1.5 };
const TOWN_ZOOM = 5;
const PANEL_WIDTH = 340;
/** Share of the height the bottom sheet takes in the compact layout. */
const SHEET = 0.46;

function tune(station: Station) {
  roomRadio.play(station);
  radioLibrary.addRecent(station);
}

/** During a call or deafen the radio waits to resume; a toggle would silently cancel that. */
function togglePlayback() {
  if (!radioPlayer.getState().suspended) roomRadio.toggle();
}

export default function RadioView({ inVoiceRoom, onClose, onOpenMobileSidebar }: { inVoiceRoom: boolean; onClose: () => void; onOpenMobileSidebar: () => void }) {
  const player = useRadioPlayer();
  const room = useRoomRadio();
  // A stopped (or merely remembered) station does not decide where the view opens
  const loaded = player.status === 'idle' ? null : player.station;
  const { favorites } = useRadioLibrary();
  const { directory, failed, retry } = useDirectory();

  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const coordsRef = useRef<HTMLSpanElement>(null);
  const viewRef = useRef<{ lat: number; lon: number } | null>(null);
  const globeRef = useRef<GlobeApi | null>(null);
  const { width, height } = useElementSize(rootRef);
  // A short and wide view (phone on its side) has no room for a sheet, so it keeps the side panel
  const compact = width < 680 && !(width >= 520 && height < 480);
  const roomy = width >= 1040;

  const [noGlobe, setNoGlobe] = useState(false);
  const [selectedId, setSelectedId] = useState((loaded ?? KLUBRADIO).placeId);
  const [lockedId, setLockedId] = useState<string | null>(null);
  const [panelOpen, setPanelOpen] = useState(true);
  const [tab, setTab] = useState<PanelTab>('place');
  const [query, setQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [autoTune, setAutoTune] = useState(readAutoTune);
  const [start] = useState(loaded ? { lat: loaded.lat, lon: loaded.lon, zoom: TOWN_ZOOM } : HUNGARY);

  const place = directory?.getPlace(selectedId);
  const points = useMemo(
    () => directory?.places.map((p) => ({ id: p.id, lat: p.lat, lon: p.lon, weight: p.stations.length })) ?? [],
    [directory]
  );
  const getPlace = useCallback((id: string) => directory?.getPlace(id), [directory]);

  const select = (placeId: string) => {
    setSelectedId(placeId);
    setLockedId(placeId);
    setQuery('');
  };

  const pickPlace = (placeId: string, zoom?: number) => {
    const target = directory?.getPlace(placeId);
    if (!target) return;
    select(placeId);
    setTab('place');
    globeRef.current?.flyTo(target.lat, target.lon, zoom === undefined ? {} : { zoom });
    const station = stationOnPick(target, radioPlayer.getState());
    if (station) tune(station);
  };

  const aimAt = (placeId: string | null) => {
    const target = placeId ? directory?.getPlace(placeId) : undefined;
    setLockedId(target?.id ?? null);
    if (!target) return;
    select(target.id);
    setTab('place');
    globeRef.current?.flyTo(target.lat, target.lon); // the globe captures within a radius; pull the dot into the reticle
    // In a voice room a spin must not change what the others hear; a click does
    const station = autoTune && !room.shared ? stationOnAim(target, radioPlayer.getState()) : null;
    if (station) tune(station);
  };

  const playStation = (chosen: Station, zoom?: number) => {
    // Favourites and recents are stored copies; the directory has the current stream URLs
    const station = directory?.getStation(chosen.id) ?? chosen;
    tune(station);
    if (lockedId !== station.placeId || zoom !== undefined) globeRef.current?.flyTo(station.lat, station.lon, zoom === undefined ? {} : { zoom });
    select(station.placeId);
  };

  const onRow = (station: Station) => {
    if (loaded?.id === station.id) togglePlayback();
    else playStation(station);
  };

  const onHit = (hit: SearchHit) => {
    inputRef.current?.blur();
    if (hit.kind === 'place') return pickPlace(hit.place.id, TOWN_ZOOM);
    playStation(hit.station, TOWN_ZOOM);
    setTab('place');
  };

  const surprise = () => {
    const others = directory?.places.filter((p) => p.id !== selectedId) ?? [];
    const target = others[Math.floor(Math.random() * others.length)];
    if (target) pickPlace(target.id, TOWN_ZOOM);
  };

  /** Stopped before reaching the town: the reticle is not on it. */
  const unlockIfAway = () => {
    const target = lockedId ? directory?.getPlace(lockedId) : undefined;
    const view = viewRef.current;
    if (target && view && Math.hypot(view.lat - target.lat, view.lon - target.lon) > 0.05) setLockedId(null);
  };

  const zoom = (factor: number) => {
    unlockIfAway();
    globeRef.current?.zoomBy(factor);
  };

  const goHome = () => {
    setLockedId(null);
    globeRef.current?.flyTo(HUNGARY.lat, HUNGARY.lon, { zoom: HUNGARY.zoom });
  };

  const changeAutoTune = (on: boolean) => {
    setAutoTune(on);
    saveAutoTune(on);
  };

  const onKey = (e: KeyboardEvent) => {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
    // Only when the view has the keyboard: not from the sidebars, not under a dialog
    const { target } = e;
    if (target !== document.body && !(target instanceof Node && rootRef.current?.contains(target))) return;
    if (document.querySelector('[aria-modal="true"], [role="dialog"]')) return;

    if (e.key === 'Escape') {
      if (query) setQuery('');
      else if (document.activeElement === inputRef.current) inputRef.current?.blur();
      else setPanelOpen(false);
    } else if (e.key === '/' && !isTyping(target)) {
      e.preventDefault();
      flushSync(() => setPanelOpen(true));
      inputRef.current?.focus();
    } else if (e.key === ' ' && !usesSpace(target) && !e.repeat && radioPlayer.getState().station) {
      e.preventDefault();
      togglePlayback();
    }
  };
  const latestKey = useRef(onKey);
  latestKey.current = onKey;
  useEffect(() => {
    const listener = (e: KeyboardEvent) => latestKey.current(e);
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  }, []);

  // The canvas is larger than the view and shifted, so the globe centre sits in the free area next to
  // the panel; opening and closing the panel only moves it (a resize would redraw everything).
  const sheet = Math.round(height * SHEET);
  const stageStyle = compact
    ? { left: 0, right: 0, bottom: 0, top: -(sheet + 90), transform: `translateY(${panelOpen ? 0 : Math.round(sheet / 2 - 25)}px)` }
    : { left: 0, top: 0, bottom: 0, right: -(PANEL_WIDTH + 16), transform: `translateX(${panelOpen ? 0 : -(PANEL_WIDTH + 16) / 2}px)` };

  const searchMode = compact && panelOpen && (searchFocused || query !== '');
  const playingPlace = player.station ? directory?.getPlace(player.station.placeId) : undefined;
  const klubOn = player.station?.id === KLUBRADIO.id && (player.status === 'playing' || player.status === 'loading');

  const panel = (
    <RadioPanel
      directory={directory} failed={failed} onRetry={retry} place={place} player={player}
      open={panelOpen} onOpenChange={setPanelOpen} tab={tab} onTab={setTab}
      query={query} onQuery={setQuery} onSearchFocus={setSearchFocused} inputRef={inputRef}
      onPlay={onRow} onHit={onHit} short={height < 700}
      className={compact ? (panelOpen ? 'flex-1' : '') : 'w-full max-h-full'}
    />
  );

  return (
    <div ref={rootRef} className="relative flex-1 min-w-0 h-full overflow-hidden bg-void select-none">
      <div aria-hidden="true" className="absolute inset-0" style={{ background: 'radial-gradient(circle at 60% 45%, rgb(var(--accent-blue) / 0.16), transparent 62%)' }} />
      {width > 0 && !noGlobe && (
        <GlobeStage
          apiRef={globeRef} points={points} activeId={selectedId} playing={player.status === 'playing'} locked={lockedId ? getPlace(lockedId) : undefined}
          start={start} getPlace={getPlace} style={stageStyle}
          onPick={(id) => pickPlace(id)} onAim={aimAt} onMove={() => setLockedId(null)} onInterrupt={unlockIfAway}
          onView={(lat, lon) => { viewRef.current = { lat, lon }; if (coordsRef.current) coordsRef.current.textContent = formatCoords(lat, lon); }}
          onUnavailable={() => setNoGlobe(true)}
        />
      )}

      <div className="absolute inset-0 z-10 flex flex-col gap-3 pointer-events-none [&_header>button]:backdrop-blur-md"
        style={{ padding: 'max(12px, env(safe-area-inset-top)) max(12px, env(safe-area-inset-right)) max(12px, env(safe-area-inset-bottom)) max(12px, env(safe-area-inset-left))' }}>
        <header className="flex items-center gap-2 flex-shrink-0 [&>*]:pointer-events-auto">
          <IconButton label="Menü megnyitása" onClick={onOpenMobileSidebar} className="md:hidden flex-shrink-0"><Menu className="w-5 h-5" /></IconButton>
          <GlassPanel className="h-10 px-3 flex items-center gap-2.5 min-w-0 rounded-2xl">
            <Radio className="w-5 h-5 flex-shrink-0 text-accent-cyan" />
            <h1 className="font-extrabold tracking-tight text-fg truncate text-[15px]">{width < 420 ? 'Rádió' : 'Földgömb rádió'}</h1>
            {directory && width >= 860 && (
              <span className="text-xs text-fg-muted whitespace-nowrap">
                {directory.places.reduce((n, p) => n + p.stations.length, 0).toLocaleString('hu-HU')} állomás · {directory.places.length.toLocaleString('hu-HU')} város
              </span>
            )}
          </GlassPanel>
          <div className="flex-1 !pointer-events-none" />
          <Button onClick={() => { playStation(KLUBRADIO, TOWN_ZOOM); setTab('place'); }} aria-pressed={klubOn} title="Klubrádió lejátszása (Budapest)" className="flex-shrink-0 px-3.5">
            <Radio className={`w-4 h-4 ${klubOn ? 'animate-pulse motion-reduce:animate-none' : ''}`} />Klubrádió
          </Button>
          <IconButton label={inVoiceRoom ? 'Bezárás, vissza a hangszobába' : 'Bezárás, vissza a csevegéshez'} onClick={onClose} className="flex-shrink-0"><X className="w-5 h-5" /></IconButton>
        </header>

        <div className={`flex-1 min-h-0 flex gap-3 ${searchMode ? 'hidden' : ''}`}>
          {!compact && <div className="flex flex-col min-h-0" style={{ width: PANEL_WIDTH }}>{panel}</div>}
          <div className="relative flex-1 min-w-0 flex items-end justify-between gap-2">
            {noGlobe && (
              <div className="absolute inset-x-0 top-0 bottom-14 flex items-center justify-center p-2">
                <p role="status" className="max-w-xs text-center text-sm text-fg-muted">A 3D földgömb itt nem jeleníthető meg, mert a böngészőben nincs WebGL. A listából és a keresőből minden állomás elérhető.</p>
              </div>
            )}
            <div className="flex items-center gap-2 pointer-events-auto [&>button]:backdrop-blur-md">
              {!roomy ? (
                <IconButton label="Véletlen utazás" onClick={surprise} disabled={!directory} className="disabled:opacity-40"><Dices className="w-5 h-5" /></IconButton>
              ) : (
                <Button kind="glass" onClick={surprise} disabled={!directory} className="px-3.5"><Dices className="w-4 h-4 text-accent-cyan" />Véletlen utazás</Button>
              )}
              {!noGlobe && !room.shared && (!roomy ? (
                <IconButton label="Automatikus hangolás forgatáskor" active={autoTune} aria-pressed={autoTune} onClick={() => changeAutoTune(!autoTune)}><Crosshair className="w-5 h-5" /></IconButton>
              ) : (
                <div className="flex items-center gap-2.5 h-10 px-3 rounded-xl bg-surface-2/70 border border-white/10 backdrop-blur text-sm text-fg" title="Ha elengeded a földgömböt, a célkereszt alatti város szólal meg">
                  Automatikus hangolás
                  <Toggle checked={autoTune} onChange={changeAutoTune} label="Automatikus hangolás" />
                </div>
              ))}
            </div>
            {!noGlobe && (
              <>
                <span ref={coordsRef} title="A célkereszt helye" className={`px-2.5 py-1 rounded-full bg-void/60 tabular-nums text-[11px] tracking-wider text-accent-ice whitespace-nowrap ${roomy ? 'mb-2' : 'absolute top-0 left-1/2 -translate-x-1/2'}`} />
                <div className={`flex gap-2 pointer-events-auto [&>button]:backdrop-blur-md ${compact ? '' : 'flex-col'}`}>
                  <IconButton label="Nagyítás" onClick={() => zoom(1.6)}><Plus className="w-5 h-5" /></IconButton>
                  <IconButton label="Kicsinyítés" onClick={() => zoom(1 / 1.6)}><Minus className="w-5 h-5" /></IconButton>
                  <IconButton label="Vissza Magyarországra" onClick={goHome}><Home className="w-5 h-5" /></IconButton>
                </div>
              </>
            )}
          </div>
        </div>

        {compact && (
          <div className={`flex flex-col min-h-0 ${searchMode ? 'flex-1' : 'flex-shrink-0'}`} style={panelOpen && !searchMode ? { height: sheet } : undefined}>{panel}</div>
        )}
        <div className={`flex-shrink-0 ${searchMode ? 'hidden' : ''}`}>
          <PlayerBar player={player} room={room} place={playingPlace} isFavorite={favorites.some((s) => s.id === player.station?.id)} compact={compact} onPlay={(s) => playStation(s)} />
        </div>
      </div>
    </div>
  );
}
