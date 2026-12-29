import type { PlayerState, PlayerStatus, RadioPlayerApi, Station, SuspendReason } from '../types';
import { browserStorage, parseStoredStation, readJson, writeJson, type RadioStorage } from './stationStorage';
import { TuningNoise, type TuningNoiseApi } from './tuningNoise';

export const PLAYER_KEY = 'sharkvoic_radio_player';
const CONNECT_TIMEOUT_MS = 12_000;
const STALL_TIMEOUT_MS = 12_000;
/** Pauses between tries once every URL has failed: short for a station that never played, patient after a drop. */
const RETRY_DELAYS_MS = [2_000, 2_000];
const RECONNECT_DELAYS_MS = [2_000, 5_000, 10_000, 20_000];
/** After this much uninterrupted playback a new drop gets a fresh set of tries. */
const STABLE_MS = 30_000;
const ERROR_TEXT = 'Az adó most nem érhető el. Próbáld újra később, vagy válassz másikat.';

const GESTURES = ['pointerup', 'touchend', 'keydown'] as const;
/** 24 ms of silence. */
const SILENCE = `data:audio/wav;base64,UklGRuUAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YcEAAACA${'gICA'.repeat(64)}`;

export type RadioAudio = Pick<HTMLAudioElement,
  'src' | 'volume' | 'muted' | 'paused' | 'ended' | 'error' | 'readyState' | 'currentTime' | 'preload'
  | 'play' | 'pause' | 'load' | 'removeAttribute' | 'addEventListener'>;

export interface RadioPlayerDeps {
  createAudio?: () => RadioAudio;
  storage?: RadioStorage | null;
  noise?: TuningNoiseApi;
}

/**
 * Plays live streams through one reused <audio> element (iOS unlocks elements one by one).
 * Events of an earlier stream can arrive late, so handlers trust the element's current state, not the event.
 */
export class RadioPlayer implements RadioPlayerApi {
  readonly #createAudio: () => RadioAudio;
  readonly #storage: RadioStorage | null;
  readonly #noise: TuningNoiseApi;
  readonly #listeners = new Set<() => void>();
  readonly #suspendReasons = new Set<SuspendReason>();
  #state: PlayerState;
  #audio: RadioAudio | null = null;
  /** The user wants sound; stays true during a suspension. */
  #wanted = false;
  /** The element has a stream URL set. */
  #attached = false;
  #attempt = 0;
  #tries = 0;
  /** Has played since the user started it. */
  #hasPlayed = false;
  /** URL index to connect to after a retry pause or when the network returns. */
  #retryIndex: number | null = null;
  #timer: ReturnType<typeof setTimeout> | undefined;
  #playingSince = 0;
  #lastTime = 0;

  constructor({ createAudio = () => new Audio(), storage = browserStorage(), noise = new TuningNoise() }: RadioPlayerDeps = {}) {
    this.#createAudio = createAudio;
    this.#storage = storage;
    this.#noise = noise;
    const saved = readJson(storage, PLAYER_KEY) as { station?: unknown; volume?: unknown; muted?: unknown } | null;
    const volume = saved?.volume;
    this.#state = {
      station: parseStoredStation(saved?.station),
      status: 'idle',
      volume: typeof volume === 'number' && volume >= 0 && volume <= 1 ? volume : 0.8,
      muted: saved?.muted === true,
      urlIndex: 0,
      error: null,
      suspended: false
    };
    this.#listenForGesture(true);
  }

  getState = (): PlayerState => this.#state;

  subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => { this.#listeners.delete(listener); };
  };

  play = (station: Station): void => {
    if (this.#wanted && this.#state.station?.id === station.id) return;
    this.#release();
    this.#set({ station, urlIndex: 0, status: this.#state.suspended ? 'paused' : 'loading', error: null });
    this.#save();
    this.#start();
  };

  toggle = (): void => {
    if (this.#wanted) this.#pause();
    else if (this.#state.station) this.#start();
  };

  pause = (): void => {
    if (this.#wanted) this.#pause();
  };

  stop = (): void => {
    this.#wanted = false;
    this.#release();
    this.#set({ status: 'idle', error: null });
  };

  setVolume = (volume: number): void => {
    if (!Number.isFinite(volume)) return;
    this.#set({ volume: Math.min(1, Math.max(0, volume)) });
    if (this.#audio) this.#audio.volume = this.#state.volume;
    this.#save();
  };

  setMuted = (muted: boolean): void => {
    this.#set({ muted });
    if (this.#audio) this.#audio.muted = muted;
    if (muted) this.#noise.stop();
    this.#save();
  };

  setSuspended = (reason: SuspendReason, on: boolean): void => {
    if (on) this.#suspendReasons.add(reason);
    else this.#suspendReasons.delete(reason);
    const suspended = this.#suspendReasons.size > 0;
    if (suspended === this.#state.suspended) return;
    if (suspended) {
      this.#release();
      this.#set({ suspended, ...(this.#wanted && { status: 'paused' as const }) });
    } else {
      this.#set({ suspended });
      if (this.#wanted) {
        this.#tries = 0;
        this.#connect(this.#state.urlIndex);
      }
    }
  };

  #start(): void {
    this.#wanted = true;
    this.#hasPlayed = false;
    this.#tries = 0;
    if (this.#state.suspended) {
      this.#set({ status: 'paused', error: null });
      return;
    }
    if (!this.#state.muted) this.#noise.start(this.#state.volume);
    this.#connect(this.#state.urlIndex);
  }

  /** Keeps the source, so the lock-screen controls stay; resuming reconnects to the live edge. */
  #pause(): void {
    this.#wanted = false;
    this.#retryIndex = null;
    clearTimeout(this.#timer);
    this.#noise.stop();
    this.#audio?.pause();
    this.#set({ status: 'paused' });
  }

  #connect(urlIndex: number): void {
    const url = this.#state.station?.urls[urlIndex];
    if (!url) {
      this.#giveUp();
      return;
    }
    const audio = this.#element();
    const attempt = ++this.#attempt;
    this.#tries++;
    this.#lastTime = 0;
    this.#retryIndex = null;
    this.#set({ status: 'loading', urlIndex, error: null });
    this.#watch(CONNECT_TIMEOUT_MS);
    audio.volume = this.#state.volume;
    audio.muted = this.#state.muted;
    audio.src = url; // also restarts the load when the URL is the same
    this.#attached = true;
    // Other rejections are either our own interruption or come with an 'error' event.
    audio.play()?.catch((e: unknown) => {
      const blocked = (e as { name?: unknown } | null)?.name === 'NotAllowedError';
      if (blocked && attempt === this.#attempt && this.#active) this.#pause();
    });
  }

  /** The current URL failed, dropped or stalled. */
  #fail(): void {
    const urls = this.#state.station?.urls ?? [];
    const next = (this.#state.urlIndex + 1) % urls.length;
    if (this.#tries < urls.length) {
      this.#connect(next);
      return;
    }
    const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
    const delay = (this.#hasPlayed ? RECONNECT_DELAYS_MS : RETRY_DELAYS_MS)[this.#tries - urls.length];
    if (!offline && delay === undefined) {
      this.#giveUp();
      return;
    }
    this.#release();
    this.#retryIndex = next;
    this.#set({ status: 'loading' });
    if (!offline) this.#timer = setTimeout(() => this.#connect(next), delay); // offline: #onOnline continues
  }

  #onOnline = (): void => {
    if (this.#retryIndex === null) return;
    clearTimeout(this.#timer);
    this.#tries = 0;
    this.#connect(this.#retryIndex);
  };

  #giveUp(): void {
    this.#wanted = false;
    this.#release();
    this.#set({ status: 'error', error: ERROR_TEXT, urlIndex: 0 });
  }

  /** Silence, and no connection held open. */
  #release(): void {
    clearTimeout(this.#timer);
    this.#retryIndex = null;
    this.#noise.stop();
    this.#attempt++;
    if (!this.#audio || !this.#attached) return;
    this.#attached = false;
    this.#audio.pause();
    this.#audio.removeAttribute('src');
    this.#audio.load();
  }

  #watch(ms: number): void {
    clearTimeout(this.#timer);
    this.#timer = setTimeout(() => this.#fail(), ms);
  }

  get #active(): boolean {
    return this.#wanted && this.#attached && !this.#state.suspended;
  }

  #listenForGesture(on: boolean): void {
    if (typeof window === 'undefined') return;
    for (const type of GESTURES) {
      if (on) window.addEventListener(type, this.#unlock, { capture: true });
      else window.removeEventListener(type, this.#unlock, { capture: true });
    }
  }

  /**
   * iOS lets an element play only after a play() inside a user gesture, but tuning by spinning the globe starts
   * after the finger is lifted. So the first gesture plays silence, muted so that it does not stop other apps' music.
   */
  #unlock = (): void => {
    if (this.#active) return;
    this.#listenForGesture(false);
    const audio = this.#element();
    const attempt = this.#attempt;
    this.#attached = false;
    audio.muted = true;
    audio.src = SILENCE;
    audio.play()?.then(() => {
      if (attempt !== this.#attempt) return; // a station has taken over the element
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
    }).catch((e: unknown) => {
      // Not every key press counts as a gesture. Other errors mean a station has taken over.
      if ((e as { name?: unknown } | null)?.name === 'NotAllowedError') this.#listenForGesture(true);
    });
  };

  #element(): RadioAudio {
    if (this.#audio) return this.#audio;
    const audio = this.#createAudio();
    this.#audio = audio;
    audio.preload = 'none';
    if (typeof window !== 'undefined') window.addEventListener('online', this.#onOnline);

    audio.addEventListener('playing', () => {
      if (!this.#attached || audio.paused || audio.readyState < 3) return;
      this.#wanted = true; // the system can resume playback by itself, e.g. after a phone call on iOS
      this.#hasPlayed = true;
      this.#noise.stop();
      this.#playingSince = Date.now();
      this.#set({ status: 'playing', error: null });
      this.#watch(STALL_TIMEOUT_MS);
    });
    audio.addEventListener('waiting', () => {
      // The watchdog from the last progress keeps running.
      if (this.#active && this.#state.status === 'playing' && audio.readyState < 3) this.#set({ status: 'loading' });
    });
    audio.addEventListener('timeupdate', () => {
      if (!this.#active || this.#state.status !== 'playing' || audio.currentTime === this.#lastTime) return;
      this.#lastTime = audio.currentTime;
      this.#watch(STALL_TIMEOUT_MS);
      if (Date.now() - this.#playingSince >= STABLE_MS) this.#tries = 0;
    });
    audio.addEventListener('error', () => {
      if (this.#active && audio.error) this.#fail();
    });
    audio.addEventListener('ended', () => {
      if (this.#active && audio.ended) this.#fail();
    });
    audio.addEventListener('pause', () => {
      // Paused from outside: headphones unplugged, another app took the audio focus.
      if (this.#active && audio.paused && !audio.ended && !audio.error) this.#pause();
    });
    return audio;
  }

  #save(): void {
    const { station, volume, muted } = this.#state;
    writeJson(this.#storage, PLAYER_KEY, { station, volume, muted });
  }

  #set(patch: Partial<PlayerState>): void {
    const previous = this.#state;
    const keys = Object.keys(patch) as (keyof PlayerState)[];
    if (keys.every((k) => previous[k] === patch[k])) return;
    this.#state = { ...previous, ...patch };
    if (this.#state.status !== previous.status || this.#state.station !== previous.station) this.#syncMediaSession();
    this.#listeners.forEach((l) => l());
  }

  #syncMediaSession(): void {
    const session = typeof navigator === 'undefined' ? undefined : navigator.mediaSession;
    if (!session || typeof MediaMetadata === 'undefined') return;
    const { station, status } = this.#state;
    const shown = station && status !== 'idle' ? station : null;
    session.metadata = shown && new MediaMetadata({ title: shown.name, artist: `${shown.city}, ${shown.country}`, album: 'Rádió' });
    const playback: Record<PlayerStatus, MediaSessionPlaybackState> =
      { idle: 'none', error: 'none', paused: 'paused', loading: 'playing', playing: 'playing' };
    session.playbackState = playback[status];
    const handlers: [MediaSessionAction, () => void][] = [
      ['play', () => { if (!this.#wanted) this.toggle(); }],
      ['pause', () => { if (this.#wanted) this.#pause(); }],
      ['stop', this.stop]
    ];
    for (const [action, handler] of handlers) {
      try { session.setActionHandler(action, shown ? handler : null); } catch { /* action not supported here */ }
    }
  }
}

export const radioPlayer: RadioPlayerApi = new RadioPlayer();
