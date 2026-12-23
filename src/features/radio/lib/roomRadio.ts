// The radio of a voice room: everyone in it hears the same station. Each client streams it itself;
// only "which station, playing or not" travels through the server.
import type { SocketLike } from '../../../shared/services/socket/SocketLike';
import type { RadioPlayerApi, Station } from '../types';
import { loadDirectory } from './directory';
import { KLUBRADIO } from './klubradio';
import { radioPlayer } from './radioPlayer';

export interface RoomSession {
  stationId: string;
  name: string;
  playing: boolean;
  /** Who changed it last. */
  by: string;
}

export interface RoomState {
  /** The user is in a voice room, so the controls act on everyone there. */
  shared: boolean;
  session: RoomSession | null;
}

type Resolve = (stationId: string) => Promise<Station | undefined>;

const lookUp: Resolve = async (id) => (id === KLUBRADIO.id ? KLUBRADIO : (await loadDirectory()).getStation(id));

const SOLO: RoomState = { shared: false, session: null };

function parseSession(value: unknown): RoomSession | null {
  const s = value as Partial<RoomSession> | null;
  return s && typeof s.stationId === 'string' && typeof s.name === 'string' && typeof s.playing === 'boolean' && typeof s.by === 'string'
    ? { stationId: s.stationId, name: s.name, playing: s.playing, by: s.by }
    : null;
}

/** What the radio controls call. Outside a voice room it is just the local player. */
export class RoomRadio {
  readonly #player: RadioPlayerApi;
  readonly #resolve: Resolve;
  readonly #listeners = new Set<() => void>();
  #room: { socket: SocketLike; channelId: string } | null = null;
  #state: RoomState = SOLO;
  /** Counts incoming states, so a slow station lookup cannot override a newer one. */
  #revision = 0;

  constructor(player: RadioPlayerApi, resolve: Resolve = lookUp) {
    this.#player = player;
    this.#resolve = resolve;
  }

  getState = (): RoomState => this.#state;

  subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => { this.#listeners.delete(listener); };
  };

  /** Call after `voice:join` was sent; returns the leave function. */
  join(socket: SocketLike, channelId: string): () => void {
    this.#room = { socket, channelId };
    this.#set({ shared: true, session: null });
    let first = true;
    const onState = (payload: unknown) => {
      const update = payload as { channelId?: unknown; session?: unknown } | null;
      if (update?.channelId !== channelId) return;
      this.#follow(parseSession(update.session), first);
      first = false;
    };
    // The server forgets who was in the room when the connection drops; from then on the radio is private.
    const onDisconnect = () => {
      this.#revision++;
      this.#room = null;
      this.#set(SOLO);
    };
    socket.on('radio:state', onState);
    socket.on('disconnect', onDisconnect);
    socket.emit('radio:get', { channelId });
    return () => {
      socket.off('radio:state', onState);
      socket.off('disconnect', onDisconnect);
      this.#revision++;
      // The room's station stays with the room.
      if (this.#state.session) this.#player.stop();
      this.#room = null;
      this.#set(SOLO);
    };
  }

  play = (station: Station): void => {
    this.#send('radio:set', { stationId: station.id, name: station.name });
    this.#expect({ stationId: station.id, name: station.name, playing: true });
    this.#player.play(station);
  };

  /**
   * Pause and resume are for the whole room. A client that is silent while the room plays
   * (autoplay blocked, stream error, unplugged headphones) only catches up by itself.
   */
  toggle = (): void => {
    const { station } = this.#player.getState();
    const on = this.#active();
    const { session } = this.#state;
    if (!this.#room) this.#player.toggle();
    else if (!session) {
      if (on) this.#player.toggle();
      else if (station) this.play(station);
    } else if (session.playing && !on) {
      this.#player.toggle();
    } else {
      this.#send('radio:playing', { playing: !session.playing });
      this.#expect({ ...session, playing: !session.playing });
      if (session.playing) this.#player.pause();
      else if (!on) this.#player.toggle();
    }
  };

  stop = (): void => {
    this.#send('radio:stop', {});
    if (this.#room) this.#set({ shared: true, session: null });
    this.#player.stop();
  };

  /** Assume our own order went through, so a second click before the echo builds on the first. */
  #expect(session: Omit<RoomSession, 'by'>): void {
    if (this.#room) this.#set({ shared: true, session: { ...session, by: this.#state.session?.by ?? '' } });
  }

  #follow(session: RoomSession | null, first: boolean): void {
    const revision = ++this.#revision;
    const had = this.#state.session;
    this.#set({ shared: true, session });
    if (!session) {
      // Stopped for everyone; or we just came in with our own radio on, which the others do not hear.
      if (had) this.#player.stop();
      else if (first) this.#player.pause();
      return;
    }
    // Without the list (or for a station it no longer has) only an already loaded copy can be played.
    const loadedCopy = () => {
      const { station } = this.#player.getState();
      return station?.id === session.stationId ? station : undefined;
    };
    void this.#resolve(session.stationId).catch(() => undefined).then((found) => {
      if (revision !== this.#revision) return;
      const station = found ?? loadedCopy();
      if (!station) {
        this.#player.stop();
        return;
      }
      const loaded = this.#player.getState();
      const same = loaded.station?.id === station.id && loaded.status !== 'idle';
      if (session.playing) {
        this.#player.play(station); // does nothing when already on it
      } else {
        if (!same) this.#player.play(station);
        this.#player.pause();
      }
    });
  }

  #active(): boolean {
    const { status } = this.#player.getState();
    return status === 'playing' || status === 'loading';
  }

  #send(event: string, data: Record<string, unknown>): void {
    if (this.#room) this.#room.socket.emit(event, { channelId: this.#room.channelId, ...data });
  }

  #set(state: RoomState): void {
    this.#state = state;
    this.#listeners.forEach((l) => l());
  }
}

export const roomRadio = new RoomRadio(radioPlayer);
