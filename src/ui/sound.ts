/** Soft synthesised effects. Silent until unlock(); never throws. */
import type { Sound } from '../types';

const PENTATONIC = [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.66, 1318.51];

export function createSound(): Sound {
  let ctx: AudioContext | null = null;
  let master: GainNode | null = null;
  let noise: AudioBuffer | null = null;
  let muted = false;
  let collects = 0;
  let lastCollect = 0;

  function tone(freq: number, at: number, length: number, gain: number, type: OscillatorType = 'sine', endFreq = freq): void {
    const osc = ctx!.createOscillator();
    const env = ctx!.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, at);
    if (endFreq !== freq) osc.frequency.exponentialRampToValueAtTime(endFreq, at + length);
    env.gain.setValueAtTime(0.0001, at);
    env.gain.exponentialRampToValueAtTime(gain, at + 0.015);
    env.gain.exponentialRampToValueAtTime(0.0001, at + length);
    osc.connect(env).connect(master!);
    osc.start(at);
    osc.stop(at + length + 0.02);
  }

  function hiss(at: number, length: number, gain: number, from: number, to: number): void {
    const src = ctx!.createBufferSource();
    const filter = ctx!.createBiquadFilter();
    const env = ctx!.createGain();
    src.buffer = noise;
    filter.type = 'bandpass';
    filter.Q.value = 1.2;
    filter.frequency.setValueAtTime(from, at);
    filter.frequency.exponentialRampToValueAtTime(to, at + length);
    env.gain.setValueAtTime(0.0001, at);
    env.gain.exponentialRampToValueAtTime(gain, at + length * 0.35);
    env.gain.exponentialRampToValueAtTime(0.0001, at + length);
    src.connect(filter).connect(env).connect(master!);
    src.start(at);
    src.stop(at + length);
  }

  return {
    unlock() {
      try {
        if (!ctx) {
          ctx = new AudioContext();
          const limiter = ctx.createDynamicsCompressor();
          limiter.threshold.value = -18;
          limiter.ratio.value = 8;
          master = ctx.createGain();
          master.gain.value = muted ? 0 : 0.35;
          master.connect(limiter).connect(ctx.destination);
          noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
          const data = noise.getChannelData(0);
          for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
        }
        if (ctx.state === 'suspended') void ctx.resume().catch(() => {});
      } catch {
        ctx = null;
      }
    },
    play(name) {
      try {
        if (!ctx || muted || ctx.state !== 'running') return;
        const t = ctx.currentTime;
        switch (name) {
          case 'collect': {
            // Climbs the scale while the child keeps collecting.
            collects = t - lastCollect > 10 ? 0 : (collects + 1) % 6;
            lastCollect = t;
            tone(PENTATONIC[collects], t, 0.35, 0.35);
            tone(PENTATONIC[collects + 2], t + 0.08, 0.45, 0.3);
            tone(PENTATONIC[collects] * 2, t + 0.08, 0.3, 0.08, 'triangle');
            break;
          }
          case 'lock':
            tone(220, t, 0.14, 0.4, 'triangle', 90);
            hiss(t, 0.09, 0.2, 2600, 1400);
            tone(660, t + 0.07, 0.2, 0.12);
            break;
          case 'success':
            [0, 2, 3, 5].forEach((n, i) => tone(PENTATONIC[n], t + i * 0.11, 0.6, 0.28));
            tone(PENTATONIC[0] / 2, t + 0.33, 0.9, 0.25, 'triangle');
            tone(PENTATONIC[7], t + 0.45, 0.8, 0.12);
            break;
          case 'whoosh':
            hiss(t, 0.8, 0.3, 250, 2400);
            break;
          case 'step':
            tone(130, t, 0.18, 0.3, 'sine', 60);
            break;
        }
      } catch {
        // Sound is decoration; never let it interrupt the exhibit.
      }
    },
    setMuted(value) {
      muted = value;
      try {
        if (master && ctx) master.gain.setValueAtTime(muted ? 0 : 0.35, ctx.currentTime);
      } catch {
        // ignore
      }
    },
  };
}
