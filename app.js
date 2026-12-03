import { renderChart, svgToPng } from "./chart.js";
import { suggestSetup, generateData } from "./ai.js";
import { DEMO } from "./demo-data.js";

const $ = (id) => document.getElementById(id);
const els = {
  messages: $("messages"), chips: $("chips"), composer: $("composer"), input: $("input"),
  chart: $("chart-wrap"), tooltip: $("tooltip"), quadrant: $("sel-quadrant"),
  tablePanel: $("table-panel"), tbody: document.querySelector("#data-table tbody"),
  csv: $("csv-input"), dlg: $("dlg-settings"), key: $("api-key"),
};

// ---------- storage (best effort) ----------
const store = {
  get(k, fallback) { try { const v = localStorage.getItem(k); return v == null ? fallback : JSON.parse(v); } catch { return fallback; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* ignore */ } },
  del(k) { try { localStorage.removeItem(k); } catch { /* ignore */ } },
};
const getKey = () => store.get("qm.apiKey", "");

// ---------- state ----------
const fresh = () => ({
  step: "theme",
  spec: { theme: "", title: "", x: null, y: null, centerNote: "", source: "", shade: "tl" },
  suggestions: null,
  items: [],
  points: [],
  log: [],
});
let state = store.get("qm.state", null) || fresh();
const save = () => store.set("qm.state", state);

// ---------- chat ui ----------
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
    b.onclick = () => (c.action ? c.action() : handle(c.value ?? c.label));
    els.chips.appendChild(b);
  }
}

async function busy(label, fn) {
  const t = addMsg("bot", label, { persist: false, cls: "typing" });
  els.composer.querySelector("button").disabled = true;
  try { return await fn(); }
  finally { t.remove(); els.composer.querySelector("button").disabled = false; }
}

// ---------- the conversation ----------
const AXIS_EXAMPLES = {
  x: [{ low: "Worse life", high: "Better life" }, { low: "Boring", high: "Fun" }, { low: "Hard to learn", high: "Easy to learn" }],
  y: [{ low: "Cheap", high: "Expensive" }, { low: "Unknown", high: "Popular" }, { low: "Slow", high: "Fast" }],
};
const fmtAxis = (a) => `${a.low} → ${a.high}`;

function parseAxis(text) {
  const parts = text.split(/\s*(?:→|->|—>|=>|\bto\b|\bvs\.?\b|,|\|)\s*/i).map((s) => s.trim()).filter(Boolean);
  if (parts.length < 2) return null;
  return { low: cap(parts[0]), high: cap(parts[parts.length - 1]) };
}
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

function ask(step, quiet = false) {
  const say = quiet ? () => {} : bot;
  state.step = step;
  save();
  const sug = state.suggestions;
  if (step === "theme") {
    say("Hi! I make two-axis “what you get for what you pay” charts.\n\nWhat do you want to map? e.g. “Bangalore neighbourhoods to rent in”, “programming languages”, “Indian engineering colleges”.");
    setChips([
      { label: "Bangalore neighbourhoods" },
      { label: "Load the Bangalore demo", action: loadDemo },
    ]);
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
      ...(n ? [{ label: `Use these ${n}`, action: () => handle(sug.items.join(", ")) }] : []),
      { label: "Let Claude pick", value: "__auto__" },
    ]);
  } else if (step === "source") {
    say("Where should the data come from?");
    setChips([
      { label: "Estimate with Claude", value: "__claude__" },
      { label: "I'll paste / type it", value: "__manual__" },
    ]);
  } else if (step === "done") {
    say(getKey()
      ? "Want changes? Just say things like “move Koramangala further right”, “add Hebbal and Yelahanka”, or “change the title”. You can also edit numbers under “Edit data”."
      : "You can fine-tune positions under “Edit data”. Add an API key if you want me to make changes from chat.");
    setChips([
      { label: "Start a new chart", action: reset },
    ]);
  }
}

async function handle(raw) {
  const text = String(raw).trim();
  if (!text) return;
  if (!text.startsWith("__")) addMsg("me", text);
  else addMsg("me", { __auto__: "Let Claude pick", __claude__: "Estimate with Claude", __manual__: "I'll paste / type it" }[text] || text);
  setChips([]);
  const key = getKey();

  try {
    switch (state.step) {
      case "theme": {
        state.spec.theme = text;
        state.spec.title = cap(text);
        if (key) {
          const s = await busy("Thinking about good axes…", () => suggestSetup(key, text));
          state.suggestions = s;
          state.spec.title = s.title || state.spec.title;
          bot(`Nice. Working title: “${state.spec.title}”.`);
        } else {
          bot("Got it. (Tip: add an API key and I can suggest axes and estimate the data for you.)");
        }
        return ask("x");
      }
      case "x":
      case "y": {
        const axis = parseAxis(text);
        if (!axis) { bot("I need both ends, low first. Try “Worse life → Better life”."); return ask(state.step); }
        state.spec[state.step] = axis;
        return ask(state.step === "x" ? "y" : "items");
      }
      case "items": {
        state.items = text === "__auto__" ? [] : text.split(/[\n,;]+/).map((s) => s.trim()).filter(Boolean);
        return ask("source");
      }
      case "source": {
        if (text === "__manual__") return startManual();
        if (text === "__claude__" || /claude|ai|estimate/i.test(text)) {
          if (!key) { bot("I need an Anthropic API key for that. Add one, then pick again."); openSettings(); return ask("source"); }
          return runGenerate();
        }
        return ask("source");
      }
      case "done": {
        if (!key) { bot("Without an API key I can't edit from chat, but “Edit data” lets you change anything."); return; }
        return runGenerate(text);
      }
    }
  } catch (e) {
    console.error(e);
    err(e.message || String(e));
    ask(state.step);
  }
}

async function runGenerate(instruction = "") {
  const key = getKey();
  const res = await busy(instruction ? "Updating the chart…" : "Estimating scores for each item…", () =>
    generateData(key, state.spec, state.items, { instruction, existing: instruction ? state.points : [] }),
  );
  state.points = res.points.filter((p) => p.name);
  state.spec.title = res.title || state.spec.title;
  state.spec.centerNote = res.centerNote || "";
  state.spec.source = res.source || "";
  save();
  draw();
  renderTable();
  bot(res.reply || `Plotted ${state.points.length} items.`);
  if (state.step !== "done") ask("done");
}

function startManual() {
  state.points = state.items.map((name) => ({ name, x: 0, y: 0, value: "", note: "" }));
  state.spec.source ||= "Scores: my own.";
  save();
  draw();
  renderTable();
  showTable(true);
  bot("I've put your items in the table on the right at (0, 0). Set each X and Y score from −10 to +10 and press Apply, or paste CSV.");
  ask("done");
}

function loadDemo() {
  addMsg("me", "Load the Bangalore demo");
  state.spec = { theme: "Bangalore neighbourhoods", ...structuredClone(DEMO.spec) };
  state.points = structuredClone(DEMO.points);
  state.items = state.points.map((p) => p.name);
  save();
  draw();
  renderTable();
  bot(`Loaded ${state.points.length} Bangalore areas (positions approximated from the reference chart).`);
  ask("done");
}

function reset() {
  state = fresh();
  save();
  els.messages.innerHTML = "";
  els.chart.innerHTML = '<div class="empty">Answer the bot\'s questions and your chart appears here.</div>';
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
  if (!g) { els.tooltip.hidden = true; return; }
  const p = state.points[+g.dataset.i];
  if (!p) return;
  els.tooltip.innerHTML = "";
  const b = document.createElement("b");
  b.textContent = p.name;
  els.tooltip.append(b);
  const lines = [
    `${state.spec.x.high}: ${fmtScore(p.x)}`,
    `${state.spec.y.high}: ${fmtScore(p.y)}${p.value ? ` (${p.value})` : ""}`,
    p.note,
  ].filter(Boolean);
  for (const l of lines) { const d = document.createElement("div"); d.textContent = l; els.tooltip.append(d); }
  els.tooltip.hidden = false;
  const x = Math.min(e.clientX + 14, window.innerWidth - 280);
  els.tooltip.style.left = `${x}px`;
  els.tooltip.style.top = `${e.clientY + 14}px`;
});
els.chart.addEventListener("mouseleave", () => (els.tooltip.hidden = true));
const fmtScore = (v) => `${v > 0 ? "+" : ""}${Number(v).toFixed(1)}`;

els.quadrant.onchange = () => { state.spec.shade = els.quadrant.value; save(); draw(); };

// ---------- table ----------
function showTable(on) { els.tablePanel.hidden = !on; }
$("btn-table").onclick = () => { renderTable(); showTable(els.tablePanel.hidden); };

function renderTable() {
  els.tbody.innerHTML = "";
  state.points.forEach((p) => addRow(p));
}
function addRow(p = { name: "", x: 0, y: 0, value: "", note: "" }) {
  const tr = document.createElement("tr");
  const cell = (val, type = "text", step) => {
    const td = document.createElement("td");
    const i = document.createElement("input");
    i.type = type;
    if (type === "number") { i.min = -10; i.max = 10; i.step = step; }
    i.value = val ?? "";
    td.append(i);
    return td;
  };
  tr.append(cell(p.name), cell(p.x, "number", 0.1), cell(p.y, "number", 0.1), cell(p.value), cell(p.note));
  const td = document.createElement("td");
  const del = document.createElement("button");
  del.textContent = "✕";
  del.title = "Remove row";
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
      return { name, x: +x || 0, y: +y || 0, value, note };
    })
    .filter((p) => p.name);
  ensureAxes();
  save();
  draw();
};
$("btn-csv").onclick = () => {
  const rows = parseCsv(els.csv.value);
  if (!rows.length) return;
  const head = rows[0].map((h) => h.toLowerCase());
  const hasHeader = head.includes("name");
  const idx = (k, d) => (hasHeader ? head.indexOf(k) : d);
  const [iN, iX, iY, iV, iNo] = [idx("name", 0), idx("x", 1), idx("y", 2), idx("value", 3), idx("note", 4)];
  state.points = rows.slice(hasHeader ? 1 : 0)
    .map((r) => ({ name: r[iN] || "", x: +r[iX] || 0, y: +r[iY] || 0, value: iV >= 0 ? r[iV] || "" : "", note: iNo >= 0 ? r[iNo] || "" : "" }))
    .filter((p) => p.name);
  ensureAxes();
  save();
  renderTable();
  draw();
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
    const cells = [];
    let cur = "", q = false;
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
function download(blob, name) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
const fileName = () => (state.spec.title || "chart").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
$("btn-svg").onclick = () => lastSvg && download(new Blob([lastSvg], { type: "image/svg+xml" }), `${fileName()}.svg`);
$("btn-png").onclick = async () => lastSvg && download(await svgToPng(lastSvg), `${fileName()}.png`);

// ---------- settings ----------
function openSettings() { els.key.value = getKey(); els.dlg.showModal(); }
$("btn-settings").onclick = openSettings;
els.dlg.addEventListener("close", () => {
  if (els.dlg.returnValue === "save" && els.key.value.trim()) { store.set("qm.apiKey", els.key.value.trim()); bot("API key saved in this browser."); }
  if (els.dlg.returnValue === "clear") { store.del("qm.apiKey"); bot("API key removed."); }
});
$("btn-new").onclick = reset;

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
if (state.log.length) {
  for (const m of state.log) addMsg(m.who, m.text, { persist: false, cls: m.cls });
  draw();
  renderTable();
  ask(state.step, true);
} else {
  ask("theme");
}
