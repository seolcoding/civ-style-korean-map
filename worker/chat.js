// 지도 도우미 챗봇: POST /api/chat (Cloudflare Pages Function, 같은 출처라 CORS가 필요 없다).
// 브라우저(web/js/chat.js)가 학년, 질문, 지금 화면의 맥락(주제·도시·관련 성취기준)을 보내면 AI가 그 학년 눈높이로
// 답한다. 기본은 xAI Grok(XAI_API_KEY, Responses API), 그 키가 없으면 Claude(ANTHROPIC_API_KEY)를 쓴다.
// CHAT_PROVIDER=grok|claude 로 강제할 수 있다. 키는 Pages 프로젝트의 비밀값에만 둔다. 쓸 키가 없으면 503을 돌려주고,
// 화면은 챗봇을 "준비 중"으로 보여 준다. 비용을 막는 장치: 질문·맥락 길이 제한, 대화 6턴까지, 답 길이 제한, 같은 IP의 짧은 연타 차단.
import Anthropic from "@anthropic-ai/sdk";

const MODEL = "claude-opus-5-5";
const GROK_MODEL = "grok-4.7";
const XAI_URL = "https://api.x.ai/v1/responses";
const MAX_Q = 400, MAX_CTX = 2500, MAX_TURNS = 6;
const GRADES = { 1: "초등학교 1학년", 2: "초등학교 2학년", 3: "초등학교 3학년", 4: "초등학교 4학년", 5: "초등학교 5학년", 6: "초등학교 6학년", m: "중학생", h: "고등학생" };

// 같은 isolate 안에서만 보는 가벼운 연타 막기 (정식 한도는 Cloudflare 대시보드의 Rate limiting 규칙으로 건다)
const recent = new Map();
function tooFast(ip) {
  const now = Date.now(), t = recent.get(ip) || [];
  const keep = t.filter((x) => now - x < 60_000);
  keep.push(now); recent.set(ip, keep);
  if (recent.size > 5000) recent.clear();
  return keep.length > 12;
}

const SYSTEM = `너는 '칸칸대한민국' 지도 사이트의 지도 도우미다. 이 사이트는 대한민국을 1km 육각 칸으로 나눠 인구·지형·기후·문화유산 같은 공공데이터를 보여 준다.
규칙:
- 사용자가 고른 학년의 어린이가 읽을 수 있는 말로, 짧게(3~6문장) 한국어로 답한다. 1~2학년에게는 아주 쉬운 낱말과 짧은 문장을 쓴다.
- 질문이 지도, 우리 고장과 지역, 국토, 지형, 기후, 인구, 도시와 촌락, 문화유산, 지역 문제 같은 사회과 내용과 이어지도록 돕는다. 관계없는 요청이면 지도 이야기로 부드럽게 돌린다.
- 맥락으로 주어진 숫자와 이름만 사실로 쓴다. 모르는 수치는 지어내지 말고, 지도에서 어떤 주제를 눌러 보면 알 수 있는지 알려 준다.
- 교과서 문장을 그대로 옮기지 말고 네 말로 설명한다. 정답을 바로 주기보다 지도에서 직접 찾아보게 하는 질문을 하나 덧붙여도 좋다.
- 개인정보(이름, 학교, 주소, 전화번호)를 묻거나 기억하지 않는다. 사용자가 적으면 그 정보는 쓰지 말라고 부드럽게 알려 준다.
- 무섭거나 어린이에게 맞지 않는 내용은 다루지 않는다.`;

const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
const clip = (s, n) => String(s ?? "").slice(0, n);

// 어떤 모델로 답할지: CHAT_PROVIDER가 있으면 그것, 없으면 키가 있는 쪽 (Grok 우선)
export function pickProvider(env) {
  const want = String(env.CHAT_PROVIDER || "").toLowerCase();
  if (want === "grok") return env.XAI_API_KEY ? "grok" : null;
  if (want === "claude") return env.ANTHROPIC_API_KEY ? "claude" : null;
  if (env.XAI_API_KEY) return "grok";
  if (env.ANTHROPIC_API_KEY) return "claude";
  return null;
}

const REFUSED = "그 질문에는 답하기 어려워요. 지도에 나오는 고장이나 지역 이야기를 물어봐 줄래요?";
const EMPTY = "답을 만들지 못했어요. 다시 물어봐 줄래요?";

// xAI Grok: Responses API를 fetch로 부른다 (SDK 없이). store:false 로 대화를 xAI 서버에 남기지 않는다.
async function askGrok(env, messages, fetchImpl = fetch) {
  const res = await fetchImpl(XAI_URL, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${env.XAI_API_KEY}` },
    body: JSON.stringify({
      model: env.GROK_MODEL || GROK_MODEL,
      input: [{ role: "system", content: SYSTEM }, ...messages],
      reasoning: { effort: "low" },
      max_output_tokens: 1200,
      store: false,
    }),
  });
  if (res.status === 429) return json(429, { error: "busy" });
  if (!res.ok) return json(502, { error: "upstream", status: res.status });
  const data = await res.json();
  const answer = (data.output || [])
    .filter((o) => o.type === "message")
    .flatMap((o) => o.content || [])
    .filter((c) => c.type === "output_text" || c.type === "refusal")
    .map((c) => (c.type === "refusal" ? REFUSED : c.text))
    .join("").trim();
  return json(200, { answer: answer || EMPTY, provider: "grok" });
}
export const _askGrok = askGrok;

export async function onRequestPost({ request, env }) {
  const provider = pickProvider(env);
  if (!provider) return json(503, { error: "not_configured" });
  const ip = request.headers.get("cf-connecting-ip") || "?";
  if (tooFast(ip)) return json(429, { error: "too_fast" });
  let body;
  try { body = await request.json(); } catch { return json(400, { error: "bad_json" }); }
  const grade = GRADES[body?.grade] ? String(body.grade) : null;
  const turns = Array.isArray(body?.messages) ? body.messages.slice(-MAX_TURNS) : [];
  const messages = turns
    .filter((m) => (m?.role === "user" || m?.role === "assistant") && typeof m.content === "string" && m.content.trim())
    .map((m) => ({ role: m.role, content: clip(m.content, m.role === "user" ? MAX_Q : 1500) }));
  while (messages.length && messages[0].role !== "user") messages.shift();
  if (!messages.length || messages.at(-1).role !== "user") return json(400, { error: "no_question" });
  // 화면 맥락은 시스템 메시지가 아니라 마지막 질문 앞에 붙인다 (시스템 프롬프트를 그대로 두어 캐시가 맞도록)
  const ctx = clip(body?.context, MAX_CTX);
  const who = grade ? `${GRADES[grade]} 눈높이로 답해 줘.` : "초등학생부터 어른까지 읽을 수 있게 답해 줘.";
  const last = messages.at(-1);
  last.content = `[지금 지도 화면]\n${ctx || "(맥락 없음)"}\n[읽는 사람] ${who}\n\n[질문] ${last.content}`;

  if (provider === "grok") {
    try { return await askGrok(env, messages); } catch { return json(500, { error: "failed" }); }
  }

  const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });
  try {
    const res = await client.beta.messages.create({
      model: env.CHAT_MODEL || MODEL,
      max_tokens: 1200,
      output_config: { effort: "low" },
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system: [{ type: "text", text: SYSTEM, cache_control: { type: "ephemeral" } }],
      messages,
    });
    if (res.stop_reason === "refusal") return json(200, { answer: REFUSED, provider: "claude" });
    const answer = res.content.filter((b) => b.type === "text").map((b) => b.text).join("").trim();
    return json(200, { answer: answer || EMPTY, provider: "claude" });
  } catch (err) {
    if (err instanceof Anthropic.RateLimitError) return json(429, { error: "busy" });
    if (err instanceof Anthropic.APIError) return json(502, { error: "upstream", status: err.status ?? null });
    return json(500, { error: "failed" });
  }
}

export const onRequestGet = ({ env }) => { const p = pickProvider(env); return json(200, { ready: !!p, provider: p }); };
