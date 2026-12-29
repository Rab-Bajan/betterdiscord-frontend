import { useSyncExternalStore } from 'react';
import { radioLibrary } from '../lib/library';
import type { LibraryState } from '../types';

export const useRadioLibrary = (): LibraryState => useSyncExternalStore(radioLibrary.subscribe, radioLibrary.getState);
