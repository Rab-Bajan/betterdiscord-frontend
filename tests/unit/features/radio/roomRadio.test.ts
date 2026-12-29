import { beforeEach, describe, expect, it } from 'vitest';
import { RoomRadio } from '../../../../src/features/radio/lib/roomRadio';
import { RadioPlayer, type RadioAudio } from '../../../../src/features/radio/lib/radioPlayer';
import type { PlayerState, RadioPlayerApi, Station } from '../../../../src/features/radio/types';

const station = (id: string): Station => ({ id, name: id.toUpperCase(), urls: ['https://x'], placeId: 'p', city: 'c', country: 'c', countryCode: 'HU', lat: 0, lon: 0 });
const [a, b] = [station('a'), station('b')];

/** The parts of RadioPlayer the room relies on: play is a no-op when already on the station, toggle flips. */
function fakePlayer(): RadioPlayerApi {
  let state: PlayerState = { station: null, status: 'idle', volume: 1, muted: false, urlIndex: 0, error: null, suspended: false };
  const set = (patch: Partial<PlayerState>) => { state = { ...state, ...patch }; };
  return {
    getState: () => state,
    subscribe: () => () => {},
    play: (s) => set({ station: s, status: 'playing' }),
    toggle: () => set({ status: state.status === 'playing' ? 'paused' : 'playing' }),
    pause: () => { if (state.status === 'playing') set({ status: 'paused' }); },
    stop: () => set({ status: 'idle' }),
    setVolume: () => {}, setMuted: () => {}, setSuspended: () => {}
  };
}

const sent: [string, unknown][] = [];
let listener: ((payload: unknown) => void) | undefined;
let disconnect: (() => void) | undefined;
const socket = {
  on: (event: string, l: (payload: unknown) => void) => { if (event === 'disconnect') disconnect = () => l(undefined); else listener = l; },
  off: (event: string) => { if (event === 'disconnect') disconnect = undefined; else listener = undefined; },
  emit: (event: string, data: unknown) => { sent.push([event, data]); }
};
/** A `radio:state` from the server, then let the station lookup finish. */
const hear = async (stationId: string | null, playing = true) => {
  listener?.({ channelId: 'room', session: stationId && { stationId, name: stationId, playing, by: 'Anna' } });
  await settle();
};
const settle = () => new Promise((resolve) => setTimeout(resolve));

describe('RoomRadio', () => {
  let player: RadioPlayerApi;
  let radio: RoomRadio;
  const now = () => [player.getState().station?.id, player.getState().status];

  beforeEach(() => {
    sent.length = 0;
    player = fakePlayer();
    radio = new RoomRadio(player, async (id) => [a, b].find((s) => s.id === id));
  });

  it('is just the local player outside a room', () => {
    radio.play(a);
    radio.toggle();
    radio.stop();
    expect(sent).toEqual([]);
    expect(now()).toEqual(['a', 'idle']);
  });

  it('follows the room: station, pause, resume, stop', async () => {
    radio.join(socket, 'room');
    expect(sent).toEqual([['radio:get', { channelId: 'room' }]]);
    await hear('a');
    expect(now()).toEqual(['a', 'playing']);
    await hear('b');
    expect(now()).toEqual(['b', 'playing']);
    await hear('b', false);
    expect(now()).toEqual(['b', 'paused']);
    await hear('b');
    expect(now()).toEqual(['b', 'playing']);
    await hear(null);
    expect(now()).toEqual(['b', 'idle']);
  });

  it('a late joiner of a paused room loads the station silently', async () => {
    radio.join(socket, 'room');
    await hear('a', false);
    expect(now()).toEqual(['a', 'paused']);
  });

  it('pauses a private radio on joining a room that has none, and shares it on resume', async () => {
    player.play(a);
    radio.join(socket, 'room');
    await hear(null);
    expect(now()).toEqual(['a', 'paused']);
    radio.toggle();
    expect(sent.at(-1)).toEqual(['radio:set', { channelId: 'room', stationId: 'a', name: 'A' }]);
  });

  it('play, pause and stop act on the room', async () => {
    radio.join(socket, 'room');
    radio.play(a);
    await hear('a');
    radio.toggle();
    expect(sent.at(-1)).toEqual(['radio:playing', { channelId: 'room', playing: false }]);
    expect(now()).toEqual(['a', 'paused']);
    radio.stop();
    expect(sent.at(-1)).toEqual(['radio:stop', { channelId: 'room' }]);
  });

  it('a client that fell silent catches up without pausing the others', async () => {
    radio.join(socket, 'room');
    await hear('a');
    player.toggle(); // headphones unplugged
    sent.length = 0;
    radio.toggle();
    expect(sent).toEqual([]);
    expect(now()).toEqual(['a', 'playing']);
  });

  it('leaving stops the room station and drops a lookup still under way', async () => {
    const leave = radio.join(socket, 'room');
    await hear('a');
    leave();
    expect(now()).toEqual(['a', 'idle']);
    radio.join(socket, 'room')();
    listener?.({ channelId: 'room', session: null });
    const leaveAgain = radio.join(socket, 'room');
    listener?.({ channelId: 'room', session: { stationId: 'b', name: 'B', playing: true, by: 'Anna' } });
    leaveAgain();
    await settle();
    expect(player.getState().status).toBe('idle');
  });

  it('ignores other rooms and malformed states', async () => {
    radio.join(socket, 'room');
    listener?.({ channelId: 'other', session: { stationId: 'a', name: 'A', playing: true, by: 'x' } });
    listener?.(null);
    await settle();
    expect(player.getState().station).toBeNull();
  });

  it('a second click before the echo undoes the first', async () => {
    radio.join(socket, 'room');
    await hear('a');
    sent.length = 0;
    radio.toggle();
    radio.toggle();
    expect(sent.map(([, data]) => (data as { playing: boolean }).playing)).toEqual([false, true]);
    expect(now()).toEqual(['a', 'playing']);
  });

  it('turns private when the connection drops', async () => {
    radio.join(socket, 'room');
    await hear('a');
    disconnect?.();
    expect(radio.getState()).toEqual({ shared: false, session: null });
    sent.length = 0;
    radio.toggle();
    expect(sent).toEqual([]);
  });

  it('without the station list, stops unless that station is already loaded', async () => {
    radio = new RoomRadio(player, async () => { throw new Error('offline'); });
    radio.join(socket, 'room');
    player.play(a);
    await hear('a');
    expect(now()).toEqual(['a', 'playing']);
    await hear('b');
    expect(now()).toEqual(['a', 'idle']);
  });
});

/** Suspension (deafen, DM call) is the real player's logic, so these run against it. */
describe('RoomRadio while deafened', () => {
  const audio = { volume: 1, muted: false, paused: true, ended: false, error: null, readyState: 0, currentTime: 0, src: '', preload: '' as const,
    play() { this.paused = false; return Promise.resolve(); }, pause() { this.paused = true; }, load() {}, removeAttribute() { this.src = ''; }, addEventListener() {} };
  const setup = () => {
    const player = new RadioPlayer({ createAudio: () => audio as unknown as RadioAudio, storage: null, noise: { start: () => {}, stop: () => {} } });
    const radio = new RoomRadio(player, async () => a);
    return { player, radio };
  };

  it('a pause made by the others survives undeafening', async () => {
    const { player, radio } = setup();
    radio.join(socket, 'room');
    await hear('a');
    player.setSuspended('deafen', true);
    await hear('a', false);
    player.setSuspended('deafen', false);
    expect(player.getState().status).toBe('paused');
    expect(audio.paused).toBe(true);
  });

  it('a private radio does not start by itself after joining a silent room deafened', async () => {
    const { player, radio } = setup();
    player.play(a);
    player.setSuspended('deafen', true);
    radio.join(socket, 'room');
    await hear(null);
    player.setSuspended('deafen', false);
    expect(player.getState().status).toBe('paused');
    player.stop();
  });
});
