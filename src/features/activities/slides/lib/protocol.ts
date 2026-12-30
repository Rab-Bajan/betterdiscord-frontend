// A `slides:*` socket események alakja és a kérések (ack-kel). A szerver válaszait itt szűkítjük.
import { isRecord, isString, stringField, type UnknownRecord } from '../../../../shared/lib/guards';
import type { SocketLike } from '../../../../shared/services/socket/SocketLike';
import type { DeckState, Op } from './ops';

export interface DeckSummary {
  id: string;
  name: string;
  fileUrl: string;
  createdBy: string;
  createdAt: number;
}

export interface LockTarget {
  slideId: string;
  shapeId: string;
}

/** `id` is the holder's socket id. */
export interface Lock extends LockTarget {
  id: string;
  name: string;
}

export interface Person {
  id: string;
  name: string;
  slideId: string | null;
}

export interface OpenedDeck {
  deck: DeckSummary;
  state: DeckState;
  rev: number;
  locks: Lock[];
  people: Person[];
}

export const DECK_URL = /^\/uploads\/[^/\\?#]+\.pptx$/i;
/** Per channel, on the server. */
export const MAX_DECKS = 20;
export const IMAGE_URL = /^\/uploads\/[^/\\?#]+\.(png|jpe?g|gif|webp)$/i;

const isDeckSummary = (v: unknown): v is DeckSummary =>
  isRecord(v) && isString(v.id) && isString(v.name) && isString(v.fileUrl) && DECK_URL.test(v.fileUrl)
  && isString(v.createdBy) && typeof v.createdAt === 'number';
const isLock = (v: unknown): v is Lock => isRecord(v) && isString(v.id) && isString(v.name) && isString(v.slideId) && isString(v.shapeId);
const isPerson = (v: unknown): v is Person => isRecord(v) && isString(v.id) && isString(v.name) && (v.slideId === null || isString(v.slideId));
// Shape check only: the server validates every field of every op before it stores or relays it.
const isDeckState = (v: unknown): v is DeckState => isRecord(v) && Array.isArray(v.slides) && isRecord(v.patches) && isRecord(v.added);
export const isOp = (v: unknown): v is Op => isRecord(v) && isString(v.type);

const listOf = <T>(v: unknown, ok: (x: unknown) => x is T): T[] => (Array.isArray(v) ? v.filter(ok) : []);
export const parseDecks = (v: unknown): DeckSummary[] => listOf(v, isDeckSummary);
export const parseLocks = (v: unknown): Lock[] => listOf(v, isLock);
export const parsePeople = (v: unknown): Person[] => listOf(v, isPerson);

export function parseOpened(v: UnknownRecord): OpenedDeck | null {
  if (!isDeckSummary(v.deck) || !isDeckState(v.state) || typeof v.rev !== 'number') return null;
  return { deck: v.deck, state: v.state, rev: v.rev, locks: parseLocks(v.locks), people: parsePeople(v.people) };
}

export const BAD_REPLY = 'Hibás válasz a szervertől.';
export const ACK_TIMEOUT_MS = 8000;

export type Reply = { ok: true; data: UnknownRecord } | { ok: false; error: string };

export function readReply(reply: unknown): Reply {
  if (isRecord(reply) && reply.ok === true) return { ok: true, data: reply };
  return { ok: false, error: stringField(reply, 'error') || BAD_REPLY };
}

/** Emits with an ack; `done` runs exactly once, synchronously with the ack so later events see its effect. */
export function request(socket: SocketLike, event: string, payload: object, done: (reply: Reply) => void): void {
  let settled = false;
  const settle = (reply: Reply) => {
    if (settled) return;
    settled = true;
    clearTimeout(timer);
    done(reply);
  };
  const timer = setTimeout(() => settle({ ok: false, error: 'Nincs válasz a szervertől.' }), ACK_TIMEOUT_MS);
  socket.emit(event, payload, (reply: unknown) => settle(readReply(reply)));
}

/** A random id the server's SLIDE_ID / SHAPE_ID patterns accept. */
export function newId(prefix: 'n' | 'a'): string {
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  return `${prefix}-${Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')}`;
}
