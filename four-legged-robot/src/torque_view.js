// The "Can the servos lift it?" section: sliders, readings and the knee-torque chart.
import { torque, STALL } from "./torque.js?v=0.3.0";

const $ = (id) => document.getElementById(id), LO = 20, HI = 105, TOP = 0.35;
const NS = "http://www.w3.org/2000/svg";
const el = (name, attrs, text) => { const e = document.createElementNS(NS, name); for (const k in attrs) e.setAttribute(k, attrs[k]); if (text != null) e.textContent = text; return e; };
const mass = (kg) => kg >= 1 ? kg.toFixed(2) + " kg" : Math.round(kg * 1000) + " g";

/** Starts the section. showPose({hip, knee}) puts all four legs of the 3D model in that pose. */
export function startTorque(showPose) {
  const bend = $("t-bend"), feet = $("t-feet"), load = $("t-load"), plot = $("t-plot"), tip = $("t-tip");
  const read = () => [+bend.value, +feet.value, +load.value / 1000];
  let hover = null;

  function meter(id, value) {
    const bad = value > STALL / 2, m = $(id);
    m.querySelector(".fill").style.width = Math.min(100, value / STALL * 100) + "%";
    m.classList.toggle("bad", bad);
    m.querySelector("output").textContent = value.toFixed(3) + " N·m";
    m.querySelector(".state").textContent = value > STALL ? "⚠ Stalls" : bad ? "⚠ Over half of stall" : "✓ Under half of stall";
  }
  function draw() {
    const [b, f, kg] = read(), t = torque(b, f, kg);
    $("t-bend-out").textContent = b + "°"; $("t-feet-out").textContent = f; $("t-load-out").textContent = mass(kg);
    $("t-margin").textContent = t.margin.toFixed(1) + "×";
    $("t-verdict").textContent = t.margin >= 2 ? "Enough for steady lifting" : t.margin >= 1 ? "⚠ Too little left for walking" : "⚠ The servos stall";
    $("t-verdict").classList.toggle("bad", t.margin < 2);
    meter("t-knee", t.knee); meter("t-side", t.side);
    $("t-spare").textContent = mass(t.spare);
    chart(b, f, kg);
    $("t-rows").replaceChildren(...[20, 35, 50, 65, 73, 90, 105].map((x) => {
      const v = torque(x, f, kg), tr = document.createElement("tr");
      for (const c of [x + "°", v.knee.toFixed(3), v.side.toFixed(3), v.margin.toFixed(1) + "×"]) tr.append(Object.assign(document.createElement("td"), { textContent: c }));
      return tr;
    }));
  }
  function chart(b, f, kg) {
    const w = plot.clientWidth || 520, h = 270, L = 44, R = 12, T = 14, B = 40;
    const x = (v) => L + (v - LO) / (HI - LO) * (w - L - R), y = (v) => T + (1 - v / TOP) * (h - T - B);
    const svg = el("svg", { viewBox: `0 0 ${w} ${h}`, width: w, height: h, role: "img", "aria-label": "Knee torque needed against knee bend. The table below has the values." });
    for (const v of [0, 0.1, 0.2, 0.3]) svg.append(el("line", { class: "grid", x1: L, x2: w - R, y1: y(v), y2: y(v) }), el("text", { x: L - 7, y: y(v) + 4, "text-anchor": "end" }, v ? v.toFixed(1) : "0"));
    for (const v of [20, 40, 60, 80, 100]) svg.append(el("text", { x: x(v), y: h - B + 18, "text-anchor": "middle" }, v + "°"));
    svg.append(el("text", { x: (L + w - R) / 2, y: h - 4, "text-anchor": "middle" }, "Knee bend"));
    for (const [v, name] of [[STALL, "Stall, 0.32"], [STALL / 2, "Half of stall, 0.16"]]) svg.append(el("line", { class: "ref", x1: L, x2: w - R, y1: y(v), y2: y(v) }), el("text", { x: L + 6, y: y(v) - 5 }, name));
    let d = "";
    for (let v = LO; v <= HI; v++) d += (d ? "L" : "M") + x(v).toFixed(1) + " " + y(torque(v, f, kg).knee).toFixed(1);
    svg.append(el("path", { class: "need", d }));
    const at = hover ?? b, need = torque(at, f, kg).knee;
    svg.append(el("line", { class: "cross", x1: x(at), x2: x(at), y1: T, y2: h - B }), el("circle", { class: "dot", cx: x(at), cy: y(need), r: 5 }));
    plot.replaceChildren(svg);
    tip.innerHTML = `<b>${need.toFixed(3)} N·m</b> at ${at}°, ${(STALL / need).toFixed(1)}× to stall`;
    plot.onpointermove = (e) => { const r = plot.getBoundingClientRect(); hover = Math.round(Math.max(LO, Math.min(HI, LO + (e.clientX - r.left - L) / (w - L - R) * (HI - LO)))); chart(b, f, kg); };
    plot.onpointerleave = () => { hover = null; chart(b, f, kg); };
  }
  for (const i of [bend, feet, load]) i.oninput = draw;
  $("t-pose").onclick = () => showPose({ knee: +bend.value, hip: torque(+bend.value).hip });
  new ResizeObserver(() => { const s = plot.firstChild; if (!s || +s.getAttribute("width") !== plot.clientWidth) chart(...read()); }).observe(plot);
  draw();
}
