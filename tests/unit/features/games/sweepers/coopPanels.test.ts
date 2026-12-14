// @vitest-environment jsdom
// Phase I panels in a DOM: M / Esc close the map, Tab / Esc close the PDA (the pointer is free, so the game's keymap is off).
import { describe, it, expect, vi, afterEach } from 'vitest';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import DistrictMap from '../../../../../src/features/games/sweepers/components/DistrictMap';
import Pda from '../../../../../src/features/games/sweepers/components/Pda';

Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
let root: Root | null = null;
const mount = (el: React.ReactElement): void => {
  const div = document.createElement('div');
  document.body.appendChild(div);
  root = createRoot(div);
  act(() => root?.render(el));
};
const press = (code: string): void => {
  act(() => {
    window.dispatchEvent(new KeyboardEvent('keydown', { code }));
  });
};

afterEach(() => {
  act(() => root?.unmount());
  vi.restoreAllMocks();
  root = null;
  document.body.innerHTML = '';
});

describe('Phase I panels', () => {
  it('the map closes on M and on Esc, not on other keys', () => {
    const onClose = vi.fn();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null); // jsdom has no 2D canvas
    mount(React.createElement(DistrictMap, { radar: null, data: () => null, onClose }));
    press('KeyW');
    expect(onClose).not.toHaveBeenCalled();
    press('KeyM');
    press('Escape');
    expect(onClose).toHaveBeenCalledTimes(2);
  });
  it('the PDA shows only the tabs it was given, in order, and closes on Tab / Esc', () => {
    const onClose = vi.fn();
    mount(React.createElement(Pda, { onClose, tabs: { room: React.createElement('div', null, 'SZOBA'), upgrades: React.createElement('div', null, 'FA') } }));
    expect([...document.querySelectorAll('[role=tab]')].map((t) => t.textContent)).toEqual(['Fejlesztések', 'Szoba']);
    expect(document.body.textContent).toContain('FA');
    press('Tab');
    press('Escape');
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});
