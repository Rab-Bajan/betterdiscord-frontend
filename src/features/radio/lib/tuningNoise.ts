// The short, quiet static you hear while turning the dial. It has its own AudioContext: the stream itself
// must never go through WebAudio, because cross-origin audio comes out silent there.

const SECONDS = 1.4;
const PEAK_GAIN = 0.035;

export interface TuningNoiseApi {
  start(volume: number): void;
  stop(): void;
}

export class TuningNoise implements TuningNoiseApi {
  #context: AudioContext | null = null;
  #current: { source: AudioBufferSourceNode; gain: GainNode } | null = null;

  /** Purely decorative, so any WebAudio failure is ignored. */
  start(volume: number): void {
    this.stop();
    if (volume <= 0 || typeof AudioContext === 'undefined') return;
    try {
      const ctx = (this.#context ??= new AudioContext());
      void ctx.resume().catch(() => {});
      const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * SECONDS), ctx.sampleRate);
      const samples = buffer.getChannelData(0);
      for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;

      const now = ctx.currentTime;
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      const band = ctx.createBiquadFilter();
      band.type = 'bandpass';
      band.Q.value = 1.2;
      band.frequency.setValueAtTime(700, now);
      band.frequency.exponentialRampToValueAtTime(3200, now + SECONDS * 0.6);
      band.frequency.exponentialRampToValueAtTime(1400, now + SECONDS);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0, now);
      gain.gain.linearRampToValueAtTime(PEAK_GAIN * volume, now + 0.06);
      gain.gain.linearRampToValueAtTime(0, now + SECONDS);
      source.connect(band).connect(gain).connect(ctx.destination);

      const current = { source, gain };
      this.#current = current;
      source.onended = () => {
        gain.disconnect();
        if (this.#current !== current) return;
        this.#current = null;
        void ctx.suspend().catch(() => {}); // an idle running context costs battery
      };
      source.start();
    } catch { /* no noise */ }
  }

  stop(): void {
    const { source, gain } = this.#current ?? {};
    if (!source || !gain || !this.#context) return;
    try {
      const now = this.#context.currentTime;
      gain.gain.cancelScheduledValues(now);
      gain.gain.setTargetAtTime(0, now, 0.04);
      source.stop(now + 0.2);
    } catch { /* already stopped */ }
  }
}
