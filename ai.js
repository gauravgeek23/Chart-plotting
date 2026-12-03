// Claude calls, made straight from the browser with the official SDK.
// The user's API key lives in localStorage and is sent only to api.anthropic.com.

const SDK_URL = "https://cdn.jsdelivr.net/npm/@anthropic-ai/sdk@1.9.0/+esm";
const MODEL = "claude-opus-5-5";

let sdkPromise;
const loadSdk = () => (sdkPromise ??= import(SDK_URL).then((m) => m.default ?? m.Anthropic));

async function ask(apiKey, system, prompt, schema, effort = "medium") {
  const Anthropic = await loadSdk();
  const client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true });
  let response;
  try {
    response = await client.beta.messages.create({
      model: MODEL,
      max_tokens: 16000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort, format: { type: "json_schema", schema } },
      system,
      messages: [{ role: "user", content: prompt }],
    });
  } catch (err) {
    if (err instanceof Anthropic.AuthenticationError) throw new Error("That API key was rejected. Check it under “API key”.");
    if (err instanceof Anthropic.RateLimitError) throw new Error("Rate limited by the API. Wait a moment and try again.");
    if (err instanceof Anthropic.APIConnectionError) throw new Error("Couldn't reach api.anthropic.com. Check your connection.");
    if (err instanceof Anthropic.APIError) throw new Error(`API error ${err.status ?? ""}: ${err.message}`);
    throw err;
  }
  if (response.stop_reason === "refusal") throw new Error("Claude declined this request. Try rephrasing the theme.");
  if (response.stop_reason === "max_tokens") throw new Error("The answer was cut off. Try asking for fewer items.");
  const text = response.content.filter((b) => b.type === "text").map((b) => b.text).join("");
  return JSON.parse(text);
}

const axisPair = {
  type: "object",
  properties: { low: { type: "string" }, high: { type: "string" } },
  required: ["low", "high"],
  additionalProperties: false,
};

const SETUP_SCHEMA = {
  type: "object",
  properties: {
    title: { type: "string" },
    xOptions: { type: "array", items: axisPair },
    yOptions: { type: "array", items: axisPair },
    items: { type: "array", items: { type: "string" } },
  },
  required: ["title", "xOptions", "yOptions", "items"],
  additionalProperties: false,
};

const DATA_SCHEMA = {
  type: "object",
  properties: {
    title: { type: "string" },
    centerNote: { type: "string" },
    source: { type: "string" },
    points: {
      type: "array",
      items: {
        type: "object",
        properties: {
          name: { type: "string" },
          x: { type: "number" },
          y: { type: "number" },
          value: { type: "string" },
          note: { type: "string" },
        },
        required: ["name", "x", "y", "value", "note"],
        additionalProperties: false,
      },
    },
    reply: { type: "string" },
  },
  required: ["title", "centerNote", "source", "points", "reply"],
  additionalProperties: false,
};

const SYSTEM = `You help people make opinionated two-axis quadrant charts, like "What your Bangalore rent buys you" (x: Worse life → Better life, y: Cheap → Expensive, one dot per neighbourhood).
Axis labels are short (1–3 words), plain, and opposite each other. Titles are punchy, 3–7 words, no colon.`;

export async function suggestSetup(apiKey, theme) {
  return ask(
    apiKey,
    SYSTEM,
    `Theme: ${theme}

Suggest:
- title: a chart title.
- xOptions: 3 candidate horizontal axes (left = low/worse, right = high/better).
- yOptions: 3 candidate vertical axes (bottom = low, top = high). Put the most natural pair first in each list.
- items: 25–40 well-known things to plot for this theme (names only, the way locals write them).`,
    SETUP_SCHEMA,
    "low",
  );
}

export async function generateData(apiKey, spec, items, { instruction = "", existing = [] } = {}) {
  const current = existing.length
    ? `\nCurrent data (JSON):\n${JSON.stringify(existing)}\n\nChange requested by the user: ${instruction}\nReturn the full updated list.`
    : `\nItems to plot: ${items.length ? items.join(", ") : "pick 25–40 well-known ones yourself"}.`;
  return ask(
    apiKey,
    SYSTEM,
    `Chart theme: ${spec.theme || spec.title}
Title: ${spec.title}
Horizontal axis: ${spec.x.low} (x = -10) → ${spec.x.high} (x = +10)
Vertical axis: ${spec.y.low} (y = -10) → ${spec.y.high} (y = +10)
${current}

Score every item on both axes from -10 to +10 using your best knowledge. 0 is the average of the items in this chart, so spread them across all four quadrants. Use the full range; the most extreme item on each axis should sit near ±9.
- value: the real-world figure behind the y score when there is one (e.g. "₹45k/month"), else "".
- note: one short reason for its position (max 12 words).
- centerNote: one line saying what the crossing point means (e.g. "Average 2BHK rent of these areas: ₹28k a month"), or "".
- source: one line footnote naming what the scores are based on, ending with "Estimated by Claude; verify before publishing."
- title: keep the given title unless the user asked to change it.
- reply: one or two friendly sentences to the user about what you plotted or changed, mentioning anything surprising.`,
    DATA_SCHEMA,
    "medium",
  );
}
