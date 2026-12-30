// Egy megnyitott dia közös szerkesztése: a szerver által megerősített állapot + a saját, még
// visszaigazolatlan műveletek. A nézet mindig a kettő egymásra játszva.
import { isRecord, stringField } from '../../../../shared/lib/guards';
import type { SocketLike, SocketListener } from '../../../../shared/services/socket/SocketLike';
import { applyOp, type DeckState, type Op } from './ops';
import {
  BAD_REPLY, isOp, parseLocks, parseOpened, parsePeople, readReply, request,
  type DeckSummary, type Lock, type LockTarget, type Person
} from './protocol';

export interface SessionSnapshot {
  /** `offline`: not joined on the server (dropped or refused); edits are kept until it opens again. */
  status: 'loading' | 'ready' | 'offline' | 'deleted';
  error: string | null;
  deck: DeckSummary | null;
  /** Confirmed state with the own pending ops on top; null until the first open. */
  state: DeckState | null;
  locks: Lock[];
  people: Person[];
  /** The text box this client holds. */
  held: LockTarget | null;
  /** The last refusal; a new object every time, so the same text shows again. */
  notice: { text: string } | null;
}

interface PendingOp {
  op: Op;
  sent: boolean;
  /** Accepted by the server, but its broadcast has not been applied here yet. */
  rev?: number;
}

/** The server refills two opens a second. */
export const REOPEN_MS = 1000;

const EMPTY: SessionSnapshot = { status: 'loading', error: null, deck: null, state: null, locks: [], people: [], held: null, notice: null };

export class DeckSession {
  readonly #socket: SocketLike;
  readonly #address: { channelId: string; deckId: string };
  readonly #listeners = new Set<() => void>();
  #snapshot = EMPTY;
  #confirmed: DeckState | null = null;
  #rev = 0;
  #pending: PendingOp[] = [];
  #slideId: string | null = null;
  #opening = false;
  #openToken = 0;
  #lockToken = 0;
  #unbind: (() => void) | null = null;

  constructor(socket: SocketLike, channelId: string, deckId: string) {
    this.#socket = socket;
    this.#address = { channelId, deckId };
  }

  subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => { this.#listeners.delete(listener); };
  };

  getSnapshot = (): SessionSnapshot => this.#snapshot;

  start(): void {
    const mine = (handler: (payload: Readonly<Record<string, unknown>>) => void): SocketListener => (payload) => {
      if (isRecord(payload) && payload.channelId === this.#address.channelId && payload.deckId === this.#address.deckId) handler(payload);
    };
    const handlers: Array<[string, SocketListener]> = [
      ['slides:op', mine((p) => this.#onOp(p))],
      ['slides:locks', mine((p) => this.#update({ locks: parseLocks(p.locks) }))],
      ['slides:presence', mine((p) => this.#update({ people: parsePeople(p.people) }))],
      ['slides:deleted', mine(() => { this.#openToken++; this.#update({ status: 'deleted' }); })],
      ['connect', () => { this.#dropConnection(); this.retry(); }],
      ['disconnect', () => this.#dropConnection()],
      // Every join makes the server forget what this socket had open; after a reconnect it refuses the open until then
      ['voice:joined', (p) => { if (stringField(p, 'channelId') === this.#address.channelId) this.retry(); }]
    ];
    handlers.forEach(([event, handler]) => this.#socket.on(event, handler));
    this.#unbind = () => handlers.forEach(([event, handler]) => this.#socket.off(event, handler));
    this.retry();
  }

  stop(): void {
    this.#unbind?.();
    this.#unbind = null;
    this.#openToken++;
    this.#lockToken++;
    if (this.#snapshot.status !== 'offline') this.#socket.emit('slides:close', this.#address, () => {});
    this.#confirmed = null;
    this.#pending = [];
    this.#snapshot = EMPTY;
  }

  /** (Re)opens the deck and takes over the server's state. */
  retry(): void {
    this.#open(false);
  }

  #open(again: boolean): void {
    if (this.#snapshot.status === 'deleted') return;
    const token = ++this.#openToken;
    this.#opening = true;
    request(this.#socket, 'slides:open', this.#address, (reply) => {
      if (token !== this.#openToken) return;
      const opened = reply.ok ? parseOpened(reply.data) : null;
      if (!opened && !again) {
        // Opens are rate limited: one more try before showing the error. Still opening, so nothing else starts one
        setTimeout(() => { if (token === this.#openToken) this.#open(true); }, REOPEN_MS);
        return;
      }
      this.#opening = false;
      if (!opened) {
        this.#markUnsent();
        this.#update({ status: 'offline', error: reply.ok ? BAD_REPLY : reply.error });
        return;
      }
      this.#confirmed = opened.state;
      this.#rev = opened.rev;
      this.#pending = this.#pending.filter((p) => p.rev === undefined || p.rev > opened.rev);
      const { held } = this.#snapshot;
      this.#update({ status: 'ready', error: null, deck: opened.deck, locks: opened.locks, people: opened.people });
      if (this.#slideId !== null) this.showSlide(this.#slideId);
      if (held && !opened.locks.some((l) => l.id === this.#socket.id)) this.lock(held);
      this.#resend();
    });
  }

  /** Shows the edit at once and sends it. False when it does not fit the current state. */
  submit(op: Op): boolean {
    const { state, status } = this.#snapshot;
    if (!state || !applyOp(state, op)) return false;
    const last = this.#pending.at(-1);
    if (status !== 'ready' && last && !last.sent && last.rev === undefined && last.op.type === 'patch' && op.type === 'patch'
      && last.op.slideId === op.slideId && last.op.shapeId === op.shapeId) {
      // Long offline typing stays one op, so the resend fits the server's rate limit
      const style = { ...last.op.patch.style, ...op.patch.style };
      last.op = { ...op, patch: { ...last.op.patch, ...op.patch, ...(Object.keys(style).length > 0 && { style }) } };
    } else {
      const pending: PendingOp = { op, sent: false };
      this.#pending.push(pending);
      if (status === 'ready') this.#send(pending);
    }
    this.#render();
    return true;
  }

  /** Tells the others which slide this user looks at. */
  showSlide(slideId: string): void {
    this.#slideId = slideId;
    if (this.#snapshot.status === 'ready') this.#socket.emit('slides:presence', { ...this.#address, slideId }, () => {});
  }

  /** Asks for a text box; `held` is set once the server grants it. */
  lock(target: LockTarget): void {
    if (this.#snapshot.status !== 'ready') {
      this.#update({ notice: { text: 'Nincs kapcsolat, most nem szerkeszthető a szöveg.' } });
      return;
    }
    const token = ++this.#lockToken;
    request(this.#socket, 'slides:lock', { ...this.#address, target }, (reply) => {
      if (token !== this.#lockToken) return;
      this.#update(reply.ok ? { held: target } : { held: null, notice: { text: reply.error } });
    });
  }

  release(): void {
    this.#lockToken++;
    if (!this.#snapshot.held) return;
    this.#update({ held: null });
    if (this.#snapshot.status === 'ready') this.#socket.emit('slides:lock', { ...this.#address, target: null }, () => {});
  }

  #onOp(payload: Readonly<Record<string, unknown>>): void {
    const { rev, op } = payload;
    // While opening, the reply already contains everything broadcast before it. After a refused open the
    // broadcasts still come; each would look like a gap and ask for another open
    if (this.#opening || this.#snapshot.status !== 'ready' || !this.#confirmed || typeof rev !== 'number' || rev <= this.#rev) return;
    const next = rev === this.#rev + 1 && isOp(op) ? applyOp(this.#confirmed, op) : null;
    if (!next) {
      this.retry();
      return;
    }
    this.#confirmed = next;
    this.#rev = rev;
    this.#render();
  }

  #send(pending: PendingOp): void {
    pending.sent = true;
    // No timeout: an op whose ack never comes is sent again after the reconnect
    this.#socket.emit('slides:op', { ...this.#address, op: pending.op }, (raw: unknown) => {
      if (!this.#pending.includes(pending)) return;
      const reply = readReply(raw);
      const rev = reply.ok ? Number(reply.data.rev) : 0;
      if (reply.ok && rev > this.#rev) {
        // Its broadcast was missed: keep showing the edit until the reopened state has it
        pending.rev = rev;
        if (!this.#opening && this.#snapshot.status === 'ready') this.retry();
        return;
      }
      this.#pending = this.#pending.filter((p) => p !== pending);
      this.#render(reply.ok ? {} : { notice: { text: reply.error } });
    });
  }

  // Újraküldés a megszakadt kapcsolat után; ami már nem illik az állapotra (pl. célba ért), az kimarad
  #resend(): void {
    let state = this.#confirmed;
    this.#pending = this.#pending.filter((p) => {
      const next = state && applyOp(state, p.op);
      if (next) state = next;
      return p.sent || next !== null;
    });
    this.#render();
    this.#pending.filter((p) => !p.sent).forEach((p) => this.#send(p));
  }

  #markUnsent(): void {
    // An accepted op stays as it is: the next open brings it. The others become new entries, so a late ack finds none
    this.#pending = this.#pending.map((p) => (p.rev === undefined ? { op: p.op, sent: false } : p));
  }

  #dropConnection(): void {
    if (this.#snapshot.status === 'deleted') return;
    this.#openToken++;
    this.#lockToken++;
    this.#opening = false;
    this.#markUnsent();
    this.#update({ status: this.#snapshot.state ? 'offline' : 'loading', locks: [], people: [] });
  }

  #render(patch: Partial<SessionSnapshot> = {}): void {
    let state = this.#confirmed;
    for (const { op } of this.#pending) state = state && (applyOp(state, op) ?? state);
    this.#update({ ...patch, state });
  }

  #update(patch: Partial<SessionSnapshot>): void {
    this.#snapshot = { ...this.#snapshot, ...patch };
    this.#listeners.forEach((l) => l());
  }
}
