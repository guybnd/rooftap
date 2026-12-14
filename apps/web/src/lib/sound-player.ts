"use client";

// HOUP-921: the web's player for core's sound door. Draws each sound with Web
// Audio from its spec (core sound.ts, the mock's own values), so no files are
// fetched. Side-effect import in app/layout.tsx.
import { reportError, setSoundPlayer, type SoundSpec, type SoundTone, type SoundNoise } from "@homeup/core";

type Ctx = AudioContext;
let ctx: Ctx | null = null;

function audio(): Ctx | null {
  if (typeof window === "undefined") return null;
  const C = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!C) return null;
  ctx ??= new C();
  if (ctx.state === "suspended") void ctx.resume().catch((err: unknown) => reportError("sound: resume audio", err));
  return ctx;
}

function envelope(a: Ctx, t: number, tone: SoundTone): GainNode {
  const v = a.createGain();
  v.gain.setValueAtTime(0.0001, t);
  v.gain.exponentialRampToValueAtTime(tone.gain, t + 0.008);
  v.gain.exponentialRampToValueAtTime(0.0001, t + tone.ms / 1000);
  return v;
}

function playTone(a: Ctx, tone: SoundTone): void {
  const t = a.currentTime + (tone.delayMs ?? 0) / 1000;
  const o = a.createOscillator();
  o.type = "sine";
  o.frequency.setValueAtTime(tone.from, t);
  o.frequency.exponentialRampToValueAtTime(tone.to, t + tone.ms / 1000);
  o.connect(envelope(a, t, tone)).connect(a.destination);
  o.start(t);
  o.stop(t + tone.ms / 1000 + 0.02);
}

function playNoise(a: Ctx, n: SoundNoise): void {
  const t = a.currentTime + (n.delayMs ?? 0) / 1000;
  const len = Math.ceil((a.sampleRate * n.ms) / 1000);
  const buf = a.createBuffer(1, len, a.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  const src = a.createBufferSource();
  src.buffer = buf;
  const f = a.createBiquadFilter();
  f.type = n.filter;
  f.Q.value = 1.2;
  f.frequency.setValueAtTime(n.from, t);
  f.frequency.exponentialRampToValueAtTime(n.to, t + n.ms / 1000);
  src.connect(f).connect(envelope(a, t, n)).connect(a.destination);
  src.start(t);
}

setSoundPlayer((_id, spec: SoundSpec) => {
  const a = audio();
  if (!a) return;
  spec.tones?.forEach((tone) => playTone(a, tone));
  if (spec.noise) playNoise(a, spec.noise);
});
