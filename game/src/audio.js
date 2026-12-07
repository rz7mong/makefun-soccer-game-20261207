// audio.js — fully synthesised WebAudio sounds, no audio files.
// Kick thump, referee whistle, crowd cheer, goal horn, keeper-save applause.
// M toggles mute. The context is created lazily on the first user gesture.

let ctx = null;
let muted = false;

export function setMuted(m) {
  muted = m;
}

export function isMuted() {
  return muted;
}

function ac() {
  if (ctx === null) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

function tone(freq0, freq1, dur, type, gain) {
  if (muted) return;
  const c = ac();
  if (!c) return;
  const t = c.currentTime;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq0, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(1, freq1), t + dur);
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(c.destination);
  o.start(t);
  o.stop(t + dur + 0.02);
}

function noiseBurst(dur, gain, filterFreq) {
  if (muted) return;
  const c = ac();
  if (!c) return;
  const t = c.currentTime;
  const len = Math.floor(c.sampleRate * dur);
  const buf = c.createBuffer(1, len, c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = c.createBufferSource();
  src.buffer = buf;
  const f = c.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.value = filterFreq;
  f.Q.value = 0.7;
  const g = c.createGain();
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  src.connect(f).connect(g).connect(c.destination);
  src.start(t);
}

export function playKick(power) {
  tone(150 + power * 60, 55, 0.12, 'sine', 0.5);
  noiseBurst(0.06, 0.25, 900);
}

export function playWhistle(kind) {
  // kind: 'kickoff' (short), 'goal' (two blasts), 'fulltime' (long)
  if (muted) return;
  const blasts = kind === 'goal' ? [0.22, 0.22] : kind === 'fulltime' ? [0.9] : [0.3];
  let delay = 0;
  for (const dur of blasts) {
    setTimeout(() => tone(2350, 2150, dur, 'square', 0.16), delay * 1000);
    setTimeout(() => tone(2480, 2300, dur, 'square', 0.08), delay * 1000);
    delay += dur + 0.12;
  }
}

export function playCheer(big) {
  noiseBurst(big ? 1.6 : 0.8, big ? 0.5 : 0.3, 1100);
  tone(330, 660, big ? 1.2 : 0.6, 'sine', 0.08);
  tone(494, 740, big ? 1.0 : 0.5, 'sine', 0.06);
}

export function playHorn() {
  tone(220, 220, 0.7, 'sawtooth', 0.12);
  tone(277, 277, 0.7, 'sawtooth', 0.1);
  tone(330, 330, 0.7, 'sawtooth', 0.1);
}

export function playClap() {
  noiseBurst(0.35, 0.3, 2200);
  setTimeout(() => noiseBurst(0.25, 0.22, 2400), 120);
}

export function playClick() {
  tone(660, 520, 0.06, 'sine', 0.15);
}
