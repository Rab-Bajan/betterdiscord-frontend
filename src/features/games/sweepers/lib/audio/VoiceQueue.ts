// Egyetlen közös beszédsor (H.8, a G robothang-sorából): a felirat mindig megjelenik, a `speechSynthesis`
// (hu-HU) egyszerre egy mondatot mond, legfeljebb 2 vár, prioritás szerint. API nélkül csak felirat.
import { VOICE_LINES, type AlertKind } from '../robots/tables';

export const VOICE_RANGE_M = 60;
export const SUBTITLE_MS = 4000;
const MAX_QUEUE = 2;
const SPEECH_WATCHDOG_MS = 8000;

/** Pitch / rate / volume of one utterance. */
export interface SpeakVoice {
  readonly pitch: number;
  readonly rate: number;
  readonly volume: number;
}

/** Speaks one line and calls `done` when it ended or failed (tests inject a fake). */
export type Speak = (text: string, done: () => void, voice?: SpeakVoice) => void;

/** The robot voice of G (pitch 0.4, rate 1.05) is the default. */
const ROBOT_VOICE = { pitch: 0.4, rate: 1.05 } as const;

/** `speechSynthesis` with hu-HU and a Hungarian voice when one is listed. */
export function browserSpeak(): Speak | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window) || typeof SpeechSynthesisUtterance === 'undefined') return null;
  const synth = window.speechSynthesis;
  let current: SpeechSynthesisUtterance | null = null; // held so Chrome does not GC it before onend
  return (text, done, voice) => {
    const u = new SpeechSynthesisUtterance(text);
    current = u;
    u.lang = 'hu-HU';
    u.pitch = voice?.pitch ?? ROBOT_VOICE.pitch;
    u.rate = voice?.rate ?? ROBOT_VOICE.rate;
    u.volume = voice?.volume ?? 1;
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

export type SpeakerKind = 'robot' | 'bela' | 'pedestrian' | 'player' | 'radio';

/** Speaker pitch / rate (H.8; all but the robot are DEFAULTs). `key`: the player's short id, `rnd` for pedestrians. */
export function speakerVoice(kind: SpeakerKind, key = 0, rnd: () => number = Math.random): { pitch: number; rate: number } {
  switch (kind) {
    case 'robot':
      return { ...ROBOT_VOICE };
    case 'bela':
      return { pitch: 0.6, rate: 0.95 };
    case 'pedestrian':
      return { pitch: 0.9 + rnd() * 0.4, rate: 1.1 };
    case 'player':
      return { pitch: 0.8 + (((Math.imul(key, 2654435761) >>> 0) % 1000) / 1000) * 0.4, rate: 1.15 };
    case 'radio':
      return { pitch: 1, rate: 1 };
  }
}

/** 2 = own shout, robots to their commander, Béla Bá; 1 = others' shouts, robots in range, radio news; 0 = pedestrians. */
export type VoicePriority = 0 | 1 | 2;

export interface VoiceAlert {
  readonly kind: AlertKind;
  readonly x: number;
  readonly z: number;
  readonly cmdBy: number;
}

interface Queued {
  readonly text: string;
  readonly priority: VoicePriority;
  readonly voice: { readonly pitch: number; readonly rate: number };
}

export interface VoiceQueueOptions {
  /** master × voice (H.5), read when each line starts. */
  readonly volume?: () => number;
  /** The queue started / stopped speaking (the duck, 131). */
  readonly onSpeaking?: (speaking: boolean) => void;
}

export class VoiceQueue {
  readonly #speak: Speak | null;
  readonly #subtitle: (text: string, speaker: string | null) => void;
  readonly #opts: VoiceQueueOptions;
  readonly #queue: Queued[] = [];
  #speaking = false;
  #disposed = false;

  constructor(subtitle: (text: string, speaker: string | null) => void, speak: Speak | null, opts: VoiceQueueOptions = {}) {
    this.#subtitle = subtitle;
    this.#speak = speak;
    this.#opts = opts;
  }

  get speaking(): boolean {
    return this.#speaking;
  }

  /** The subtitle `{speaker}: {line}` (bare without a speaker) always; then speech, one at a time. */
  say(text: string, speaker: string | null, priority: VoicePriority, voice: { readonly pitch: number; readonly rate: number }): void {
    this.#subtitle(speaker === null ? text : `${speaker}: ${text}`, speaker);
    this.#enqueue({ text, priority, voice });
  }

  /** A robot alert (116): the bare line always; speech in range (priority 1) or for the commander (2). */
  alert(a: VoiceAlert, listener: { readonly x: number; readonly z: number }, selfId: number | null): void {
    const line = VOICE_LINES[a.kind];
    this.#subtitle(line, null);
    const commander = selfId !== null && a.cmdBy === selfId;
    const near = Math.hypot(a.x - listener.x, a.z - listener.z) <= VOICE_RANGE_M;
    if (!near && !commander) return;
    this.#enqueue({ text: line, priority: commander ? 2 : 1, voice: speakerVoice('robot') });
  }

  /** A full queue drops a waiting priority-0 line first, then the oldest priority-1 one, only for a higher priority. */
  #enqueue(item: Queued): void {
    if (!this.#speak) return;
    if (!this.#speaking) {
      this.#say(item);
      return;
    }
    if (this.#queue.length >= MAX_QUEUE) {
      const victim = [0, 1].map((p) => (p < item.priority ? this.#queue.findIndex((q) => q.priority === p) : -1)).find((i) => i >= 0);
      if (victim === undefined) return;
      this.#queue.splice(victim, 1);
    }
    // a higher priority waits ahead of a lower one; equal priorities keep their order
    const at = this.#queue.findIndex((q) => q.priority < item.priority);
    if (at < 0) this.#queue.push(item);
    else this.#queue.splice(at, 0, item);
  }

  /** Game gone: drop the queue and stop the browser's speech, so no line plays after the view closed. */
  dispose(): void {
    this.#disposed = true;
    this.#queue.length = 0;
    this.#speaking = false;
    try {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) window.speechSynthesis.cancel();
    } catch {
      // nothing to stop
    }
  }

  #say(item: Queued): void {
    const speak = this.#speak;
    if (!speak || this.#disposed) return;
    if (!this.#speaking) {
      this.#speaking = true;
      this.#opts.onSpeaking?.(true);
    }
    let ended = false;
    const finish = (): void => {
      if (ended) return; // onend, onerror and the watchdog may all fire
      ended = true;
      clearTimeout(watchdog);
      if (this.#disposed) return;
      const more = this.#queue.shift();
      if (more !== undefined) this.#say(more);
      else {
        this.#speaking = false;
        this.#opts.onSpeaking?.(false);
      }
    };
    // some browsers never fire onend; without this the voice would stay silent for the session
    const watchdog = setTimeout(finish, SPEECH_WATCHDOG_MS);
    speak(item.text, finish, { ...item.voice, volume: this.#opts.volume?.() ?? 1 });
  }
}
