import { useSyncExternalStore } from 'react';
import { roomRadio, type RoomState } from '../lib/roomRadio';

export const useRoomRadio = (): RoomState => useSyncExternalStore(roomRadio.subscribe, roomRadio.getState);
