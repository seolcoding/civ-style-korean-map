// Sound effects for the intro video, synthesised here from sine waves and seeded noise (no samples, no outside
// sources, so no licence to track). 44.1 kHz mono floats; build.mjs places them on the timeline and writes one WAV.
export const RATE = 44100;

function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32) * 2 - 1; }
const buf = (sec) => new Float32Array(Math.round(sec * RATE));
// one-pole low/high pass helpers
function lowpass(x, fc) { const a = 1 - Math.exp(-2 * Math.PI * fc / RATE); let y = 0; for (let i = 0; i < x.length; i++) { y += a * (x[i] - y); x[i] = y; } return x; }
function highpass(x, fc) { const a = Math.exp(-2 * Math.PI * fc / RATE); let px = 0, py = 0; for (let i = 0; i < x.length; i++) { const y = a * (py + x[i] - px); px = x[i]; py = y; x[i] = y; } return x; }

const SOUNDS = {
  // soft key tick for each typed letter
  tick() { const n = rng(7), x = buf(0.035); for (let i = 0; i < x.length; i++) x[i] = n() * Math.exp(-i / (RATE * 0.006)); return highpass(x, 2500); },
  // a tap on a button: short woody click
  tap() { const x = buf(0.07); for (let i = 0; i < x.length; i++) { const t = i / RATE; x[i] = Math.sin(2 * Math.PI * (1400 - 6000 * t) * t) * Math.exp(-t / 0.012); } return x; },
  // caption pop: a bubbly upward blip
  pop() { const x = buf(0.16); let ph = 0; for (let i = 0; i < x.length; i++) { const t = i / RATE, f = 520 + 900 * Math.min(1, t / 0.05); ph += 2 * Math.PI * f / RATE; x[i] = Math.sin(ph) * Math.exp(-t / 0.045) * Math.min(1, t / 0.004); } return x; },
  // scene change: band of noise sweeping up then down
  whoosh() {
    const n = rng(11), d = 0.42, x = buf(d), y = new Float32Array(x.length);
    for (let i = 0; i < x.length; i++) x[i] = n();
    let lp = 0, bp = 0;
    for (let i = 0; i < x.length; i++) {
      const t = i / RATE, k = t / d, fc = 300 + 3500 * Math.sin(Math.PI * k) ** 2, a = 1 - Math.exp(-2 * Math.PI * fc / RATE);
      lp += a * (x[i] - lp); bp += a * (lp - bp);
      y[i] = (lp - bp) * 2.2 * Math.sin(Math.PI * k) ** 1.5;
    }
    return y;
  },
  // the opening: a quick rising swell into the first caption
  rise() { const n = rng(3), d = 0.7, x = buf(d); let ph = 0; for (let i = 0; i < x.length; i++) { const t = i / RATE, k = t / d; ph += 2 * Math.PI * (180 + 520 * k * k) / RATE; x[i] = (0.5 * Math.sin(ph) + 0.25 * n() * k) * k * k * (k < 0.95 ? 1 : (1 - k) / 0.05); } return lowpass(x, 5000); },
  // numbers and answers: two bright bell notes
  ding() {
    const x = buf(0.9);
    for (const [f, t0, g] of [[1318.5, 0, 0.6], [1975.5, 0.09, 0.5]]) for (let i = Math.round(t0 * RATE); i < x.length; i++) { const t = i / RATE - t0; x[i] += g * (Math.sin(2 * Math.PI * f * t) + 0.3 * Math.sin(2 * Math.PI * f * 2.01 * t)) * Math.exp(-t / 0.28); }
    return x;
  },
  // the end card: a short rising three-note sting
  sting() {
    const x = buf(1.4);
    for (const [f, t0] of [[784, 0], [988, 0.11], [1318.5, 0.22]]) for (let i = Math.round(t0 * RATE); i < x.length; i++) { const t = i / RATE - t0; x[i] += 0.45 * (Math.sin(2 * Math.PI * f * t) + 0.25 * Math.sin(4 * Math.PI * f * t)) * Math.exp(-t / 0.45) * Math.min(1, t / 0.005); }
    return x;
  },
};

const cache = {};
export function sound(name) { return (cache[name] ||= normalise(SOUNDS[name]())); }
function normalise(x) { let m = 0; for (const v of x) m = Math.max(m, Math.abs(v)); for (let i = 0; i < x.length; i++) x[i] /= m || 1; return x; }

// events: [[seconds, name, gain]] → 16-bit PCM WAV buffer of `total` seconds
export function mix(events, total) {
  const out = new Float32Array(Math.ceil(total * RATE));
  for (const [t, name, g = 1] of events) { const s = sound(name), o = Math.round(t * RATE); for (let i = 0; i < s.length && o + i < out.length; i++) if (o + i >= 0) out[o + i] += s[i] * g; }
  const pcm = Buffer.alloc(44 + out.length * 2);
  pcm.write("RIFF", 0); pcm.writeUInt32LE(36 + out.length * 2, 4); pcm.write("WAVEfmt ", 8); pcm.writeUInt32LE(16, 16); pcm.writeUInt16LE(1, 20); pcm.writeUInt16LE(1, 22);
  pcm.writeUInt32LE(RATE, 24); pcm.writeUInt32LE(RATE * 2, 28); pcm.writeUInt16LE(2, 32); pcm.writeUInt16LE(16, 34); pcm.write("data", 36); pcm.writeUInt32LE(out.length * 2, 40);
  for (let i = 0; i < out.length; i++) pcm.writeInt16LE(Math.round(Math.max(-1, Math.min(1, Math.tanh(out[i] * 0.9))) * 32767), 44 + i * 2);
  return pcm;
}
