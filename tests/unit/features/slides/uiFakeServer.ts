// A slides server in memory, following the contract: one deck, broadcasts before the sender's ack.
import type { SocketLike, SocketListener } from '../../../../src/shared/services/socket/SocketLike';
import { applyOp, initialState, type DeckState, type Op } from '../../../../src/features/activities/slides/lib/ops';
import type { Lock, Person } from '../../../../src/features/activities/slides/lib/protocol';

type Payload = Record<string, unknown>;

export function fakeServer(slideIds = ['s1', 's2', 's3']) {
  const at = { channelId: 'v1', deckId: 'd1' };
  const listeners = new Map<string, Set<SocketListener>>();
  const sent: Array<[string, Payload]> = [];
  const held: Array<() => void> = [];
  const server = {
    state: initialState(slideIds) as DeckState,
    rev: 0,
    locks: [] as Lock[],
    people: [] as Person[],
    decks: [{ id: 'd1', name: 'Negyedév', fileUrl: '/uploads/x.pptx', createdBy: 'Anna', createdAt: 1 }],
    /** Queue the client's messages until `deliver()`. */
    hold: false,
    refuseOpen: null as string | null
  };
  const socket: SocketLike & { id: string } = {
    id: 'me',
    on: (event, fn) => { (listeners.get(event) ?? listeners.set(event, new Set()).get(event)!).add(fn); },
    off: (event, fn) => { if (fn) listeners.get(event)?.delete(fn); },
    emit: (event, payload, ack) => {
      sent.push([event, payload as Payload]);
      const run = () => handle(event, payload as Payload, ack as (reply: unknown) => void);
      if (server.hold) held.push(run);
      else run();
    }
  };
  const fire = (event: string, payload?: unknown) => [...(listeners.get(event) ?? [])].forEach((fn) => fn(payload));

  const commit = (op: Op): boolean => {
    const next = applyOp(server.state, op);
    if (!next) return false;
    server.state = next;
    server.rev++;
    return true;
  };

  function handle(event: string, payload: Payload, ack: (reply: unknown) => void): void {
    if (event === 'slides:list') ack({ ok: true, decks: server.decks });
    else if (event === 'slides:create') ack({ ok: true, deckId: 'd1' });
    else if (event === 'slides:open') {
      ack(server.refuseOpen ? { ok: false, error: server.refuseOpen }
        : { ok: true, deck: server.decks[0], state: server.state, rev: server.rev, locks: server.locks, people: server.people });
    } else if (event === 'slides:lock') {
      const target = payload.target as { slideId: string; shapeId: string } | null;
      if (target && server.locks.some((l) => l.id !== socket.id && l.shapeId === target.shapeId)) return ack({ ok: false, error: 'Más szerkeszti.' });
      server.locks = [...server.locks.filter((l) => l.id !== socket.id), ...(target ? [{ ...target, id: socket.id, name: 'Én' }] : [])];
      fire('slides:locks', { ...at, locks: server.locks });
      ack({ ok: true });
    } else if (event === 'slides:op') {
      const op = payload.op as Op;
      const taken = op.type === 'patch' && (op.patch.text || op.patch.style) && server.locks.some((l) => l.id !== socket.id && l.shapeId === op.shapeId);
      if (taken || !commit(op)) return ack({ ok: false, error: 'Elutasítva.' });
      fire('slides:op', { ...at, rev: server.rev, op, by: 'Én' });
      ack({ ok: true, rev: server.rev });
    } else ack({ ok: true });
  }

  return {
    socket, server, sent, fire,
    /** Someone else's edit; `lost` = this client misses the broadcast. */
    remote(op: Op, lost = false) {
      if (!commit(op)) throw new Error('bad op in the test');
      if (!lost) fire('slides:op', { ...at, rev: server.rev, op, by: 'Anna' });
    },
    deliver() { server.hold = false; held.splice(0).forEach((run) => run()); },
    /** The connection breaks; queued messages never arrive. */
    drop() { held.length = 0; server.locks = server.locks.filter((l) => l.id !== socket.id); fire('disconnect'); },
    reconnect(id = 'me2') { server.hold = false; socket.id = id; fire('connect'); },
    sentOf: (event: string) => sent.filter(([e]) => e === event).map(([, p]) => p)
  };
}
