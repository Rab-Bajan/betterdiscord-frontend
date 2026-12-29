import type { LibraryState, RadioLibraryApi, Station } from '../types';
import { browserStorage, parseStoredStation, readJson, writeJson, type RadioStorage } from './stationStorage';

export const LIBRARY_KEY = 'sharkvoic_radio_library';
export const MAX_RECENTS = 30;

function parseList(value: unknown): Station[] {
  if (!Array.isArray(value)) return [];
  const byId = new Map<string, Station>();
  for (const item of value) {
    const station = parseStoredStation(item);
    if (station && !byId.has(station.id)) byId.set(station.id, station);
  }
  return [...byId.values()];
}

export class RadioLibrary implements RadioLibraryApi {
  readonly #storage: RadioStorage | null;
  readonly #listeners = new Set<() => void>();
  #state: LibraryState;

  constructor(storage: RadioStorage | null = browserStorage()) {
    this.#storage = storage;
    const saved = readJson(storage, LIBRARY_KEY) as { favorites?: unknown; recents?: unknown } | null;
    this.#state = {
      favorites: parseList(saved?.favorites),
      recents: parseList(saved?.recents).slice(0, MAX_RECENTS)
    };
  }

  getState = (): LibraryState => this.#state;

  subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => { this.#listeners.delete(listener); };
  };

  toggleFavorite = (station: Station): void => {
    const { favorites } = this.#state;
    const rest = favorites.filter((s) => s.id !== station.id);
    this.#update({ favorites: rest.length < favorites.length ? rest : [station, ...favorites] });
  };

  addRecent = (station: Station): void => {
    const { recents } = this.#state;
    if (recents[0]?.id === station.id) return;
    this.#update({ recents: [station, ...recents.filter((s) => s.id !== station.id)].slice(0, MAX_RECENTS) });
  };

  #update(patch: Partial<LibraryState>): void {
    this.#state = { ...this.#state, ...patch };
    writeJson(this.#storage, LIBRARY_KEY, this.#state);
    this.#listeners.forEach((l) => l());
  }
}

export const radioLibrary: RadioLibraryApi = new RadioLibrary();
