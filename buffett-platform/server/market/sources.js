// Live market data sources. All free and keyless unless noted.
// Each function returns normalized rows or throws; the aggregator handles failures.
import crypto from "node:crypto";
import { getSecret, getSettings } from "../config.js";

const UA = "Mozilla/5.0 (compatible; investment-desk/0.1)";

export async function fetchJson(url, { headers = {}, timeoutMs = 12000 } = {}) {
  const res = await fetch(url, { headers: { "User-Agent": UA, Accept: "application/json", ...headers }, signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok) throw new Error(`${new URL(url).host} responded ${res.status}`);
  return res.json();
}

const pct = (a, b) => (b ? ((a - b) / b) * 100 : null);
const r2 = (v) => (v === null || v === undefined || !Number.isFinite(v) ? null : Math.round(v * 100) / 100);

// ---- Stocks, funds, indices, yields: Yahoo Finance chart endpoint --------

export async function yahooQuote(symbol) {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=1y&interval=1d`;
  const data = await fetchJson(url);
  const result = data?.chart?.result?.[0];
  if (!result) throw new Error(`No data for ${symbol}`);
  const meta = result.meta || {};
  const closes = (result.indicators?.quote?.[0]?.close || []).filter((c) => Number.isFinite(c));
  const price = meta.regularMarketPrice ?? closes.at(-1);
  const prevClose = closes.length > 1 ? closes.at(-2) : meta.chartPreviousClose;
  const high52 = Math.max(meta.fiftyTwoWeekHigh ?? -Infinity, ...closes);
  const low52 = Math.min(meta.fiftyTwoWeekLow ?? Infinity, ...closes);
  const ago = (n) => (closes.length > n ? closes.at(-1 - n) : null);
  return {
    symbol,
    name: meta.longName || meta.shortName || symbol,
    type: meta.instrumentType || "EQUITY",
    currency: meta.currency || "USD",
    price: r2(price),
    dayChangePct: r2(pct(price, prevClose)),
    weekChangePct: r2(pct(price, ago(5))),
    monthChangePct: r2(pct(price, ago(21))),
    yearChangePct: r2(pct(price, closes[0])),
    high52: r2(high52),
    low52: r2(low52),
    offHighPct: r2(pct(price, high52)), // negative = below the 52 week high
    aboveLowPct: r2(pct(price, low52)),
    marketState: meta.marketState || null,
    asOf: meta.regularMarketTime ? new Date(meta.regularMarketTime * 1000).toISOString() : new Date().toISOString(),
  };
}

export async function yahooQuotes(symbols) {
  const out = [];
  const errors = [];
  // Small batches to stay polite to a free endpoint.
  for (let i = 0; i < symbols.length; i += 6) {
    const settled = await Promise.allSettled(symbols.slice(i, i + 6).map(yahooQuote));
    settled.forEach((s, j) => (s.status === "fulfilled" ? out.push(s.value) : errors.push(`${symbols[i + j]}: ${s.reason.message}`)));
  }
  if (!out.length && symbols.length) throw new Error(errors[0] || "Yahoo Finance unavailable");
  return { rows: out, errors };
}

// ---- Crypto: CoinGecko ---------------------------------------------------

export async function coingeckoMarkets(ids) {
  const url = `https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&ids=${ids.join(",")}&price_change_percentage=24h,7d,30d`;
  const data = await fetchJson(url);
  return data.map((c) => ({
    id: c.id,
    symbol: String(c.symbol).toUpperCase(),
    name: c.name,
    price: c.current_price,
    marketCap: c.market_cap,
    dayChangePct: r2(c.price_change_percentage_24h_in_currency ?? c.price_change_percentage_24h),
    weekChangePct: r2(c.price_change_percentage_7d_in_currency),
    monthChangePct: r2(c.price_change_percentage_30d_in_currency),
    offAthPct: r2(c.ath_change_percentage),
    ath: c.ath,
    volume24h: c.total_volume,
  }));
}

/** Crypto Fear and Greed index: 0 = extreme fear, 100 = extreme greed. */
export async function fearGreed() {
  const data = await fetchJson("https://api.alternative.me/fng/?limit=1");
  const row = data?.data?.[0];
  if (!row) throw new Error("Fear and Greed index unavailable");
  return { value: Number(row.value), label: row.value_classification };
}

// ---- Binance -------------------------------------------------------------

const binanceBase = () => getSettings().binance.baseUrl.replace(/\/$/, "");

/** Public 24h tickers. No key required. */
export async function binanceTickers(symbols = ["BTCUSDT", "ETHUSDT", "SOLUSDT", "BNBUSDT", "XRPUSDT"]) {
  const url = `${binanceBase()}/api/v3/ticker/24hr?symbols=${encodeURIComponent(JSON.stringify(symbols))}`;
  const data = await fetchJson(url);
  return data.map((t) => ({
    symbol: t.symbol,
    price: Number(t.lastPrice),
    dayChangePct: r2(Number(t.priceChangePercent)),
    high24h: Number(t.highPrice),
    low24h: Number(t.lowPrice),
    quoteVolume: Number(t.quoteVolume),
  }));
}

/**
 * Signed, READ-ONLY account snapshot. This module deliberately contains no order
 * or withdrawal endpoints. Create the API key with reading permission only.
 */
export async function binanceAccount() {
  const key = getSecret("BINANCE_API_KEY");
  const secret = getSecret("BINANCE_API_SECRET");
  if (!key || !secret) return { connected: false, reason: "No Binance API key configured." };
  const qs = `omitZeroBalances=true&recvWindow=10000&timestamp=${Date.now()}`;
  const sig = crypto.createHmac("sha256", secret).update(qs).digest("hex");
  const account = await fetchJson(`${binanceBase()}/api/v3/account?${qs}&signature=${sig}`, { headers: { "X-MBX-APIKEY": key } });
  const balances = (account.balances || [])
    .map((b) => ({ asset: b.asset, free: Number(b.free), locked: Number(b.locked), total: Number(b.free) + Number(b.locked) }))
    .filter((b) => b.total > 0);

  // Value everything in USDT using public prices.
  let prices = {};
  try {
    const all = await fetchJson(`${binanceBase()}/api/v3/ticker/price`);
    prices = Object.fromEntries(all.map((p) => [p.symbol, Number(p.price)]));
  } catch {
    /* valuation is best effort */
  }
  const stable = new Set(["USDT", "USDC", "FDUSD", "BUSD", "DAI", "TUSD", "USD"]);
  let totalUsd = 0;
  for (const b of balances) {
    const px = stable.has(b.asset) ? 1 : prices[`${b.asset}USDT`] ?? prices[`${b.asset}USD`] ?? null;
    b.usdValue = px === null ? null : r2(b.total * px);
    if (b.usdValue) totalUsd += b.usdValue;
  }
  balances.sort((a, b) => (b.usdValue || 0) - (a.usdValue || 0));
  const stableUsd = balances.filter((b) => stable.has(b.asset)).reduce((s, b) => s + (b.usdValue || 0), 0);
  return {
    connected: true,
    canTrade: Boolean(account.canTrade),
    canWithdraw: Boolean(account.canWithdraw),
    totalUsd: r2(totalUsd),
    stablecoinUsd: r2(stableUsd),
    balances: balances.slice(0, 40),
    warning: account.canWithdraw ? "This API key has withdrawal permission. Replace it with a read-only key." : null,
  };
}

// ---- Optional fundamentals: Financial Modeling Prep (needs FMP_API_KEY) ---

export async function fundamentals(symbol) {
  const key = getSecret("FMP_API_KEY");
  if (!key) return { available: false, reason: "No FMP_API_KEY configured. Use web search for fundamentals instead." };
  const base = "https://financialmodelingprep.com/stable";
  const q = `symbol=${encodeURIComponent(symbol)}&apikey=${encodeURIComponent(key)}`;
  const [profile, ratios, cash] = await Promise.allSettled([
    fetchJson(`${base}/profile?${q}`),
    fetchJson(`${base}/ratios-ttm?${q}`),
    fetchJson(`${base}/cash-flow-statement?${q}&limit=5`),
  ]);
  const p = profile.value?.[0] || {};
  const r = ratios.value?.[0] || {};
  const cf = (cash.value || []).map((y) => ({
    year: y.fiscalYear || y.calendarYear || y.date,
    netIncome: y.netIncome,
    depreciationAndAmortization: y.depreciationAndAmortization,
    capitalExpenditure: y.capitalExpenditure,
    operatingCashFlow: y.operatingCashFlow ?? y.netCashProvidedByOperatingActivities,
    freeCashFlow: y.freeCashFlow,
    // Approximation of Buffett's owner earnings: net income + D&A - capex (capex is negative in the statement).
    ownerEarningsApprox: (y.netIncome ?? 0) + (y.depreciationAndAmortization ?? 0) + (y.capitalExpenditure ?? 0),
  }));
  return {
    available: true,
    symbol,
    name: p.companyName,
    sector: p.sector,
    industry: p.industry,
    marketCap: p.marketCap ?? p.mktCap,
    description: p.description ? String(p.description).slice(0, 600) : undefined,
    ratiosTTM: r,
    cashFlowHistory: cf,
  };
}
