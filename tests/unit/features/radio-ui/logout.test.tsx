// @vitest-environment jsdom
// Every way out of the session silences the radio: kick/ban notice, and isLoggedIn turning false.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { useAuth } from '../../../../src/features/auth/hooks/useAuth';
import { useStopRadioOnLogout } from '../../../../src/features/radio/hooks/useStopRadioOnLogout';
import { KLUBRADIO } from '../../../../src/features/radio/lib/klubradio';
import { radioPlayer } from '../../../../src/features/radio/lib/radioPlayer';
import { fakeAdminSocket } from '../admin/fakeAdminSocket';

Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
let root: Root;
let fire: ReturnType<typeof fakeAdminSocket>['fire'];

beforeEach(() => {
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockReturnValue();
  vi.spyOn(HTMLMediaElement.prototype, 'load').mockReturnValue();
  const fake = fakeAdminSocket();
  fire = fake.fire;
  const Probe = () => { useStopRadioOnLogout(fake.socket, useAuth(fake.socket).isLoggedIn); return null; };
  root = createRoot(document.createElement('div'));
  act(() => root.render(<Probe />));
  act(() => fire('auth:success', { user: { id: 's1', username: 'Anna' } }));
  radioPlayer.play(KLUBRADIO);
  expect(radioPlayer.getState().status).toBe('loading');
});
afterEach(() => {
  act(() => root.unmount());
  radioPlayer.stop();
  vi.restoreAllMocks();
});

it.each([
  ['session:terminated', { reason: 'kick', by: 'Owner' }],
  ['auth:token-invalid', undefined]
])('%s stops the radio', (event, payload) => {
  act(() => fire(event, payload));
  expect(radioPlayer.getState().status).toBe('idle');
});
