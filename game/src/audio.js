// Every sound is synthesised with WebAudio — no audio files, no network.
// A low war-drum pulse under battles, plucked notes for the campaign map,
// and short effects for moves, hits, misses, skills and victory.

let ctx = null;
let master = null;
let muted = false;
let musicTimer = null;
let musicMode = null;
let step = 0;

function ensureContext() {
  if (ctx) return true;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return false;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = 0.5;
  master.connect(ctx.destination);
  return true;
}

export function unlockAudio() {
  if (!ensureContext()) return;
  if (ctx.state === 'suspended') ctx.resume();
}

export function setMuted(value) {
  muted = value;
  if (master) master.gain.value = muted ? 0 : 0.5;
}

export function isMuted() {
  return muted;
}

function tone(freq, dur, { type = 'sine', gain = 0.2, slideTo = null, delay = 0 } = {}) {
  if (!ensureContext() || muted) return;
  const t0 = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
  g.gain.setValueAtTime(0, t0);
  g.gain.linearRampToValueAtTime(gain, t0 + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g).connect(master);
  osc.start(t0);
  osc.stop(t0 + dur + 0.05);
}

function noise(dur, { gain = 0.15, freq = 1200, delay = 0, q = 0.8 } = {}) {
  if (!ensureContext() || muted) return;
  const t0 = ctx.currentTime + delay;
  const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
  const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = freq;
  filter.Q.value = q;
  const g = ctx.createGain();
  g.gain.setValueAtTime(gain, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(filter).connect(g).connect(master);
  src.start(t0);
}

export const sfx = {
  select: () => tone(660, 0.08, { type: 'triangle', gain: 0.12 }),
  cursor: () => tone(440, 0.04, { type: 'triangle', gain: 0.05 }),
  step: () => noise(0.07, { gain: 0.06, freq: 500 }),
  gallop: () => { noise(0.1, { gain: 0.1, freq: 350 }); noise(0.1, { gain: 0.1, freq: 300, delay: 0.12 }); },
  swing: () => noise(0.16, { gain: 0.14, freq: 2400, q: 2 }),
  bow: () => { tone(900, 0.12, { type: 'sawtooth', gain: 0.05, slideTo: 300 }); noise(0.12, { gain: 0.08, freq: 3000 }); },
  hit: () => { noise(0.18, { gain: 0.25, freq: 700 }); tone(140, 0.2, { gain: 0.25, slideTo: 60 }); },
  crit: () => { noise(0.25, { gain: 0.3, freq: 900 }); tone(880, 0.25, { type: 'square', gain: 0.08, slideTo: 220 }); },
  miss: () => noise(0.2, { gain: 0.1, freq: 3200, q: 3 }),
  fire: () => { noise(0.5, { gain: 0.25, freq: 600, q: 0.5 }); tone(90, 0.5, { gain: 0.2, slideTo: 40 }); },
  heal: () => { tone(523, 0.3, { type: 'triangle', gain: 0.12 }); tone(784, 0.4, { type: 'triangle', gain: 0.12, delay: 0.12 }); },
  hex: () => tone(220, 0.45, { type: 'sawtooth', gain: 0.07, slideTo: 110 }),
  guard: () => tone(196, 0.3, { type: 'square', gain: 0.06 }),
  fall: () => tone(320, 0.5, { type: 'triangle', gain: 0.16, slideTo: 70 }),
  turn: () => { tone(392, 0.14, { type: 'triangle', gain: 0.1 }); tone(587, 0.2, { type: 'triangle', gain: 0.1, delay: 0.1 }); },
  victory: () => [392, 523, 659, 784].forEach((f, i) => tone(f, 0.45, { type: 'triangle', gain: 0.16, delay: i * 0.16 })),
  defeat: () => [330, 262, 196].forEach((f, i) => tone(f, 0.55, { type: 'triangle', gain: 0.14, delay: i * 0.22 })),
  denied: () => tone(160, 0.14, { type: 'square', gain: 0.07 }),
};

// Two tiny generative loops: a plucked minor figure on the campaign map,
// a drum-and-drone pulse in battle. Started/stopped by screen changes.
const MAP_NOTES = [220, 262, 330, 262, 196, 262, 294, 262];
const BATTLE_NOTES = [110, 110, 131, 110, 98, 98, 147, 131];

export function setMusic(mode) {
  if (mode === musicMode) return;
  musicMode = mode;
  if (musicTimer) clearInterval(musicTimer);
  musicTimer = null;
  if (!mode) return;
  step = 0;
  musicTimer = setInterval(() => {
    if (!ctx || muted || ctx.state !== 'running') return;
    if (musicMode === 'map') {
      tone(MAP_NOTES[step % MAP_NOTES.length], 0.9, { type: 'triangle', gain: 0.07 });
      if (step % 4 === 0) tone(110, 1.6, { gain: 0.05 });
    } else {
      if (step % 2 === 0) tone(65, 0.28, { gain: 0.22, slideTo: 42 });
      tone(BATTLE_NOTES[step % BATTLE_NOTES.length], 0.5, { type: 'triangle', gain: 0.05 });
    }
    step++;
  }, 620);
}
