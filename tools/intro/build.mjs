// Step 2 of the intro video: cut the recorded clips (record.mjs) into a 9:16 Short that fits the Lyria track, burn in
// animated Korean captions, and mix the synthesised sound effects (sfx.mjs) over the Lyria music (lyria.mjs).
//   node tools/intro/build.mjs   → docs/media/intro/kankan-intro-shorts.mp4 (1080x1920, 30 fps, H.264 + AAC stereo)
// Captions pop in word by word and stay out of the bottom 18 % of the frame (y > 1574), where Shorts and Reels draw
// their buttons. Every number in a caption is one the screen shows at that moment (script table: docs/launch/intro-kit.md).
// Sound: the music ducks under each effect (sidechain), fades out at the end, and the mix is normalised in two passes
// to -14 LUFS integrated, -1.5 dBTP.
import fs from "fs";
import path from "path";
import { execFileSync, spawnSync } from "child_process";
import { chromium, ROOT, OUT } from "./lib.mjs";
import { mix } from "./sfx.mjs";

const WORK = path.join(ROOT, "tools", "intro", ".work");
const CLIPS = path.join(WORK, "clips");
const CAPS = path.join(WORK, "captions");
const MUSIC = path.join(OUT, "kankan-intro-music-lyria.mp3");
const VIDEO = path.join(OUT, "kankan-intro-shorts.mp4");
const W = 1080, H = 1920, SAFE_BOTTOM = Math.round(H * 0.82), FPS = 30;
const END_CARD = 3.0;
const meta = (clip) => JSON.parse(fs.readFileSync(path.join(CLIPS, clip, "meta.json"), "utf8"));
const posix = (p) => p.replace(/\\/g, "/");

// The script. parts: [from, to] of the recorded clip, in seconds or "mark±seconds"; speed > 1 plays it faster.
// caps: a caption from a mark until the next caption. [..] is the highlighted word. pos: top | low.
// sfx: sounds at marks; every segment also starts with a whoosh and every caption with a pop.
const SEGMENTS = [
  { clip: "hook", parts: [[0, 2.6]], whoosh: false,
    caps: [{ at: 0, text: "우리 동네,\n전국 [몇 등]일까?" }],
    sfx: [{ at: 0, name: "rise", g: 0.6 }] },
  { clip: "search", parts: [["type-0.1", "pick+2.0"], ["similar-0.05", "similar+1.6"]],
    caps: [{ at: "type", text: "이름만 치면\n[끝]" }, { at: "pick+0.6", text: "해운대구는\n인구 전국 [51위]", ding: true }, { at: "similar", text: "해운대구랑 닮은 곳\n[대구 수성구]" }],
    sfx: [..."해운대구"].map((c) => ({ at: "key" + c, name: "tick", g: 0.5 })).concat([{ at: "pick", name: "tap", g: 0.6 }, { at: "similar", name: "tap", g: 0.6 }]) },
  { clip: "topics", parts: [["tfr-0.1", "x_er_km+1.4"]], speed: 1.5,
    caps: [["tfr", "출산율"], ["housing", "아파트값"], ["x_chicken_per10k", "치킨집"], ["x_er_km", "응급실 거리"]].map(([at, w]) => ({ at, small: "누르는 대로 지도가 바뀐다", text: `[${w}]` })),
    sfx: ["tfr", "housing", "x_chicken_per10k", "x_er_km"].map((at) => ({ at, name: "tap", g: 0.6 })) },
  { clip: "time", parts: [["play-0.15", "change+1.9"]], speed: 1.8,
    caps: [{ at: "play", text: "[2008] → [2026]\n18년이 몇 초 만에" }, { at: "change", text: "어디가 늘고\n어디가 [줄었을까]?" }],
    sfx: [{ at: "change", name: "tap", g: 0.6 }] },
  { clip: "grade", parts: [["sheet-0.1", "ask+1.2"]], speed: 2.4,
    caps: [{ at: "sheet", text: "[5학년] 교과서 지도만\n쏙 골라 줘요" }],
    sfx: [{ at: "sheet", name: "tap", g: 0.5 }, { at: "unit", name: "tap", g: 0.5 }, { at: "ask", name: "tap", g: 0.6 }] },
  { clip: "helper", parts: [[0, 2.2]], whoosh: false,
    caps: [{ at: "answer", text: "궁금하면 물어봐요\n[AI 도우미]", pos: "low", ding: true }] },
  { clip: "tour", parts: [["story+0.15", "story+1.55"], ["city-0.3", "city+2.3"]],
    caps: [{ at: "story+0.15", text: "틀어만 두면\n지도가 [알아서]" }, { at: "city-0.3", text: "인구 대비 치킨집 1위?\n[평창군]", ding: true }],
    sfx: [{ at: "story", name: "tap", g: 0.6 }] },
];

// ---- timeline ----
const concat = ["ffconcat version 1.0"], captions = [], events = [];
let now = 0;
for (const seg of SEGMENTS) {
  const m = meta(seg.clip), sp = seg.speed || 1, start = now;
  const ct = (x) => {
    if (typeof x === "number") return x;
    const [, k, off] = x.match(/^(\w+?)([+-][\d.]+)?$/u) || x.match(/^(.+?)([+-][\d.]+)?$/u);
    if (m.marks[k] == null) throw new Error(`${seg.clip}: no mark ${k}`);
    return Math.max(0, Math.min(m.end, m.marks[k] + (off ? +off : 0)));
  };
  const offsets = [];
  for (const [pa, pb] of seg.parts) {
    const a = ct(pa), b = ct(pb);
    offsets.push([a, b, now]);
    const fr = m.frames;
    for (let i = Math.max(0, fr.findLastIndex((f) => f.t <= a)); i < fr.length && fr[i].t < b; i++) {
      const d = (Math.min(i + 1 < fr.length ? fr[i + 1].t : m.end, b) - Math.max(fr[i].t, a)) / sp;
      if (d > 0) concat.push(`file '${posix(path.join(CLIPS, seg.clip, fr[i].file))}'`, `duration ${d.toFixed(4)}`);
    }
    now += (b - a) / sp;
  }
  const end = now;
  const at = (x) => { const c = ct(x); for (const [a, b, o] of offsets) { if (c < a) return o; if (c <= b) return o + (c - a) / sp; } return end; };
  if (seg.whoosh !== false) events.push([start - 0.12, "whoosh", 0.55]);
  for (const s of seg.sfx || []) events.push([at(s.at), s.name, s.g]);
  seg.caps.forEach((c, k) => {
    const t0 = Math.max(start, at(c.at)), t1 = k + 1 < seg.caps.length ? Math.max(start, at(seg.caps[k + 1].at)) : end;
    captions.push({ ...c, t0, t1, tilt: captions.length % 2 ? 1.2 : -1.2 });
    events.push([t0 + 0.02, "pop", 0.55]);
    if (c.ding) events.push([t0 + 0.12, "ding", 0.35]);
  });
}
// no blank moment between two captions: each one stays until the next comes in
for (let k = 0; k + 1 < captions.length; k++) if (captions[k + 1].t0 - captions[k].t1 < 0.4) captions[k].t1 = captions[k + 1].t0;
// end card: the opening shot under a dark veil, with its own animated text
const endStart = now;
now += END_CARD;
captions.push({ end: true, t0: endStart, t1: now });
events.push([endStart - 0.12, "whoosh", 0.55], [endStart + 0.15, "sting", 0.55]);
concat.push(`file '${posix(path.join(WORK, "endcard.jpg"))}'`, `duration ${END_CARD}`, `file '${posix(path.join(WORK, "endcard.jpg"))}'`);
const TOTAL = now;
fs.writeFileSync(path.join(WORK, "video.ffconcat"), concat.join("\n") + "\n");
fs.writeFileSync(path.join(WORK, "sfx.wav"), mix(events, TOTAL));

// ---- animated captions: HTML in Chromium (Pretendard, the site's font), one PNG per frame of the entrance ----
const FONT = '<link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/static/pretendard.min.css">';
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
// words → spans that rise in one after another; [..] becomes a yellow chip that punches in
function words(text) {
  let i = 0;
  return text.split("\n").map((line) => line.split(/(\[.+?\]|\s+)/).filter((w) => w).map((w) => {
    if (/^\s+$/.test(w)) return " ";
    const d = (0.1 + 0.075 * i++).toFixed(3), hi = w.startsWith("[");
    return `<span class="w${hi ? " hi" : ""}" style="animation-delay:${d}s">${esc(hi ? w.slice(1, -1) : w)}</span>`;
  }).join("")).join("<br>");
}
const CSS = `*{margin:0;box-sizing:border-box}html,body{width:${W}px;height:${H}px;background:transparent;font-family:Pretendard,"Malgun Gothic",sans-serif;word-break:keep-all}
@keyframes pop{0%{opacity:0;transform:scale(.55) rotate(calc(var(--tilt)*-3deg))}55%{opacity:1;transform:scale(1.08) rotate(calc(var(--tilt)*1.4deg))}100%{opacity:1;transform:scale(1) rotate(calc(var(--tilt)*1deg))}}
@keyframes rise{0%{opacity:0;transform:translateY(44px) scale(.6)}65%{opacity:1;transform:translateY(-8px) scale(1.06)}100%{opacity:1;transform:none}}
@keyframes punch{0%{opacity:0;transform:scale(.3) rotate(-8deg)}55%{opacity:1;transform:scale(1.28) rotate(3deg)}80%{transform:scale(.95)}100%{opacity:1;transform:none}}
.cap{position:absolute;left:50px;right:50px;text-align:center;color:#fff}
.box{display:inline-block;padding:30px 46px 36px;border-radius:40px;background:rgba(12,14,20,.8);box-shadow:0 14px 50px rgba(0,0,0,.5),0 0 0 5px #ffd43b inset;animation:pop .34s cubic-bezier(.2,.9,.3,1.2) both}
.small{font-size:44px;font-weight:700;color:#9fe3ff;margin-bottom:12px;letter-spacing:-.5px}
.big{font-size:90px;font-weight:900;line-height:1.22;letter-spacing:-2px}
.w{display:inline-block;animation:rise .3s cubic-bezier(.2,.9,.3,1.3) both}
.w.hi{color:#14161c;background:#ffd43b;padding:0 .2em;border-radius:.18em;margin:.04em 0;box-shadow:0 6px 0 #c99a00;animation-name:punch;animation-duration:.42s}
.end{position:absolute;left:0;right:0;top:400px;text-align:center;color:#fff}
.end .q{font-size:66px;font-weight:800;line-height:1.3;letter-spacing:-1px;margin-bottom:54px}
.end .name{font-size:136px;font-weight:900;letter-spacing:-4px;margin-bottom:44px}
.end .url{display:inline-block;font-size:62px;font-weight:800;color:#14161c;background:#ffd43b;padding:22px 46px;border-radius:30px;box-shadow:0 8px 0 #c99a00}
.end .by{margin-top:56px;font-size:38px;font-weight:600;color:#c7d0dc;line-height:1.5}
.end>*{animation:rise .38s cubic-bezier(.2,.9,.3,1.3) both}`;
const page0 = (body) => `<!doctype html><html><head><meta charset="utf-8">${FONT}<style>${CSS}</style></head><body>${body}</body></html>`;

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  fs.rmSync(CAPS, { recursive: true, force: true });
  fs.mkdirSync(CAPS, { recursive: true });
  for (const [k, c] of captions.entries()) {
    const body = c.end
      ? `<div class="end"><div class="q" style="animation-delay:.05s">우리 동네는 몇 등일까?</div><div class="name" style="animation-delay:.2s;animation-name:punch;animation-duration:.45s">칸칸 대한민국</div><div><span class="url" style="display:inline-block;animation:punch .45s .45s both">kankan.seolcoding.com</span></div><div class="by" style="animation-delay:.7s">지금 우리 동네를 검색해 보세요<br>공공데이터 지도 · 만든 곳 설코딩</div></div>`
      : `<div class="cap" style="top:${c.pos === "low" ? 1170 : 290}px"><div class="box" style="--tilt:${c.tilt}">${c.small ? `<div class="small">${esc(c.small)}</div>` : ""}<div class="big">${words(c.text)}</div></div></div>`;
    await page.setContent(page0(body), { waitUntil: "networkidle" });
    await page.evaluate(() => document.fonts.ready);
    const span = await page.evaluate(() => { const as = document.getAnimations(); as.forEach((a) => a.pause()); return Math.max(...as.map((a) => { const t = a.effect.getComputedTiming(); return t.delay + t.activeDuration; })); });
    const n = Math.ceil((span / 1000) * FPS) + 1;
    await page.evaluate((t) => document.getAnimations().forEach((a) => { a.currentTime = t; }), span);
    const box = await page.locator(c.end ? ".end" : ".box").boundingBox();
    if (box.y + box.height > SAFE_BOTTOM) throw new Error(`caption ${k} reaches y=${Math.round(box.y + box.height)}, below the safe line ${SAFE_BOTTOM}`);
    c.dir = path.join(CAPS, `c${String(k).padStart(2, "0")}`);
    fs.mkdirSync(c.dir);
    for (let f = 0; f < n; f++) {
      await page.evaluate((t) => document.getAnimations().forEach((a) => { a.currentTime = t; }), Math.min(span, (f * 1000) / FPS));
      await page.screenshot({ path: path.join(c.dir, `${String(f).padStart(3, "0")}.png`), omitBackground: true });
    }
    c.frames = n;
  }
  // the end card's background: the opening frame, blurred under a veil
  const bg = "data:image/jpeg;base64," + fs.readFileSync(path.join(CLIPS, "hook", meta("hook").frames[0].file)).toString("base64");
  await page.setContent(`<!doctype html><html><body style="margin:0;width:${W}px;height:${H}px;background:#0b0f16">
    <div style="position:absolute;inset:-30px;background:url(${bg}) center/cover;filter:blur(6px)"></div>
    <div style="position:absolute;inset:0;background:linear-gradient(180deg,rgba(8,10,16,.6),rgba(8,10,16,.84) 45%,rgba(8,10,16,.92))"></div></body></html>`);
  await page.screenshot({ path: path.join(WORK, "endcard.jpg"), type: "jpeg", quality: 95 });
} finally { await browser.close(); }

// ---- sound: duck the music under the effects, fade it out, then normalise the mix in two passes ----
const music = fs.existsSync(MUSIC);
const ff = (args) => execFileSync("ffmpeg", ["-y", "-hide_banner", ...args], { stdio: ["ignore", "pipe", "pipe"] });
const PRE = path.join(WORK, "premix.wav"), NORM = path.join(WORK, "mix.wav");
const T = TOTAL.toFixed(3);
if (music) {
  ff(["-v", "error", "-i", path.join(WORK, "sfx.wav"), "-i", MUSIC, "-filter_complex",
    `[0:a]aformat=sample_rates=48000:channel_layouts=stereo,apad=whole_dur=${T},asplit=2[s1][s2];` +
    `[1:a]aformat=sample_rates=48000:channel_layouts=stereo,atrim=0:${T},asetpts=PTS-STARTPTS,apad=whole_dur=${T},afade=in:st=0:d=0.3,afade=out:st=${(TOTAL - 1.6).toFixed(3)}:d=1.6,volume=0.5[m];` +
    `[m][s1]sidechaincompress=threshold=0.04:ratio=5:attack=8:release=260:makeup=1[md];[md][s2]amix=inputs=2:normalize=0:duration=first[a]`,
    "-map", "[a]", "-t", T, PRE]);
} else ff(["-v", "error", "-i", path.join(WORK, "sfx.wav"), "-af", `aformat=sample_rates=48000:channel_layouts=stereo,apad=whole_dur=${T}`, "-t", T, PRE]);
const LN = "I=-14:TP=-1.5:LRA=11";
const run = (args) => spawnSync("ffmpeg", ["-hide_banner", "-nostats", ...args], { encoding: "utf8" });
const m1 = JSON.parse(run(["-i", PRE, "-af", `loudnorm=${LN}:print_format=json`, "-f", "null", "-"]).stderr.match(/\{[\s\S]*?\}/g).at(-1));
run(["-y", "-v", "error", "-i", PRE, "-af", `loudnorm=${LN}:measured_I=${m1.input_i}:measured_TP=${m1.input_tp}:measured_LRA=${m1.input_lra}:measured_thresh=${m1.input_thresh}:offset=${m1.target_offset}:linear=true,aresample=48000`, "-ar", "48000", NORM]);

// ---- video: frames + animated captions ----
const args = ["-y", "-v", "error", "-safe", "0", "-f", "concat", "-i", path.join(WORK, "video.ffconcat"), "-i", NORM];
for (const c of captions) args.push("-framerate", String(FPS), "-i", path.join(c.dir, "%03d.png"));
const f = [`[0:v]fps=${FPS},scale=${W}:${H}:flags=lanczos,setsar=1,format=yuv420p[v0]`];
captions.forEach((c, k) => {
  const d = c.t1 - c.t0, hold = Math.max(0, d - c.frames / FPS), fade = c.end ? "" : `,fade=out:st=${Math.max(0, d - 0.1).toFixed(3)}:d=0.1:alpha=1`;
  f.push(`[${2 + k}:v]format=rgba,tpad=stop_mode=clone:stop_duration=${hold.toFixed(3)},trim=duration=${d.toFixed(3)}${fade},setpts=PTS-STARTPTS+${c.t0.toFixed(3)}/TB[c${k}]`);
  f.push(`[v${k}][c${k}]overlay=0:0:eof_action=pass:enable='between(t,${c.t0.toFixed(3)},${c.t1.toFixed(3)})'[v${k + 1}]`);
});
f.push(`[v${captions.length}]fade=in:st=0:d=0.15,fade=out:st=${(TOTAL - 0.3).toFixed(3)}:d=0.3[vout]`);
args.push("-filter_complex", f.join(";"), "-map", "[vout]", "-map", "1:a", "-t", T,
  "-c:v", "libx264", "-preset", "slow", "-crf", "19", "-profile:v", "high", "-pix_fmt", "yuv420p", "-r", String(FPS),
  "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-ac", "2", "-movflags", "+faststart", VIDEO);
execFileSync("ffmpeg", args, { stdio: "inherit" });

const m2 = JSON.parse(run(["-i", VIDEO, "-af", `loudnorm=${LN}:print_format=json`, "-f", "null", "-"]).stderr.match(/\{[\s\S]*?\}/g).at(-1));
fs.writeFileSync(path.join(WORK, "timeline.json"), JSON.stringify({ total: TOTAL, music, loudness: { integrated: m2.input_i, truePeak: m2.input_tp, lra: m2.input_lra }, captions: captions.map(({ t0, t1, text, small, pos, end }) => ({ t0: +t0.toFixed(2), t1: +t1.toFixed(2), small, text: end ? "(end card)" : text, pos })) }, null, 1));
console.log(`${path.relative(ROOT, VIDEO)}: ${TOTAL.toFixed(2)} s, ${captions.length} captions, music ${music ? "Lyria" : "none (run tools/intro/lyria.mjs with a key, then build again)"}, ${m2.input_i} LUFS, ${m2.input_tp} dBTP`);
for (const c of captions) console.log(`  ${c.t0.toFixed(2)}–${c.t1.toFixed(2)}  ${c.end ? "(end card)" : (c.small ? c.small + " / " : "") + c.text.replace(/\n/g, " ")}`);
