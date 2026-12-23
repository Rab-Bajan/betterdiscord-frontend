import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Station } from '../../../../src/features/radio/types';
import { PLAYER_KEY, RadioPlayer, type RadioAudio } from '../../../../src/features/radio/lib/radioPlayer';

/** Follows the HTMLMediaElement rules the player relies on: a new src resets the state, play() unpauses. */
class FakeAudio {
  volume = 1;
  muted = false;
  paused = true;
  ended = false;
  error: { code: number } | null = null;
  readyState = 0;
  currentTime = 0;
  preload = '';
  loads: string[] = [];
  playResult: () => Promise<void> = () => Promise.resolve();
  #src = '';
  #handlers = new Map<string, () => void>();

  get src() { return this.#src; }
  set src(url: string) { this.#src = url; this.loads.push(url); this.#reset(); }
  removeAttribute() { this.#src = ''; }
  load() { this.#reset(); }
  play() { this.paused = false; return this.playResult(); }
  pause() { this.paused = true; }
  addEventListener(type: string, handler: () => void) { this.#handlers.set(type, handler); }
  emit(type: string) { this.#handlers.get(type)?.(); }

  start() { this.readyState = 4; this.emit('playing'); }
  progress() { this.currentTime += 1; this.emit('timeupdate'); }
  fail() { this.error = { code: 4 }; this.emit('error'); }
  end() { this.ended = true; this.paused = true; this.emit('pause'); this.emit('ended'); }
  #reset() { this.paused = true; this.ended = false; this.error = null; this.readyState = 0; this.currentTime = 0; }
}

const station = (id: string, count = 3): Station => ({
  id, name: id, urls: Array.from({ length: count }, (_, i) => `https://${id}/${i}`),
  placeId: 'p', city: 'C', country: 'O', countryCode: 'HU', lat: 1, lon: 2
});

function setup(saved?: unknown) {
  const data = new Map(saved === undefined ? [] : [[PLAYER_KEY, typeof saved === 'string' ? saved : JSON.stringify(saved)]]);
  const storage = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => { data.set(k, v); } };
  const audio = new FakeAudio();
  const createAudio = vi.fn(() => audio as unknown as RadioAudio);
  const noise = { start: vi.fn(), stop: vi.fn() };
  const player = new RadioPlayer({ createAudio, storage, noise });
  return { player, audio, createAudio, noise, storage };
}

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('playback', () => {
  it('goes loading -> playing on one reused element, with static while tuning', () => {
    const { player, audio, createAudio, noise } = setup();
    expect(createAudio).not.toHaveBeenCalled();
    player.play(station('a'));
    expect(player.getState()).toMatchObject({ status: 'loading', urlIndex: 0 });
    expect(noise.start).toHaveBeenCalledWith(0.8);
    audio.start();
    expect(player.getState().status).toBe('playing');
    expect(noise.stop).toHaveBeenCalled();
    player.play(station('b'));
    audio.start();
    expect(audio.loads).toEqual(['https://a/0', 'https://b/0']);
    expect(createAudio).toHaveBeenCalledTimes(1);
  });

  it('does nothing when the same station is already on', () => {
    const { player, audio } = setup();
    player.play(station('a'));
    audio.start();
    const state = player.getState();
    player.play(station('a'));
    expect(player.getState()).toBe(state);
    expect(audio.loads).toHaveLength(1);
  });

  it('toggle pauses, then reconnects to the live edge', () => {
    const { player, audio } = setup();
    player.toggle();
    expect(player.getState().status).toBe('idle');
    player.play(station('a'));
    audio.start();
    player.toggle();
    expect(audio.paused).toBe(true);
    expect(player.getState().status).toBe('paused');
    vi.advanceTimersByTime(600_000);
    expect(player.getState().status).toBe('paused');
    player.toggle();
    expect(audio.loads).toEqual(['https://a/0', 'https://a/0']);
  });

  it('stop drops the connection', () => {
    const { player, audio } = setup();
    player.play(station('a'));
    audio.start();
    player.stop();
    expect(audio.src).toBe('');
    expect(player.getState().status).toBe('idle');
    vi.advanceTimersByTime(600_000);
    expect(audio.loads).toHaveLength(1);
  });

  it('treats a blocked autoplay as paused, but not when a newer station took over', async () => {
    const { player, audio } = setup();
    const blocked = () => Promise.reject(Object.assign(new Error(), { name: 'NotAllowedError' }));
    audio.playResult = blocked;
    player.play(station('a'));
    await vi.advanceTimersByTimeAsync(0);
    expect(player.getState().status).toBe('paused');
    player.play(station('b'));
    audio.playResult = () => Promise.resolve();
    player.play(station('c'));
    await vi.advanceTimersByTimeAsync(0);
    expect(player.getState()).toMatchObject({ status: 'loading', station: { id: 'c' } });
  });

  it('follows a pause coming from the system', () => {
    const { player, audio } = setup();
    player.play(station('a'));
    audio.start();
    audio.pause();
    audio.emit('pause');
    expect(player.getState().status).toBe('paused');
  });
});

describe('unlocking on the first gesture', () => {
  const gesture = () => window.dispatchEvent(new Event('pointerup'));
  beforeEach(() => { vi.stubGlobal('window', new EventTarget()); });

  it('plays muted silence once, without touching the player state', async () => {
    const { player, audio } = setup();
    const state = player.getState();
    gesture();
    expect(audio.loads).toEqual([expect.stringMatching(/^data:audio\/wav/)]);
    expect(audio.muted).toBe(true);
    audio.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(audio.src).toBe('');
    gesture();
    expect(audio.loads).toHaveLength(1);
    expect(player.getState()).toBe(state);
  });

  it('gives way to a station started right after it', async () => {
    const { player, audio } = setup();
    gesture();
    player.play(station('a'));
    await vi.advanceTimersByTimeAsync(0);
    expect(audio).toMatchObject({ src: 'https://a/0', paused: false, muted: false });
    audio.start();
    expect(player.getState().status).toBe('playing');
  });

  it('leaves a running station alone and tries again when the gesture did not count', async () => {
    const running = setup();
    running.player.play(station('a'));
    gesture();
    expect(running.audio.loads).toEqual(['https://a/0']);
    running.player.stop();

    const { audio } = setup();
    audio.playResult = () => Promise.reject(Object.assign(new Error(), { name: 'NotAllowedError' }));
    gesture();
    await vi.advanceTimersByTimeAsync(0);
    gesture();
    expect(audio.loads).toHaveLength(2);
  });
});

describe('failover', () => {
  it('moves on after an error, a connect timeout, a stall and an ended stream', () => {
    const { player, audio } = setup();
    player.play(station('a', 5));
    audio.fail();
    expect(player.getState()).toMatchObject({ status: 'loading', urlIndex: 1 });
    vi.advanceTimersByTime(12_000);
    expect(player.getState().urlIndex).toBe(2);
    audio.start();
    for (let i = 0; i < 5; i++) { vi.advanceTimersByTime(3_000); audio.progress(); }
    expect(player.getState()).toMatchObject({ status: 'playing', urlIndex: 2 });
    audio.readyState = 2;
    audio.emit('waiting');
    expect(player.getState().status).toBe('loading');
    vi.advanceTimersByTime(12_000);
    expect(player.getState().urlIndex).toBe(3);
    audio.start();
    audio.end();
    expect(player.getState()).toMatchObject({ status: 'loading', urlIndex: 4 });
  });

  it('gives up after bounded retries with a Hungarian message; toggle tries again', () => {
    const { player, audio } = setup();
    player.play(station('a', 2));
    for (let i = 0; i < 10; i++) { if (audio.src) audio.fail(); vi.advanceTimersByTime(2_000); }
    expect(audio.loads).toHaveLength(4);
    expect(player.getState()).toMatchObject({ status: 'error', error: expect.stringContaining('nem érhető el') });
    player.toggle();
    expect(player.getState()).toMatchObject({ status: 'loading', error: null, urlIndex: 0 });
  });

  it('keeps retrying a long-running station: stable playback renews the tries', () => {
    const { player, audio } = setup();
    player.play(station('a', 1));
    for (let round = 0; round < 6; round++) {
      audio.start();
      for (let i = 0; i < 12; i++) { vi.advanceTimersByTime(3_000); audio.progress(); }
      audio.end();
      vi.advanceTimersByTime(2_000);
    }
    expect(player.getState().status).toBe('loading');
  });

  it('survives an outage of half a minute after playing, then gives up', () => {
    const { player, audio } = setup();
    player.play(station('a', 2));
    audio.start();
    audio.fail(); // outage starts: every connect fails at once
    const failAfter = (ms: number) => { if (audio.src) audio.fail(); vi.advanceTimersByTime(ms); };
    for (const delay of [2_000, 5_000, 10_000]) failAfter(delay);
    failAfter(19_000);
    expect(player.getState().status).toBe('loading');
    vi.advanceTimersByTime(1_000);
    expect(audio.loads).toHaveLength(6);
    audio.fail();
    expect(player.getState().status).toBe('error');
  });

  it('waits offline without a limit and reconnects when the network returns', () => {
    const net = { onLine: false };
    vi.stubGlobal('navigator', net);
    vi.stubGlobal('window', new EventTarget());
    const { player, audio } = setup();
    player.play(station('a', 2));
    audio.start();
    audio.fail();
    audio.fail();
    vi.advanceTimersByTime(3_600_000);
    expect(player.getState().status).toBe('loading');
    expect(audio.loads).toHaveLength(2);
    net.onLine = true;
    window.dispatchEvent(new Event('online'));
    expect(audio.loads).toHaveLength(3);
    audio.start();
    expect(player.getState().status).toBe('playing');
    window.dispatchEvent(new Event('online'));
    expect(audio.loads).toHaveLength(3);
  });

  it.each(['toggle', 'stop', 'suspend'] as const)('does not start by itself when the network returns after %s', (action) => {
    vi.stubGlobal('navigator', { onLine: false });
    vi.stubGlobal('window', new EventTarget());
    const { player, audio } = setup();
    player.play(station('a', 1));
    audio.fail();
    if (action === 'suspend') player.setSuspended('call', true);
    else player[action]();
    window.dispatchEvent(new Event('online'));
    expect(audio.loads).toHaveLength(1);
  });

  it('ignores late events of the previous station', () => {
    const { player, audio } = setup();
    player.play(station('a'));
    audio.start();
    player.play(station('b'));
    for (const type of ['error', 'ended', 'pause', 'playing', 'timeupdate']) audio.emit(type);
    expect(player.getState()).toMatchObject({ status: 'loading', urlIndex: 0, station: { id: 'b' } });
    expect(audio.loads).toHaveLength(2);
  });
});

describe('suspension', () => {
  it('silences and restores a playing radio only when every reason is gone', () => {
    const { player, audio } = setup();
    player.play(station('a'));
    audio.start();
    player.setSuspended('call', true);
    player.setSuspended('deafen', true);
    expect(audio.src).toBe('');
    expect(player.getState()).toMatchObject({ status: 'paused', suspended: true });
    player.setSuspended('call', false);
    expect(player.getState().suspended).toBe(true);
    player.setSuspended('deafen', false);
    expect(player.getState()).toMatchObject({ status: 'loading', suspended: false });
  });

  it('leaves a paused or stopped radio silent', () => {
    const { player, audio } = setup();
    player.setSuspended('call', true);
    player.setSuspended('call', false);
    expect(player.getState().status).toBe('idle');
    player.play(station('a'));
    audio.start();
    player.toggle();
    player.setSuspended('call', true);
    player.setSuspended('call', false);
    expect(player.getState().status).toBe('paused');
    expect(audio.loads).toHaveLength(1);
  });

  it('waits with a station picked during a call; toggle or stop cancels it', () => {
    const { player, audio } = setup();
    player.setSuspended('call', true);
    player.play(station('a'));
    expect(audio.loads).toEqual([]);
    player.setSuspended('call', false);
    expect(audio.loads).toEqual(['https://a/0']);
    player.setSuspended('call', true);
    player.toggle();
    player.setSuspended('call', false);
    expect(player.getState().status).toBe('paused');
    expect(audio.loads).toHaveLength(1);
  });
});

describe('settings', () => {
  it('persists volume, mute and station, and never autoplays', () => {
    const first = setup();
    first.player.play(station('a'));
    first.player.setVolume(0.3);
    first.player.setVolume(NaN);
    first.player.setMuted(true);
    expect(first.audio).toMatchObject({ volume: 0.3, muted: true });
    first.player.setVolume(7);
    expect(first.player.getState().volume).toBe(1);

    const createAudio = vi.fn();
    const second = new RadioPlayer({ createAudio, storage: first.storage, noise: first.noise });
    expect(second.getState()).toMatchObject({ status: 'idle', volume: 1, muted: true, station: { id: 'a' } });
    expect(createAudio).not.toHaveBeenCalled();
  });

  it('tolerates corrupt storage and returns a stable state', () => {
    for (const bad of ['{x', 'null', '"a"', { volume: 'loud', station: { id: 1 } }]) {
      const { player } = setup(bad);
      expect(player.getState()).toMatchObject({ station: null, volume: 0.8, muted: false });
      expect(player.getState()).toBe(player.getState());
    }
  });
});
