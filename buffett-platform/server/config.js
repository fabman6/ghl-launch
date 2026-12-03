// Settings, secrets and paths. Secrets come from env first, then data/secrets.json
// (written by the dashboard). Secret values are never sent back to the browser.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(here, "..");
export const DATA_DIR = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(ROOT, "data");
fs.mkdirSync(DATA_DIR, { recursive: true });

// Minimal .env loader (no dependency). Existing env vars win.
const envFile = path.join(ROOT, ".env");
if (fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}

export function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(path.join(DATA_DIR, file), "utf8"));
  } catch {
    return fallback;
  }
}

export function writeJson(file, value, mode) {
  const full = path.join(DATA_DIR, file);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  const tmp = `${full}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(value, null, 2), mode ? { mode } : undefined);
  fs.renameSync(tmp, full);
}

// ---- Secrets -------------------------------------------------------------

export const SECRET_KEYS = {
  ANTHROPIC_API_KEY: "Claude API key. Powers the watcher, analyst and advisor.",
  OPENAI_API_KEY: "OpenAI key, used only for Whisper speech to text.",
  BINANCE_API_KEY: "Binance API key. Create it READ-ONLY (no trading, no withdrawals).",
  BINANCE_API_SECRET: "Binance API secret for the key above.",
  FMP_API_KEY: "Optional. Financial Modeling Prep key for company fundamentals.",
  ALERT_WEBHOOK_URL: "Optional. Slack or Discord webhook that receives escalated opportunities.",
};

let secretCache = null;
function fileSecrets() {
  if (!secretCache) secretCache = readJson("secrets.json", {});
  return secretCache;
}

export function getSecret(name) {
  return process.env[name] || fileSecrets()[name] || "";
}

export function setSecrets(patch) {
  const next = { ...fileSecrets() };
  for (const [k, v] of Object.entries(patch)) {
    if (!(k in SECRET_KEYS)) continue;
    if (v === null || v === "") delete next[k];
    else if (typeof v === "string") next[k] = v.trim();
  }
  secretCache = next;
  writeJson("secrets.json", next, 0o600);
}

export function secretStatus() {
  return Object.entries(SECRET_KEYS).map(([name, description]) => ({
    name,
    description,
    set: Boolean(getSecret(name)),
    source: process.env[name] ? "env" : fileSecrets()[name] ? "dashboard" : null,
  }));
}

// ---- Settings ------------------------------------------------------------

export const DEFAULT_SETTINGS = {
  watcher: {
    enabled: true,
    intervalMinutes: 5,
    cooldownHours: 12, // do not re-alert on the same asset+signal within this window
    maxEscalationsPerHour: 3, // cap on analyst wake-ups (the expensive model)
  },
  models: {
    watcher: process.env.WATCHER_MODEL || "claude-haiku-5-5",
    analyst: process.env.ANALYST_MODEL || "claude-opus-5-5",
    advisor: process.env.ADVISOR_MODEL || "claude-opus-5-5",
  },
  watchlist: {
    // Businesses Buffett-style investors tend to follow, plus broad market, rate and sector proxies.
    stocks: [
      "BRK-B", "AAPL", "KO", "AXP", "BAC", "CVX", "OXY", "MCO", "KHC", "V", "MA", "COST",
      "JNJ", "PG", "MSFT", "GOOGL", "AMZN", "UNP", "JPM", "WMT",
    ],
    funds: ["SPY", "VTI", "QQQ", "IWM", "VNQ", "SCHD", "TLT", "SHV", "GLD", "XLE", "XLF"],
    macro: ["^GSPC", "^VIX", "^IRX", "^TNX", "^TYX"],
    crypto: ["bitcoin", "ethereum", "solana", "binancecoin", "ripple"],
  },
  thresholds: {
    stockDrawdownPct: 20, // percent below 52 week high that flags "quality on sale"
    stockDayMovePct: 5,
    indexCorrectionPct: 10,
    cryptoDayDropPct: 8,
    cryptoDaySpikePct: 15,
    fearGreedFear: 25,
    fearGreedGreed: 75,
    vixFear: 30,
  },
  webSearch: true, // let the analyst and advisor use Anthropic-hosted web search for live research
  binance: { baseUrl: process.env.BINANCE_BASE_URL || "https://api.binance.com" },
  whisper: {
    baseUrl: process.env.WHISPER_BASE_URL || "https://api.openai.com/v1",
    model: process.env.WHISPER_MODEL || "whisper-1",
  },
};

function merge(base, over) {
  if (Array.isArray(base) || typeof base !== "object" || base === null) return over === undefined ? base : over;
  const out = { ...base };
  for (const k of Object.keys(over || {})) out[k] = k in base ? merge(base[k], over[k]) : over[k];
  return out;
}

let settingsCache = null;
export function getSettings() {
  if (!settingsCache) settingsCache = merge(DEFAULT_SETTINGS, readJson("settings.json", {}));
  return settingsCache;
}

export function updateSettings(patch) {
  const saved = merge(readJson("settings.json", {}), patch);
  // merge() only keeps keys known to the left side when nested; allow new top-level keys from patch
  for (const k of Object.keys(patch)) if (!(k in saved)) saved[k] = patch[k];
  const s = merge(DEFAULT_SETTINGS, saved);
  s.watcher.intervalMinutes = Math.min(1440, Math.max(1, Number(s.watcher.intervalMinutes) || 5));
  writeJson("settings.json", saved);
  settingsCache = s;
  return s;
}

export const DEMO_MODE = process.env.DEMO_MODE === "1";
export const PORT = Number(process.env.PORT || 4747);
export const HOST = process.env.HOST || "127.0.0.1";
export const DASHBOARD_TOKEN = process.env.DASHBOARD_TOKEN || "";
