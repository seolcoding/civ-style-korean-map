// Step 2 of the intro video: cut the recorded clips (record.mjs) into a 9:16 Short of about 30 s, burn in Korean
// captions, lay the synthesised sound effects (sfx.mjs) and, when it exists, the Lyria music (lyria.mjs) under it.
//   node tools/intro/build.mjs   → docs/media/intro/kankan-intro-shorts.mp4 (1080x1920, 30 fps, H.264 + AAC)
// Captions stay out of the bottom 18 % of the frame (y > 1574), where Shorts and Reels draw their buttons.
// Every number in a caption is one the screen shows at that moment (see the script table in docs/launch/intro-kit.md).
import fs from "fs";
import path from "path";
import { execFileSync } from "child_process";
import { chromium, ROOT, OUT } from "./lib.mjs";
import { mix } from "./sfx.mjs";

const WORK = path.join(ROOT, "tools", "intro", ".work");
const CLIPS = path.join(WORK, "clips");
const CAPS = path.join(WORK, "captions");
const MUSIC = path.join(OUT, "kankan-intro-music-lyria.mp3");
const VIDEO = path.join(OUT, "kankan-intro-shorts.mp4");
const W = 1080, H = 1920, SAFE_BOTTOM = Math.round(H * 0.82);
const END_CARD = 3.2;
const meta = (clip) => JSON.parse(fs.readFileSync(path.join(CLIPS, clip, "meta.json"), "utf8"));

// The script. parts: [from, to] seconds of the recorded clip; speed > 1 plays it faster.
// caps: a caption from a mark (or clip second) until the next caption. [..] is highlighted. pos: top | low.
// sfx: sounds at marks; every segment also starts with a whoosh and every caption with a pop.
const SEGMENTS = [
  { clip: "hook", parts: [[0, 3.0]], speed: 1,
    caps: [{ at: 0.1, text: "우리 동네는\n전국 [몇 등]일까?" }],
    sfx: [{ at: 0, name: "rise", g: 0.7 }], whoosh: false },
  { clip: "search", parts: [[0.65, 5.2], [6.0, 8.0]], speed: 1,
    caps: [{ at: "type", text: "동네 이름만\n쳐 보세요" }, { at: "panel", text: "해운대구\n인구 전국 [51위]", ding: true }, { at: "similar", text: "닮은 도시는\n[대구 수성구]" }],
    sfx: [..."해운대구"].map((c) => ({ at: "key" + c, name: "tick", g: 0.5 })).concat([{ at: "pick", name: "tap", g: 0.6 }, { at: "similar", name: "tap", g: 0.6 }]) },
  { clip: "topics", parts: [[0.15, 7.2]], speed: 1.3,
    caps: [{ at: "tfr", small: "주제 90개 가까이", text: "[출산율]" }, { at: "housing", small: "주제 90개 가까이", text: "[아파트값]" }, { at: "x_chicken_per10k", small: "주제 90개 가까이", text: "[치킨집]" }, { at: "x_er_km", small: "주제 90개 가까이", text: "[응급실 거리]" }],
    sfx: ["tfr", "housing", "x_chicken_per10k", "x_er_km"].map((at) => ({ at, name: "tap", g: 0.6 })) },
  { clip: "time", parts: [[0.25, 7.6]], speed: 1.6,
    caps: [{ at: "play", text: "[2008]년부터\n[2026]년까지" }, { at: "change", text: "늘어난 곳, 줄어든 곳\n[한눈에]" }],
    sfx: [{ at: "change", name: "tap", g: 0.6 }] },
  { clip: "grade", parts: [[0.2, 6.6]], speed: 2.0,
    caps: [{ at: "sheet", text: "[5학년] 교과서\n주제만 골라서" }],
    sfx: [{ at: "sheet", name: "tap", g: 0.5 }, { at: "unit", name: "tap", g: 0.5 }, { at: "ask", name: "tap", g: 0.6 }] },
  { clip: "helper", parts: [[0, 2.5]], speed: 1, whoosh: false,
    caps: [{ at: "answer", text: "AI 도우미가\n[눈높이]에 맞춰 답해요", pos: "low", ding: true }] },
  { clip: "tour", parts: [[1.3, 2.9], [5.9, 9.0]], speed: 1,
    caps: [{ at: "story", text: "틀어 두면\n지도가 [알아서]" }, { at: 5.9, text: "인구 대비 치킨집 1위는\n[평창군]", ding: true }],
    sfx: [{ at: "story", name: "tap", g: 0.6 }] },
];

// ---- timeline ----
const concat = ["ffconcat version 1.0"], captions = [], events = [];
let now = 0, lastFile = null;
for (const seg of SEGMENTS) {
  const m = meta(seg.clip), sp = seg.speed || 1, start = now;
  const offsets = [];
  for (const [a, b] of seg.parts) {
    offsets.push([a, b, now]);
    const fr = m.frames;
    let i = Math.max(0, fr.findLastIndex((f) => f.t <= a));
    for (; i < fr.length && fr[i].t < b; i++) {
      const d = (Math.min(i + 1 < fr.length ? fr[i + 1].t : m.end, b) - Math.max(fr[i].t, a)) / sp;
      if (d <= 0) continue;
      lastFile = path.join(CLIPS, seg.clip, fr[i].file).replace(/\\/g, "/");
      concat.push(`file '${lastFile}'`, `duration ${d.toFixed(4)}`);
    }
    now += (b - a) / sp;
  }
  const end = now;
  // a clip second (or mark) → seconds in the video
  const at = (x) => {
    const ct = typeof x === "number" ? x : m.marks[x];
    if (ct == null) throw new Error(`${seg.clip}: no mark ${x}`);
    for (const [a, b, o] of offsets) { if (ct < a) return o; if (ct <= b) return o + (ct - a) / sp; }
    return end;
  };
  if (seg.whoosh !== false) events.push([start - 0.12, "whoosh", 0.55]);
  for (const s of seg.sfx || []) events.push([at(s.at), s.name, s.g]);
  seg.caps.forEach((c, k) => {
    const t0 = Math.max(start, at(c.at)) + 0.05, t1 = k + 1 < seg.caps.length ? Math.max(start, at(seg.caps[k + 1].at)) + 0.03 : end;
    captions.push({ ...c, t0, t1 });
    events.push([t0, "pop", 0.55]);
    if (c.ding) events.push([t0 + 0.08, "ding", 0.35]);
  });
}
// end card
const endStart = now;
concat.push(`file '${path.join(WORK, "endcard.jpg").replace(/\\/g, "/")}'`, `duration ${END_CARD}`, `file '${path.join(WORK, "endcard.jpg").replace(/\\/g, "/")}'`);
now += END_CARD;
events.push([endStart - 0.12, "whoosh", 0.55], [endStart + 0.1, "sting", 0.55]);
const TOTAL = now;
fs.writeFileSync(path.join(WORK, "video.ffconcat"), concat.join("\n") + "\n");
fs.writeFileSync(path.join(WORK, "sfx.wav"), mix(events, TOTAL));

// ---- caption and end card images (HTML in Chromium, Pretendard like the site) ----
const FONT = '<link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/static/pretendard.min.css">';
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
const mark = (s) => esc(s).replace(/\[(.+?)\]/g, '<em>$1</em>').split("\n").join("<br>");
const CSS = `*{margin:0;box-sizing:border-box}html,body{width:${W}px;height:${H}px;background:transparent;font-family:Pretendard,"Malgun Gothic",sans-serif;word-break:keep-all}
.cap{position:absolute;left:60px;right:60px;text-align:center;color:#fff}
.cap .box{display:inline-block;padding:30px 44px 34px;border-radius:36px;background:rgba(12,14,20,.74);box-shadow:0 10px 40px rgba(0,0,0,.45);border:3px solid rgba(255,212,59,.55)}
.cap .small{font-size:46px;font-weight:700;color:#cfe8ff;margin-bottom:10px;letter-spacing:-.5px}
.cap .big{font-size:92px;font-weight:900;line-height:1.16;letter-spacing:-2px}
.cap em{font-style:normal;color:#ffd43b}`;

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  fs.rmSync(CAPS, { recursive: true, force: true });
  fs.mkdirSync(CAPS, { recursive: true });
  for (const [k, c] of captions.entries()) {
    const top = c.pos === "low" ? 1180 : 300;
    await page.setContent(`<!doctype html><html><head><meta charset="utf-8">${FONT}<style>${CSS}</style></head><body>
      <div class="cap" style="top:${top}px"><div class="box">${c.small ? `<div class="small">${esc(c.small)}</div>` : ""}<div class="big">${mark(c.text)}</div></div></div></body></html>`, { waitUntil: "networkidle" });
    await page.evaluate(() => document.fonts.ready);
    const box = await page.locator(".box").boundingBox();
    if (box.y + box.height > SAFE_BOTTOM) throw new Error(`caption ${k} reaches y=${Math.round(box.y + box.height)}, below the safe line ${SAFE_BOTTOM}`);
    c.file = path.join(CAPS, `cap${String(k).padStart(2, "0")}.png`);
    await page.screenshot({ path: c.file, omitBackground: true });
  }
  // the end card stands on the opening shot: the whole country on the plain map
  const bg = "data:image/jpeg;base64," + fs.readFileSync(path.join(CLIPS, "hook", meta("hook").frames[0].file)).toString("base64");
  await page.setContent(`<!doctype html><html><head><meta charset="utf-8">${FONT}<style>${CSS}
    body{background:#0b0f16 url(${bg}) center/cover}
    .veil{position:absolute;inset:0;background:linear-gradient(180deg,rgba(8,10,16,.55),rgba(8,10,16,.82) 45%,rgba(8,10,16,.9))}
    .end{position:absolute;left:0;right:0;top:420px;text-align:center;color:#fff}
    .q{font-size:64px;font-weight:800;line-height:1.3;letter-spacing:-1px;margin-bottom:56px}.q em{font-style:normal;color:#ffd43b}
    .name{font-size:132px;font-weight:900;letter-spacing:-4px;margin-bottom:40px}
    .url{display:inline-block;font-size:60px;font-weight:800;color:#0b0f16;background:#ffd43b;padding:22px 44px;border-radius:28px;letter-spacing:-.5px}
    .by{margin-top:52px;font-size:38px;font-weight:600;color:#c7d0dc;line-height:1.5}
  </style></head><body><div class="veil"></div><div class="end">
    <div class="q">우리 동네는 몇 등일까?<br><em>지금 찾아보세요</em></div>
    <div class="name">칸칸 대한민국</div>
    <div class="url">kankan.seolcoding.com</div>
    <div class="by">공공데이터를 1km 육각 칸에 담은 지도<br>만든 곳 · 설코딩</div>
  </div></body></html>`, { waitUntil: "networkidle" });
  await page.evaluate(() => document.fonts.ready);
  const endBox = await page.locator(".end").boundingBox();
  if (endBox.y + endBox.height > SAFE_BOTTOM) throw new Error("end card text reaches the bottom 18 %");
  await page.screenshot({ path: path.join(WORK, "endcard.jpg"), type: "jpeg", quality: 95 });
} finally { await browser.close(); }

// ---- ffmpeg ----
const music = fs.existsSync(MUSIC);
const args = ["-y", "-v", "error", "-safe", "0", "-f", "concat", "-i", path.join(WORK, "video.ffconcat"), "-i", path.join(WORK, "sfx.wav")];
if (music) args.push("-i", MUSIC);
const first = music ? 3 : 2;
for (const c of captions) args.push("-loop", "1", "-framerate", "30", "-t", (c.t1 - c.t0).toFixed(3), "-i", c.file);
const f = [`[0:v]fps=30,scale=${W}:${H}:flags=lanczos,setsar=1,format=yuv420p[v0]`];
captions.forEach((c, k) => {
  const d = c.t1 - c.t0;
  f.push(`[${first + k}:v]format=rgba,fade=in:st=0:d=0.12:alpha=1,fade=out:st=${Math.max(0, d - 0.1).toFixed(3)}:d=0.1:alpha=1,setpts=PTS+${c.t0.toFixed(3)}/TB[c${k}]`);
  f.push(`[v${k}][c${k}]overlay=0:0:eof_action=pass:enable='between(t,${c.t0.toFixed(3)},${c.t1.toFixed(3)})'[v${k + 1}]`);
});
const vOut = `v${captions.length}`;
f.push(`[${vOut}]fade=in:st=0:d=0.25,fade=out:st=${(TOTAL - 0.35).toFixed(3)}:d=0.35[vout]`);
if (music) {
  f.push(`[2:a]atrim=0:${TOTAL.toFixed(3)},asetpts=PTS-STARTPTS,afade=in:st=0:d=0.4,afade=out:st=${(TOTAL - 1.6).toFixed(3)}:d=1.6,volume=0.55[m]`);
  f.push(`[1:a]volume=1.0[s];[m][s]amix=inputs=2:normalize=0:duration=longest,alimiter=limit=0.95[aout]`);
} else f.push(`[1:a]alimiter=limit=0.95[aout]`);
args.push("-filter_complex", f.join(";"), "-map", "[vout]", "-map", "[aout]", "-t", TOTAL.toFixed(3),
  "-c:v", "libx264", "-preset", "slow", "-crf", "19", "-profile:v", "high", "-pix_fmt", "yuv420p", "-r", "30",
  "-c:a", "aac", "-b:a", "192k", "-ar", "44100", "-ac", "2", "-movflags", "+faststart", VIDEO);
execFileSync("ffmpeg", args, { stdio: "inherit" });

fs.writeFileSync(path.join(WORK, "timeline.json"), JSON.stringify({ total: TOTAL, music, captions: captions.map(({ t0, t1, text, small, pos }) => ({ t0: +t0.toFixed(2), t1: +t1.toFixed(2), small, text, pos })), endCard: +endStart.toFixed(2) }, null, 1));
console.log(`${path.relative(ROOT, VIDEO)}: ${TOTAL.toFixed(2)} s, ${captions.length} captions, music ${music ? "Lyria" : "none yet (run tools/intro/lyria.mjs with a key, then build again)"}`);
for (const c of captions) console.log(`  ${c.t0.toFixed(2)}–${c.t1.toFixed(2)}  ${c.small ? c.small + " / " : ""}${c.text.replace(/\n/g, " ")}`);
