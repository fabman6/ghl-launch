// HTTP server: JSON API, SSE event stream, static dashboard, and the watcher scheduler.
import path from "node:path";
import express from "express";
import { ROOT, PORT, HOST, DASHBOARD_TOKEN, DEMO_MODE, getSettings, updateSettings, secretStatus, setSecrets } from "./config.js";
import { bus, getProfile, saveProfile, listOpportunities, getOpportunity, updateOpportunity, listRuns, getChat } from "./store.js";
import { getSnapshot } from "./market/index.js";
import { binanceAccount } from "./market/sources.js";
import { detectSignals } from "./signals.js";
import { TIERS, VEHICLES, CATEGORIES, tierFor, vehiclesFor, nextUnlocks } from "./vehicles.js";
import { CALCULATORS, runCalculator } from "./calculators.js";
import { hasClaude } from "./llm.js";
import { startWatcher, tick, watcherState } from "./watcher.js";
import { wakeAnalyst } from "./analyst.js";
import { chatTurn } from "./advisor.js";
import { transcribe, whisperReady } from "./whisper.js";

const loopback = ["127.0.0.1", "localhost", "::1"].includes(HOST);
if (!loopback && !DASHBOARD_TOKEN) {
  console.error("Refusing to listen on a non-local address without DASHBOARD_TOKEN. This dashboard stores API keys.");
  process.exit(1);
}

const app = express();
app.disable("x-powered-by");
app.use(express.json({ limit: "1mb" }));

// Optional shared-secret auth for every API route.
app.use("/api", (req, res, next) => {
  if (!DASHBOARD_TOKEN) return next();
  const given = req.get("x-dashboard-token") || req.query.token;
  if (given === DASHBOARD_TOKEN) return next();
  res.status(401).json({ error: "Missing or wrong dashboard token." });
});

const wrap = (fn) => (req, res) => Promise.resolve(fn(req, res)).catch((e) => res.status(500).json({ error: e.message || String(e) }));
const tierJson = (t) => ({ ...t, max: Number.isFinite(t.max) ? t.max : null });

app.get(
  "/api/state",
  wrap((req, res) => {
    const profile = getProfile();
    res.json({
      profile,
      tier: tierJson(tierFor(profile.capital)),
      settings: getSettings(),
      secrets: secretStatus(),
      watcher: watcherState(),
      claudeReady: hasClaude(),
      whisperReady: whisperReady(),
      demoMode: DEMO_MODE,
      calculators: Object.fromEntries(Object.entries(CALCULATORS).map(([k, v]) => [k, v.label])),
    });
  }),
);

app.get(
  "/api/snapshot",
  wrap(async (req, res) => {
    const snapshot = await getSnapshot({ force: req.query.force === "1" });
    res.json({ snapshot, signals: detectSignals(snapshot, getSettings().thresholds) });
  }),
);

// ---- Opportunities ----
app.get("/api/opportunities", wrap((req, res) => res.json(listOpportunities({ limit: Math.min(100, Number(req.query.limit) || 50) }))));
app.post(
  "/api/opportunities/:id/analyze",
  wrap((req, res) => {
    if (!getOpportunity(req.params.id)) return res.status(404).json({ error: "Not found" });
    if (!hasClaude()) return res.status(400).json({ error: "Add a Claude API key under Settings to wake the analyst." });
    wakeAnalyst(req.params.id).catch(() => {});
    res.json({ ok: true });
  }),
);
app.post(
  "/api/opportunities/:id/dismiss",
  wrap((req, res) => {
    const row = updateOpportunity(req.params.id, { status: "dismissed" });
    row ? res.json(row) : res.status(404).json({ error: "Not found" });
  }),
);

// ---- Watcher ----
app.get("/api/watcher/runs", wrap((req, res) => res.json(listRuns())));
app.post("/api/watcher/run", wrap(async (req, res) => res.json(await tick({ manual: true }))));

// ---- Profile, settings, secrets ----
app.put(
  "/api/profile",
  wrap((req, res) => {
    const profile = saveProfile(req.body || {});
    res.json({ profile, tier: tierJson(tierFor(profile.capital)) });
  }),
);
app.put(
  "/api/settings",
  wrap((req, res) => {
    const allowed = ["watcher", "models", "watchlist", "thresholds", "binance", "whisper", "webSearch"];
    const patch = Object.fromEntries(Object.entries(req.body || {}).filter(([k]) => allowed.includes(k)));
    const settings = updateSettings(patch);
    if (patch.watcher) startWatcher(); // apply new interval or on/off immediately
    res.json({ settings, watcher: watcherState() });
  }),
);
app.put(
  "/api/secrets",
  wrap((req, res) => {
    setSecrets(req.body || {});
    res.json({ secrets: secretStatus(), claudeReady: hasClaude(), whisperReady: whisperReady() });
  }),
);

// ---- Playbook ----
app.get(
  "/api/vehicles",
  wrap((req, res) => {
    const capital = Math.max(0, Number(req.query.capital) || 0);
    res.json({
      capital,
      tier: tierJson(tierFor(capital)),
      tiers: TIERS.map(tierJson),
      categories: CATEGORIES,
      reachable: vehiclesFor(capital),
      all: VEHICLES,
      next: nextUnlocks(capital),
    });
  }),
);
app.post("/api/calc/:kind", wrap((req, res) => res.json(runCalculator(req.params.kind, req.body || {}))));

// ---- Integrations ----
app.get(
  "/api/binance",
  wrap(async (req, res) => {
    try {
      res.json(await binanceAccount());
    } catch (e) {
      res.json({ connected: false, reason: `Binance request failed: ${e.message}` });
    }
  }),
);

// ---- Advisor chat (streamed as server-sent events over the POST response) ----
app.get("/api/chat/:id", wrap((req, res) => {
  const chat = getChat(req.params.id);
  chat ? res.json({ id: chat.id, transcript: chat.transcript }) : res.status(404).json({ error: "Not found" });
}));
app.post("/api/chat", async (req, res) => {
  const text = String(req.body?.text || "").trim();
  if (!text) return res.status(400).json({ error: "Empty message." });
  res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform", Connection: "keep-alive", "X-Accel-Buffering": "no" });
  const abort = new AbortController();
  res.on("close", () => !res.writableEnded && abort.abort());
  const send = (event, data) => !res.writableEnded && res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  try {
    await chatTurn({ chatId: req.body.chatId, text, viaVoice: Boolean(req.body.viaVoice), send, signal: abort.signal });
  } catch (e) {
    send("error", { message: e.message || String(e) });
  }
  res.end();
});

// ---- Voice: raw audio in, transcript out ----
app.post("/api/transcribe", express.raw({ type: () => true, limit: "25mb" }), wrap(async (req, res) => {
  if (!whisperReady()) return res.status(400).json({ error: "Add an OpenAI API key (for Whisper) under Settings, or set WHISPER_BASE_URL to a self-hosted Whisper server." });
  if (!req.body?.length) return res.status(400).json({ error: "No audio received." });
  res.json({ text: await transcribe(req.body, req.get("content-type") || "audio/webm") });
}));

// ---- Live event stream for the dashboard ----
app.get("/api/events", (req, res) => {
  res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform", Connection: "keep-alive", "X-Accel-Buffering": "no" });
  res.write("retry: 5000\n\n");
  const onEvent = (e) => res.write(`event: ${e.type}\ndata: ${JSON.stringify(e.payload)}\n\n`);
  const ping = setInterval(() => res.write(": ping\n\n"), 25_000);
  bus.on("event", onEvent);
  req.on("close", () => {
    clearInterval(ping);
    bus.off("event", onEvent);
  });
});

app.use(express.static(path.join(ROOT, "public")));

app.listen(PORT, HOST, () => {
  console.log(`Buffett investment desk running at http://${HOST}:${PORT}`);
  console.log(`Watcher: ${getSettings().watcher.enabled ? `every ${getSettings().watcher.intervalMinutes} min` : "off"} | Claude: ${hasClaude() ? "connected" : "no key (rules-only mode)"}${DEMO_MODE ? " | DEMO DATA" : ""}`);
  startWatcher();
});
