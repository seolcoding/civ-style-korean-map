// Keyboard shortcuts and the help dialog that lists them.
// initHelp({ keys }) takes rows of { keys: ["[", "]"], label, when?, run(e) → handled? } grouped under headings.
export function initHelp({ groups, button, foot = "" }) {
  const dlg = document.createElement("dialog");
  dlg.id = "help-dialog"; dlg.className = "sheet"; dlg.setAttribute("aria-labelledby", "dlg-help-t");
  dlg.innerHTML = `<header class="dlg-head"><h2 id="dlg-help-t" tabindex="-1" autofocus>단축키</h2><form method="dialog"><button class="icon-btn" aria-label="닫기"></button></form></header><div class="dlg-body"><p class="dlg-lede">입력란에 글을 쓰는 동안에는 단축키가 듣지 않는다.</p>
    ${groups.map((g) => `<h3>${g.title}</h3><dl>${g.rows.map((r) => `<div><dt>${r.show.map((k) => `<kbd>${k}</kbd>`).join(r.sep || " ")}</dt><dd>${r.label}</dd></div>`).join("")}</dl>`).join("")}
${foot ? `<p class="dlg-foot muted">${foot}</p>` : ""}</div>`;
  document.body.append(dlg);
  dlg.addEventListener("click", (e) => { if (e.target === dlg) dlg.close(); });
  const open = () => { if (!dlg.open) dlg.showModal(); };
  button?.addEventListener("click", open);

  const byKey = new Map();
  for (const g of groups) for (const r of g.rows) for (const k of r.keys || []) byKey.set(k, r);
  const TEXT = /^(text|search|number|email|url|tel|password|date|time|)$/;
  window.addEventListener("keydown", (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
    if (document.querySelector("dialog[open]")) return; // dialogs keep their own keys (Esc closes them)
    const t = e.target, tag = t?.tagName;
    if (t?.isContentEditable || tag === "TEXTAREA" || tag === "SELECT" || (tag === "INPUT" && TEXT.test(t.type || ""))) return;
    if (tag === "INPUT" && t.type === "range" && e.key.startsWith("Arrow")) return;
    if ((tag === "BUTTON" || tag === "SUMMARY" || tag === "A" || tag === "INPUT") && (e.key === " " || e.key === "Enter")) return;
    if (e.key === "?") { e.preventDefault(); open(); return; }
    const r = byKey.get(e.key);
    if (r && r.run(e) !== false) e.preventDefault();
  });
  return { open };
}
