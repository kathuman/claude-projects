// Neural Flight Lab — info bubbles. Resting the pointer on a [data-info] section shows its bubble; the section's i
// button does the same by click, touch or keyboard. The bubble stays while the pointer is on it, so its link can be used.
import { INFO } from "./info.js?v=0.4.0";
const ABOUT = "about.html", WAIT = 450, GRACE = 350;

export function bubbles(getMode) {
  const b = document.createElement("div"); b.className = "bubble"; b.id = "bubble"; b.hidden = true; b.setAttribute("role", "dialog");
  document.body.append(b);
  let on = true, open = null, pinned = false, timer = 0;
  try { on = localStorage.getItem("nfl-tips") !== "off"; } catch { /* private window */ }

  const button = (sec) => sec.querySelector(".i");
  function hide() { clearTimeout(timer); if (open) button(open).setAttribute("aria-expanded", "false"); open = null; pinned = false; b.hidden = true; }
  function show(sec, pin) {
    hide(); open = sec; pinned = pin;
    const [title, text, id] = INFO[sec.dataset.info], h = document.createElement("b"), p = document.createElement("p"), a = document.createElement("a");
    h.textContent = title; p.textContent = typeof text === "string" ? text : text[getMode()] ?? text.pend;
    a.href = ABOUT + "#" + id; a.target = "_blank"; a.rel = "noopener"; a.textContent = "More about this →";
    b.replaceChildren(h, p, a); b.setAttribute("aria-label", title); b.hidden = false;
    button(sec).setAttribute("aria-expanded", "true"); place(sec);
  }
  // beside the control rail; above a panel, or below it, or over the edge with more room
  function place(sec) {
    const s = sec.getBoundingClientRect(), w = b.offsetWidth, h = b.offsetHeight, W = document.documentElement.clientWidth, H = innerHeight, m = 8;
    let x, y;
    if (sec.closest(".rail") && s.right + w + 24 < W) { x = s.right + 10; y = s.top; }
    else { x = Math.min(s.left + 10, W - w - 12); y = s.top - h - m > 0 ? s.top - h - m : s.bottom + h + m < H ? s.bottom + m : s.top + m; }
    b.style.left = Math.max(12, Math.min(x, W - w - 12)) + "px"; b.style.top = Math.max(m, Math.min(y, H - h - m)) + "px";
  }
  const later = (f, ms) => { clearTimeout(timer); timer = setTimeout(f, ms); };

  for (const sec of document.querySelectorAll("[data-info]")) {
    const i = document.createElement("button"), head = sec.querySelector("h2,h3");
    i.className = "i"; i.type = "button"; i.textContent = "i"; i.setAttribute("aria-label", "About " + INFO[sec.dataset.info][0]); i.setAttribute("aria-expanded", "false"); i.setAttribute("aria-controls", "bubble");
    // in a heading with several parts, the i goes after its first part
    if (head) (head.firstElementChild ? head.firstElementChild.after(i) : head.append(i)); else sec.append(i);
    i.addEventListener("pointerdown", (e) => e.stopPropagation());
    i.addEventListener("click", (e) => { e.stopPropagation(); if (open === sec && pinned) hide(); else show(sec, true); });
    sec.addEventListener("pointerenter", (e) => { if (e.pointerType === "touch" || !on || pinned) return; if (open === sec) clearTimeout(timer); else later(() => show(sec, false), WAIT); });
    sec.addEventListener("pointerleave", (e) => { if (e.pointerType === "touch" || pinned) return; if (open) later(hide, GRACE); else clearTimeout(timer); });
    // working in a section is not asking about it
    sec.addEventListener("pointerdown", () => { if (!pinned) hide(); });
  }
  b.addEventListener("pointerenter", () => clearTimeout(timer));
  b.addEventListener("pointerleave", (e) => { if (e.pointerType !== "touch" && !pinned) later(hide, GRACE); });
  document.addEventListener("pointerdown", (e) => { if (open && !b.contains(e.target)) hide(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && open) { const k = button(open), back = pinned; hide(); if (back) k.focus(); } });
  // Tab from a pinned i goes to the bubble's link, and from there back to the i
  document.addEventListener("keydown", (e) => { if (e.key !== "Tab" || !open || !pinned) return; const i = button(open), a = b.querySelector("a");
    if (!e.shiftKey && document.activeElement === i) { e.preventDefault(); a.focus(); } else if (document.activeElement === a) { e.preventDefault(); hide(); i.focus(); } });
  addEventListener("scroll", () => { if (open) hide(); }, { passive: true }); addEventListener("resize", hide);

  const t = document.getElementById("tips"), label = () => { t.setAttribute("aria-pressed", on); t.textContent = "Info bubbles: " + (on ? "on" : "off"); };
  t.addEventListener("click", () => { on = !on; label(); hide(); try { localStorage.setItem("nfl-tips", on ? "on" : "off"); } catch { /* not kept */ } });
  label();
}
