// In-Claude version of the app. Uses the artifact `sample` capability (the viewer's own
// Claude) instead of an API key, and `downloads` to save PNG/SVG.
// Bundled into one HTML file by artifact/build.py together with chart.js and demo-data.js.

const $ = (id) => document.getElementById(id);
const els = {
  messages: $("messages"), chips: $("chips"), composer: $("composer"), input: $("input"),
  send: $("send"), chart: $("chart-wrap"), tooltip: $("tooltip"), quadrant: $("sel-quadrant"),
  tablePanel: $("table-panel"), tbody: document.querySelector("#data-table tbody"), csv: $("csv-input"),
  status: $("status"),
};

let sample = null;      // Claude, when this viewer can use it
let downloads = null;   // file saving, when available

const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* ignore */ } },
};

const fresh = () => ({
  step: "theme",
  spec: { theme: "", title: "", x: null, y: null, centerNote: "", source: "", shade: "tl" },
  suggestions: null, items: [], points: [], log: [],
});
const demoState = () => {
  const s = fresh();
  s.spec = { theme: "Bangalore neighbourhoods", ...structuredClone(DEMO.spec) };
  s.points = structuredClone(DEMO.points);
  return s;
};
let state = store.get("qm.state", null) || demoState();
const save = () => store.set("qm.state", state);

// ---------- chat ----------
function addMsg(who, text, { persist = true, cls = "" } = {}) {
  const div = document.createElement("div");
  div.className = `msg ${who} ${cls}`.trim();
  div.textContent = text;
  els.messages.appendChild(div);
  els.messages.scrollTop = els.messages.scrollHeight;
  if (persist) { state.log.push({ who, text, cls }); save(); }
  return div;
}
const bot = (t, o) => addMsg("bot", t, o);
const err = (t) => addMsg("bot", t, { cls: "err" });

function setChips(list) {
  els.chips.innerHTML = "";
  for (const c of list) {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = c.label;
    b.onclick = () => (c.action ? c.action() : handle(c.value ?? c.label, c.label));
    els.chips.appendChild(b);
  }
}

let current = null; // AbortController of the running Claude call
async function busy(label, fn) {
  const t = addMsg("bot", label, { persist: false, cls: "typing" });
  els.send.disabled = true;
  current = new AbortController();
  $("stop").hidden = false;
  try { return await fn(current.signal); }
  finally { t.remove(); els.send.disabled = false; $("stop").hidden = true; current = null; }
}
$("stop").onclick = () => current?.abort();

const AXIS_EXAMPLES = {
  x: [{ low: "Worse life", high: "Better life" }, { low: "Boring", high: "Fun" }, { low: "Hard to learn", high: "Easy to learn" }],
  y: [{ low: "Cheap", high: "Expensive" }, { low: "Unknown", high: "Popular" }, { low: "Slow", high: "Fast" }],
};
const fmtAxis = (a) => `${a.low} → ${a.high}`;
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
function parseAxis(text) {
  const parts = text.split(/\s*(?:→|->|—>|=>|\bto\b|\bvs\.?\b|,|\|)\s*/i).map((s) => s.trim()).filter(Boolean);
  return parts.length < 2 ? null : { low: cap(parts[0]), high: cap(parts[parts.length - 1]) };
}

function ask(step, quiet = false) {
  state.step = step;
  save();
  const say = quiet ? () => {} : bot;
  const sug = state.suggestions;
  if (step === "theme") {
    say("Hi! I make two-axis “what you get for what you pay” charts. The Bangalore one on the right is an example.\n\nWhat do you want to map next? e.g. “Indian engineering colleges”, “programming languages”, “Mumbai suburbs”.");
    setChips([{ label: "Indian engineering colleges" }, { label: "Programming languages" }, { label: "Pune neighbourhoods" }]);
  } else if (step === "x") {
    say("What goes on the horizontal axis, left → right?\nType it like “Worse life → Better life”.");
    setChips((sug?.xOptions?.length ? sug.xOptions : AXIS_EXAMPLES.x).map((a) => ({ label: fmtAxis(a) })));
  } else if (step === "y") {
    say("And the vertical axis, bottom → top?\nLike “Cheap → Expensive”.");
    setChips((sug?.yOptions?.length ? sug.yOptions : AXIS_EXAMPLES.y).map((a) => ({ label: fmtAxis(a) })));
  } else if (step === "items") {
    const n = sug?.items?.length || 0;
    say(n
      ? `Which items should I plot? I'd suggest these ${n}:\n${sug.items.join(", ")}\n\nUse them, or type your own list (comma or one per line).`
      : "Which items should I plot? Type a list (comma or one per line), or let Claude pick.");
    setChips([
      ...(n ? [{ label: `Use these ${n}`, value: sug.items.join(", ") }] : []),
      ...(sample ? [{ label: "Let Claude pick", value: "__auto__" }] : []),
    ]);
  } else if (step === "source") {
    say("Where should the scores come from?");
    setChips([
      ...(sample ? [{ label: "Estimate with Claude", value: "__claude__" }] : []),
      { label: "I'll type them in", value: "__manual__" },
    ]);
  } else if (step === "done") {
    say(sample
      ? "Want changes? Say things like “move Koramangala further right”, “add Hebbal”, or “change the title”. You can also edit numbers under “Edit data”."
      : "Fine-tune any position under “Edit data”.");
    setChips([{ label: "Make a new chart", action: reset }]);
  }
}

async function handle(raw, shown) {
  const text = String(raw).trim();
  if (!text) return;
  addMsg("me", shown || text);
  setChips([]);
  try {
    switch (state.step) {
      case "theme": {
        state.spec = { theme: text, title: cap(text), x: null, y: null, centerNote: "", source: "", shade: state.spec.shade || "tl" };
        state.suggestions = null;
        if (sample) {
          const s = await busy("Thinking about good axes…", (signal) => suggestSetup(text, signal));
          state.suggestions = s;
          state.spec.title = s.title || state.spec.title;
          bot(`Nice. Working title: “${state.spec.title}”.`);
        }
        return ask("x");
      }
      case "x":
      case "y": {
        const axis = parseAxis(text);
        if (!axis) { bot("I need both ends, low end first. Try “Worse life → Better life”."); return ask(state.step, true); }
        state.spec[state.step] = axis;
        return ask(state.step === "x" ? "y" : "items");
      }
      case "items":
        state.items = text === "__auto__" ? [] : text.split(/[\n,;]+/).map((s) => s.trim()).filter(Boolean);
        return ask("source");
      case "source":
        if (text === "__manual__") return startManual();
        if (sample) return runGenerate();
        return ask("source", true);
      case "done":
        if (!sample) { bot("Claude isn't available on this page right now, so use “Edit data” to change positions."); return; }
        return runGenerate(text);
    }
  } catch (e) {
    console.error(e);
    err(errorCopy(e));
    ask(state.step, true);
  }
}

function errorCopy(e) {
  switch (e?.code) {
    case "cancelled": return "Stopped.";
    case "not_granted": sample = null; return "Claude access wasn't allowed, so I'll work without it. You can type the scores in yourself.";
    case "rate_limited": return "Claude is busy right now. Wait a minute and try again.";
    case "refused": return "Claude declined that one. Try rephrasing.";
    case "invalid_json": return "Claude's answer didn't come back in the right shape. Try again.";
    case "prompt_too_large": return "That's too much data in one go. Try fewer items.";
    default: return e?.message || "Something went wrong. Try again.";
  }
}

// ---------- Claude ----------
const RULES = `You help people make opinionated two-axis quadrant charts, like "What your Bangalore rent buys you" (x: Worse life → Better life, y: Cheap → Expensive, one dot per neighbourhood).
Axis labels are short (1–3 words), plain, and opposite each other. Titles are punchy, 3–7 words, no colon.`;

async function suggestSetup(theme, signal) {
  const r = await sample.json(`${RULES}

Theme: ${theme}

Reply with only a JSON object:
{"title": string, "xOptions": [{"low": string, "high": string}] (3 candidate horizontal axes, left = worse/low, right = better/high, most natural first), "yOptions": [{"low": string, "high": string}] (3 candidate vertical axes, bottom = low, top = high, most natural first), "items": [string] (25–40 well-known things to plot for this theme, named the way locals write them)}`,
    { signal, modelTier: "quick" });
  return {
    title: String(r?.title || ""),
    xOptions: (r?.xOptions || []).filter((a) => a?.low && a?.high).slice(0, 4),
    yOptions: (r?.yOptions || []).filter((a) => a?.low && a?.high).slice(0, 4),
    items: (r?.items || []).map(String).filter(Boolean).slice(0, 60),
  };
}

async function runGenerate(instruction = "") {
  const spec = state.spec;
  const current = instruction
    ? `Current data (JSON):\n${JSON.stringify(state.points)}\n\nChange requested by the user: ${instruction}\nReturn the full updated list.`
    : `Items to plot: ${state.items.length ? state.items.join(", ") : "pick 25–40 well-known ones yourself"}.`;
  const r = await busy(instruction ? "Updating the chart…" : "Scoring each item… (this can take a minute)", (signal) =>
    sample.json(`${RULES}

Chart theme: ${spec.theme || spec.title}
Title: ${spec.title}
Horizontal axis: ${spec.x.low} (x = -10) → ${spec.x.high} (x = +10)
Vertical axis: ${spec.y.low} (y = -10) → ${spec.y.high} (y = +10)
${current}

Score every item on both axes from -10 to +10 using your best knowledge. 0 is the average of the items in this chart, so spread them across all four quadrants. Use the full range; the most extreme item on each axis should sit near ±9.

Reply with only a JSON object:
{"title": string (keep the given title unless the user asked to change it),
 "centerNote": string (one line saying what the crossing point means, e.g. "Average 2BHK rent of these areas: ₹28k a month", or ""),
 "source": string (one-line footnote naming what the scores are based on, ending with "Estimated by Claude; verify before publishing."),
 "points": [{"name": string, "x": number, "y": number, "value": string (the real figure behind y if any, e.g. "₹45k/month", else ""), "note": string (why it sits there, max 12 words)}],
 "reply": string (one or two friendly sentences to the user about what you plotted or changed)}`,
      { signal, cache: false }),
  );
  const pts = (r?.points || [])
    .filter((p) => p && p.name)
    .map((p) => ({ name: String(p.name), x: num(p.x), y: num(p.y), value: String(p.value || ""), note: String(p.note || "") }));
  if (!pts.length) throw { code: "invalid_json" };
  state.points = pts;
  spec.title = String(r.title || spec.title);
  spec.centerNote = String(r.centerNote || "");
  spec.source = String(r.source || "");
  save();
  draw();
  renderTable();
  bot(String(r.reply || `Plotted ${pts.length} items.`));
  if (state.step !== "done") ask("done");
}
const num = (v) => (Number.isFinite(+v) ? Math.max(-10, Math.min(10, +v)) : 0);

function startManual() {
  state.points = state.items.map((name) => ({ name, x: 0, y: 0, value: "", note: "" }));
  state.spec.source ||= "Scores: my own.";
  save();
  draw();
  renderTable();
  showTable(true);
  bot("Your items are in the table below the chart, all at (0, 0). Set each X and Y score from −10 to +10 and press Apply, or paste CSV.");
  ask("done");
}

function reset() {
  state = fresh();
  save();
  els.messages.innerHTML = "";
  showTable(false);
  ask("theme");
}

// ---------- chart ----------
let lastSvg = "";
function draw() {
  if (!state.points.length || !state.spec.x || !state.spec.y) return;
  els.quadrant.value = state.spec.shade || "none";
  lastSvg = renderChart(state.spec, state.points);
  els.chart.innerHTML = lastSvg;
}
els.chart.addEventListener("mousemove", (e) => {
  const g = e.target.closest?.(".pt");
  const p = g && state.points[+g.dataset.i];
  if (!p) { els.tooltip.hidden = true; return; }
  els.tooltip.innerHTML = "";
  const b = document.createElement("b");
  b.textContent = p.name;
  els.tooltip.append(b);
  const fmt = (v) => `${v > 0 ? "+" : ""}${Number(v).toFixed(1)}`;
  for (const l of [`${state.spec.x.high}: ${fmt(p.x)}`, `${state.spec.y.high}: ${fmt(p.y)}${p.value ? ` (${p.value})` : ""}`, p.note].filter(Boolean)) {
    const d = document.createElement("div"); d.textContent = l; els.tooltip.append(d);
  }
  els.tooltip.hidden = false;
  els.tooltip.style.left = `${Math.min(e.clientX + 14, window.innerWidth - 280)}px`;
  els.tooltip.style.top = `${e.clientY + 14}px`;
});
els.chart.addEventListener("mouseleave", () => (els.tooltip.hidden = true));
els.quadrant.onchange = () => { state.spec.shade = els.quadrant.value; save(); draw(); };

// ---------- table ----------
function showTable(on) { els.tablePanel.hidden = !on; }
$("btn-table").onclick = () => { renderTable(); showTable(els.tablePanel.hidden); };
function renderTable() { els.tbody.innerHTML = ""; state.points.forEach(addRow); }
function addRow(p = { name: "", x: 0, y: 0, value: "", note: "" }) {
  const tr = document.createElement("tr");
  const cell = (val, type = "text") => {
    const td = document.createElement("td");
    const i = document.createElement("input");
    i.type = type;
    if (type === "number") { i.min = -10; i.max = 10; i.step = 0.1; }
    i.value = val ?? "";
    td.append(i);
    return td;
  };
  tr.append(cell(p.name), cell(p.x, "number"), cell(p.y, "number"), cell(p.value), cell(p.note));
  const td = document.createElement("td");
  const del = document.createElement("button");
  del.type = "button"; del.textContent = "✕"; del.title = "Remove row";
  del.onclick = () => tr.remove();
  td.append(del);
  tr.append(td);
  els.tbody.append(tr);
}
$("btn-add-row").onclick = () => addRow();
$("btn-apply").onclick = () => {
  state.points = [...els.tbody.querySelectorAll("tr")]
    .map((tr) => {
      const [name, x, y, value, note] = [...tr.querySelectorAll("input")].map((i) => i.value.trim());
      return { name, x: num(x), y: num(y), value, note };
    })
    .filter((p) => p.name);
  ensureAxes(); save(); draw();
};
$("btn-csv").onclick = () => {
  const rows = parseCsv(els.csv.value);
  if (!rows.length) return;
  const head = rows[0].map((h) => h.toLowerCase());
  const hasHeader = head.includes("name");
  const idx = (k, d) => (hasHeader ? head.indexOf(k) : d);
  const [iN, iX, iY, iV, iNo] = [idx("name", 0), idx("x", 1), idx("y", 2), idx("value", 3), idx("note", 4)];
  state.points = rows.slice(hasHeader ? 1 : 0)
    .map((r) => ({ name: r[iN] || "", x: num(r[iX]), y: num(r[iY]), value: iV >= 0 ? r[iV] || "" : "", note: iNo >= 0 ? r[iNo] || "" : "" }))
    .filter((p) => p.name);
  ensureAxes(); save(); renderTable(); draw();
  bot(`Loaded ${state.points.length} rows from CSV.`);
  if (state.step !== "done") ask("done");
};
function ensureAxes() {
  state.spec.x ||= { low: "Low", high: "High" };
  state.spec.y ||= { low: "Low", high: "High" };
  state.spec.title ||= "My chart";
}
function parseCsv(text) {
  const out = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const cells = []; let cur = "", q = false;
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (q) { if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c; }
      else if (c === '"') q = true;
      else if (c === ",") { cells.push(cur.trim()); cur = ""; }
      else cur += c;
    }
    cells.push(cur.trim());
    out.push(cells);
  }
  return out;
}

// ---------- export ----------
const fileName = () => (state.spec.title || "chart").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
async function saveFile(filename, data) {
  if (!downloads) return;
  try { await downloads.save({ filename, data }); }
  catch (e) { if (e?.code !== "cancelled" && e?.code !== "declined") err("Couldn't save the file."); }
}
$("btn-svg").onclick = () => lastSvg && saveFile(`${fileName()}.svg`, new Blob([lastSvg], { type: "image/svg+xml" }));
$("btn-png").onclick = async () => lastSvg && saveFile(`${fileName()}.png`, await svgToPng(lastSvg));

// ---------- composer ----------
els.composer.addEventListener("submit", (e) => {
  e.preventDefault();
  const v = els.input.value;
  els.input.value = "";
  handle(v);
});
els.input.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); els.composer.requestSubmit(); }
});

// ---------- boot ----------
draw();
renderTable();
if (state.log.length) {
  for (const m of state.log) addMsg(m.who, m.text, { persist: false, cls: m.cls });
  ask(state.step, true);
} else {
  ask("theme");
}

(async () => {
  const c = window.claude;
  if (!c?.use) { els.status.textContent = "Open this inside Claude to let it estimate data."; return; }
  [sample, downloads] = await Promise.all([c.use("sample").catch(() => null), c.use("downloads").catch(() => null)]);
  els.status.textContent = sample ? "Claude is connected" : "Claude isn't available here. You can still type scores in.";
  document.body.classList.toggle("has-claude", !!sample);
  $("btn-svg").hidden = $("btn-png").hidden = !downloads;
  if (!state.log.some((m) => m.who === "me")) ask(state.step, true); // refresh chips now that Claude is known
})();
