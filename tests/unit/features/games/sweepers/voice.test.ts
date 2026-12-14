// Phase H voices (H.8): the shared VoiceQueue (with G's robot voice tests, moved here), speakers, Béla Bá,
// pedestrians, the shout wheel, its range and the `voice_shout` guard against the backend fixture.
import { describe, it, expect, vi } from 'vitest';
import rawText from '../../../../fixtures/sweepers-h-shout-fixture.json?raw';
import { VoiceQueue, VOICE_RANGE_M, speakerVoice, type Speak, type SpeakVoice } from '../../../../../src/features/games/sweepers/lib/audio/VoiceQueue';
import { VOICE_LINES } from '../../../../../src/features/games/sweepers/lib/robots/tables';
import {
  BELA_GAP_MS,
  BELA_GREET_MS,
  BELA_LINES,
  BelaBa,
  PEDESTRIAN_LINES,
  Pedestrians,
  SHOUT_LINES,
  SHOUT_RANGE_M,
  belaWeighedLine,
  shoutAudible,
  wheelSector
} from '../../../../../src/features/games/sweepers/lib/audio/voiceLines';
import { parseVoiceShout } from '../../../../../src/features/games/sweepers/types';
import { parseOkAck } from '../../../../../src/features/games/sweepers/logisticsTypes';
import { isToastable } from '../../../../../src/features/games/sweepers/debrisTypes';
import { isRecord } from '../../../../../src/shared/lib/guards';

describe('robot voice (116)', () => {
  const setup = (speak: boolean) => {
    const subs: string[] = [];
    const said: Array<{ text: string; done: () => void }> = [];
    const fn: Speak = (text, done) => said.push({ text, done });
    return { subs, said, voice: new VoiceQueue((t) => subs.push(t), speak ? fn : null) };
  };
  const at = (kind: 'binFull' | 'jammed' | 'lowEnergy' | 'zoneClean', x: number, cmdBy = 0) => ({ kind, x, z: 0, cmdBy });
  it('subtitle always; speech only within 60 m or for the commander; one at a time, ≤ 2 queued', () => {
    const { subs, said, voice } = setup(true);
    voice.alert(at('binFull', VOICE_RANGE_M + 1), { x: 0, z: 0 }, 5);
    expect(subs).toEqual([VOICE_LINES.binFull]);
    expect(said).toEqual([]);
    voice.alert(at('jammed', VOICE_RANGE_M + 1, 5), { x: 0, z: 0 }, 5);
    voice.alert(at('lowEnergy', 10), { x: 0, z: 0 }, 5);
    voice.alert(at('zoneClean', 10), { x: 0, z: 0 }, 5);
    voice.alert(at('binFull', 10), { x: 0, z: 0 }, 5); // queue full: dropped
    expect(subs).toHaveLength(5);
    expect(said.map((s) => s.text)).toEqual([VOICE_LINES.jammed]);
    said[0]?.done();
    said[0]?.done(); // onend + onerror: counted once
    expect(said.map((s) => s.text)).toEqual([VOICE_LINES.jammed, VOICE_LINES.lowEnergy]);
    said[1]?.done();
    said[2]?.done();
    expect(said.map((s) => s.text)).toEqual([VOICE_LINES.jammed, VOICE_LINES.lowEnergy, VOICE_LINES.zoneClean]);
  });
  it('a line whose onend never fires is released by the watchdog', () => {
    vi.useFakeTimers();
    try {
      const said: string[] = [];
      const voice = new VoiceQueue(() => undefined, (text) => void said.push(text)); // never calls done
      voice.alert(at('jammed', 0), { x: 0, z: 0 }, null);
      voice.alert(at('binFull', 0), { x: 0, z: 0 }, null);
      expect(said).toHaveLength(1);
      vi.advanceTimersByTime(8000);
      expect(said).toHaveLength(2);
    } finally {
      vi.useRealTimers();
    }
  });
  it('without speechSynthesis only the subtitle shows', () => {
    const { subs, said, voice } = setup(false);
    voice.alert(at('jammed', 0), { x: 0, z: 0 }, null);
    expect(subs).toEqual([VOICE_LINES.jammed]);
    expect(said).toEqual([]);
  });
});

describe('shared voice queue (H.8)', () => {
  it('dispose drops the queue and a late onend speaks nothing more', () => {
    const said: string[] = [];
    const dones: (() => void)[] = [];
    const q = new VoiceQueue(() => undefined, (text, done) => {
      said.push(text);
      dones.push(done);
    });
    q.say('egy', null, 1, { pitch: 1, rate: 1 });
    q.say('kettő', null, 1, { pitch: 1, rate: 1 });
    q.dispose();
    dones[0]?.();
    q.say('három', null, 1, { pitch: 1, rate: 1 });
    expect(said).toEqual(['egy']);
  });
  const setup = (volume = 0.5) => {
    const subs: string[] = [];
    const said: Array<{ text: string; done: () => void; voice?: SpeakVoice }> = [];
    const speaking: boolean[] = [];
    const fn: Speak = (text, done, voice) => said.push({ text, done, voice });
    const q = new VoiceQueue((t) => subs.push(t), fn, { volume: () => volume, onSpeaking: (on) => speaking.push(on) });
    return { subs, said, speaking, q };
  };
  it('the subtitle is `{speaker}: {line}`; a full queue drops priority 0 first, then the oldest 1, only for a higher one', () => {
    const { subs, said, q } = setup();
    q.say('a', 'Béla Bá', 2, speakerVoice('bela'));
    q.say('p0', 'Járókelő', 0, speakerVoice('pedestrian'));
    q.say('r1', null, 1, speakerVoice('radio'));
    expect(subs).toEqual(['Béla Bá: a', 'Járókelő: p0', 'r1']);
    q.say('p0b', 'Járókelő', 0, speakerVoice('pedestrian')); // full, nothing lower: dropped
    q.say('s1', 'Pisti', 1, speakerVoice('player', 3)); // drops the waiting priority 0
    q.say('s2', 'Pisti', 2, speakerVoice('player', 3)); // drops the oldest priority 1 (r1) and waits first
    for (let i = 0; i < 4; i++) said.at(-1)?.done();
    expect(said.map((s) => s.text)).toEqual(['a', 's2', 's1']);
  });
  it('speaker pitch / rate and volume = master × voice; speaking drives the duck', () => {
    const { said, speaking, q } = setup(0.3);
    expect(speakerVoice('robot')).toEqual({ pitch: 0.4, rate: 1.05 });
    expect(speakerVoice('bela')).toEqual({ pitch: 0.6, rate: 0.95 });
    expect(speakerVoice('radio')).toEqual({ pitch: 1, rate: 1 });
    expect(speakerVoice('pedestrian', 0, () => 0.5)).toEqual({ pitch: 1.1, rate: 1.1 });
    const p = speakerVoice('player', 7);
    expect(p.rate).toBe(1.15);
    expect(p.pitch).toBeGreaterThanOrEqual(0.8);
    expect(p.pitch).toBeLessThanOrEqual(1.2);
    expect(speakerVoice('player', 7)).toEqual(p); // stable per player
    q.say('x', 'Béla Bá', 2, speakerVoice('bela'));
    q.say('y', 'Béla Bá', 2, speakerVoice('bela'));
    expect(said[0]?.voice).toEqual({ pitch: 0.6, rate: 0.95, volume: 0.3 });
    said[0]?.done();
    said[1]?.done();
    expect(speaking).toEqual([true, false]); // one duck for the whole run
  });
});

describe('Béla Bá (128)', () => {
  const copper = { mat: 4 };
  it('line choice: dirty → copper → Búza tér < 90 % → silent', () => {
    expect(belaWeighedLine({ dirtyFt: 10, lines: [copper] }, 50)).toBe(BELA_LINES[2]);
    expect(belaWeighedLine({ dirtyFt: 0, lines: [{ mat: 0 }, copper] }, 50)).toBe(BELA_LINES[1]);
    expect(belaWeighedLine({ dirtyFt: 0, lines: [{ mat: 3 }] }, 89.9)).toBe(BELA_LINES[3]);
    expect(belaWeighedLine({ dirtyFt: 0, lines: [{ mat: 3 }] }, 90)).toBeNull();
    expect(belaWeighedLine({ dirtyFt: 0, lines: [] }, null)).toBeNull();
  });
  it('one line per 20 s; the greeting once per 120 s', () => {
    const b = new BelaBa();
    expect(b.greet(0)).toBe(BELA_LINES[0]);
    expect(b.weighed(BELA_GAP_MS - 1, BELA_LINES[1])).toBeNull();
    expect(b.weighed(BELA_GAP_MS, BELA_LINES[1])).toBe(BELA_LINES[1]);
    expect(b.greet(BELA_GREET_MS - 1)).toBeNull();
    expect(b.greet(BELA_GREET_MS)).toBe(BELA_LINES[0]);
    expect(b.weighed(BELA_GREET_MS + BELA_GAP_MS, null)).toBeNull();
  });
});

describe('pedestrians (129)', () => {
  it('only on foot in Avas (1) / Újgyőri (2), every 90–180 s; the can line at 20 % with the same 90 s gap', () => {
    const p = new Pedestrians(() => 0);
    expect(p.update(0, 4, true)).toBeNull();
    expect(p.update(0, 1, false)).toBeNull();
    expect(p.update(0, 1, true)).toBeNull(); // the first gap (90 s with rnd 0) starts
    expect(p.update(89_999, 2, true)).toBeNull();
    expect(p.update(90_000, 2, true)).toBe(PEDESTRIAN_LINES[0]);
    expect(p.canPickup(150_000, 1)).toBeNull(); // within 90 s of the last line
    expect(p.canPickup(180_000, 3)).toBeNull(); // another district
    expect(p.canPickup(180_000, 1)).toBe(PEDESTRIAN_LINES[3]);
    expect(new Pedestrians(() => 0.2).canPickup(0, 1)).toBeNull(); // the 20 % chance missed
  });
});

describe('shout wheel (130) and voice_shout (H.8b)', () => {
  const fixture: unknown = JSON.parse(rawText);
  const rec = isRecord(fixture) ? fixture : {};
  it('the client guard accepts the fixture broadcast and agrees with its encodings', () => {
    expect(rec.event).toBe('miskolc:voice_shout');
    expect(rec.lines).toBe(SHOUT_LINES.length);
    const broadcast = isRecord(rec.broadcast) ? rec.broadcast : {};
    expect(parseVoiceShout(broadcast.payload)).toEqual({ id: 1, line: 5, x: 12.35, z: -7.89 });
    expect(SHOUT_LINES[5]).toBe('Vigyázz, tolat az IFA!');
    for (const bad of [{ id: 1, line: 8, x: 0, z: 0 }, { id: 1, line: -1, x: 0, z: 0 }, { id: 1, line: 1.5, x: 0, z: 0 }, { id: 'a', line: 1, x: 0, z: 0 }, { id: 1, line: 1, x: Number.NaN, z: 0 }, null]) {
      expect(parseVoiceShout(bad)).toBeNull();
    }
  });
  it('acks: ok parses; every refusal is a refusal, the rate limit is silent', () => {
    const acks = isRecord(rec.acks) ? rec.acks : {};
    expect(parseOkAck(acks.ok)).toEqual({ ok: true });
    const refusals = isRecord(rec.refusals) ? rec.refusals : {};
    expect(Object.keys(refusals).length).toBeGreaterThanOrEqual(6);
    for (const [name, raw] of Object.entries(refusals)) {
      const ack = parseOkAck(raw);
      expect(ack.ok, name).toBe(false);
      if (!ack.ok) expect(isToastable(ack, true), name).toBe(name !== 'rateLimited'); // as the game reads it
    }
  });
  it('the sector from mouse travel: > 30 px, clockwise from the top', () => {
    expect(wheelSector(10, -20)).toBeNull();
    expect(wheelSector(0, -40)).toBe(0);
    expect(wheelSector(40, -40)).toBe(1);
    expect(wheelSector(40, 0)).toBe(2);
    expect(wheelSector(0, 40)).toBe(4);
    expect(wheelSector(-40, 0)).toBe(6);
    expect(wheelSector(-40, -40)).toBe(7);
  });
  it('heard within 60 m of the shouter; the shouter always', () => {
    expect(shoutAudible({ id: 2, x: SHOUT_RANGE_M, z: 0 }, { x: 0, z: 0 }, 1)).toBe(true);
    expect(shoutAudible({ id: 2, x: SHOUT_RANGE_M + 0.1, z: 0 }, { x: 0, z: 0 }, 1)).toBe(false);
    expect(shoutAudible({ id: 1, x: 500, z: 0 }, { x: 0, z: 0 }, 1)).toBe(true);
  });
});
