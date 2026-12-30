// @vitest-environment jsdom
// Switching the voice channel must not keep the previous channel's deck open.
import React, { act, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import type { Socket } from 'socket.io-client';
import VoiceRoomView from '../../../../src/features/voice-room/components/VoiceRoomView';
import type { RoomActivitiesApi } from '../../../../src/features/voice-room/hooks/useRoomActivities';
import type { VoiceApi } from '../../../../src/features/voice-room/hooks/useVoice';
import { fakeServer } from './uiFakeServer';

vi.mock('../../../../src/features/activities/slides/components/SlidesView', () => ({
  default: function Probe({ channelId }: { channelId: string }) {
    const [mountedFor] = useState(channelId);
    return <p id="probe">{mountedFor}</p>;
  }
}));

it('starts the slides view afresh in another channel', async () => {
  Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
  const voice = { remoteScreenStreams: new Map(), remoteCameraStreams: new Map(), joinedAt: null } as unknown as VoiceApi;
  const none = {};
  const activities = {
    whiteboards: [], casinoSessions: none, watchSessions: none, chessSessions: none, empireSessions: none,
    phobiaSessions: none, sweepersSessions: none, gameSessions: none, browserSessions: none
  } as unknown as RoomActivitiesApi;
  const openView = { view: 'slides', seq: 1 } as const;
  const root = createRoot(document.body.appendChild(document.createElement('div')));
  const show = (roomId: string) => act(async () => {
    root.render(
      <VoiceRoomView channel={undefined} roomId={roomId} currentUser={null} socket={fakeServer().socket as unknown as Socket} voice={voice}
        activities={activities} openView={openView} onOpenSpeedTest={() => {}} onClose={() => {}} onOpenMobileSidebar={() => {}} />
    );
  });
  await show('a');
  await vi.waitFor(() => expect(document.querySelector('#probe')?.textContent).toBe('a'));
  await show('b');
  expect(document.querySelector('#probe')?.textContent).toBe('b');
  act(() => root.unmount());
});
