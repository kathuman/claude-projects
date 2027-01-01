// Made-up landscapes, so the designer can be tried without photos. Drawn here; nothing is downloaded.
const SKY = [["#dfe9f2", "#9db8cf"], ["#f3dfe3", "#9fb1d1"], ["#e9f2d8", "#8fc1d9"], ["#fbe3ea", "#8cc4e6"], ["#eaf6e4", "#6fb7e0"], ["#fff0c9", "#58aee0"], ["#ffe3b0", "#3f9bd6"], ["#ffd59a", "#5aa6cf"], ["#ffd0a1", "#7f9fc4"], ["#ffb27a", "#7a7fa6"], ["#d8d2cf", "#7f8b9a"], ["#31456b", "#101c38"]];
const LAND = [["#eef4f8", "#c9d9e6", "#8fa9bd"], ["#e6edf2", "#aebfcc", "#667f92"], ["#b9cf9a", "#86a873", "#4f7558"], ["#b5d68c", "#7fb069", "#43794f"], ["#a7d676", "#63a85a", "#2f6e4a"], ["#94cf6b", "#4f9a53", "#236044"], ["#e2c66b", "#8fae55", "#3f7048"], ["#e9bf5a", "#b89b45", "#5d7340"], ["#dba24a", "#a8743a", "#5b5a3a"], ["#d9773a", "#a84f2c", "#57392e"], ["#9a8a7a", "#6c6560", "#3f4346"], ["#dfe9f5", "#8fa6c9", "#3c5078"]];
const random = (s) => () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
export async function samplePicture(n, W = 2400, H = 1800) {
  const m = n % 12, r = random(n * 977 + 13), c = document.createElement("canvas"); if (n % 5 === 3) [W, H] = [H, W]; c.width = W; c.height = H;
  const x = c.getContext("2d"), g = x.createLinearGradient(0, 0, 0, H * 0.75); g.addColorStop(0, SKY[m][1]); g.addColorStop(1, SKY[m][0]); x.fillStyle = g; x.fillRect(0, 0, W, H);
  const sx = W * (0.2 + 0.6 * r()), sy = H * (0.18 + 0.25 * r()), sr = Math.min(W, H) * (0.05 + 0.05 * r()); x.fillStyle = m === 11 ? "#f5f1dc" : "#fff6dd"; x.globalAlpha = 0.25; x.beginPath(); x.arc(sx, sy, sr * 1.7, 0, 7); x.fill(); x.globalAlpha = 1; x.beginPath(); x.arc(sx, sy, sr, 0, 7); x.fill();
  const layers = 3 + Math.floor(r() * 2), sea = r() < 0.35;
  for (let i = 0; i < layers; i++) {
    const q = i / (layers - 1), base = H * (0.5 + 0.34 * q), amp = H * (0.09 - 0.035 * q), f1 = 1 + r() * 2, f2 = 3 + r() * 4, a = r() * 7, b = r() * 7, col = LAND[m][Math.min(2, Math.round(q * 2))];
    const y = (t) => base + amp * (Math.sin(t * f1 * 3.1 + a) + 0.45 * Math.sin(t * f2 * 3.1 + b));
    x.fillStyle = col; x.beginPath(); x.moveTo(0, H); for (let i = 0; i <= 120; i++) x.lineTo((W * i) / 120, y(i / 120)); x.lineTo(W, H); x.fill();
    if (i && !(sea && i === layers - 1)) for (let k = 0; k < 14; k++) { const t = r(), s = H * (0.03 + 0.05 * q) * (0.7 + r() * 0.6), px = t * W, py = y(t) + s * 0.1; x.fillStyle = LAND[m][2]; x.globalAlpha = 0.9; if (m > 8 || m < 2) { x.beginPath(); x.moveTo(px - s * 0.38, py); x.lineTo(px, py - s * 1.5); x.lineTo(px + s * 0.38, py); x.fill(); } else { x.fillRect(px - s * 0.05, py - s * 0.6, s * 0.1, s * 0.6); x.beginPath(); x.arc(px, py - s * 0.85, s * 0.42, 0, 7); x.fill(); } x.globalAlpha = 1; }
  }
  if (sea) { const y = H * 0.8; x.fillStyle = SKY[m][1]; x.fillRect(0, y, W, H - y); x.fillStyle = "rgba(255,255,255,.35)"; for (let k = 0; k < 40; k++) x.fillRect(r() * W, y + r() * (H - y), W * (0.03 + r() * 0.08), H * 0.003); }
  const blob = await new Promise((ok) => c.toBlob(ok, "image/jpeg", 0.9));
  return { name: `Sample ${n + 1}.jpg`, blob, date: `2026-${String(m + 1).padStart(2, "0")}-15` };
}
