#!/usr/bin/env node
// Area pages for search engines and for reading without the map: one page per 시·군·구 (/area/<code>/) and per 행정동
// (/area/<code>/<dong code>/), plus an index (/area/) and their sitemap (sitemap-areas.xml). They are plain HTML with
// the figures, national and in-city ranks, the source period, breadcrumbs and JSON-LD, and a link that opens the same
// place on the map. Generated from web/data at build time (tools/build_web.mjs calls this), so they never go stale
// and are not committed.
//
//   node tools/build_seo.mjs [out]      writes into out (default dist/) from web/
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]);
const num = (v) => Math.round(v).toLocaleString("en-US");
const pct = (v, d = 1) => `${(v * 100).toFixed(d)}%`;
const manwon = (v) => { const n = Math.round(v), eok = Math.floor(n / 10000), rest = n % 10000; return eok ? `${eok}억${rest ? " " + num(rest) : ""}만원` : `${num(n)}만원`; };

// the figures a 시군구 page lists, in order; dir: +1 the higher the higher the rank, -1 the lower (or 0: no rank)
export const CITY_METRICS = [
  { key: "population", label: "인구", fmt: (v) => `${num(v)}명`, dir: 1 },
  { key: "density", label: "인구 밀도", fmt: (v) => `${num(v)}명/㎢`, dir: 1 },
  { key: "area_km2", label: "면적", fmt: (v) => `${v.toFixed(1)}㎢`, dir: 1 },
  { key: "pop_change_10y", label: "10년 인구 증감", fmt: (v) => `${v >= 0 ? "+" : ""}${pct(v)}`, dir: 1 },
  { key: "median_age", label: "중위연령", fmt: (v) => `${v.toFixed(1)}세`, dir: -1 },
  { key: "old_share", label: "65세 이상 비율", fmt: (v) => pct(v), dir: -1 },
  { key: "tfr", label: "합계출산율", fmt: (v) => `${v.toFixed(2)}명`, dir: 1 },
  { key: "extinction_risk", label: "인구 재생산 지표", fmt: (v) => v.toFixed(2), dir: 1 },
  { key: "grdp_per_capita_manwon", label: "1인당 지역내총생산", fmt: manwon, dir: 1 },
  { key: "wage_avg_manwon", label: "평균 임금", fmt: manwon, dir: 1 },
  { key: "jobs_total", label: "일자리(종사자)", fmt: (v) => `${num(v)}명`, dir: 1 },
  { key: "employment_rate", label: "고용률", fmt: (v) => `${v.toFixed(1)}%`, dir: 1 },
  { key: "apt_price_per_m2_manwon", label: "아파트 ㎡당 거래가", fmt: (v) => `${num(v)}만원`, dir: 1 },
  { key: "pir_years", label: "소득 대비 집값(PIR)", fmt: (v) => `${v.toFixed(1)}년`, dir: -1 },
  { key: "single_hh_share", label: "1인 가구 비율", fmt: (v) => pct(v), dir: 0 },
  { key: "apt_share", label: "아파트 사는 가구", fmt: (v) => pct(v), dir: 0 },
  { key: "doctors_per_1000", label: "인구 천 명당 의사", fmt: (v) => `${v.toFixed(2)}명`, dir: 1 },
  { key: "daycare_per_1000_kids", label: "영유아 천 명당 어린이집", fmt: (v) => `${v.toFixed(1)}곳`, dir: 1 },
  { key: "commute_transit_share", label: "대중교통 통근", fmt: (v) => pct(v), dir: 1 },
  { key: "degree_share", label: "대학 졸업 이상", fmt: (v) => pct(v), dir: 1 },
  { key: "fiscal_independence", label: "재정자립도", fmt: (v) => `${v.toFixed(1)}%`, dir: 1 },
  { key: "renter_share", label: "전월세 가구", fmt: (v) => pct(v), dir: 0 },
  { key: "er_km", label: "가장 가까운 응급실(평균)", fmt: (v) => `${v.toFixed(1)}km`, dir: -1 },
  { key: "peds_km", label: "가장 가까운 소아과(평균)", fmt: (v) => `${v.toFixed(1)}km`, dir: -1 },
  { key: "elem_change_10y", label: "초등학생 10년 증감", fmt: (v) => `${v >= 0 ? "+" : ""}${v.toFixed(1)}%`, dir: 1 },
  { key: "pm25", label: "초미세먼지(PM2.5)", fmt: (v) => `${v.toFixed(1)}㎍/㎥`, dir: -1 },
];
export const DONG_METRICS = [
  { key: "pop", label: "인구", fmt: (v) => `${num(v)}명`, dir: 1 },
  { key: "area_km2", label: "면적", fmt: (v) => `${v.toFixed(2)}㎢`, dir: 1 },
  { key: "density", label: "인구 밀도", fmt: (v) => `${num(v)}명/㎢`, dir: 1 },
  { key: "median_age", label: "중위연령", fmt: (v) => `${v.toFixed(1)}세`, dir: -1 },
  { key: "old_share", label: "65세 이상 비율", fmt: (v) => pct(v, 0), dir: -1 },
  { key: "extinction_risk", label: "인구 재생산 지표", fmt: (v) => v.toFixed(2), dir: 1 },
  { key: "jobs", label: "일자리(종사자)", fmt: (v) => `${num(v)}명`, dir: 1 },
];
const has = (v) => v != null && typeof v === "number" && !Number.isNaN(v);

// rank of every record by key: 1 = highest value when dir ≥ 0, lowest when dir < 0
export function ranksOf(recs, key, dir) {
  const xs = recs.filter((r) => has(r[key])).sort((a, b) => (dir < 0 ? a[key] - b[key] : b[key] - a[key]));
  const out = new Map(); let prev = null, rank = 0;
  xs.forEach((r, i) => { if (r[key] !== prev) rank = i + 1; prev = r[key]; out.set(r, rank); });
  return { of: (r) => out.get(r), n: xs.length };
}

function page({ base, path, title, description, crumbs, h1, lede, body, jsonld, mapHref, mapText }) {
  const url = base + path;
  const ld = [{ "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: crumbs.map(([name, p], i) => ({ "@type": "ListItem", position: i + 1, name, item: base + p })) }, ...jsonld];
  return `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${esc(url)}">
<meta property="og:type" content="article">
<meta property="og:site_name" content="칸칸대한민국">
<meta property="og:locale" content="ko_KR">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${esc(url)}">
<meta name="theme-color" content="#17222c">
<script type="application/ld+json">${JSON.stringify(ld.length === 1 ? ld[0] : ld).replace(/</g, "\\u003c")}</script>
<style>html{color-scheme:dark}body{margin:0;background:#17222c;color:#e8efe9;font:16px/1.65 Pretendard,system-ui,-apple-system,"Apple SD Gothic Neo","Malgun Gothic",sans-serif}main{max-width:46em;margin:0 auto;padding:20px 16px 48px}nav.crumbs{font-size:14px;color:#a9b8b4}nav.crumbs a{color:#a9b8b4}h1{font-size:26px;line-height:1.3;margin:8px 0 6px}h2{font-size:19px;margin:28px 0 8px}p{margin:0 0 12px}.lede{color:#c9d6d1}a{color:#9fd3c7}.cta{display:inline-block;margin:6px 0 4px;padding:10px 16px;border:1px solid #9fd3c7;border-radius:8px;text-decoration:none;font-weight:600}table{width:100%;border-collapse:collapse;font-size:15px}th,td{text-align:left;padding:7px 6px;border-bottom:1px solid #2a3c4a;vertical-align:top}td.n,th.n{text-align:right;white-space:nowrap}small,.muted{color:#a9b8b4}ul.links{columns:2;padding-left:18px}@media(min-width:640px){ul.links{columns:3}}footer{margin-top:36px;font-size:13px;color:#a9b8b4}</style>
</head>
<body>
<main>
<nav class="crumbs" aria-label="위치">${crumbs.map(([name, p], i) => (i === crumbs.length - 1 ? esc(name) : `<a href="${esc(p)}">${esc(name)}</a>`)).join(" › ")}</nav>
<h1>${esc(h1)}</h1>
<p class="lede">${esc(lede)}</p>
<p><a class="cta" href="${esc(mapHref)}">${esc(mapText)}</a></p>
${body}
<footer>통계청 KOSIS·SGIS, 국토교통부 실거래가 등 공개 자료를 가공한 참고 자료입니다 (공공누리 제1유형, 출처 표시). 공식 통계가 아니며 기준 시점은 항목마다 다릅니다. <a href="/">칸칸대한민국 지도</a> · <a href="/area/">전국 시군구 목록</a></footer>
</main>
</body>
</html>
`;
}

const table = (rows, head) => `<table><thead><tr>${head.map((h, i) => `<th${i ? ' class="n"' : ""}>${esc(h)}</th>`).join("")}</tr></thead><tbody>${rows.join("")}</tbody></table>`;

export function buildAreaPages({ web = join(ROOT, "web"), out, base }) {
  const J = (p) => JSON.parse(readFileSync(join(web, p), "utf8"));
  const site = J("site.json"), cities = J("data/cities.json"), provinces = J("data/provinces.json"), dongs = J("data/dongs.json"), vint = J("data/vintages.json");
  base = (base ?? process.env.SHARE_BASE_URL ?? site.base_url ?? "").replace(/\/+$/, "");
  const provById = Object.fromEntries(provinces.map((p) => [p.id, p]));
  const cityById = Object.fromEntries(cities.map((c) => [c.id, c]));
  for (const d of dongs) d.density = d.area_km2 > 0 ? d.pop / d.area_km2 : null;
  const cr = Object.fromEntries(CITY_METRICS.filter((m) => m.dir).map((m) => [m.key, ranksOf(cities, m.key, m.dir)]));
  const dr = Object.fromEntries(DONG_METRICS.filter((m) => m.dir).map((m) => [m.key, ranksOf(dongs, m.key, m.dir)]));
  const dongsOf = {}; for (const d of dongs) (dongsOf[d.city] ||= []).push(d);
  const inCity = {}; // in-city ranks of each 동
  for (const [cid, ds] of Object.entries(dongsOf)) inCity[cid] = Object.fromEntries(DONG_METRICS.filter((m) => m.dir).map((m) => [m.key, ranksOf(ds, m.key, m.dir)]));
  const write = (p, html) => { const f = join(out, p, "index.html"); mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, html); };
  const locs = ["/area/"];
  const period = (k) => (vint[k] ? ` <small>(${esc(vint[k])})</small>` : "");

  // ---- 시군구 ----
  for (const c of cities) {
    const p = provById[c.province], path = `/area/${c.id}/`;
    const rows = CITY_METRICS.filter((m) => has(c[m.key])).map((m) => {
      const r = cr[m.key]?.of(c);
      return `<tr><td>${esc(m.label)}${period(m.key)}</td><td class="n">${esc(m.fmt(c[m.key]))}</td><td class="n">${r ? `${r}위 <small>/ ${cr[m.key].n}</small>` : "–"}</td></tr>`;
    });
    // the three figures where the city stands out most (best ranks), for the opening line
    const top = CITY_METRICS.filter((m) => m.dir && has(c[m.key]) && cr[m.key].of(c)).map((m) => [m, cr[m.key].of(c)]).sort((a, b) => a[1] - b[1]).slice(0, 3);
    const lede = `${c.name}의 인구는 ${num(c.population)}명으로 전국 시·군·구 ${cities.length}곳 가운데 ${cr.population.of(c)}위다.${top.length ? ` 눈에 띄는 순위는 ${top.map(([m, r]) => `${m.label} ${r}위`).join(", ")}.` : ""}`;
    const ds = (dongsOf[c.id] || []).slice().sort((a, b) => (b.pop || 0) - (a.pop || 0));
    const dongRows = ds.map((d) => `<tr><td><a href="/area/${c.id}/${d.code}/">${esc(d.name)}</a></td><td class="n">${has(d.pop) ? num(d.pop) : "–"}</td><td class="n">${has(d.median_age) ? d.median_age.toFixed(1) : "–"}</td><td class="n">${has(d.old_share) ? pct(d.old_share, 0) : "–"}</td><td class="n">${has(d.jobs) ? num(d.jobs) : "–"}</td></tr>`);
    const sibs = cities.filter((x) => x.province === c.province && x.id !== c.id).sort((a, b) => b.population - a.population);
    const body = `<h2>주요 통계와 전국 순위</h2>
${table(rows, ["항목", "값", "전국 순위"])}
<p class="muted">순위는 값이 있는 시·군·구끼리 매겼다. 중위연령·고령 비율·PIR 은 낮을수록 앞 순위.</p>
${ds.length ? `<h2>행정동 ${ds.length}곳</h2>
${table(dongRows, ["동", "인구", "중위연령", "고령 비율", "일자리"])}` : ""}
${sibs.length ? `<h2>${esc(p?.name || "")}의 다른 시·군·구</h2>
<ul class="links">${sibs.map((x) => `<li><a href="/area/${x.id}/">${esc(x.name)}</a></li>`).join("")}</ul>` : ""}`;
    const jsonld = [{ "@context": "https://schema.org", "@type": "AdministrativeArea", name: c.name, url: base + path, containedInPlace: p ? { "@type": "AdministrativeArea", name: p.name } : undefined,
      additionalProperty: CITY_METRICS.filter((m) => has(c[m.key])).slice(0, 12).map((m) => ({ "@type": "PropertyValue", name: m.label, value: m.fmt(c[m.key]) })) }];
    write(path, page({ base, path, title: `${c.name} 인구·집값·일자리 통계와 전국 순위 — ${site.name}`, description: lede.slice(0, 155), crumbs: [["전국", "/area/"], [p?.name || "", `/area/#p${c.province}`], [c.name, path]],
      h1: `${c.name} 통계`, lede, body, jsonld, mapHref: `/#l=terrain&c=${c.id}`, mapText: `지도에서 ${c.name} 보기` }));
    locs.push(path);

    // ---- 행정동 ----
    for (const d of ds) {
      const dpath = `/area/${c.id}/${d.code}/`, ic = inCity[c.id];
      const drows = DONG_METRICS.filter((m) => has(d[m.key])).map((m) => {
        const r = dr[m.key]?.of(d), rc = ic[m.key]?.of(d);
        return `<tr><td>${esc(m.label)}</td><td class="n">${esc(m.fmt(d[m.key]))}</td><td class="n">${rc ? `${rc}위 <small>/ ${ic[m.key].n}</small>` : "–"}</td><td class="n">${r ? `${r}위 <small>/ ${dr[m.key].n}</small>` : "–"}</td></tr>`;
      });
      const dl = `${c.name} ${d.name}의 인구는 ${has(d.pop) ? num(d.pop) + "명" : "알 수 없음"}${ic.pop?.of(d) ? `으로 ${c.short || c.name} 행정동 ${ic.pop.n}곳 가운데 ${ic.pop.of(d)}위` : ""}${has(d.median_age) ? `, 중위연령은 ${d.median_age.toFixed(1)}세` : ""}다.`;
      const dbody = `<h2>주요 통계</h2>
${table(drows, ["항목", "값", `${c.short || c.name} 안 순위`, "전국 순위"])}
<p class="muted">전국 순위는 행정동 ${dongs.length.toLocaleString("en-US")}곳 기준이고, 중위연령·고령 비율은 낮을수록 앞 순위. 인구가 적은 동은 지표가 크게 움직인다. 일자리는 그 동에 있는 사업체 종사자 수.</p>
<h2>${esc(c.name)}의 다른 동</h2>
<ul class="links">${ds.filter((x) => x !== d).map((x) => `<li><a href="/area/${c.id}/${x.code}/">${esc(x.name)}</a></li>`).join("")}</ul>
<p><a href="/area/${c.id}/">${esc(c.name)} 전체 통계</a></p>`;
      const djsonld = [{ "@context": "https://schema.org", "@type": "AdministrativeArea", name: `${c.name} ${d.name}`, identifier: d.code, url: base + dpath,
        containedInPlace: { "@type": "AdministrativeArea", name: c.name, url: base + path },
        additionalProperty: DONG_METRICS.filter((m) => has(d[m.key])).map((m) => ({ "@type": "PropertyValue", name: m.label, value: m.fmt(d[m.key]) })) }];
      write(dpath, page({ base, path: dpath, title: `${c.name} ${d.name} 인구·나이·일자리 — ${site.name}`, description: dl.slice(0, 155),
        crumbs: [["전국", "/area/"], [p?.name || "", `/area/#p${c.province}`], [c.name, path], [d.name, dpath]], h1: `${c.name} ${d.name}`, lede: dl, body: dbody, jsonld: djsonld,
        mapHref: `/#l=terrain&c=${c.id}&d=${d.code}`, mapText: `지도에서 ${d.name} 보기` }));
      locs.push(dpath);
    }
  }

  // ---- index ----
  const idxBody = provinces.slice().sort((a, b) => a.id.localeCompare(b.id)).map((p) => `<h2 id="p${esc(p.id)}">${esc(p.name)}</h2>
<ul class="links">${cities.filter((c) => c.province === p.id).sort((a, b) => a.name.localeCompare(b.name, "ko")).map((c) => `<li><a href="/area/${c.id}/">${esc(c.name)}</a></li>`).join("")}</ul>`).join("\n");
  write("/area/", page({ base, path: "/area/", title: `전국 시·군·구 ${cities.length}곳 통계 — ${site.name}`, description: `시도별 시·군·구 ${cities.length}곳과 행정동 ${dongs.length.toLocaleString("en-US")}곳의 인구·나이·일자리·집값 통계와 전국 순위.`,
    crumbs: [["전국", "/area/"]], h1: `전국 시·군·구 ${cities.length}곳`, lede: `이름을 누르면 그 시·군·구의 통계와 전국 순위, 행정동 목록이 나온다.`, body: idxBody, jsonld: [], mapHref: "/", mapText: "전국 지도 보기" }));

  writeFileSync(join(out, "sitemap-areas.xml"), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${locs.map((l) => `  <url><loc>${esc(base + l)}</loc></url>`).join("\n")}\n</urlset>\n`);
  return { pages: locs.length, cities: cities.length, dongs: dongs.length };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const out = resolve(process.argv[2] || join(ROOT, "dist"));
  const r = buildAreaPages({ out });
  console.log(`area pages: ${r.pages} (${r.cities} 시군구, ${r.dongs} 행정동) → ${out}`);
}
