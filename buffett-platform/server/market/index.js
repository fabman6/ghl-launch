// Aggregates all sources into one market snapshot, with caching and a clearly
// labelled demo fallback when every live source is unreachable.
import { DEMO_MODE, getSettings } from "../config.js";
import { yahooQuotes, coingeckoMarkets, fearGreed, binanceTickers } from "./sources.js";
import { demoSnapshot } from "./demo.js";

let cache = { at: 0, snapshot: null };
const CACHE_MS = 60_000;

export async function getSnapshot({ force = false } = {}) {
  if (!force && cache.snapshot && Date.now() - cache.at < CACHE_MS) return cache.snapshot;
  const snapshot = DEMO_MODE ? demoSnapshot("DEMO_MODE=1 is set.") : await liveSnapshot();
  cache = { at: Date.now(), snapshot };
  return snapshot;
}

async function liveSnapshot() {
  const { watchlist } = getSettings();
  const errors = [];
  const [stocks, funds, macro, crypto, fng, binance] = await Promise.allSettled([
    yahooQuotes(watchlist.stocks),
    yahooQuotes(watchlist.funds),
    yahooQuotes(watchlist.macro),
    coingeckoMarkets(watchlist.crypto),
    fearGreed(),
    binanceTickers(),
  ]);
  const take = (s, label) => {
    if (s.status === "fulfilled") return s.value;
    errors.push(`${label}: ${s.reason?.message || s.reason}`);
    return null;
  };
  const st = take(stocks, "stocks");
  const fu = take(funds, "funds");
  const ma = take(macro, "macro");
  const cr = take(crypto, "crypto");
  const fg = take(fng, "fear_greed");
  const bn = take(binance, "binance");
  for (const part of [st, fu, ma]) if (part?.errors?.length) errors.push(...part.errors);

  // If nothing at all came back, fall back to demo data and say so loudly.
  if (!st && !fu && !ma && !cr) return demoSnapshot(`All live sources failed (${errors[0] || "network unreachable"}).`);

  const macroRows = ma?.rows || [];
  const find = (sym) => macroRows.find((r) => r.symbol === sym);
  return {
    asOf: new Date().toISOString(),
    demo: false,
    stocks: st?.rows || [],
    funds: fu?.rows || [],
    crypto: cr || [],
    binance: bn || [],
    macro: {
      sp500: find("^GSPC") || null,
      vix: find("^VIX")?.price ?? null,
      // Yahoo quotes Treasury yield indices in percent.
      tbill3mYieldPct: find("^IRX")?.price ?? null,
      treasury10yYieldPct: find("^TNX")?.price ?? null,
      treasury30yYieldPct: find("^TYX")?.price ?? null,
      cryptoFearGreed: fg,
    },
    errors,
  };
}

/** Compact text table for LLM prompts. Keeps tokens low and stable in shape. */
export function snapshotDigest(s) {
  const f = (v, suffix = "") => (v === null || v === undefined ? "n/a" : `${v}${suffix}`);
  const row = (r) => `${r.symbol} | ${f(r.price)} | day ${f(r.dayChangePct, "%")} | wk ${f(r.weekChangePct, "%")} | mo ${f(r.monthChangePct, "%")} | off 52w high ${f(r.offHighPct, "%")} | above 52w low ${f(r.aboveLowPct, "%")}`;
  const lines = [];
  lines.push(`Snapshot time: ${s.asOf}${s.demo ? "  (DEMO DATA, not live)" : ""}`);
  const m = s.macro || {};
  lines.push(
    `Macro: S&P 500 ${f(m.sp500?.price)} (day ${f(m.sp500?.dayChangePct, "%")}, off high ${f(m.sp500?.offHighPct, "%")}) | VIX ${f(m.vix)} | 3m T-bill ${f(m.tbill3mYieldPct, "%")} | 10y ${f(m.treasury10yYieldPct, "%")} | 30y ${f(m.treasury30yYieldPct, "%")} | Crypto fear-greed ${f(m.cryptoFearGreed?.value)} (${f(m.cryptoFearGreed?.label)})`,
  );
  if (s.stocks?.length) lines.push("STOCKS", ...s.stocks.map(row));
  if (s.funds?.length) lines.push("FUNDS / SECTORS / BONDS / GOLD", ...s.funds.map(row));
  if (s.crypto?.length)
    lines.push("CRYPTO", ...s.crypto.map((c) => `${c.symbol} | ${f(c.price)} | day ${f(c.dayChangePct, "%")} | wk ${f(c.weekChangePct, "%")} | mo ${f(c.monthChangePct, "%")} | off all-time high ${f(c.offAthPct, "%")}`));
  return lines.join("\n");
}

export async function getQuote(symbol) {
  const snap = await getSnapshot();
  const sym = String(symbol).toUpperCase();
  const hit = [...snap.stocks, ...snap.funds].find((r) => r.symbol.toUpperCase() === sym) || snap.crypto.find((c) => c.symbol === sym || c.id === String(symbol).toLowerCase());
  if (hit) return { ...hit, demo: snap.demo };
  if (snap.demo) return { error: `No demo data for ${symbol}. Live data sources are unreachable.` };
  const { yahooQuote } = await import("./sources.js");
  try {
    return await yahooQuote(sym);
  } catch (e) {
    return { error: `Could not fetch ${symbol}: ${e.message}` };
  }
}
