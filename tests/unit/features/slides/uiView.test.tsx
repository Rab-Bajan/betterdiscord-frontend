// @vitest-environment jsdom
// The slides view against the fake server, with lib/pptx mocked: list, editor, sync into the DOM.
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import SlidesView from '../../../../src/features/activities/slides/components/SlidesView';
import { REOPEN_MS } from '../../../../src/features/activities/slides/lib/DeckSession';
import type { Deck, Shape } from '../../../../src/features/activities/slides/lib/model';
import type { DeckState } from '../../../../src/features/activities/slides/lib/ops';
import { fakeServer } from './uiFakeServer';

const pptx = vi.hoisted(() => ({ parsePptx: vi.fn(), exportPptx: vi.fn() }));
vi.mock('../../../../src/features/activities/slides/lib/pptx', () => ({
  ...pptx,
  composeSlides: (deck: Deck, state: DeckState) => state.slides.map(({ id, source }, i) => {
    const added: Shape[] = (state.added[id] ?? []).map((a) => ({ id: a.id, kind: a.kind, x: 0, y: 0, w: 1, h: 1, ...(a.src && { imageUrl: a.src }) }));
    const shapes = [...(deck.slides.find((s) => s.id === source)?.shapes ?? []), ...added].flatMap((s) => {
      const { text, style, deleted, ...box } = state.patches[id]?.[s.id] ?? {};
      return deleted ? [] : [{ ...s, ...box, ...(text && { paragraphs: text.map((t) => ({ runs: [{ text: t, ...style }] })) }) }];
    });
    // Stands for a slide number field
    shapes.push({ id: 'p8', kind: 'text', x: 0, y: 0, w: 1, h: 1, locked: true, paragraphs: [{ runs: [{ text: `#${i + 1}` }] }] });
    return { id, shapes };
  })
}));

Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
const title = (text: string): Shape => ({ id: 'p2', kind: 'text', x: 100, y: 100, w: 400, h: 100, paragraphs: [{ runs: [{ text }] }] });
const deck: Deck = {
  width: 1000, height: 500, blank: { shapes: [] },
  slides: ['Egy', 'Kettő', 'Három'].map((t, i) => ({ id: `s${i + 1}`, shapes: [title(t), { ...title('díszítés'), id: 'p9', locked: true }] }))
};
const dispose = vi.fn();
let root: Root;
let f: ReturnType<typeof fakeServer>;

const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
const $ = <T extends Element = HTMLElement>(selector: string) => document.querySelector<T>(selector)!;
const byLabel = <T extends Element = HTMLButtonElement>(label: string) => $<T>(`[aria-label="${label}"]`);
const click = async (el: HTMLElement) => { act(() => el.click()); await settle(); };
const thumbs = () => [...document.querySelectorAll('[data-slide]')].map((t) => t.getAttribute('data-slide'));
const current = () => $('[data-slide][aria-current=true]').getAttribute('data-slide');
const canvasShape = () => $('[data-shape=p2]');
const pointer = (el: Element, type: string, x: number, y: number) => act(() => {
  el.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, clientX: x, clientY: y }));
});
const key = (k: string, el: EventTarget = window) => act(() => { el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true })); });
const typeText = (text: string) => act(() => {
  const area = $<HTMLTextAreaElement>('textarea');
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(area, text);
  area.dispatchEvent(new Event('input', { bubbles: true }));
});
const lastOp = () => f.sentOf('slides:op').at(-1)?.op;

async function openDeck() {
  await click([...document.querySelectorAll('button')].find((b) => b.textContent?.includes('Negyedév'))!);
}

beforeEach(async () => {
  f = fakeServer();
  pptx.parsePptx.mockResolvedValue({ deck, dispose });
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(4), json: async () => ({ ok: true, files: [{ url: '/uploads/1-a.pptx' }] }) })));
  HTMLElement.prototype.setPointerCapture = () => {};
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ width: 500, height: 250 } as DOMRect);
  const div = document.createElement('div');
  document.body.appendChild(div);
  root = createRoot(div);
  act(() => root.render(<React.StrictMode><SlidesView channelId="v1" socket={f.socket} onClose={() => {}} /></React.StrictMode>));
  await settle();
});
afterEach(() => {
  act(() => root.unmount());
  document.body.innerHTML = '';
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  dispose.mockClear();
});

describe('SlidesView list', () => {
  it('uploads a deck with the slide ids of the file and opens it', async () => {
    const input = byLabel<HTMLInputElement>('PPTX fájl feltöltése');
    const file = new File(['x'], 'Terv.pptx');
    file.arrayBuffer = async () => new ArrayBuffer(4);
    Object.defineProperty(input, 'files', { value: [file] });
    act(() => { input.dispatchEvent(new Event('change', { bubbles: true })); });
    await settle();
    expect(f.sentOf('slides:create')).toEqual([{ channelId: 'v1', name: 'Terv', fileUrl: '/uploads/1-a.pptx', slideIds: ['s1', 's2', 's3'] }]);
    expect(thumbs()).toEqual(['s1', 's2', 's3']);
  });

  it('does not upload a file it cannot read', async () => {
    pptx.parsePptx.mockRejectedValue(new Error('Sérült fájl.'));
    const input = byLabel<HTMLInputElement>('PPTX fájl feltöltése');
    const file = new File(['x'], 'Terv.pptx');
    file.arrayBuffer = async () => new ArrayBuffer(4);
    Object.defineProperty(input, 'files', { value: [file] });
    act(() => { input.dispatchEvent(new Event('change', { bubbles: true })); });
    await settle();
    expect($('[role=alert]').textContent).toBe('Sérült fájl.');
    expect(fetch).not.toHaveBeenCalled();
  });

  it('refuses the 21st deck before reading or uploading it', async () => {
    act(() => f.fire('slides:list', { channelId: 'v1', decks: Array.from({ length: 20 }, (_, i) => ({ ...f.server.decks[0], id: `d${i}` })) }));
    const input = byLabel<HTMLInputElement>('PPTX fájl feltöltése');
    Object.defineProperty(input, 'files', { value: [new File(['x'], 'Terv.pptx')] });
    act(() => { input.dispatchEvent(new Event('change', { bubbles: true })); });
    await settle();
    expect($('[role=alert]').textContent).toContain('legfeljebb 20 diasor');
    expect(fetch).not.toHaveBeenCalled();
  });

  it('deletes only after a confirm', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    await click(byLabel('Negyedév törlése'));
    expect(f.sentOf('slides:delete')).toEqual([]);
    confirm.mockReturnValue(true);
    await click(byLabel('Negyedév törlése'));
    expect(f.sentOf('slides:delete')).toEqual([{ channelId: 'v1', deckId: 'd1' }]);
  });
});

describe('DeckEditor', () => {
  beforeEach(openDeck);

  it('pages with the arrow keys and reports the slide', async () => {
    expect(current()).toBe('s1');
    key('ArrowRight');
    expect(current()).toBe('s2');
    expect(f.sentOf('slides:presence').at(-1)).toMatchObject({ slideId: 's2' });
    key('ArrowLeft');
    key('ArrowLeft');
    expect(current()).toBe('s1');
  });

  it('adds, duplicates, moves and deletes slides', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    await click(byLabel('Üres dia hozzáadása'));
    const added = current()!;
    expect(thumbs()).toEqual(['s1', added, 's2', 's3']);
    await click(byLabel('Dia hátrébb'));
    expect(thumbs()).toEqual(['s1', 's2', added, 's3']);
    expect(current()).toBe(added);
    await click(byLabel('Dia törlése'));
    expect(thumbs()).toEqual(['s1', 's2', 's3']);
    expect(current()).toBe('s3');
    await click(byLabel('Dia másolása'));
    expect(lastOp()).toMatchObject({ type: 'addSlide', index: 3, copyFrom: 's3' });
  });

  it('stays at its place when someone else deletes the shown slide', async () => {
    key('ArrowRight');
    act(() => f.remote({ type: 'removeSlide', slideId: 's2' }));
    expect(current()).toBe('s3');
  });

  it('drags a shape in slide units; a click alone sends nothing; layout shapes are not selectable', () => {
    expect(document.querySelector('[data-shape=p9]')).toBeNull();
    pointer(canvasShape(), 'pointerdown', 10, 10);
    pointer(canvasShape(), 'pointerup', 11, 10);
    expect(lastOp()).toBeUndefined();
    pointer(canvasShape(), 'pointerdown', 10, 10);
    pointer(canvasShape(), 'pointermove', 60, 30);
    pointer(canvasShape(), 'pointerup', 60, 30);
    expect(lastOp()).toEqual({ type: 'patch', slideId: 's1', shapeId: 'p2', patch: { x: 200, y: 140 } });
  });

  it('edits text under a lock and sends the rest before releasing it', async () => {
    act(() => { canvasShape().dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); });
    expect(f.server.locks).toHaveLength(1);
    expect($<HTMLTextAreaElement>('textarea').value).toBe('Egy');
    typeText('Új\ncím');
    expect(lastOp()).toBeUndefined();
    key('Escape', $('textarea'));
    expect(document.querySelector('textarea')).toBeNull();
    expect(f.sent.slice(-2).map(([e]) => e)).toEqual(['slides:op', 'slides:lock']);
    expect(lastOp()).toMatchObject({ patch: { text: ['Új', 'cím'] } });
    expect(f.server.locks).toEqual([]);
  });

  it('sends while typing, and does not lose the end when leaving the deck', async () => {
    key('Enter', canvasShape());
    typeText('A');
    await act(async () => { await new Promise((r) => setTimeout(r, 350)); });
    expect(lastOp()).toMatchObject({ patch: { text: ['A'] } });
    typeText('AB');
    await click(byLabel('Vissza a diasorokhoz'));
    expect(lastOp()).toMatchObject({ patch: { text: ['AB'] } });
    expect(f.sent.map(([e]) => e).lastIndexOf('slides:op')).toBeLessThan(f.sent.map(([e]) => e).lastIndexOf('slides:close'));
  });

  it('closes the text editor when the box is deleted by someone else', async () => {
    key('Enter', canvasShape());
    act(() => f.remote({ type: 'patch', slideId: 's1', shapeId: 'p2', patch: { deleted: true } }));
    expect(document.querySelector('textarea')).toBeNull();
    expect(f.server.locks).toEqual([]);
  });

  it('formats the selected text, except while someone else edits it', async () => {
    pointer(canvasShape(), 'pointerdown', 0, 0);
    await click(byLabel('Félkövér'));
    expect(lastOp()).toMatchObject({ shapeId: 'p2', patch: { style: { bold: true } } });
    act(() => f.fire('slides:locks', { channelId: 'v1', deckId: 'd1', locks: [{ slideId: 's1', shapeId: 'p2', id: 'anna', name: 'Anna' }] }));
    expect(byLabel('Félkövér').disabled).toBe(true);
    expect(canvasShape().textContent).toContain('Anna szerkeszti');
  });

  const annaLocks = () => act(() => {
    f.server.locks = [{ slideId: 's1', shapeId: 'p2', id: 'anna', name: 'Anna' }];
    f.fire('slides:locks', { channelId: 'v1', deckId: 'd1', locks: f.server.locks });
  });

  it('does not delete a box that someone else is editing', async () => {
    pointer(canvasShape(), 'pointerdown', 0, 0);
    annaLocks();
    expect(byLabel('Kijelölt elem törlése').disabled).toBe(true);
    key('Delete');
    key('Backspace');
    expect(lastOp()).toBeUndefined();
  });

  it('does not delete the box on a Backspace right after Escape', () => {
    key('Enter', canvasShape());
    key('Escape', $('textarea'));
    key('Backspace');
    expect(lastOp()).toBeUndefined();
    expect(canvasShape().getAttribute('aria-pressed')).toBe('false');
  });

  it('drops the dragged slide even if another one was inserted meanwhile', () => {
    const drag = (id: string, event: string) => act(() => {
      $(`[data-slide=${id}]`).dispatchEvent(Object.assign(new Event(event, { bubbles: true, cancelable: true }), { dataTransfer: {} }));
    });
    drag('s1', 'dragstart');
    act(() => f.remote({ type: 'addSlide', id: 'n-abcd', index: 0 }));
    drag('s3', 'drop');
    expect(lastOp()).toEqual({ type: 'moveSlide', slideId: 's1', index: 3 });
    expect(thumbs()).toEqual(['n-abcd', 's2', 's3', 's1']);
  });

  it('redraws the slide numbers in the thumbnails after a move', async () => {
    await click(byLabel('Dia hátrébb'));
    expect(thumbs()).toEqual(['s2', 's1', 's3']);
    expect([...document.querySelectorAll('[data-slide]')].map((t) => /#\d/.exec(t.textContent!)![0])).toEqual(['#1', '#2', '#3']);
  });

  it('says so when a text is too long', () => {
    key('Enter', canvasShape());
    typeText('x\n'.repeat(499) + 'x');
    expect(document.querySelector('[role=alert]')).toBeNull();
    typeText('x\n'.repeat(600));
    expect($<HTMLTextAreaElement>('textarea').value.split('\n')).toHaveLength(500);
    expect($('[role=alert]').textContent).toContain('500 sor');
    typeText('y'.repeat(20_001));
    expect($<HTMLTextAreaElement>('textarea').value).toHaveLength(20_000);
  });

  it('clears a refusal after a few seconds', () => {
    annaLocks();
    vi.useFakeTimers();
    try {
      key('Enter', canvasShape());
      expect($('[role=alert]').textContent).toBe('Más szerkeszti.');
      act(() => { vi.advanceTimersByTime(5000); });
      expect(document.querySelector('[role=alert]')).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('clears a refusal on changing slide', () => {
    annaLocks();
    key('Enter', canvasShape());
    expect(document.querySelector('[role=alert]')).not.toBeNull();
    key('ArrowRight');
    expect(document.querySelector('[role=alert]')).toBeNull();
  });

  it('still shows why a new slide was refused', async () => {
    f.server.hold = true;
    await click(byLabel('Üres dia hozzáadása'));
    f.server.state = { ...f.server.state, slides: [...f.server.state.slides, { id: current()!, source: null }] };
    act(() => f.deliver());
    expect(current()).toBe('s2');
    expect($('[role=alert]').textContent).toBe('Elutasítva.');
  });

  it('adds a text box ready for typing, and deletes the selection', async () => {
    await click(byLabel('Szövegdoboz hozzáadása'));
    expect(document.querySelector('textarea')).not.toBeNull();
    const id = f.server.state.added.s1![0]!.id;
    key('Escape', $('textarea'));
    pointer($(`[data-shape="${id}"]`), 'pointerdown', 0, 0);
    key('Delete');
    expect(f.server.state.patches.s1![id]!.deleted).toBe(true);
  });

  it('follows a person until the user pages', () => {
    const people = (slideId: string) => act(() => f.fire('slides:presence', { channelId: 'v1', deckId: 'd1', people: [{ id: 'anna', name: 'Anna', slideId }, { id: 'me', name: 'Én', slideId: 's1' }] }));
    people('s3');
    expect(current()).toBe('s1');
    act(() => $('[title="Anna követése"]').click());
    expect(current()).toBe('s3');
    people('s2');
    expect(current()).toBe('s2');
    key('ArrowLeft');
    people('s3');
    expect(current()).toBe('s1');
  });

  it('keeps the edits and says to rejoin the channel when the server refuses after a reconnect', async () => {
    act(() => f.drop());
    f.server.refuseOpen = 'Csak a hangcsatornában lévő tagok használhatják a diákat.';
    act(() => f.reconnect());
    await act(async () => { await new Promise((r) => setTimeout(r, REOPEN_MS + 50)); });
    expect($('[role=alert]').textContent).toContain('Csak a hangcsatornában');
    expect($('[role=alert]').textContent).toContain('lépj ki a hangcsatornából, majd vissza');
    f.server.refuseOpen = null;
    act(() => f.fire('voice:joined', { channelId: 'v1' }));
    expect(document.querySelector('[role=alert]')).toBeNull();
  });

  it('exports the current state', async () => {
    pptx.exportPptx.mockResolvedValue(new Uint8Array(1));
    URL.createObjectURL = vi.fn(() => 'blob:x');
    URL.revokeObjectURL = vi.fn();
    const save = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    await click(byLabel('Letöltés .pptx fájlként'));
    expect(pptx.exportPptx.mock.calls[0]![1]).toEqual(f.server.state);
    expect((save.mock.contexts[0] as HTMLAnchorElement).download).toBe('Negyedév.pptx');
  });

  it('shows that the deck was deleted, and frees the file on leaving', async () => {
    act(() => f.fire('slides:deleted', { channelId: 'v1', deckId: 'd1' }));
    expect($('[role=alert]').textContent).toContain('törölték');
    dispose.mockClear();
    await click(byLabel('Vissza a diasorokhoz'));
    expect(dispose).toHaveBeenCalledTimes(1);
  });
});
