// Contract between the three radio lanes (globe / data+player / UI). Change it only with the lead.

export interface Station {
  id: string;
  name: string;
  /** Stream URLs, all https, tried in order (the player fails over to the next one). */
  urls: string[];
  placeId: string;
  city: string;
  country: string;
  countryCode: string;
  lat: number;
  lon: number;
  codec?: string;
  bitrate?: number;
  tags?: string[];
  homepage?: string;
}

/** One dot on the globe: every station of one town. */
export interface Place {
  id: string;
  name: string;
  country: string;
  countryCode: string;
  lat: number;
  lon: number;
  stations: Station[];
}

export type SearchHit = { kind: 'station'; station: Station } | { kind: 'place'; place: Place };

export interface StationDirectory {
  places: Place[];
  getPlace(id: string): Place | undefined;
  getStation(id: string): Station | undefined;
  /** Accent- and case-insensitive ("petofi" finds "Petőfi"). */
  search(query: string, limit?: number): SearchHit[];
  nearestPlace(lat: number, lon: number): Place | undefined;
}

export type PlayerStatus = 'idle' | 'loading' | 'playing' | 'paused' | 'error';
/** Why the app (not the user) is holding playback silent. */
export type SuspendReason = 'call' | 'deafen';

export interface PlayerState {
  station: Station | null;
  status: PlayerStatus;
  /** 0..1 */
  volume: number;
  muted: boolean;
  /** Index into station.urls of the stream in use. */
  urlIndex: number;
  /** Hungarian, user-facing. Only set when status is 'error'. */
  error: string | null;
  suspended: boolean;
}

/** `lib/radioPlayer.ts` exports `radioPlayer: RadioPlayerApi` (one app-wide instance). */
export interface RadioPlayerApi {
  getState(): PlayerState;
  subscribe(listener: () => void): () => void;
  play(station: Station): void;
  toggle(): void;
  /** Also cancels the resume of a suspended radio; does nothing when it was not meant to play. */
  pause(): void;
  stop(): void;
  setVolume(volume: number): void;
  setMuted(muted: boolean): void;
  setSuspended(reason: SuspendReason, on: boolean): void;
}

export interface LibraryState {
  favorites: Station[];
  recents: Station[];
}

/** `lib/library.ts` exports `radioLibrary: RadioLibraryApi` (localStorage backed). */
export interface RadioLibraryApi {
  getState(): LibraryState;
  subscribe(listener: () => void): () => void;
  toggleFavorite(station: Station): void;
  addRecent(station: Station): void;
}

export interface GlobePoint {
  id: string;
  lat: number;
  lon: number;
  /** Station count, drives dot size. */
  weight: number;
}

export interface GlobeOptions {
  /** A dot was clicked / tapped. */
  onPick(placeId: string): void;
  /** After a user drag settles: the dot under the centre reticle, or null. Never fired by zooming (wheel, pinch, zoomBy) or flyTo(). */
  onAim(placeId: string | null): void;
  /** Mouse hover over a dot; x/y are CSS px inside the container. */
  onHover?(placeId: string | null, x: number, y: number): void;
  /** Centre of view changed (throttled), for the coordinate readout. */
  onView?(lat: number, lon: number): void;
}

/** `lib/globe/createGlobe.ts` exports `createGlobe(container: HTMLElement, options: GlobeOptions): GlobeApi`; it throws if WebGL is unavailable. */
export interface GlobeApi {
  setPoints(points: GlobePoint[]): void;
  setActive(placeId: string | null): void;
  /** The active dot sends out ripples while the radio plays; otherwise it is still and nothing is redrawn. */
  setPlaying(on: boolean): void;
  flyTo(lat: number, lon: number, options?: { zoom?: number; instant?: boolean }): void;
  zoomBy(factor: number): void;
  setAutoRotate(on: boolean): void;
  dispose(): void;
}
