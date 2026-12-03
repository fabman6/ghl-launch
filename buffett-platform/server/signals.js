// Deterministic signal detection. This runs before the Haiku watcher so the model
// triages facts instead of hunting through raw numbers, and so the platform still
// produces alerts when no Claude API key is configured (rules-only mode).

export function detectSignals(snapshot, thresholds) {
  const t = thresholds;
  const out = [];
  const add = (s) => out.push(s);
  const m = snapshot.macro || {};

  // ---- Market-wide ----
  if (m.sp500?.offHighPct !== null && m.sp500?.offHighPct !== undefined && m.sp500.offHighPct <= -t.indexCorrectionPct) {
    const bear = m.sp500.offHighPct <= -20;
    add({
      key: `index:sp500:${bear ? "bear" : "correction"}`,
      asset: "S&P 500",
      vehicle: "index",
      kind: bear ? "bear_market" : "market_correction",
      severity: bear ? "high" : "medium",
      fact: `S&P 500 is ${Math.abs(m.sp500.offHighPct)}% below its 52 week high.`,
      lens: "Broad declines put the whole market on sale. Buffett is a net buyer when others are fearful.",
    });
  }
  if (m.vix !== null && m.vix !== undefined && m.vix >= t.vixFear) {
    add({
      key: "macro:vix:fear",
      asset: "Market volatility (VIX)",
      vehicle: "index",
      kind: "fear_spike",
      severity: m.vix >= 40 ? "high" : "medium",
      fact: `VIX is ${m.vix}, at or above the fear threshold of ${t.vixFear}.`,
      lens: "Fear is the friend of the long-term buyer. Check the quality watchlist for forced selling.",
    });
  }
  if (m.tbill3mYieldPct !== null && m.tbill3mYieldPct !== undefined && m.tbill3mYieldPct >= 5) {
    add({
      key: "macro:tbill:high",
      asset: "3 month Treasury bill",
      vehicle: "tbills",
      kind: "high_riskfree_rate",
      severity: "low",
      fact: `3 month T-bills yield ${m.tbill3mYieldPct}%.`,
      lens: "A high risk-free rate raises the hurdle for every other idea and pays you to wait.",
    });
  }

  // ---- Individual stocks and funds ----
  for (const r of [...(snapshot.stocks || []), ...(snapshot.funds || [])]) {
    const isFund = (snapshot.funds || []).includes(r);
    if (r.offHighPct !== null && r.offHighPct <= -t.stockDrawdownPct) {
      add({
        key: `stock:${r.symbol}:drawdown`,
        asset: `${r.name} (${r.symbol})`,
        symbol: r.symbol,
        vehicle: isFund ? "index" : "stocks",
        kind: "quality_on_sale",
        severity: r.offHighPct <= -35 ? "high" : "medium",
        fact: `${r.symbol} is ${Math.abs(r.offHighPct)}% below its 52 week high (price ${r.price}).`,
        lens: "A large drawdown in a business on the quality watchlist. The question: has intrinsic value fallen as much as price?",
      });
    }
    if (r.dayChangePct !== null && r.dayChangePct <= -t.stockDayMovePct) {
      add({
        key: `stock:${r.symbol}:daydrop`,
        asset: `${r.name} (${r.symbol})`,
        symbol: r.symbol,
        vehicle: isFund ? "index" : "stocks",
        kind: "sharp_drop",
        severity: r.dayChangePct <= -10 ? "high" : "medium",
        fact: `${r.symbol} fell ${Math.abs(r.dayChangePct)}% today.`,
        lens: "Find out why. A temporary, fixable problem at a durable franchise is the classic Buffett setup. A broken moat is not.",
      });
    }
    if (r.aboveLowPct !== null && r.aboveLowPct <= 3 && r.offHighPct !== null && r.offHighPct <= -10) {
      add({
        key: `stock:${r.symbol}:52wlow`,
        asset: `${r.name} (${r.symbol})`,
        symbol: r.symbol,
        vehicle: isFund ? "index" : "stocks",
        kind: "near_52w_low",
        severity: "medium",
        fact: `${r.symbol} is within ${r.aboveLowPct}% of its 52 week low.`,
        lens: "Out of favor. Worth a look if the business economics are intact.",
      });
    }
  }

  // ---- Crypto (non-productive in Buffett's framework: flagged as speculation) ----
  const fg = m.cryptoFearGreed;
  if (fg && fg.value <= t.fearGreedFear) {
    add({
      key: "crypto:feargreed:fear",
      asset: "Crypto market sentiment",
      vehicle: "bitcoin",
      kind: "crypto_extreme_fear",
      severity: fg.value <= 15 ? "medium" : "low",
      speculative: true,
      fact: `Crypto Fear and Greed index is ${fg.value} (${fg.label}).`,
      lens: "Speculative asset. If a user holds a capped crypto sleeve, fear is the only time adding is defensible. Never a core position.",
    });
  }
  if (fg && fg.value >= t.fearGreedGreed) {
    add({
      key: "crypto:feargreed:greed",
      asset: "Crypto market sentiment",
      vehicle: "bitcoin",
      kind: "crypto_extreme_greed",
      severity: "low",
      speculative: true,
      fact: `Crypto Fear and Greed index is ${fg.value} (${fg.label}).`,
      lens: "Be fearful when others are greedy. A warning against chasing, and a prompt to trim an oversized sleeve.",
    });
  }
  for (const c of snapshot.crypto || []) {
    if (c.dayChangePct !== null && c.dayChangePct <= -t.cryptoDayDropPct) {
      add({
        key: `crypto:${c.id}:daydrop`,
        asset: `${c.name} (${c.symbol})`,
        symbol: c.symbol,
        vehicle: c.id === "bitcoin" ? "bitcoin" : "altcoins",
        kind: "crypto_sharp_drop",
        severity: c.dayChangePct <= -15 ? "medium" : "low",
        speculative: true,
        fact: `${c.symbol} is down ${Math.abs(c.dayChangePct)}% in 24 hours and ${Math.abs(c.offAthPct ?? 0)}% below its all-time high.`,
        lens: "Price alone is not value for an asset with no cash flows. Relevant only for a small, unlevered, pre-decided sleeve.",
      });
    }
    if (c.dayChangePct !== null && c.dayChangePct >= t.cryptoDaySpikePct) {
      add({
        key: `crypto:${c.id}:dayspike`,
        asset: `${c.name} (${c.symbol})`,
        symbol: c.symbol,
        vehicle: c.id === "bitcoin" ? "bitcoin" : "altcoins",
        kind: "crypto_spike",
        severity: "low",
        speculative: true,
        fact: `${c.symbol} is up ${c.dayChangePct}% in 24 hours.`,
        lens: "Froth warning. Do not chase. Consider rebalancing if the sleeve has grown past its cap.",
      });
    }
  }

  const rank = { high: 0, medium: 1, low: 2 };
  return out.sort((a, b) => rank[a.severity] - rank[b.severity]);
}
