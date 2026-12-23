// @vitest-environment jsdom
// The whole view against a fake globe, station list and audio element.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { GlobeOptions } from '../../../../src/features/radio/types';

const globe = vi.hoisted(() => ({
  fail: false,
  options: null as GlobeOptions | null,
  flyTo: vi.fn(), setPoints: vi.fn(), setActive: vi.fn(), setPlaying: vi.fn(), zoomBy: vi.fn(), setAutoRotate: vi.fn(), dispose: vi.fn()
}));
vi.mock('../../../../src/features/radio/lib/globe/createGlobe', () => ({
  createGlobe: (_: HTMLElement, options: GlobeOptions) => {
    if (globe.fail) throw new Error('no WebGL');
    globe.options = options;
    return globe;
  }
}));
const net = vi.hoisted(() => ({ online: true }));
vi.mock('../../../../src/features/radio/lib/directory', async (original) => {
  const { parseDirectory } = await original<typeof import('../../../../src/features/radio/lib/directory')>();
  return { loadDirectory: async () => { if (!net.online) throw new Error('offline'); return parseDirectory(DATA); } };
});

Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
const DATA = {
  v: 1, countries: { HU: 'Magyarország', AT: 'Ausztria' },
  places: [
    ['3054643', 'Budapest', 'HU', 47.498, 19.04, [['p', 'Petőfi Rádió', ['x.hu/p']]]],
    ['wien', 'Bécs', 'AT', 48.2, 16.37, [['o1', 'Ö1', ['x.at/1']], ['fm4', 'FM4', ['x.at/4']]]]
  ]
};
let root: Root;
let onClose: ReturnType<typeof vi.fn>;
let player: typeof import('../../../../src/features/radio/lib/radioPlayer').radioPlayer;

const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 20)); });
async function mount(inVoiceRoom = false) {
  const { default: RadioView } = await import('../../../../src/features/radio/components/RadioView');
  ({ radioPlayer: player } = await import('../../../../src/features/radio/lib/radioPlayer'));
  root = createRoot(document.body.appendChild(document.createElement('div')));
  act(() => root.render(<RadioView inVoiceRoom={inVoiceRoom} onClose={onClose} onOpenMobileSidebar={() => {}} />));
  await settle();
}
const text = () => document.body.textContent ?? '';
const button = (name: string) => [...document.querySelectorAll('button')].find((b) => (b.getAttribute('aria-label') ?? b.textContent)?.startsWith(name))!;
const input = () => document.querySelector<HTMLInputElement>('[role=combobox]')!;
const press = (key: string, target: Element = document.body) => act(() => { target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })); });
const type = async (value: string) => {
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input(), value);
    input().dispatchEvent(new Event('input', { bubbles: true }));
  });
  await settle();
};
const playing = () => player.getState().station?.id;

beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
  localStorage.clear();
  document.body.innerHTML = '';
  globe.fail = false;
  net.online = true;
  onClose = vi.fn();
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(1200);
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(800);
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockReturnValue();
  vi.spyOn(HTMLMediaElement.prototype, 'load').mockReturnValue();
  Element.prototype.scrollIntoView = () => {};
});
afterEach(() => {
  act(() => root.unmount());
  player.stop();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it('opens on Budapest over Hungary without playing', async () => {
  await mount();
  expect(text()).toContain('Budapest');
  expect(text()).toContain('Petőfi Rádió');
  expect(globe.flyTo.mock.calls[0]).toEqual([47.16, 19.5, { instant: true, zoom: 1.5 }]);
  expect(playing()).toBeUndefined();
});

it('aiming tunes in once, and only selects when auto-tuning is off', async () => {
  await mount();
  act(() => globe.options!.onAim('wien'));
  expect(playing()).toBe('o1');
  act(() => player.play({ ...player.getState().station!, id: 'fm4' }));
  act(() => globe.options!.onAim('wien'));
  expect(playing()).toBe('fm4');
  act(() => button('Automatikus hangolás').click());
  act(() => globe.options!.onAim('3054643'));
  expect(playing()).toBe('fm4');
  expect(text()).toContain('Petőfi Rádió');
});

it('Klubrádió button plays it and flies to Budapest', async () => {
  await mount();
  act(() => button('Klubrádió').click());
  expect(playing()).toBe('klubradio');
  expect(globe.flyTo).toHaveBeenLastCalledWith(47.498, 19.04, { zoom: 5 });
});

it('search works from the keyboard, and typing never triggers shortcuts', async () => {
  await mount();
  press('/');
  expect(document.activeElement).toBe(input());
  await type('fm4');
  press(' ', input());
  expect(playing()).toBeUndefined();
  press('Enter', input());
  expect(playing()).toBe('fm4');
  expect(text()).toContain('Bécs');
  press('/');
  await type('zzzz');
  expect(text()).toContain('Nincs találat');
  press('Escape', input());
  expect(input().value).toBe('');
  const before = player.getState().status;
  press(' ');
  expect(player.getState().status).not.toBe(before);
  act(() => input().blur());
  press('Escape');
  expect(document.querySelector('[role=combobox]')).toBeNull();
});

it('aiming leaves a paused radio alone and only selects the town', async () => {
  await mount();
  act(() => button('Klubrádió').click());
  press(' ');
  expect(player.getState().status).toBe('paused');
  act(() => globe.options!.onAim('wien'));
  expect(player.getState()).toMatchObject({ status: 'paused', station: { id: 'klubradio' } });
  expect(text()).toContain('FM4');
});

it('Space and the current row cannot cancel the resume after a call', async () => {
  await mount();
  act(() => button('Klubrádió').click());
  act(() => player.setSuspended('call', true));
  expect(text()).toContain('Hívás vagy süketítés miatt néma');
  press(' ');
  act(() => button('Klubrádió:').click());
  act(() => globe.options!.onAim('wien'));
  act(() => player.setSuspended('call', false));
  expect(player.getState()).toMatchObject({ status: 'loading', station: { id: 'klubradio' } });
});

it('zooming keeps the lock on a reached town and drops it in mid-flight', async () => {
  await mount();
  const locked = () => !!document.querySelector('.radio-locked');
  act(() => globe.options!.onAim('wien'));
  act(() => globe.options!.onView!(48.2, 16.37));
  act(() => button('Nagyítás').click());
  expect(locked()).toBe(true);
  act(() => globe.options!.onPick('3054643'));
  act(() => button('Nagyítás').click());
  expect(locked()).toBe(false);
});

it('the close button names where it leads', async () => {
  await mount(true);
  expect(button('Bezárás').title).toBe('Bezárás, vissza a hangszobába');
  act(() => button('Bezárás').click());
  expect(onClose).toHaveBeenCalledOnce();
});

it('a stored favourite plays with the current stream URL', async () => {
  const old = { id: 'p', name: 'Petőfi Rádió', urls: ['https://old.hu/p'], placeId: '3054643', city: 'Budapest', country: 'Magyarország', countryCode: 'HU', lat: 47.498, lon: 19.04 };
  localStorage.setItem('sharkvoic_radio_library', JSON.stringify({ favorites: [old], recents: [] }));
  await mount();
  act(() => button('Kedvencek').click());
  act(() => button('Petőfi Rádió').click());
  expect(player.getState().station?.urls).toEqual(['https://x.hu/p']);
});

it('without WebGL the list still plays', async () => {
  globe.fail = true;
  vi.spyOn(console, 'warn').mockReturnValue();
  await mount();
  expect(text()).toContain('nincs WebGL');
  act(() => button('Petőfi Rádió').click());
  expect(playing()).toBe('p');
});

it('a failed station list can be retried', async () => {
  net.online = false;
  await mount();
  expect(text()).toContain('nem sikerült betölteni');
  net.online = true;
  act(() => button('Újrapróbálás').click());
  await settle();
  expect(text()).toContain('Petőfi Rádió');
});
