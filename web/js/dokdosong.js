// 「동쪽 끝 바다」: the instrumental that plays in the 독도 feature (dokdo.js). An original tune written for this map
// (not 「독도는 우리땅」, whose recording and score are copyrighted; site.json dokdo_song_url can carry a licensed
// recording instead). Everything is synthesized with Web Audio on the visitor's device: no audio file is downloaded.
//
// Parts: a whistle-like lead, a plucked 가야금-ish arpeggio on the chord, a soft bass, a light 장구-style beat, and the
// sea under it all (filtered noise that swells like waves, now and then a gull). 16 bars, looped.

const BPM = 100, BEAT = 60 / BPM;
const NOTE = (n) => { // "G4", "C#5" → Hz
  const m = /^([A-G])(#?)(\d)$/.exec(n);
  const semi = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[m[1]] + (m[2] ? 1 : 0) + (Number(m[3]) + 1) * 12;
  return 440 * 2 ** ((semi - 69) / 12);
};
// [note or null for a rest, beats]; four beats a bar
const MELODY = [
  ["G4", 1], ["A4", .5], ["B4", .5], ["D5", 1], ["B4", 1],
  ["A4", .5], ["G4", .5], ["E4", 1], ["D4", 2],
  ["E4", 1], ["G4", .5], ["A4", .5], ["B4", 1], ["D5", .5], ["E5", .5],
  ["D5", 3], [null, 1],
  ["E5", 1], ["D5", .5], ["B4", .5], ["A4", 1], ["B4", 1],
  ["D5", .5], ["B4", .5], ["A4", 1], ["G4", 2],
  ["A4", 1], ["B4", .5], ["A4", .5], ["G4", 1], ["E4", 1],
  ["G4", 3], [null, 1],
  ["B4", .5], ["D5", .5], ["E5", 1], ["G5", 1], ["E5", 1],
  ["D5", .5], ["E5", .5], ["D5", 1], ["B4", 2],
  ["A4", .5], ["B4", .5], ["D5", 1], ["E5", .5], ["D5", .5], ["B4", 1],
  ["A4", 3], [null, 1],
  ["B4", .5], ["D5", .5], ["E5", 1], ["G5", 1], ["A5", 1],
  ["G5", .5], ["E5", .5], ["D5", 1], ["E5", 2],
  ["D5", 1], ["B4", .5], ["A4", .5], ["B4", 1], ["A4", 1],
  ["G4", 3], [null, 1],
];
// one chord a bar: its tones for the arpeggio, the first is the bass
const CHORDS = [
  ["G2", "G3", "B3", "D4"], ["E2", "E3", "G3", "B3"], ["C3", "C4", "E4", "G4"], ["D3", "D4", "F#4", "A4"],
  ["C3", "C4", "E4", "G4"], ["G2", "G3", "B3", "D4"], ["A2", "A3", "C4", "E4"], ["G2", "G3", "B3", "D4"],
  ["E2", "E3", "G3", "B3"], ["G2", "G3", "B3", "D4"], ["D3", "D4", "F#4", "A4"], ["D3", "D4", "F#4", "A4"],
  ["E2", "E3", "G3", "B3"], ["C3", "C4", "E4", "G4"], ["D3", "D4", "F#4", "A4"], ["G2", "G3", "B3", "D4"],
];
const BARS = CHORDS.length, LOOP = BARS * 4 * BEAT;
// the melody as [start beat, note, beats]
const LEAD = (() => { let t = 0; const out = []; for (const [n, d] of MELODY) { if (n) out.push([t, n, d]); t += d; } return out; })();

export function createSong(ac, dest = ac.destination) {
  const out = ac.createGain(); out.gain.value = 0; out.connect(dest);
  const comp = ac.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 3; comp.connect(out);
  // a short echo, as if over open water
  const echo = ac.createDelay(1); echo.delayTime.value = BEAT * 0.75;
  const fb = ac.createGain(); fb.gain.value = 0.28; const wet = ac.createGain(); wet.gain.value = 0.22;
  echo.connect(fb); fb.connect(echo); echo.connect(wet); wet.connect(comp);
  const noiseBuf = (() => { const b = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; return b; })();
  let timer = 0, next = 0, bar = 0, sea = null, playing = false, volume = 0.8;

  const env = (g, t, a, peak, dec, sus = 0.0001) => { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(Math.max(sus, 0.0001), t + a + dec); };
  function lead(t, f, dur) {
    const o = ac.createOscillator(), o2 = ac.createOscillator(), g = ac.createGain(), vib = ac.createOscillator(), vg = ac.createGain();
    o.type = "triangle"; o2.type = "sine"; o.frequency.value = f; o2.frequency.value = f * 2;
    vib.frequency.value = 5.2; vg.gain.value = f * 0.006; vib.connect(vg); vg.connect(o.frequency); vg.connect(o2.frequency);
    const g2 = ac.createGain(); g2.gain.value = 0.18; o2.connect(g2); g2.connect(g); o.connect(g);
    const len = dur * BEAT;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.16, t + 0.04); g.gain.setValueAtTime(0.13, t + Math.max(0.05, len * 0.6));
    g.gain.exponentialRampToValueAtTime(0.0001, t + len * 0.98);
    g.connect(comp); g.connect(echo);
    for (const x of [o, o2, vib]) { x.start(t); x.stop(t + len + 0.05); }
  }
  function pluck(t, f, v = 0.07) { // 가야금-ish: a bright saw through a closing filter, quick decay
    const o = ac.createOscillator(), flt = ac.createBiquadFilter(), g = ac.createGain();
    o.type = "sawtooth"; o.frequency.value = f; flt.type = "lowpass"; flt.Q.value = 6;
    flt.frequency.setValueAtTime(f * 7, t); flt.frequency.exponentialRampToValueAtTime(f * 1.3, t + 0.35);
    env(g, t, 0.005, v, 0.6); o.connect(flt); flt.connect(g); g.connect(comp);
    o.start(t); o.stop(t + 0.7);
  }
  function bass(t, f, len) {
    const o = ac.createOscillator(), g = ac.createGain(); o.type = "triangle"; o.frequency.value = f;
    env(g, t, 0.02, 0.2, len * 0.9); o.connect(g); g.connect(comp); o.start(t); o.stop(t + len);
  }
  function drum(t, kind) {
    if (kind === "kung") { // the 장구's deep side
      const o = ac.createOscillator(), g = ac.createGain(); o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(55, t + 0.18);
      env(g, t, 0.003, 0.35, 0.25); o.connect(g); g.connect(comp); o.start(t); o.stop(t + 0.3);
    } else { // "deok": the stick side, a dry tap
      const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = noiseBuf;
      f.type = "bandpass"; f.frequency.value = kind === "deok" ? 2600 : 4200; f.Q.value = 1.4;
      env(g, t, 0.002, kind === "deok" ? 0.16 : 0.06, 0.07); s.connect(f); f.connect(g); g.connect(comp); s.start(t, Math.random()); s.stop(t + 0.12);
    }
  }
  function gull(t) {
    const o = ac.createOscillator(), g = ac.createGain(); o.type = "sine";
    o.frequency.setValueAtTime(1900, t); o.frequency.exponentialRampToValueAtTime(1250, t + 0.22); o.frequency.setValueAtTime(1800, t + 0.3); o.frequency.exponentialRampToValueAtTime(1150, t + 0.55);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.025, t + 0.03); g.gain.setValueAtTime(0.0001, t + 0.24);
    g.gain.exponentialRampToValueAtTime(0.02, t + 0.33); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.58);
    o.connect(g); g.connect(echo); o.start(t); o.stop(t + 0.6);
  }
  function startSea() { // waves: noise through a lowpass that opens and closes every ~6 s
    const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(), lfo = ac.createOscillator(), lg = ac.createGain();
    s.buffer = noiseBuf; s.loop = true; f.type = "lowpass"; f.frequency.value = 520; g.gain.value = 0.05;
    lfo.frequency.value = 0.16; lg.gain.value = 380; lfo.connect(lg); lg.connect(f.frequency);
    const lg2 = ac.createGain(); lg2.gain.value = 0.035; lfo.connect(lg2); lg2.connect(g.gain);
    s.connect(f); f.connect(g); g.connect(out); s.start(); lfo.start();
    return () => { try { s.stop(); lfo.stop(); } catch { /* already stopped */ } };
  }
  function scheduleBar(t0, b) {
    const ch = CHORDS[b].map(NOTE);
    bass(t0, ch[0], BEAT * 1.9); bass(t0 + BEAT * 2, ch[0], BEAT * 1.9);
    const arp = [1, 2, 3, 2, 1, 2, 3, 2];
    arp.forEach((k, i) => pluck(t0 + i * BEAT / 2, ch[k], i % 2 ? 0.045 : 0.065));
    // 세마치-ish feel: kung on 1, deok on 2 and 4, light taps between
    drum(t0, "kung"); drum(t0 + BEAT, "deok"); drum(t0 + BEAT * 2, "kung"); drum(t0 + BEAT * 2.5, "tap"); drum(t0 + BEAT * 3, "deok"); drum(t0 + BEAT * 3.5, "tap");
    for (const [s, n, d] of LEAD) if (s >= b * 4 && s < b * 4 + 4) lead(t0 + (s - b * 4) * BEAT, NOTE(n), d);
    if (b % 4 === 3 && Math.random() < 0.7) gull(t0 + BEAT * (1 + Math.random() * 2));
  }
  function tick() { // look ahead ~0.3 s and schedule whole bars
    while (next < ac.currentTime + 0.3) { scheduleBar(next, bar); next += 4 * BEAT; bar = (bar + 1) % BARS; }
  }
  return {
    get playing() { return playing; },
    loop: LOOP,
    start() {
      if (playing) return;
      playing = true;
      if (ac.state === "suspended") ac.resume();
      const t = ac.currentTime + 0.08;
      out.gain.cancelScheduledValues(t); out.gain.setValueAtTime(0.0001, t); out.gain.exponentialRampToValueAtTime(volume, t + 1.2);
      next = t + 0.05; bar = 0; sea = startSea(); tick();
      timer = setInterval(tick, 100);
    },
    stop() {
      if (!playing) return;
      playing = false; clearInterval(timer);
      const t = ac.currentTime; out.gain.cancelScheduledValues(t); out.gain.setValueAtTime(Math.max(out.gain.value, 0.0001), t); out.gain.exponentialRampToValueAtTime(0.0001, t + 0.6);
      const s = sea; sea = null; setTimeout(() => s?.(), 700);
    },
  };
}
