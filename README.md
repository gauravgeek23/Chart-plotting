# Quadrant Maker

A browser tool for making opinionated two-axis charts like *"What your Bangalore rent buys you"*.
A chat bot asks what you want to map and what goes on each axis, gets the data, and draws the chart.

## How it works

1. **Theme**: e.g. "Bangalore neighbourhoods to rent in".
2. **Horizontal axis**, left → right: e.g. `Worse life → Better life`.
3. **Vertical axis**, bottom → top: e.g. `Cheap → Expensive`.
4. **Items** to plot: your own list, or let Claude pick.
5. **Data**: Claude estimates a −10…+10 score on both axes for every item, or you type/paste it yourself.

When the chart is drawn you can keep chatting ("move Koramangala right", "add Hebbal") or edit the numbers in the
**Edit data** table. Hover a dot to see its scores and why it sits there. Export as **PNG** or **SVG**.

Everything runs in the browser. Your chart and chat are saved in `localStorage`. There's no server.

## Run it

It's a static site. Serve the folder with any static server:

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000. (Opening `index.html` straight from disk won't work, since ES modules need http.)

## Claude API key

Suggesting axes, estimating data and editing from chat use Claude (`claude-opus-5-5`) through the official
`@anthropic-ai/sdk`, called straight from the browser. Click **API key** and paste a key from
https://platform.claude.com. The key is stored only in your browser and sent only to `api.anthropic.com`.
Because the key sits in the browser, use this for personal use; for a public site, move the calls behind a small backend.

Without a key you can still type the scores yourself, paste CSV (`name,x,y,value,note`), or load the Bangalore demo.

Claude's scores are estimates from its training knowledge, not live data. Check them before publishing.

## Files

| File | What it does |
|---|---|
| `index.html`, `styles.css` | Layout: chat on the left, chart and data table on the right |
| `app.js` | Chat flow, data table, CSV import, export, saving state |
| `ai.js` | Claude calls (structured JSON output) |
| `chart.js` | SVG quadrant chart with automatic label placement and PNG export |
| `demo-data.js` | Bangalore sample, positions read off the reference chart (approximate) |
