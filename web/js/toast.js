// A short status line at the bottom of the screen (copied, could not load, …), read out by screen readers.
let el = null, timer = 0;
export function toast(msg) {
  if (!el) {
    el = document.createElement("div");
    el.id = "toast"; el.setAttribute("role", "status"); el.setAttribute("aria-live", "polite"); el.hidden = true;
    document.body.append(el);
  }
  el.textContent = msg; el.hidden = false; clearTimeout(timer); timer = setTimeout(() => { el.hidden = true; }, 2200);
}
