// The service's name, tagline and legal lines live in site.json (the name is a working title that the owner may
// change there). Nothing else in the app spells the name out; until the file arrives the page <title> stands in.
export const SITE = { name: (document.title.split(" — ")[0] || "").trim(), tagline: "", description: "", base_url: "", disclaimer: "", not_affiliated: "", license_note: "", logo_note: "", report_url: "",
  credits: null, contact_url: "", contact_email: "", contact_note: "", donate_url: "", donate_note: "" };
export const siteReady = fetch("site.json").then((r) => (r.ok ? r.json() : null)).then((j) => { if (j) Object.assign(SITE, j); return SITE; }).catch(() => SITE);
// one line naming the sources, for the footer and the 정보 dialog
export const ATTRIBUTION = "통계청 KOSIS·SGIS (공공누리 제1유형), 한국은행 ECOS, 행정안전부, 국토교통부, 국가유산청, © OpenStreetMap 기여자";
