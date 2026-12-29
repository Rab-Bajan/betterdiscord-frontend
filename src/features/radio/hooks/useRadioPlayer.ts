import { useSyncExternalStore } from 'react';
import { radioPlayer } from '../lib/radioPlayer';
import type { PlayerState } from '../types';

export const useRadioPlayer = (): PlayerState => useSyncExternalStore(radioPlayer.subscribe, radioPlayer.getState);
