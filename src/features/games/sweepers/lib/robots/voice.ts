// Robothangok (116): minden riasztás felirata megjelenik; a `speechSynthesis` csak 60 m-en belül vagy a
// parancsadónak szól (hu-HU, mély hang), egyszerre egy mondat, legfeljebb 2 vár. API nélkül csak felirat.
import { VOICE_LINES, type AlertKind } from './tables';

export const VOICE_RANGE_M = 60;
export const SUBTITLE_MS = 4000;
const MAX_QUEUE = 2;
const SPEECH_WATCHDOG_MS = 8000;

/** Speaks one line and calls `done` when it ended or failed (tests inject a fake). */
export type Speak = (text: string, done: () => void) => void;

/** `speechSynthesis` with hu-HU, pitch 0.4, rate 1.05 and a Hungarian voice when one is listed. */
export function browserSpeak(): Speak | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window) || typeof SpeechSynthesisUtterance === 'undefined') return null;
  const synth = window.speechSynthesis;
  let current: SpeechSynthesisUtterance | null = null; // held so Chrome does not GC it before onend
  return (text, done) => {
    const u = new SpeechSynthesisUtterance(text);
    current = u;
    u.lang = 'hu-HU';
    u.pitch = 0.4;
    u.rate = 1.05;
    u.voice = synth.getVoices().find((v) => v.lang.toLowerCase().startsWith('hu')) ?? null;
    u.onend = u.onerror = () => {
      if (current === u) current = null;
      done();
    };
    try {
      synth.speak(u);
    } catch {
      done();
    }
  };
}

export interface VoiceAlert {
  readonly kind: AlertKind;
  readonly x: number;
  readonly z: number;
  readonly cmdBy: number;
}

export class RobotVoice {
  readonly #speak: Speak | null;
  readonly #subtitle: (text: string) => void;
  readonly #queue: string[] = [];
  #speaking = false;

  constructor(subtitle: (text: string) => void, speak: Speak | null) {
    this.#subtitle = subtitle;
    this.#speak = speak;
  }

  /** One alert: the subtitle always; speech in range or for the commander, one at a time (≤ 2 wait). */
  alert(a: VoiceAlert, listener: { readonly x: number; readonly z: number }, selfId: number | null): void {
    const line = VOICE_LINES[a.kind];
    this.#subtitle(line);
    const near = Math.hypot(a.x - listener.x, a.z - listener.z) <= VOICE_RANGE_M;
    if (!this.#speak || (!near && (selfId === null || a.cmdBy !== selfId))) return;
    if (this.#speaking) {
      if (this.#queue.length < MAX_QUEUE) this.#queue.push(line);
      return;
    }
    this.#say(line);
  }

  #say(text: string): void {
    const speak = this.#speak;
    if (!speak) return;
    this.#speaking = true;
    let ended = false;
    const finish = (): void => {
      if (ended) return; // onend, onerror and the watchdog may all fire
      ended = true;
      clearTimeout(watchdog);
      this.#speaking = false;
      const more = this.#queue.shift();
      if (more !== undefined) this.#say(more);
    };
    // some browsers never fire onend; without this the voice would stay silent for the session
    const watchdog = setTimeout(finish, SPEECH_WATCHDOG_MS);
    speak(text, finish);
  }
}
