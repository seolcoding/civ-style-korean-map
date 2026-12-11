// Background music for the intro video, made with Google's Lyria 3 through the Gemini API.
//   GEMINI_API_KEY=… node tools/intro/lyria.mjs   → docs/media/intro/kankan-intro-music-lyria.mp3, then node tools/intro/build.mjs
// The key comes from the environment (GEMINI_API_KEY or GOOGLE_API_KEY) or the repository's .env; it is never printed
// or written anywhere. Call as documented at https://ai.google.dev/gemini-api/docs/music-generation (checked 2026-12-11):
// POST https://generativelanguage.googleapis.com/v1beta/interactions, model lyria-3-clip-preview (a 30-second clip,
// MP3), the audio comes back base64 in a model_output step's content block of type "audio".
import fs from "fs";
import path from "path";
import { ROOT, OUT } from "./lib.mjs";

const MODEL = process.env.LYRIA_MODEL || "lyria-3-clip-preview";
const PROMPT = [
  "Instrumental only, no vocals.",
  "A bright, playful and bouncy 30-second background track for a vertical short video that shows a colourful hexagon map of Korea.",
  "Upbeat around 118 BPM, major key, marimba and pizzicato strings leading, light plucky synth, finger snaps and soft claps, a warm bass line.",
  "Curious and cheerful like a puzzle game, with small playful accents every few bars, building a little toward the end and finishing on a clear final hit at 30 seconds.",
].join(" ");

function key() {
  for (const k of ["GEMINI_API_KEY", "GOOGLE_API_KEY"]) if (process.env[k]) return process.env[k];
  const env = path.join(ROOT, ".env");
  if (fs.existsSync(env)) for (const line of fs.readFileSync(env, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*(GEMINI_API_KEY|GOOGLE_API_KEY)\s*=\s*"?([^"\s#]+)"?/);
    if (m) return m[2];
  }
  return null;
}

const k = key();
if (!k) { console.error("Lyria 키가 필요합니다: GEMINI_API_KEY (또는 GOOGLE_API_KEY) 를 환경변수나 .env 에 두고 다시 실행하세요."); process.exit(2); }
const r = await fetch("https://generativelanguage.googleapis.com/v1beta/interactions", {
  method: "POST",
  headers: { "content-type": "application/json", "x-goog-api-key": k, "Api-Revision": "2026-05-20" },
  body: JSON.stringify({ model: MODEL, input: PROMPT }),
});
const j = await r.json().catch(() => ({}));
if (!r.ok) { console.error(`Lyria 호출 실패: HTTP ${r.status} ${JSON.stringify(j.error || j).slice(0, 400)}`); process.exit(1); }
const blocks = (j.steps || []).filter((s) => s.type === "model_output").flatMap((s) => s.content || []).concat(j.outputs || []);
const audio = blocks.find((b) => b.type === "audio" && b.data) || j.output_audio;
if (!audio?.data) { console.error("응답에 오디오가 없습니다: " + JSON.stringify(j).slice(0, 400)); process.exit(1); }
const file = path.join(OUT, "kankan-intro-music-lyria.mp3");
fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(file, Buffer.from(audio.data, "base64"));
const text = blocks.filter((b) => b.type === "text").map((b) => b.text).join("\n");
fs.writeFileSync(path.join(OUT, "kankan-intro-music-lyria.txt"), `model: ${MODEL}\ndate: ${new Date().toISOString().slice(0, 10)}\nprompt: ${PROMPT}\n${text ? "\n" + text + "\n" : ""}`);
console.log(`${path.relative(ROOT, file)} (${MODEL}); now run node tools/intro/build.mjs`);
