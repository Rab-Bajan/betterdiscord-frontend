import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DeckSession, REOPEN_MS } from '../../../../src/features/activities/slides/lib/DeckSession';
import type { Op } from '../../../../src/features/activities/slides/lib/ops';
import { ACK_TIMEOUT_MS } from '../../../../src/features/activities/slides/lib/protocol';
import { fakeServer } from './uiFakeServer';

const move = (x: number, shapeId = 'p2'): Op => ({ type: 'patch', slideId: 's1', shapeId, patch: { x } });
const type = (text: string): Op => ({ type: 'patch', slideId: 's1', shapeId: 'p2', patch: { text: [text] } });

function open(prepare?: (f: ReturnType<typeof fakeServer>) => void) {
  const f = fakeServer();
  prepare?.(f);
  const session = new DeckSession(f.socket, 'v1', 'd1');
  session.start();
  const snap = session.getSnapshot;
  return { ...f, session, snap, shape: (id = 'p2') => snap().state?.patches.s1?.[id] };
}

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe('DeckSession ops', () => {
  it('shows an own op at once and settles on the server state', () => {
    const t = open();
    t.server.hold = true;
    expect(t.session.submit(move(5))).toBe(true);
    expect(t.shape()).toEqual({ x: 5 });
    expect(t.server.rev).toBe(0);
    t.deliver();
    expect(t.snap().state).toEqual(t.server.state);
    expect(t.server.rev).toBe(1);
  });

  it('keeps a pending op on top of a remote op that arrives first', () => {
    const t = open();
    t.server.hold = true;
    t.session.submit(move(5));
    t.remote(move(9));
    t.remote(move(1, 'p3'));
    expect(t.shape()).toEqual({ x: 5 });
    expect(t.shape('p3')).toEqual({ x: 1 });
    t.deliver();
    expect(t.snap().state).toEqual(t.server.state);
    expect(t.shape()).toEqual({ x: 5 });
  });

  it('takes a refused op back and shows the server\'s reason, keeping the others', () => {
    const t = open((f) => { f.server.locks = [{ slideId: 's1', shapeId: 'p2', id: 'anna', name: 'Anna' }]; });
    t.server.hold = true;
    t.session.submit(type('nem'));
    t.session.submit(move(7, 'p3'));
    expect(t.shape()).toEqual({ text: ['nem'] });
    t.deliver();
    expect(t.shape()).toBeUndefined();
    expect(t.shape('p3')).toEqual({ x: 7 });
    expect(t.snap().notice).toEqual({ text: 'Elutasítva.' });
  });

  it('does not send an op that does not fit', () => {
    const t = open();
    expect(t.session.submit({ type: 'removeSlide', slideId: 's9' })).toBe(false);
    expect(t.sentOf('slides:op')).toEqual([]);
  });

  it('reopens on a rev gap', () => {
    const t = open();
    t.remote(move(3), true);
    t.remote(move(4, 'p3'));
    expect(t.sentOf('slides:open')).toHaveLength(2);
    expect(t.snap().state).toEqual(t.server.state);
  });

  it('keeps an accepted op visible when its own broadcast was missed', () => {
    const t = open();
    t.server.hold = true;
    t.session.submit(move(5));
    t.remote(move(1, 'p3'), true);
    t.deliver();
    expect(t.shape()).toEqual({ x: 5 });
    expect(t.snap().state).toEqual(t.server.state);
  });

  it('ignores another deck and an already applied rev', () => {
    const t = open();
    t.remote(move(3));
    t.fire('slides:op', { channelId: 'v1', deckId: 'd1', rev: 1, op: move(99), by: 'x' });
    t.fire('slides:op', { channelId: 'v1', deckId: 'other', rev: 2, op: move(99), by: 'x' });
    expect(t.shape()).toEqual({ x: 3 });
    expect(t.sentOf('slides:open')).toHaveLength(1);
  });
});

describe('DeckSession reconnect', () => {
  it('sends the lost and the offline edits again after reopening', () => {
    const t = open();
    t.session.showSlide('s2');
    t.server.hold = true;
    t.session.submit(move(5));
    t.drop();
    expect(t.snap().status).toBe('offline');
    t.session.submit({ type: 'addSlide', id: 'n-abcd', index: 1 });
    expect(t.sentOf('slides:op')).toHaveLength(1);
    t.remote(move(8, 'p3'), true);
    t.reconnect();
    expect(t.snap().status).toBe('ready');
    expect(t.snap().state).toEqual(t.server.state);
    expect(t.shape()).toEqual({ x: 5 });
    expect(t.server.state.slides.map((s) => s.id)).toEqual(['s1', 'n-abcd', 's2', 's3']);
    expect(t.sentOf('slides:presence').at(-1)).toMatchObject({ slideId: 's2' });
  });

  it('sends offline edits of one shape as a single op', () => {
    const t = open();
    t.drop();
    for (let i = 0; i < 400; i++) t.session.submit(type(`${i}`));
    t.session.submit({ type: 'patch', slideId: 's1', shapeId: 'p2', patch: { style: { bold: true } } });
    t.session.submit({ type: 'patch', slideId: 's1', shapeId: 'p2', patch: { x: 4, style: { size: 20 } } });
    t.session.submit(move(7, 'p3'));
    t.reconnect();
    expect(t.sentOf('slides:op')).toHaveLength(2);
    expect(t.server.state.patches.s1).toEqual({ p2: { text: ['399'], x: 4, style: { bold: true, size: 20 } }, p3: { x: 7 } });
  });

  it('does not repeat an add that reached the server before the drop', () => {
    const t = open();
    t.server.hold = true;
    const add: Op = { type: 'addSlide', id: 'n-abcd', index: 1 };
    t.session.submit(add);
    t.drop();
    t.remote(add, true);
    t.reconnect();
    expect(t.sentOf('slides:op')).toHaveLength(1);
    expect(t.snap().notice).toBeNull();
    expect(t.snap().state).toEqual(t.server.state);
  });

  it('keeps the edits while the server refuses, and opens again on voice:joined', () => {
    const t = open();
    t.drop();
    t.session.submit(move(5));
    t.server.refuseOpen = 'Nem vagy a csatornában.';
    t.reconnect();
    vi.advanceTimersByTime(REOPEN_MS);
    expect(t.snap()).toMatchObject({ status: 'offline', error: 'Nem vagy a csatornában.' });
    expect(t.shape()).toEqual({ x: 5 });
    t.server.refuseOpen = null;
    t.fire('voice:joined', { channelId: 'v1' });
    expect(t.snap()).toMatchObject({ status: 'ready', error: null });
    expect(t.server.state.patches.s1?.p2).toEqual({ x: 5 });
  });

  it('tries a refused open once more, without showing an error', () => {
    const t = open();
    t.server.refuseOpen = 'Túl sok művelet.';
    t.remote(move(3), true);
    t.remote(move(4, 'p3'));
    t.remote(move(5, 'p3'));
    expect(t.sentOf('slides:open')).toHaveLength(2);
    expect(t.snap()).toMatchObject({ status: 'ready', error: null });
    t.server.refuseOpen = null;
    vi.advanceTimersByTime(REOPEN_MS);
    expect(t.sentOf('slides:open')).toHaveLength(3);
    expect(t.snap().state).toEqual(t.server.state);
  });

  it('does not keep opening while refused, however many edits arrive', () => {
    const t = open();
    t.server.refuseOpen = 'Túl sok művelet.';
    t.remote(move(3), true);
    for (let i = 0; i < 50; i++) {
      t.remote(move(i, 'p3'));
      vi.advanceTimersByTime(REOPEN_MS);
    }
    expect(t.sentOf('slides:open')).toHaveLength(3);
    expect(t.snap()).toMatchObject({ status: 'offline', error: 'Túl sok művelet.' });
    t.server.refuseOpen = null;
    t.session.retry();
    expect(t.snap().state).toEqual(t.server.state);
  });

  it('keeps typing that follows an accepted op when the reopen was refused twice', () => {
    const t = open();
    t.server.refuseOpen = 'Túl sok művelet.';
    t.server.hold = true;
    t.session.submit(type('elso'));
    t.remote(move(1, 'p3'), true);
    t.deliver();
    vi.advanceTimersByTime(REOPEN_MS);
    expect(t.snap().status).toBe('offline');
    t.session.submit(type('elso masodik'));
    t.server.refuseOpen = null;
    t.session.retry();
    expect(t.server.state.patches.s1?.p2).toEqual({ text: ['elso masodik'] });
    expect(t.snap().state).toEqual(t.server.state);
  });

  it('keeps typing when the ack of the earlier op comes after the opens timed out', () => {
    const t = open();
    t.server.hold = true;
    t.session.submit(type('elso'));
    t.session.retry();
    vi.advanceTimersByTime(ACK_TIMEOUT_MS + REOPEN_MS + ACK_TIMEOUT_MS);
    expect(t.snap().status).toBe('offline');
    t.session.submit(type('elso masodik'));
    t.deliver();
    t.session.retry();
    expect(t.server.state.patches.s1?.p2).toEqual({ text: ['elso masodik'] });
    expect(t.snap().state).toEqual(t.server.state);
  });

  it('does not reopen after stop', () => {
    const t = open();
    t.server.refuseOpen = 'x';
    t.session.retry();
    t.session.stop();
    vi.advanceTimersByTime(REOPEN_MS * 2);
    expect(t.sentOf('slides:open')).toHaveLength(2);
  });

  it('takes its lock again before resending the text', () => {
    const t = open();
    t.session.lock({ slideId: 's1', shapeId: 'p2' });
    t.drop();
    t.session.submit(type('offline'));
    t.reconnect();
    const tail = t.sent.map(([e]) => e).slice(-2);
    expect(tail).toEqual(['slides:lock', 'slides:op']);
    expect(t.snap().held).toEqual({ slideId: 's1', shapeId: 'p2' });
    expect(t.server.locks).toEqual([{ slideId: 's1', shapeId: 'p2', id: 'me2', name: 'Én' }]);
  });

  it('gives the lock up when someone took it meanwhile', () => {
    const t = open();
    t.session.lock({ slideId: 's1', shapeId: 'p2' });
    t.drop();
    t.server.locks = [{ slideId: 's1', shapeId: 'p2', id: 'anna', name: 'Anna' }];
    t.reconnect();
    expect(t.snap().held).toBeNull();
    expect(t.snap().notice).toEqual({ text: 'Más szerkeszti.' });
  });
});

describe('DeckSession locks and lifetime', () => {
  it('holds a lock only after the server grants it, and releases it once', () => {
    const t = open();
    t.server.hold = true;
    t.session.lock({ slideId: 's1', shapeId: 'p2' });
    expect(t.snap().held).toBeNull();
    t.deliver();
    expect(t.snap().held).toEqual({ slideId: 's1', shapeId: 'p2' });
    t.session.release();
    t.session.release();
    expect(t.sentOf('slides:lock').map((p) => p.target)).toEqual([{ slideId: 's1', shapeId: 'p2' }, null]);
    expect(t.snap().locks).toEqual([]);
  });

  it('refuses to lock offline', () => {
    const t = open();
    t.drop();
    t.session.lock({ slideId: 's1', shapeId: 'p2' });
    expect(t.sentOf('slides:lock')).toEqual([]);
    expect(t.snap().notice?.text).toContain('Nincs kapcsolat');
  });

  it('closes on stop, ignores late events, and can start again (StrictMode)', () => {
    const t = open();
    t.session.stop();
    expect(t.sentOf('slides:close')).toHaveLength(1);
    t.remote(move(3));
    expect(t.snap().state).toBeNull();
    t.session.start();
    expect(t.shape()).toEqual({ x: 3 });
  });

  it('opens again on a repeated join of its channel, and gets its slide and lock back', () => {
    const t = open();
    t.session.showSlide('s2');
    t.session.lock({ slideId: 's1', shapeId: 'p2' });
    t.server.locks = [];
    t.sent.length = 0;
    t.fire('voice:joined', { channelId: 'other' });
    expect(t.sent).toEqual([]);
    t.fire('voice:joined', { channelId: 'v1' });
    expect(t.sent.map(([e]) => e)).toEqual(['slides:open', 'slides:presence', 'slides:lock']);
    expect(t.server.locks).toHaveLength(1);
    expect(t.snap().status).toBe('ready');
  });

  it('stays deleted through a reconnect', () => {
    const t = open();
    t.fire('slides:deleted', { channelId: 'v1', deckId: 'd1' });
    t.drop();
    expect(t.snap().status).toBe('deleted');
    t.server.refuseOpen = 'Ez a dia már nem létezik.';
    t.reconnect();
    expect(t.snap()).toMatchObject({ status: 'deleted', error: null });
    expect(t.sentOf('slides:open')).toHaveLength(1);
  });

  it('reports a deleted deck', () => {
    const t = open();
    t.fire('slides:deleted', { channelId: 'v1', deckId: 'd1' });
    expect(t.snap().status).toBe('deleted');
  });
});
