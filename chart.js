// Renders the quadrant chart as an SVG string.
// spec: { title, subtitle?, x: {low, high}, y: {low, high}, centerNote?, source?, shade }
// points: [{ name, x, y, value?, note? }] with x, y in [-10, 10]

const W = 1100;
const H = 1180;
const FONT = "Inter, system-ui, -apple-system, Segoe UI, sans-serif";
const INK = "#111111";
const INK2 = "#666666";
const RED = "#c8372d";
const LABEL_SIZE = 15;
const DOT_R = 5;

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

let measureCtx;
function textWidth(text, size = LABEL_SIZE, weight = 400) {
  measureCtx ??= document.createElement("canvas").getContext("2d");
  measureCtx.font = `${weight} ${size}px ${FONT}`;
  return measureCtx.measureText(String(text)).width;
}

function wrap(text, maxWidth, size, weight) {
  const words = String(text || "").split(/\s+/).filter(Boolean);
  const lines = [];
  let line = "";
  for (const w of words) {
    const next = line ? `${line} ${w}` : w;
    if (line && textWidth(next, size, weight) > maxWidth) { lines.push(line); line = w; }
    else line = next;
  }
  if (line) lines.push(line);
  return lines.slice(0, 3);
}

const overlap = (a, b) => {
  const w = Math.min(a.x2, b.x2) - Math.max(a.x1, b.x1);
  const h = Math.min(a.y2, b.y2) - Math.max(a.y1, b.y1);
  return w > 0 && h > 0 ? w * h : 0;
};

// Greedy label placement: try 8 positions around each dot, keep the one
// with the least overlap against dots, already-placed labels and fixed boxes.
function placeLabels(pts, bounds, fixed) {
  const dotBoxes = pts.map((p) => ({ x1: p.px - DOT_R - 1, y1: p.py - DOT_R - 1, x2: p.px + DOT_R + 1, y2: p.py + DOT_R + 1 }));
  const placed = [...fixed];
  const h = LABEL_SIZE + 2;
  const gap = 8;
  // Place labels for crowded points first (more neighbours = fewer options).
  const order = pts.map((p, i) => i).sort((a, b) => crowd(pts, b) - crowd(pts, a));
  const result = new Array(pts.length);
  for (const i of order) {
    const p = pts[i];
    const w = textWidth(p.name);
    const cands = [
      { x: p.px + gap, y: p.py - h / 2, anchor: "start" },            // right
      { x: p.px - gap - w, y: p.py - h / 2, anchor: "end" },          // left
      { x: p.px - w / 2, y: p.py - gap - h, anchor: "middle" },       // above
      { x: p.px - w / 2, y: p.py + gap, anchor: "middle" },           // below
      { x: p.px + 4, y: p.py - gap - h + 2, anchor: "start" },        // above-right
      { x: p.px + 4, y: p.py + gap - 2, anchor: "start" },            // below-right
      { x: p.px - 4 - w, y: p.py - gap - h + 2, anchor: "end" },      // above-left
      { x: p.px - 4 - w, y: p.py + gap - 2, anchor: "end" },          // below-left
    ];
    let best = null;
    cands.forEach((c, k) => {
      const box = { x1: c.x, y1: c.y, x2: c.x + w, y2: c.y + h };
      let cost = k * 0.5; // mild preference for earlier positions
      if (box.x1 < bounds.x1 || box.x2 > bounds.x2 || box.y1 < bounds.y1 || box.y2 > bounds.y2) cost += 1e6;
      for (const b of placed) cost += overlap(box, b) * 3;
      dotBoxes.forEach((b, j) => { if (j !== i) cost += overlap(box, b) * 6; });
      if (!best || cost < best.cost) best = { ...c, box, cost };
    });
    placed.push(best.box);
    const tx = best.anchor === "start" ? best.box.x1 : best.anchor === "end" ? best.box.x2 : (best.box.x1 + best.box.x2) / 2;
    result[i] = { tx, ty: best.box.y1 + LABEL_SIZE - 1, anchor: best.anchor };
  }
  return result;
}

function crowd(pts, i) {
  let n = 0;
  for (const q of pts) if (Math.abs(q.px - pts[i].px) < 120 && Math.abs(q.py - pts[i].py) < 30) n++;
  return n;
}

export function renderChart(spec, points) {
  const margin = { left: 40, right: 40 };
  const titleLines = wrap(spec.title || "Untitled chart", 620, 46, 800);
  const titleBottom = 40 + titleLines.length * 54;
  const plot = { x1: margin.left, x2: W - margin.right, y1: titleBottom + 90, y2: H - 120 };
  const cx = (plot.x1 + plot.x2) / 2;
  const cy = (plot.y1 + plot.y2) / 2;
  const pad = 30; // keep dots off the arrowheads
  const sx = (v) => cx + (clamp(v) / 10) * ((plot.x2 - plot.x1) / 2 - pad);
  const sy = (v) => cy - (clamp(v) / 10) * ((plot.y2 - plot.y1) / 2 - pad);

  const pts = points.map((p) => ({ ...p, px: sx(+p.x), py: sy(+p.y) }));

  const yHigh = `↑ ${spec.y?.high || "High"}`;
  const yLow = `↓ ${spec.y?.low || "Low"}`;
  const xLow = `← ${spec.x?.low || "Low"}`;
  const xHigh = `${spec.x?.high || "High"} →`;

  // Fixed text boxes that labels must avoid.
  const fixed = [];
  const box = (x, y, text, size, weight, anchor = "start") => {
    const w = textWidth(text, size, weight);
    const x1 = anchor === "start" ? x : anchor === "end" ? x - w : x - w / 2;
    const b = { x1, y1: y - size, x2: x1 + w, y2: y + 4 };
    fixed.push(b);
    return b;
  };
  box(cx, plot.y1 - 14, yHigh, 30, 800, "middle");
  box(cx, plot.y2 + 40, yLow, 30, 800, "middle");
  box(plot.x1, cy - 10, xLow, 30, 800, "start");
  box(plot.x2, cy + 42, xHigh, 30, 800, "end");
  if (spec.centerNote) box(plot.x1, cy + 24, spec.centerNote, 13, 400, "start");

  const labels = placeLabels(pts, { x1: plot.x1, y1: plot.y1, x2: plot.x2, y2: plot.y2 + 20 }, fixed);

  // Shaded quadrant (dot texture that fades toward the centre).
  const q = spec.shade || "none";
  let shade = "";
  if (q !== "none") {
    const left = q.endsWith("l");
    const top = q.startsWith("t");
    const qx = left ? plot.x1 : cx;
    const qy = top ? plot.y1 + 10 : cy;
    const qw = cx - plot.x1;
    const qh = cy - plot.y1 - 10;
    shade = `
      <defs>
        <pattern id="dots" width="9" height="9" patternUnits="userSpaceOnUse">
          <circle cx="2" cy="2" r="1.1" fill="${RED}" />
        </pattern>
        <linearGradient id="fade" x1="${left ? 0 : 1}" y1="${top ? 0 : 1}" x2="${left ? 1 : 0}" y2="${top ? 1 : 0}">
          <stop offset="0" stop-color="#fff" stop-opacity="0.75" />
          <stop offset="1" stop-color="#fff" stop-opacity="0.15" />
        </linearGradient>
        <mask id="fademask"><rect x="${qx}" y="${qy}" width="${qw}" height="${qh}" fill="url(#fade)" /></mask>
      </defs>
      <rect x="${qx}" y="${qy}" width="${qw}" height="${qh}" fill="url(#dots)" mask="url(#fademask)" />`;
  }

  const arrow = (x, y, dir) => {
    const s = 7;
    const d = {
      up: `M${x - s},${y + s} L${x},${y} L${x + s},${y + s}`,
      down: `M${x - s},${y - s} L${x},${y} L${x + s},${y - s}`,
      left: `M${x + s},${y - s} L${x},${y} L${x + s},${y + s}`,
      right: `M${x - s},${y - s} L${x},${y} L${x - s},${y + s}`,
    }[dir];
    return `<path d="${d}" fill="none" stroke="${INK}" stroke-width="1.4" />`;
  };

  const footLines = wrap(spec.source || "", W - 80, 13, 400);

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family="${FONT}" role="img" aria-label="${esc(spec.title)}">
  <rect width="${W}" height="${H}" fill="#ffffff" />
  ${titleLines.map((l, i) => `<text x="${margin.left}" y="${88 + i * 54}" font-size="46" font-weight="800" fill="${INK}" letter-spacing="-0.5">${esc(l)}</text>`).join("")}
  ${spec.subtitle ? `<text x="${margin.left}" y="${titleBottom + 30}" font-size="16" fill="${INK2}">${esc(spec.subtitle)}</text>` : ""}
  ${shade}
  <line x1="${cx}" y1="${plot.y1}" x2="${cx}" y2="${plot.y2}" stroke="${INK}" stroke-width="1.4" />
  <line x1="${plot.x1}" y1="${cy}" x2="${plot.x2}" y2="${cy}" stroke="${INK}" stroke-width="1.4" />
  ${arrow(cx, plot.y1, "up")}${arrow(cx, plot.y2, "down")}${arrow(plot.x1, cy, "left")}${arrow(plot.x2, cy, "right")}
  <text x="${cx}" y="${plot.y1 - 14}" text-anchor="middle" font-size="30" font-weight="800" fill="${INK}">${esc(yHigh)}</text>
  <text x="${cx}" y="${plot.y2 + 40}" text-anchor="middle" font-size="30" font-weight="800" fill="${INK}">${esc(yLow)}</text>
  <text x="${plot.x1}" y="${cy - 10}" font-size="30" font-weight="800" fill="${RED}">${esc(xLow)}</text>
  <text x="${plot.x2}" y="${cy + 42}" text-anchor="end" font-size="30" font-weight="800" fill="${INK}">${esc(xHigh)}</text>
  ${spec.centerNote ? `<text x="${plot.x1}" y="${cy + 24}" font-size="13" fill="${INK2}">${esc(spec.centerNote)}</text>` : ""}
  <g class="points">
  ${pts
    .map((p, i) => {
      const l = labels[i];
      return `<g class="pt" data-i="${i}" style="cursor:default">
      <circle cx="${p.px}" cy="${p.py}" r="13" fill="transparent" />
      <circle cx="${p.px}" cy="${p.py}" r="${DOT_R}" fill="${INK}" stroke="#fff" stroke-width="1.5" />
      <text x="${l.tx}" y="${l.ty}" text-anchor="${l.anchor}" font-size="${LABEL_SIZE}" fill="${INK}" paint-order="stroke" stroke="#fff" stroke-width="3" stroke-linejoin="round">${esc(p.name)}</text>
    </g>`;
    })
    .join("")}
  </g>
  ${footLines.map((l, i) => `<text x="${margin.left}" y="${H - 50 + i * 18}" font-size="13" fill="${INK2}">${esc(l)}</text>`).join("")}
</svg>`;
}

function clamp(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return 0;
  return Math.max(-10, Math.min(10, n));
}

export async function svgToPng(svgString, scale = 2) {
  const blob = new Blob([svgString], { type: "image/svg+xml;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = url; });
    const canvas = document.createElement("canvas");
    canvas.width = W * scale;
    canvas.height = H * scale;
    const ctx = canvas.getContext("2d");
    ctx.scale(scale, scale);
    ctx.drawImage(img, 0, 0, W, H);
    return await new Promise((res) => canvas.toBlob(res, "image/png"));
  } finally {
    URL.revokeObjectURL(url);
  }
}
