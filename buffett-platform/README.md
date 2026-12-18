# Buffett Desk

An investment platform that applies Warren Buffett's methodology to every place you can put money: stocks, funds, bonds and cash, real estate, vending machines and other route businesses, flips, lending, crypto, commodities and collectibles. It serves every capital level from $100 to $1M plus and shows how to scale from one tier to the next.

**It is decision support, not a licensed adviser, and it never places trades.** Exchange integrations are read-only.

## What is in it

| Piece | What it does |
|---|---|
| **Watcher** (Claude Haiku) | Every 5 minutes: pulls a market snapshot, computes rule-based signals, and has Haiku triage them through the Buffett lens. Stays quiet unless something is worth attention. |
| **Analyst** (Claude Opus) | Woken by the watcher when a candidate deserves real work. Researches with tools and web search, then files a memo: verdict (ACT / WATCH / PASS), thesis, valuation, risks, and sizing for each capital tier. |
| **Core advisor** (Claude Opus) | The agent you talk to, by text or voice. Knows your profile, the watcher's flags, live data, the vehicle catalog and the calculators. |
| **Voice** | Speak to the advisor through Whisper. Replies can be read aloud. |
| **Dashboard** | Market pulse, live opportunity feed, memos, watchlist, playbook by capital tier, calculators, settings and API key management. |
| **Knowledge base** | `knowledge/*.md`: Buffett's principles, how his method changed with capital size, his view of every asset class, and his decision process. Loaded into every agent's system prompt. Edit or add files to extend it. |
| **Vehicle catalog** | 45 vehicles across 10 categories, each with minimum capital, liquidity, effort, risks, how to start, and a Buffett fit score from 1 (speculation) to 5 (core). |
| **Calculators** | Compound growth, owner earnings intrinsic value with margin of safety, rental property, vending or route business, flip, and debt payoff versus investing. The agents use these for all arithmetic. |

## Run it

Easiest: double-click `start.command` (Mac) or `start.bat` (Windows). It installs what it needs, starts the server and opens the dashboard. Requires Node.js 20 or newer from nodejs.org.

Or from a terminal:

```bash
cd buffett-platform
npm install
cp .env.example .env    # add keys here, or enter them in the dashboard under Settings
npm start               # http://127.0.0.1:4747
```

`npm run demo` starts with fixture market data so you can explore offline. `npm test` runs the unit tests.

### Keys

| Key | Needed for | Without it |
|---|---|---|
| `ANTHROPIC_API_KEY` | Haiku watcher triage, analyst memos, advisor chat | Watcher runs on rules only, advisor is offline |
| `OPENAI_API_KEY` | Whisper voice input | Falls back to the browser's built-in speech recognition where available. Or set `WHISPER_BASE_URL` to a self-hosted Whisper server. |
| `BINANCE_API_KEY` / `BINANCE_API_SECRET` | Your Binance balances in the dashboard and for the advisor | Public Binance prices still work |
| `FMP_API_KEY` | Company fundamentals and owner earnings history | The agents use web search for fundamentals |
| `ALERT_WEBHOOK_URL` | Slack or Discord message when the analyst files an ACT or WATCH memo | Dashboard only |

**Binance:** create the key with read permission only. The code has no order or withdrawal endpoints, and the dashboard warns if a key has withdrawal permission. US users set `BINANCE_BASE_URL=https://api.binance.us`.

## How the watcher wakes the analyst

```
every 5 min
  market snapshot  (Yahoo Finance, CoinGecko, Binance, crypto fear and greed)
  -> rule-based signals  (drawdowns, sharp drops, 52 week lows, VIX, sentiment extremes)
  -> Haiku triage  (which of these would a Buffett-style investor care about?)
  -> opportunity cards on the dashboard
  -> escalate == true  ->  analyst agent  ->  memo  ->  dashboard + webhook
```

Cost controls: a per-alert cooldown (default 12 hours), a cap on analyst wake-ups per hour (default 3), and prompt caching on the knowledge base. All adjustable under Settings.

## How Buffett's view of crypto is handled

Buffett classes assets as productive (businesses, farms, real estate), currency-denominated (cash, bonds), or non-productive (gold, bitcoin, collectibles), and he does not invest in the third group. The platform covers crypto because you asked for every vehicle and because those markets move fast, but it applies his lens honestly: crypto is labelled speculative everywhere, price moves alone never count as a buy signal, and advice is limited to a small, unlevered, pre-decided sleeve bought in fear rather than greed.

## Security

- Listens on `127.0.0.1` only by default. To expose it, set `HOST` and a `DASHBOARD_TOKEN` (the server refuses to start on a public address without one), then open the dashboard once with `?token=...`. Put it behind HTTPS.
- Keys entered in the dashboard are stored in `data/secrets.json` (mode 600, git-ignored) and never returned to the browser.

## Layout

```
server/
  index.js        API, SSE stream, static dashboard, scheduler
  watcher.js      5 minute loop and Haiku triage
  analyst.js      woken agent that files memos
  advisor.js      chat agent
  llm.js          Claude client, system prompt, streaming tool loop
  tools.js        tools shared by the agents
  signals.js      rule-based signal detection
  vehicles.js     vehicle catalog, capital tiers, scaling ladder
  calculators.js  deterministic math
  whisper.js      speech to text
  market/         data sources, snapshot aggregator, demo fixture
knowledge/        the Buffett method, in markdown
public/           dashboard (no build step)
test/             unit tests
```

## Extending it

- **More exchanges or brokers:** add a read-only fetcher in `server/market/sources.js`, a tool in `server/tools.js`, and a key name in `SECRET_KEYS` in `server/config.js`.
- **More signals:** add rules in `server/signals.js`. Real estate listings, business-for-sale feeds or local deal sources fit the same shape: produce `{key, asset, vehicle, severity, fact, lens}`.
- **More knowledge:** drop markdown files into `knowledge/`.
- **Trade execution** is deliberately absent. If you add it later, keep a human approval step in front of every order.
