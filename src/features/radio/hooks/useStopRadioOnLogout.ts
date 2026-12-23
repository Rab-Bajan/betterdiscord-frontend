import { useEffect } from 'react';
import { useSocketEvents } from '../../../shared/hooks/useSocketEvents';
import type { SocketLike } from '../../../shared/services/socket/SocketLike';
import { radioPlayer } from '../lib/radioPlayer';

/** Nobody can reach the player behind the login screen or the kick/ban notice, so the radio stops there. */
export function useStopRadioOnLogout(socket: SocketLike, isLoggedIn: boolean): void {
  useEffect(() => { if (!isLoggedIn) radioPlayer.stop(); }, [isLoggedIn]);
  // A kicked user stays "logged in" until the page reloads
  useSocketEvents(socket, { 'session:terminated': () => radioPlayer.stop() });
}
