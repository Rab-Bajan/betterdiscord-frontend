// A recording Web Audio mock (H.9): phobia's createMockAudioContext shape (copied) plus `listener`, PannerNode
// and a node log. Installed with `vi.stubGlobal('AudioContext', MockAudioContext)`; SweepersAudio keeps `new AudioContext()`.
import { vi } from 'vitest';

export type ParamCall = readonly [method: string, value: number, time: number];

export class MockParam {
  value: number;
  readonly calls: ParamCall[] = [];
  constructor(value = 0) {
    this.value = value;
  }
  setValueAtTime(v: number, t: number): this {
    this.value = v;
    this.calls.push(['setValueAtTime', v, t]);
    return this;
  }
  linearRampToValueAtTime(v: number, t: number): this {
    this.value = v;
    this.calls.push(['linearRampToValueAtTime', v, t]);
    return this;
  }
  exponentialRampToValueAtTime(v: number, t: number): this {
    this.value = v;
    this.calls.push(['exponentialRampToValueAtTime', v, t]);
    return this;
  }
  setTargetAtTime(v: number, t: number): this {
    this.value = v;
    this.calls.push(['setTargetAtTime', v, t]);
    return this;
  }
  cancelScheduledValues(t: number): this {
    this.calls.push(['cancelScheduledValues', 0, t]);
    return this;
  }
}

export class MockNode {
  readonly connections: unknown[] = [];
  disconnected = false;
  constructor(readonly kind: string) {}
  connect<T>(dest: T): T {
    this.connections.push(dest);
    return dest;
  }
  disconnect(): void {
    this.disconnected = true;
  }
}

export class MockGain extends MockNode {
  readonly gain = new MockParam(1);
  constructor() {
    super('gain');
  }
}

export class MockSource extends MockNode {
  onended: (() => void) | null = null;
  started: number | null = null;
  /** Every stop call's time (undefined: stopped now, e.g. by the voice cap). */
  readonly stops: (number | undefined)[] = [];
  start(t = 0): void {
    this.started = t;
  }
  stop(t?: number): void {
    this.stops.push(t);
  }
  /** Fires `onended` once (the test drives time). */
  end(): void {
    const fn = this.onended;
    this.onended = null;
    fn?.();
  }
}

export class MockOscillator extends MockSource {
  type: OscillatorType = 'sine';
  readonly frequency = new MockParam(440);
  readonly detune = new MockParam(0);
  constructor() {
    super('oscillator');
  }
}

export class MockBufferSource extends MockSource {
  buffer: unknown = null;
  loop = false;
  readonly playbackRate = new MockParam(1);
  constructor() {
    super('bufferSource');
  }
}

export class MockBiquad extends MockNode {
  type: BiquadFilterType = 'lowpass';
  readonly frequency = new MockParam(350);
  readonly Q = new MockParam(1);
  readonly gain = new MockParam(0);
  constructor() {
    super('biquad');
  }
}

export class MockPanner extends MockNode {
  panningModel: PanningModelType = 'equalpower';
  distanceModel: DistanceModelType = 'inverse';
  refDistance = 1;
  maxDistance = 10000;
  rolloffFactor = 1;
  readonly positionX = new MockParam();
  readonly positionY = new MockParam();
  readonly positionZ = new MockParam();
  constructor() {
    super('panner');
  }
}

export class MockShaper extends MockNode {
  curve: Float32Array | null = null;
  oversample: OverSampleType = 'none';
  constructor() {
    super('waveShaper');
  }
}

export class MockListener {
  readonly positionX = new MockParam();
  readonly positionY = new MockParam();
  readonly positionZ = new MockParam();
  readonly forwardX = new MockParam();
  readonly forwardY = new MockParam();
  readonly forwardZ = new MockParam(-1);
  readonly upX = new MockParam();
  readonly upY = new MockParam(1);
  readonly upZ = new MockParam();
}

export class MockAudioContext {
  static readonly instances: MockAudioContext[] = [];
  currentTime = 0.1;
  readonly sampleRate = 8000;
  state: AudioContextState = 'running';
  readonly destination = new MockNode('destination');
  readonly listener = new MockListener();
  readonly nodes: MockNode[] = [];

  constructor() {
    MockAudioContext.instances.push(this);
  }

  #log<T extends MockNode>(node: T): T {
    this.nodes.push(node);
    return node;
  }
  createGain(): MockGain {
    return this.#log(new MockGain());
  }
  createOscillator(): MockOscillator {
    return this.#log(new MockOscillator());
  }
  createBufferSource(): MockBufferSource {
    return this.#log(new MockBufferSource());
  }
  createBiquadFilter(): MockBiquad {
    return this.#log(new MockBiquad());
  }
  createPanner(): MockPanner {
    return this.#log(new MockPanner());
  }
  createWaveShaper(): MockShaper {
    return this.#log(new MockShaper());
  }
  createBuffer(_channels: number, length: number): { getChannelData: () => Float32Array } {
    const data = new Float32Array(length);
    return { getChannelData: () => data };
  }
  resume(): Promise<void> {
    this.state = 'running';
    return Promise.resolve();
  }
  suspend(): Promise<void> {
    this.state = 'suspended';
    return Promise.resolve();
  }
  close(): Promise<void> {
    this.state = 'closed';
    return Promise.resolve();
  }

  of<T extends MockNode>(type: new () => T): T[] {
    return this.nodes.filter((n): n is T => n instanceof type);
  }

  /** Ends every started source (all one-shots finish). */
  endAll(): void {
    for (const n of this.nodes) if (n instanceof MockSource) n.end();
  }
}

/** Stubs the global AudioContext; returns the latest created context getter. */
export function installAudioMock(): () => MockAudioContext {
  MockAudioContext.instances.length = 0;
  vi.stubGlobal('AudioContext', MockAudioContext);
  return () => {
    const ctx = MockAudioContext.instances.at(-1);
    if (!ctx) throw new Error('no AudioContext was created');
    return ctx;
  };
}
