/* 칸칸대한민국 실사진·근거 수집기 (브라우저에서 실행)
 *
 * 왜 브라우저인가: khs.go.kr · data.go.kr · 시군구 누리집은 해외(클라우드) IP를 TLS 단계에서 끊고, Wikimedia API 는
 * 공용 클라우드 IP에 429 를 준다. 그래서 한국에 있는 Chrome 탭에서, 각 사이트와 같은 출처(same-origin)로 공식 API 를
 * 부른다. 사진은 탭 안에서 WebP(긴 변 480px)로 줄여 base64 로 담고, 결과는 JSON 묶음 파일로 내려받는다.
 * 클라우드 쪽 scripts/media/ingest.py 가 그 묶음을 읽어 web/media/*.webp 와 data/media/*.parquet|csv 를 만든다.
 *
 * 쓰는 법 (Chrome 개발자 도구 콘솔, 또는 Claude in Chrome 의 javascript 실행):
 *   1) 탭을 연다:  https://www.khs.go.kr/robots.txt          (국가유산청)
 *   2) 붙여넣기:   eval(await (await fetch('https://raw.githubusercontent.com/seolcoding/civ-style-korean-map/dev/scripts/media/collect.js')).text())
 *                  (CSP 로 eval 이 막히면 이 파일 내용을 그대로 붙여넣는다)
 *   3) await KK.load();  await KK.khs();  KK.save('khs')
 *   4) 탭을 https://commons.wikimedia.org/robots.txt 로 옮겨 1~2 반복 후
 *      await KK.load();  await KK.commons();  KK.save('commons')
 *   5) 시군구 누리집 확인: await KK.load(); await KK.pagesAll()  (출처 주소마다 그 사이트 탭으로 옮겨 다니며 확인한다.
 *      Claude in Chrome 에서는 KK.pagesPlan() 으로 사이트 목록을 받아 사이트마다 KK.pages(origin) 를 부른다.)
 *   6) TourAPI(키가 있을 때): https://apis.data.go.kr 탭에서 await KK.tour('<Encoding 키>'); KK.save('tour')
 *      키는 결과 파일에 남기지 않는다.
 *
 * 각 단계는 이미 받은 장소를 건너뛰므로(KK.res 에 쌓임) 중간에 끊겨도 다시 부르면 이어서 한다.
 */
(() => {
  const BRANCH = (window.KK_BRANCH || 'dev');
  const RAW = `https://raw.githubusercontent.com/seolcoding/civ-style-korean-map/${BRANCH}/scripts/media/targets.json`;
  const KK = (window.KK = window.KK || { res: {}, log: [] });
  const now = () => new Date().toISOString();
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const rec = (pid) => (KK.res[pid] = KK.res[pid] || { pid, photos: [], facts: [], checks: [] });

  KK.load = async () => {
    const d = await fetch(RAW + '?t=' + Date.now()).then((r) => r.json());
    KK.targets = d.rows;
    return KK.targets.length;
  };

  async function pool(items, n, fn) {
    let i = 0, done = 0;
    const work = async () => {
      while (i < items.length) {
        const it = items[i++];
        try { await fn(it); } catch (e) { KK.log.push([it.pid, String(e).slice(0, 200)]); }
        if (++done % 50 === 0) console.log(`[KK] ${done}/${items.length}`);
      }
    };
    await Promise.all(Array.from({ length: n }, work));
  }

  // 사진을 탭 안에서 줄인다. blob 은 같은 출처 fetch 또는 CORS 허용(upload.wikimedia.org)으로 받은 것.
  async function webp(blob, max = 480, q = 0.7) {
    const bm = await createImageBitmap(blob);
    const s = Math.min(1, max / Math.max(bm.width, bm.height));
    const c = new OffscreenCanvas(Math.round(bm.width * s), Math.round(bm.height * s));
    c.getContext('2d').drawImage(bm, 0, 0, c.width, c.height);
    const out = await c.convertToBlob({ type: 'image/webp', quality: q });
    const b64 = await new Promise((r) => { const f = new FileReader(); f.onload = () => r(f.result.split(',')[1]); f.readAsDataURL(out); });
    return { webp: b64, w: c.width, h: c.height, src_w: bm.width, src_h: bm.height };
  }

  const xml = (t) => new DOMParser().parseFromString(t, 'text/xml');
  const tx = (n, sel) => (n.querySelector(sel)?.textContent || '').trim();

  // ---------------------------------------------------------------- 국가유산청 (https://www.khs.go.kr 탭에서)
  // imageNuri: A 제1유형, B 제2유형, C 제3유형, D 제4유형, E 제0유형, F AI 학습 허용 (khs.go.kr 활용정보 pbinfo3_0202).
  // 출처표시만 요구하는 A(제1유형)와 E(제0유형) 사진만 쓴다.
  const NURI = { A: 'KOGL-1', B: 'KOGL-2', C: 'KOGL-3', D: 'KOGL-4', E: 'KOGL-0' };
  KK.khs = async ({ conc = 4, redo = false } = {}) => {
    if (location.hostname !== 'www.khs.go.kr') throw new Error('khs.go.kr 탭에서 실행');
    const todo = KK.targets.filter((t) => t.khs && (redo || !KK.res[t.pid]?.khs_done));
    await pool(todo, conc, async (t) => {
      const [kd, asno, ctcd] = t.khs;
      const q = `ccbaKdcd=${kd}&ccbaAsno=${asno}&ccbaCtcd=${ctcd}`;
      const page = `https://www.heritage.go.kr/heri/cul/culSelectDetail.do?ccbaKdcd=${kd}&ccbaAsno=${asno.slice(2, 10)}&ccbaCtcd=${ctcd}`;
      const r = rec(t.pid);
      const d = xml(await fetch(`/cha/SearchKindOpenapiDt.do?${q}`).then((x) => x.text()));
      const it = d.querySelector('item');
      if (it) {
        const F = { ccmaName: '종목', ccbaAsdt: '지정일', ccbaLcad: '소재지', ccceName: '시대', ccbaPoss: '소유자',
          ccbaAdmin: '관리자', ccbaQuan: '수량·면적', content: '설명' };
        const cls = ['gcodeName', 'bcodeName', 'mcodeName', 'scodeName'].map((k) => tx(it, k)).filter(Boolean).join(' / ');
        r.facts = r.facts.filter((f) => f.source !== 'khs');
        for (const [k, label] of Object.entries(F)) {
          const v = tx(it, k);
          if (v) r.facts.push({ field: label, value: v, source: 'khs', source_name: '국가유산청 국가유산검색 오픈API', source_url: page, license: 'KOGL-1', retrieved: now() });
        }
        if (cls) r.facts.push({ field: '분류', value: cls, source: 'khs', source_name: '국가유산청 국가유산검색 오픈API', source_url: page, license: 'KOGL-1', retrieved: now() });
        r.khs_name = tx(it, 'ccbaMnm1');
      }
      const im = await fetch(`/cha/SearchImageOpenapi.do?${q}`).then((x) => x.text());
      // 한 item 안에 sn/imageNuri/imageUrl/ccimDesc 가 되풀이되므로 순서대로 묶는다
      const imgs = [...im.matchAll(/<sn>(\d+)<\/sn>\s*<imageNuri>([^<]*)<\/imageNuri>\s*<imageUrl>([^<]*)<\/imageUrl>\s*<ccimDesc>([\s\S]*?)<\/ccimDesc>/g)]
        .map((m) => ({ sn: +m[1], nuri: m[2].trim(), url: m[3].trim(), desc: m[4].replace(/<!\[CDATA\[|\]\]>/g, '').trim() }));
      r.khs_images = imgs.length;
      r.khs_nuri = [...new Set(imgs.map((x) => x.nuri))].join(',');
      // 제1·0유형 중 첫 장, 옛 사진(괄호 안 연도가 1980 이전)보다는 최근 사진을 앞세운다
      const ok = imgs.filter((x) => /^[AE]/.test(x.nuri));
      const yr = (x) => +((x.desc.match(/\((\d{4})/) || [])[1] || 2000);
      ok.sort((a, b) => (yr(a) < 1980) - (yr(b) < 1980) || a.sn - b.sn);
      // 첫 후보가 끊기거나 깨진 파일이면 다음 후보(최대 4장, 두 번씩)
      for (const pick of ok.slice(0, 4)) {
        if (r.photos.some((p) => p.source === 'khs')) break;
        const path = pick.url.replace(/^https?:\/\/[^/]+/, '');
        for (let a = 0; a < 2; a++) {
          try {
            const blob = await fetch(path).then((x) => { if (!x.ok) throw new Error('img ' + x.status); return x.blob(); });
            r.photos.push({ source: 'khs', source_name: '국가유산청', file_url: pick.url.replace(/^http:/, 'https:'), page_url: page,
              caption: pick.desc, license: NURI[pick.nuri[0]], author: '국가유산청', retrieved: now(), ...(await webp(blob)) });
            break;
          } catch (e) { await sleep(800); }
        }
      }
      r.khs_done = true;
      await sleep(150);
    });
    return { done: todo.length, errors: KK.log.length };
  };

  // ---------------------------------------------------------------- Wikimedia Commons + 한국어 위키백과 (https://commons.wikimedia.org 탭에서)
  const FREE = /^(CC0|Public domain|PD|CC BY(-SA)? [\d.]+|CC BY(-SA)?|KOGL Type 1|GFDL|Attribution|FAL)/i;
  const strip = (h) => (h || '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
  KK.commons = async ({ redo = false } = {}) => {
    if (location.hostname !== 'commons.wikimedia.org') throw new Error('commons.wikimedia.org 탭에서 실행');
    const todo = KK.targets.filter((t) => t.wd?.img && (redo || !KK.res[t.pid]?.commons_done));
    for (let i = 0; i < todo.length; i += 40) {
      const chunk = todo.slice(i, i + 40);
      const titles = chunk.map((t) => 'File:' + t.wd.img);
      const u = `/w/api.php?action=query&format=json&formatversion=2&prop=imageinfo&iiprop=url|extmetadata|size&iiurlwidth=500&titles=${encodeURIComponent(titles.join('|'))}`;
      const j = await fetch(u).then((x) => x.json());
      const norm = Object.fromEntries((j.query?.normalized || []).map((n) => [n.to, n.from]));
      const by = {};
      for (const p of j.query?.pages || []) by[norm[p.title] || p.title] = p;
      await pool(chunk, 4, async (t) => {
        const r = rec(t.pid);
        const p = by['File:' + t.wd.img];
        const ii = p?.imageinfo?.[0];
        r.commons_done = true;
        if (!ii) return;
        const m = ii.extmetadata || {};
        const lic = strip(m.LicenseShortName?.value);
        r.commons_license = lic;
        if (!FREE.test(lic) || r.photos.some((x) => x.source === 'commons')) return;
        const blob = await fetch(ii.thumburl || ii.url).then((x) => { if (!x.ok) throw new Error('thumb ' + x.status); return x.blob(); });
        r.photos.push({ source: 'commons', source_name: 'Wikimedia Commons', file_url: ii.url, page_url: ii.descriptionurl,
          caption: strip(m.ImageDescription?.value).slice(0, 300), license: lic, license_url: m.LicenseUrl?.value || '',
          author: strip(m.Artist?.value).slice(0, 200), credit: strip(m.Credit?.value).slice(0, 200), wikidata: t.wd.qid,
          retrieved: now(), ...(await webp(blob)) });
      });
      await sleep(300);
    }
    // 위키백과 첫 문단(CC BY-SA 4.0): 사실 확인의 보조 근거
    const wk = KK.targets.filter((t) => t.wd?.kowiki && (redo || !KK.res[t.pid]?.wiki_done));
    for (let i = 0; i < wk.length; i += 20) {
      const chunk = wk.slice(i, i + 20);
      const u = `https://ko.wikipedia.org/w/api.php?origin=*&action=query&format=json&formatversion=2&redirects=1&prop=extracts|coordinates&exintro=1&explaintext=1&exsentences=3&titles=${encodeURIComponent(chunk.map((t) => t.wd.kowiki.replace(/_/g, ' ')).join('|'))}`;
      const j = await fetch(u).then((x) => x.json());
      const back = {};
      for (const n of [...(j.query?.normalized || []), ...(j.query?.redirects || [])]) back[n.to] = back[n.from] || n.from;
      for (const p of j.query?.pages || []) {
        const want = back[p.title] || p.title;
        for (const t of chunk.filter((t) => t.wd.kowiki.replace(/_/g, ' ') === want || t.wd.kowiki.replace(/_/g, ' ') === p.title)) {
          const r = rec(t.pid);
          r.wiki_done = true;
          if (!p.extract) continue;
          r.facts = r.facts.filter((f) => f.source !== 'kowiki');
          const url = 'https://ko.wikipedia.org/wiki/' + encodeURIComponent(p.title.replace(/ /g, '_'));
          r.facts.push({ field: '설명', value: p.extract.slice(0, 600), source: 'kowiki', source_name: '한국어 위키백과', source_url: url, license: 'CC BY-SA 4.0', retrieved: now() });
          if (p.coordinates?.[0]) r.facts.push({ field: '좌표', value: `${p.coordinates[0].lat},${p.coordinates[0].lon}`, source: 'kowiki', source_name: '한국어 위키백과', source_url: url, license: 'CC BY-SA 4.0', retrieved: now() });
        }
      }
      for (const t of chunk) rec(t.pid).wiki_done = true;
      await sleep(300);
    }
    return { photos: Object.values(KK.res).filter((r) => r.photos.some((p) => p.source === 'commons')).length, errors: KK.log.length };
  };

  // ---------------------------------------------------------------- 시군구 누리집 확인 (출처 주소의 사이트 탭에서)
  // 장소 이름이 출처 페이지 본문에 실제로 나오는지 보고, 나오면 그 앞뒤 짧은 구절을 근거로 남긴다.
  const key = (s) => (s || '').replace(/\(.*?\)|[\s·\-]/g, '');
  KK.pagesPlan = () => {
    const by = {};
    for (const t of KK.targets) if (t.src && !KK.res[t.pid]?.page_done) { const o = new URL(t.src).origin; (by[o] = by[o] || []).push(t.pid); }
    return by;
  };
  KK.pages = async (origin = location.origin, cache = {}) => {
    const todo = KK.targets.filter((t) => t.src && new URL(t.src).origin === origin && !KK.res[t.pid]?.page_done);
    for (const t of todo) {
      const r = rec(t.pid);
      let text = cache[t.src];
      try {
        if (text === undefined) {
          const res = await fetch(t.src, { credentials: 'omit' });
          const buf = await res.arrayBuffer();
          const ct = res.headers.get('content-type') || '';
          let enc = (ct.match(/charset=([\w-]+)/i) || [])[1];
          let h = new TextDecoder(enc || 'utf-8').decode(buf);
          const meta = h.match(/<meta[^>]+charset=["']?([\w-]+)/i);
          if (!enc && meta && !/utf-?8/i.test(meta[1])) h = new TextDecoder(meta[1]).decode(buf);
          text = cache[t.src] = res.ok ? h.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;|&#160;/g, ' ').replace(/\s+/g, ' ') : '';
          await sleep(400);
        }
        const nm = key(t.name), flat = key(text);
        const town = (t.city || '').split(' ').pop().replace(/(특별자치)?[시군구]$/, '');
        const alt = nm.startsWith(town) ? nm.slice(town.length) : nm;
        const hit = flat.includes(nm) || (alt.length >= 3 && flat.includes(alt));
        let snip = '';
        if (hit) { const i = text.indexOf(t.name) >= 0 ? text.indexOf(t.name) : text.indexOf(alt); if (i >= 0) snip = text.slice(Math.max(0, i - 30), i + 90).trim(); }
        r.checks = r.checks.filter((c) => c.source !== 'municipal');
        r.checks.push({ source: 'municipal', url: t.src, found: hit, snippet: snip, empty: !text, retrieved: now() });
      } catch (e) {
        r.checks.push({ source: 'municipal', url: t.src, found: false, error: String(e).slice(0, 120), retrieved: now() });
      }
      r.page_done = true;
    }
    return todo.length;
  };

  // 사이트 사이를 혼자 옮겨 다니는 판: 지금 탭에서 KK.step() 을 부르면 이 사이트의 장소를 확인하고, 결과를 주소의
  // window.name 에 실어 다음 사이트로 옮겨 간다. 다음 사이트에서 다시 KK.step().
  // 50곳마다, 그리고 끝에서 지금까지의 결과를 kk_media_pages_*.json 으로 내려받는다.
  KK.step = async () => {
    await new Promise((r) => (document.readyState === 'complete' ? r() : addEventListener('load', r, { once: true })));
    if (!KK.targets) await KK.load();
    const origins = [...new Set(KK.targets.filter((t) => t.src).map((t) => new URL(t.src).origin))].sort();
    // 상태는 window.name 에 싣는다: 탭이 다른 사이트로 옮겨 가도 남고, 서버로 보내지지 않는다
    const m = window.name.startsWith('KKS:');
    const st = m ? JSON.parse(window.name.slice(4)) : { i: 0, out: [] };
    if (st.i >= origins.length) return 'done';
    const want = origins[st.i];
    if (!m) st.i = -1; // 처음 부를 땐 어느 페이지에 있든 확인 없이 첫 사이트로 출발
    const list = st.i < 0 ? [] : KK.targets.filter((t) => t.src && new URL(t.src).origin === want);
    if (list.length) {
        // 이 탭에 열린 페이지가 첫 출처 페이지다(리다이렉트됐어도). 그려진 본문을 그대로 쓰고, 같은 사이트의 다른 페이지는 fetch.
    const first = list[0].src.split('#')[0];
    const shown = document.body ? document.body.innerText.replace(/\s+/g, ' ') : '';
    await KK.pages(want, { [list[0].src]: shown });
    for (const t of list) {
      const c = (KK.res[t.pid]?.checks || []).find((c) => c.source === 'municipal') || {};
      const moved = location.origin !== want && t.src.split('#')[0] !== first ? ' (redirected to ' + location.origin + ')' : '';
      st.out.push([t.pid, c.found ? 1 : 0, c.snippet || '', (c.error || (c.empty ? 'empty page' : '')) + moved]);
    }
    }
    st.i++;
    // 다음 사이트가 아예 열리지 않으면(접속 거부, 인증서 오류) 탭이 오류 페이지에 갇히므로 미리 찔러 보고 건너뛴다
    while (st.i < origins.length) {
      const nx = KK.targets.find((t) => t.src && new URL(t.src).origin === origins[st.i]).src.replace(/^http:/, 'https:');
      // 이 페이지의 CSP 가 fetch 를 막은 것이면 사이트 문제가 아니므로 열어 본다
      let csp = false;
      const on = () => { csp = true; };
      document.addEventListener('securitypolicyviolation', on);
      const ok = await Promise.race([fetch(nx, { mode: 'no-cors' }).then(() => true, () => false), sleep(12000).then(() => false)]);
      await sleep(50);
      document.removeEventListener('securitypolicyviolation', on);
      if (ok || csp) break;
      for (const t of KK.targets.filter((t) => t.src && new URL(t.src).origin === origins[st.i])) st.out.push([t.pid, 0, '', 'site unreachable']);
      st.i++;
    }
    const dump = (tag) => {
      KK.res = {};
      for (const [pid, found, snippet, error] of st.out) {
        const t = KK.targets.find((x) => x.pid === pid);
        KK.res[pid] = { pid, photos: [], facts: [], checks: [{ source: 'municipal', url: t.src, found: !!found, snippet, error, retrieved: now() }] };
      }
      return KK.save('pages' + tag);
    };
    if ((st.i % 50 === 0 && st.i > 0) || st.i >= origins.length) dump(st.i >= origins.length ? '' : '_part' + st.i);
    if (st.i >= origins.length) { window.name = ''; return 'done ' + st.out.length; }
    const next = KK.targets.find((t) => t.src && new URL(t.src).origin === origins[st.i]).src.split('#')[0].replace(/^http:/, 'https:');
    window.name = 'KKS:' + JSON.stringify(st);
    setTimeout(() => (location.href = next), 50);
    return `${st.i}/${origins.length}`;
  };

  // ---------------------------------------------------------------- 한국관광공사 TourAPI 4.0 (https://apis.data.go.kr 탭에서, 키 필요)
  // KorService2: searchKeyword2 로 이름 검색 → 같은 시군구·3 km 안의 첫 결과 → detailCommon2(개요) · detailImage2(사진, 공공누리 유형 포함)
  KK.tour = async (serviceKey, { redo = false, groups = ['landmark', 'local'] } = {}) => {
    if (location.hostname !== 'apis.data.go.kr') throw new Error('apis.data.go.kr 탭에서 실행');
    const base = '/B551011/KorService2';
    const q = (op, p) => fetch(`${base}/${op}?serviceKey=${serviceKey}&MobileOS=ETC&MobileApp=civmap&_type=json&${p}`).then((x) => x.json());
    const items = (j) => { const v = j?.response?.body?.items?.item; return Array.isArray(v) ? v : v ? [v] : []; };
    const km = (a, b) => Math.hypot((a.lat - b.lat) * 111, (a.lon - b.lon) * 111 * Math.cos((a.lat * Math.PI) / 180));
    const todo = KK.targets.filter((t) => groups.includes(t.group) && (redo || !KK.res[t.pid]?.tour_done));
    await pool(todo, 3, async (t) => {
      const r = rec(t.pid);
      const town = (t.city || '').split(' ').pop().replace(/(특별자치)?[시군구]$/, '');
      const word = t.name.startsWith(town + ' ') ? t.name.slice(town.length + 1) : t.name;
      const hits = items(await q('searchKeyword2', `numOfRows=20&pageNo=1&arrange=A&keyword=${encodeURIComponent(word)}`))
        .map((h) => ({ ...h, lat: +h.mapy, lon: +h.mapx })).filter((h) => h.lat && km(t, h) < 3);
      r.tour_done = true;
      const h = hits.sort((a, b) => km(t, a) - km(t, b))[0];
      if (!h) return;
      r.tour = { contentid: h.contentid, title: h.title, km: +km(t, h).toFixed(2) };
      const page = `https://korean.visitkorea.or.kr/detail/ms_detail.do?cotid=${h.contentid}`;
      const c = items(await q('detailCommon2', `contentId=${h.contentid}`))[0];
      r.facts = r.facts.filter((f) => f.source !== 'tour');
      const put = (field, value) => value && r.facts.push({ field, value: String(value).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim(), source: 'tour', source_name: '한국관광공사 TourAPI', source_url: page, license: 'KOGL-1', retrieved: now() });
      put('설명', c?.overview); put('소재지', [h.addr1, h.addr2].filter(Boolean).join(' ')); put('누리집', c?.homepage);
      const im = items(await q('detailImage2', `contentId=${h.contentid}&imageYN=Y`));
      const cands = [{ originimgurl: h.firstimage, cpyrhtDivCd: h.cpyrhtDivCd }, ...im].filter((x) => x.originimgurl);
      const pick = cands.find((x) => /Type1/i.test(x.cpyrhtDivCd || ''));
      if (pick && !r.photos.some((p) => p.source === 'tour')) {
        const blob = await fetch(pick.originimgurl.replace(/^http:/, 'https:')).then((x) => x.blob()).catch(() => null);
        if (blob) r.photos.push({ source: 'tour', source_name: '한국관광공사', file_url: pick.originimgurl, page_url: page, caption: pick.imgname || h.title,
          license: 'KOGL-1', author: '한국관광공사', retrieved: now(), ...(await webp(blob)) });
      }
    });
    return { done: todo.length, errors: KK.log.length };
  };

  // ---------------------------------------------------------------- 내려받기
  KK.save = (name, { pids } = {}) => {
    const rows = Object.values(KK.res).filter((r) => !pids || pids.includes(r.pid));
    const blob = new Blob([JSON.stringify({ stage: name, saved: now(), host: location.hostname, rows, log: KK.log })], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `kk_media_${name}_${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '')}.json`;
    document.body.appendChild(a); a.click(); a.remove();
    return { file: a.download, rows: rows.length, mb: +(blob.size / 1e6).toFixed(1) };
  };
  KK.stats = () => {
    const v = Object.values(KK.res);
    const by = {};
    for (const r of v) for (const p of r.photos) by[p.source] = (by[p.source] || 0) + 1;
    return { places: v.length, photos: by, facts: v.reduce((s, r) => s + r.facts.length, 0), errors: KK.log.length };
  };
  return 'KK ready';
})();
