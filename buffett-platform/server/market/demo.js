// Fixture snapshot used when DEMO_MODE=1 or when no live source is reachable.
// It is always flagged demo:true and the dashboard shows a banner. Never act on it.

const q = (symbol, name, price, day, wk, mo, offHigh, aboveLow) => ({
  symbol, name, type: "EQUITY", currency: "USD", price,
  dayChangePct: day, weekChangePct: wk, monthChangePct: mo, yearChangePct: null,
  high52: Math.round((price / (1 + offHigh / 100)) * 100) / 100,
  low52: Math.round((price / (1 + aboveLow / 100)) * 100) / 100,
  offHighPct: offHigh, aboveLowPct: aboveLow, marketState: "DEMO", asOf: new Date().toISOString(),
});

export function demoSnapshot(reason) {
  return {
    asOf: new Date().toISOString(),
    demo: true,
    demoReason: reason,
    stocks: [
      q("BRK-B", "Berkshire Hathaway B", 100, 0.3, 1.1, 2.0, -2.1, 24.0),
      q("AAPL", "Apple", 100, -1.2, -2.4, -4.0, -9.5, 18.2),
      q("KO", "Coca-Cola", 100, 0.2, 0.5, -1.0, -7.3, 9.1),
      q("AXP", "American Express", 100, -5.6, -8.2, -12.5, -22.4, 6.3),
      q("BAC", "Bank of America", 100, -1.9, -3.0, -6.1, -14.8, 11.0),
      q("OXY", "Occidental Petroleum", 100, -2.2, -6.5, -11.0, -27.9, 2.4),
      q("COST", "Costco", 100, 0.6, 1.9, 3.3, -1.2, 31.5),
      q("JNJ", "Johnson & Johnson", 100, 0.1, -0.4, -2.2, -11.0, 5.2),
    ],
    funds: [
      q("SPY", "S&P 500 ETF", 100, -1.4, -3.2, -6.0, -11.2, 14.0),
      q("VNQ", "Real Estate ETF", 100, -0.8, -2.0, -5.5, -16.3, 4.9),
      q("TLT", "20+ Year Treasury ETF", 100, 0.7, 1.5, 2.2, -8.8, 6.0),
      q("GLD", "Gold ETF", 100, 0.4, 1.0, 4.1, -1.5, 28.0),
      q("XLE", "Energy Sector ETF", 100, -1.8, -4.4, -8.2, -18.7, 3.8),
    ],
    crypto: [
      { id: "bitcoin", symbol: "BTC", name: "Bitcoin", price: 100, marketCap: null, dayChangePct: -9.4, weekChangePct: -15.2, monthChangePct: -22.0, offAthPct: -38.0, ath: 161.3, volume24h: null },
      { id: "ethereum", symbol: "ETH", name: "Ethereum", price: 100, marketCap: null, dayChangePct: -11.1, weekChangePct: -18.9, monthChangePct: -27.5, offAthPct: -52.0, ath: 208.3, volume24h: null },
      { id: "solana", symbol: "SOL", name: "Solana", price: 100, marketCap: null, dayChangePct: -13.0, weekChangePct: -21.4, monthChangePct: -30.2, offAthPct: -61.0, ath: 256.4, volume24h: null },
    ],
    binance: [],
    macro: {
      sp500: q("^GSPC", "S&P 500", 100, -1.4, -3.2, -6.0, -11.2, 14.0),
      vix: 31.5,
      tbill3mYieldPct: 4.2,
      treasury10yYieldPct: 4.4,
      treasury30yYieldPct: 4.7,
      cryptoFearGreed: { value: 18, label: "Extreme Fear" },
    },
    errors: [reason],
  };
}
