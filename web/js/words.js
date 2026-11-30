// Wording guard for generated sentences (advisor notes, scene captions, leaderboard labels): figures are stated as
// facts, never as epithets. neutral() rewrites a banned word if one slips into a template and says so in the console.
// The official name of the index, 지방소멸위험지수, is allowed as a sub-label.
const SWAPS = [
  [/꼴찌|최하위/g, "가장 낮은 곳"], [/최악/g, "가장 낮은"], [/유령\s?도시/g, "빈집 비율이 높은 곳"], [/몰락|쇠락/g, "감소"], [/낙후(된|한)?/g, "지표가 낮은"],
  [/베드타운/g, "낮에 인구가 줄어드는 곳"], [/폭망|망한|망했/g, "줄어든"], [/소멸\s?고위험/g, "지수 0.2 미만"], [/소멸\s?위험(?!지수)/g, "지수 0.5 미만"], [/소멸(?!위험지수)/g, "인구 감소"],
];
export function neutral(text) {
  let out = String(text ?? "");
  const kept = [];
  out = out.replace(/지방소멸위험지수/g, (m) => { kept.push(m); return "\u0001"; });
  for (const [re, to] of SWAPS) out = out.replace(re, (m) => { console.warn("wording: replaced", m); return to; });
  return out.replace(/\u0001/g, () => kept.shift());
}
