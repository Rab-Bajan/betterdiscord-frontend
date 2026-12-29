import { useDeferredValue, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type RefObject } from 'react';
import { ChevronDown, MapPin, RadioTower, Search, X } from 'lucide-react';
import { Button, GlassPanel, Segmented } from '../../../shared/ui/controls';
import { useRadioLibrary } from '../hooks/useRadioLibrary';
import type { Place, PlayerState, SearchHit, Station, StationDirectory } from '../types';
import StationList from './StationList';

export type PanelTab = 'place' | 'favorites' | 'recents';
const TABS: ReadonlyArray<{ value: PanelTab; label: string }> = [
  { value: 'place', label: 'Város' },
  { value: 'favorites', label: 'Kedvencek' },
  { value: 'recents', label: 'Előzmények' }
];

interface RadioPanelProps {
  directory: StationDirectory | null;
  failed: boolean;
  onRetry: () => void;
  place: Place | undefined;
  player: PlayerState;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tab: PanelTab;
  onTab: (tab: PanelTab) => void;
  query: string;
  onQuery: (query: string) => void;
  onSearchFocus: (focused: boolean) => void;
  inputRef: RefObject<HTMLInputElement>;
  onPlay: (station: Station) => void;
  onHit: (hit: SearchHit) => void;
  /** Low view: search, tabs and list scroll together, so the list is not squeezed to nothing. */
  short: boolean;
  className: string;
}

export default function RadioPanel(props: RadioPanelProps) {
  const { directory, failed, onRetry, place, player, open, onOpenChange, tab, onTab, query, onQuery, onSearchFocus, inputRef, onPlay, onHit, short, className } = props;
  const { favorites, recents } = useRadioLibrary();
  const listId = useId();
  const deferred = useDeferredValue(query.trim());
  const hits = useMemo(() => (deferred && directory ? directory.search(deferred, 40) : []), [directory, deferred]);
  const [cursor, setCursor] = useState(0);
  useEffect(() => setCursor(0), [hits]);
  const optionId = (i: number) => `${listId}-${i}`;
  const searching = query.trim() !== '';
  const scrollRef = useRef<HTMLDivElement>(null);
  useEffect(() => { if (scrollRef.current) scrollRef.current.scrollTop = 0; }, [place?.id, tab, searching]);

  const onSearchKey = (e: KeyboardEvent) => {
    if (hits.length === 0) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const next = (cursor + (e.key === 'ArrowDown' ? 1 : -1) + hits.length) % hits.length;
      setCursor(next);
      document.getElementById(optionId(next))?.scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Enter') {
      const hit = hits[cursor];
      if (hit) onHit(hit);
    }
  };

  const unavailable = failed ? (
    <div role="alert" className="px-3 py-6 text-center text-sm text-fg-muted">
      <p className="mb-3">Az állomások listáját nem sikerült betölteni.</p>
      <Button kind="glass" onClick={onRetry}>Újrapróbálás</Button>
    </div>
  ) : (
    <div role="status" aria-label="Állomások betöltése" className="space-y-2 p-1">
      {[0, 1, 2, 3, 4].map((i) => <div key={i} className="h-11 rounded-xl bg-surface-2/60 animate-pulse motion-reduce:animate-none" />)}
    </div>
  );

  return (
    <GlassPanel as="section" aria-label="Állomások" className={`pointer-events-auto flex flex-col min-h-0 overflow-hidden rounded-2xl ${className}`}>
      <button type="button" aria-expanded={open} onClick={() => onOpenChange(!open)} title={open ? 'Lista elrejtése' : 'Lista megnyitása'}
        className="flex items-center gap-3 w-full px-4 py-2.5 text-left flex-shrink-0 rounded-2xl focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-glow">
        <MapPin className="w-4 h-4 flex-shrink-0 text-accent-cyan" />
        <span className="min-w-0 flex-1 leading-tight">
          <span className="block truncate font-bold text-fg">{place?.name ?? 'Állomások'}</span>
          {place && <span className="block truncate text-xs text-fg-muted">{place.country} · {place.stations.length} állomás</span>}
        </span>
        <ChevronDown className={`w-5 h-5 flex-shrink-0 text-fg-muted transition-transform motion-reduce:transition-none ${open ? '' : 'rotate-180'}`} />
      </button>

      {open && (
        <div ref={short ? scrollRef : undefined} className={short ? 'min-h-0 overflow-y-auto overscroll-contain' : 'contents'}>
          <div className="px-3 pb-2 space-y-2 flex-shrink-0">
            <div className="flex items-center h-10 rounded-xl bg-surface-2/80 border border-line focus-within:border-glow">
              <Search className="ml-3 w-4 h-4 flex-shrink-0 text-accent-ice" />
              {/* 16px text: iOS zooms the page into smaller inputs */}
              <input ref={inputRef} value={query} onChange={(e) => onQuery(e.target.value)} onKeyDown={onSearchKey}
                onFocus={() => onSearchFocus(true)} onBlur={() => onSearchFocus(false)}
                type="text" role="combobox" aria-label="Állomás vagy város keresése" aria-expanded={searching} aria-controls={listId} aria-autocomplete="list"
                aria-activedescendant={hits[cursor] ? optionId(cursor) : undefined} autoComplete="off" spellCheck={false}
                placeholder="Állomás vagy város  ( / )" disabled={!directory}
                className="flex-1 min-w-0 h-full px-2.5 bg-transparent text-base text-fg placeholder:text-fg-faint placeholder:text-sm outline-none disabled:opacity-50" />
              {query && (
                <button type="button" onClick={() => { onQuery(''); inputRef.current?.focus(); }} aria-label="Keresés törlése" className="w-9 h-9 flex items-center justify-center rounded-lg text-fg-muted hover:text-fg focus-visible:outline focus-visible:outline-2 focus-visible:outline-glow">
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
            {!searching && <Segmented options={TABS} value={tab} onChange={onTab} label="Lista" />}
          </div>

          <div ref={short ? undefined : scrollRef} className={`px-2 pb-2 ${short ? '' : 'flex-1 min-h-0 overflow-y-auto overscroll-contain'}`}>
            {searching ? (
              <>
                <ul id={listId} role="listbox" aria-label="Találatok" className="space-y-1">
                  {hits.map((hit, i) => {
                    const on = i === cursor;
                    const title = hit.kind === 'place' ? hit.place.name : hit.station.name;
                    const sub = hit.kind === 'place'
                      ? `${hit.place.country} · ${hit.place.stations.length} állomás`
                      : `${hit.station.city}, ${hit.station.country}`;
                    return (
                      // preventDefault keeps the focus in the field, so the sheet does not resize under the finger
                      <li key={`${hit.kind}-${hit.kind === 'place' ? hit.place.id : hit.station.id}`} id={optionId(i)} role="option" aria-selected={on}
                        onMouseDown={(e) => e.preventDefault()} onMouseMove={() => setCursor(i)} onClick={() => onHit(hit)}
                        className={`flex items-center gap-3 px-2 py-2 rounded-xl border cursor-pointer ${on ? 'bg-accent-blue/20 border-accent-blue/50' : 'border-transparent'}`}>
                        <span className={`w-8 h-8 flex-shrink-0 rounded-lg flex items-center justify-center border ${hit.kind === 'place' ? 'bg-accent-indigo/15 border-accent-indigo/40 text-accent-ice' : 'bg-accent-cyan/10 border-accent-cyan/30 text-accent-cyan'}`}>
                          {hit.kind === 'place' ? <MapPin className="w-4 h-4" /> : <RadioTower className="w-4 h-4" />}
                        </span>
                        <span className="min-w-0 leading-tight">
                          <span className="block truncate text-sm font-medium text-fg">{title}</span>
                          <span className="block truncate text-[11px] text-fg-muted mt-0.5">{sub}</span>
                        </span>
                      </li>
                    );
                  })}
                </ul>
                {hits.length === 0 && deferred === query.trim() && (
                  <p role="status" className="px-3 py-8 text-center text-sm text-fg-muted">Nincs találat erre: „{deferred}”. Próbálj egy várost vagy egy rövidebb nevet.</p>
                )}
              </>
            ) : tab === 'favorites' ? (
              <StationList stations={favorites} player={player} favorites={favorites} onPlay={onPlay} showCity empty="Még nincs kedvenced. A szív ikonnal menthetsz el egy állomást." />
            ) : tab === 'recents' ? (
              <StationList stations={recents} player={player} favorites={favorites} onPlay={onPlay} showCity empty="Itt lesznek a legutóbb hallgatott állomásaid." />
            ) : directory ? (
              <StationList stations={place?.stations ?? []} player={player} favorites={favorites} onPlay={onPlay} empty="Válassz egy várost a földgömbön." />
            ) : unavailable}
          </div>

          <p className="flex-shrink-0 px-4 py-1.5 text-[10px] text-fg-muted border-t border-white/[0.06]">
            Állomások: <a href="https://www.radio-browser.info" target="_blank" rel="noreferrer" className="underline hover:text-fg">Radio Browser</a>
            {' · '}Települések: <a href="https://www.geonames.org" target="_blank" rel="noreferrer" className="underline hover:text-fg">GeoNames</a> (<a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer" className="underline hover:text-fg">CC BY 4.0</a>)
            {' · '}Térkép: <a href="https://www.naturalearthdata.com" target="_blank" rel="noreferrer" className="underline hover:text-fg">Natural Earth</a>
          </p>
        </div>
      )}
    </GlassPanel>
  );
}
