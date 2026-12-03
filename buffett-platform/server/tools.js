// Tools the advisor and analyst agents can call. Each is {name, description, schema, run}.
import { z } from "zod";
import { getSettings } from "./config.js";
import { getSnapshot, snapshotDigest, getQuote } from "./market/index.js";
import { binanceAccount, fundamentals } from "./market/sources.js";
import { CALCULATORS, runCalculator } from "./calculators.js";
import { TIERS, tierFor, vehiclesFor, nextUnlocks, CATEGORIES } from "./vehicles.js";
import { getProfile, saveProfile, listOpportunities } from "./store.js";
import { detectSignals } from "./signals.js";

const marketSnapshot = {
  name: "get_market_snapshot",
  description:
    "Current snapshot of the whole watchlist: stocks, funds, sector and bond ETFs, gold, crypto, Treasury yields, VIX, crypto fear and greed, plus the rule-based signals currently firing. Call this before commenting on market conditions or prices.",
  schema: z.object({}),
  run: async () => {
    const snap = await getSnapshot();
    const signals = detectSignals(snap, getSettings().thresholds);
    return `${snapshotDigest(snap)}\n\nSIGNALS FIRING\n${signals.map((s) => `- [${s.severity}] ${s.fact}`).join("\n") || "none"}`;
  },
};

const quote = {
  name: "get_quote",
  description: "Price, day/week/month change and 52 week range for one stock, ETF or index (Yahoo symbol such as KO, BRK-B, ^GSPC) or a watchlist crypto symbol (BTC, ETH).",
  schema: z.object({ symbol: z.string().min(1).max(20) }),
  run: ({ symbol }) => getQuote(symbol),
};

const fundamentalsTool = {
  name: "get_fundamentals",
  description:
    "Company profile, trailing ratios and five years of cash flow with an owner earnings approximation (net income + D&A - capex). Requires an FMP key; if unavailable, use web search for the 10-K figures instead.",
  schema: z.object({ symbol: z.string().min(1).max(12) }),
  run: ({ symbol }) => fundamentals(symbol.toUpperCase()),
};

const vehicles = {
  name: "list_vehicles",
  description:
    "The platform's catalog of investment vehicles reachable at a given capital level, each with minimum capital, liquidity, effort, Buffett fit score (5 = core Buffett territory, 1 = speculation), typical returns, risks and how to start. Also returns the capital tier playbook and what the next tier unlocks. Use it to ground recommendations and scaling plans.",
  schema: z.object({
    capital: z.number().min(0).describe("Investable dollars"),
    category: z.enum(CATEGORIES).optional(),
    min_buffett_fit: z.number().int().min(1).max(5).optional(),
  }),
  run: ({ capital, category, min_buffett_fit }) => {
    const tier = tierFor(capital);
    return {
      tier: { label: tier.label, range: tier.range, focus: tier.focus, playbook: tier.playbook, graduate: tier.graduate },
      vehicles: vehiclesFor(capital, { category, minFit: min_buffett_fit ?? 1 }),
      nextTier: nextUnlocks(capital),
    };
  },
};

const calculator = {
  name: "run_calculator",
  description: `Exact arithmetic for investment decisions. Always use this instead of mental math. Kinds and their inputs:
- compound: principal, monthlyContribution, annualReturnPct, years, inflationPct
- intrinsic_value: ownerEarnings, growthPct, growthYears, terminalGrowthPct, discountPct, marginOfSafetyPct, price
- rental_property: price, closingAndRepairs, monthlyRent, vacancyPct, monthlyOperatingExpenses, downPaymentPct, loanRatePct, loanYears
- unit_business (vending, laundromat, ATM): units, costPerUnit, monthlyRevenuePerUnit, costOfGoodsPct, locationCommissionPct, otherMonthlyCostsPerUnit, hoursPerMonthPerUnit, hourlyValueOfYourTime
- flip: buyPrice, improvementCosts, sellingFeesPct, otherCosts, expectedSalePrice, pessimisticSalePrice, holdingDays, hoursOfWork
- debt_vs_invest: debtBalance, debtRatePct, expectedInvestReturnPct, taxRateOnGainsPct`,
  schema: z.object({
    kind: z.enum(Object.keys(CALCULATORS)),
    inputs: z.record(z.string(), z.number()),
  }),
  run: ({ kind, inputs }) => runCalculator(kind, inputs),
};

const profile = {
  name: "get_profile",
  description: "The user's saved investor profile: capital, monthly contribution, horizon, hours per week, risk tolerance, debts, emergency fund, skills, circle of competence, goals.",
  schema: z.object({}),
  run: () => ({ ...getProfile(), tier: tierFor(getProfile().capital).label }),
};

const updateProfile = {
  name: "update_profile",
  description: "Save facts the user tells you about their situation (for example new capital amount, debts, skills, goals) so future advice and the dashboard reflect them. Only include fields the user actually stated.",
  schema: z.object({
    capital: z.number().min(0).optional(),
    monthlyContribution: z.number().min(0).optional(),
    horizonYears: z.number().min(0).optional(),
    hoursPerWeek: z.number().min(0).optional(),
    riskTolerance: z.enum(["conservative", "moderate", "aggressive"]).optional(),
    highInterestDebt: z.number().min(0).optional(),
    emergencyFundMonths: z.number().min(0).optional(),
    skills: z.string().optional(),
    circleOfCompetence: z.string().optional(),
    goals: z.string().optional(),
  }),
  run: (patch) => ({ saved: true, profile: saveProfile(patch) }),
};

const opportunities = {
  name: "get_opportunities",
  description: "Recent opportunities surfaced by the 5 minute market watcher, including analyst verdicts and memo summaries where the analyst was woken.",
  schema: z.object({ limit: z.number().int().min(1).max(30).optional() }),
  run: ({ limit }) =>
    listOpportunities({ limit: limit ?? 12 }).map((o) => ({
      id: o.id,
      when: o.createdAt,
      asset: o.asset,
      headline: o.headline,
      urgency: o.urgency,
      status: o.status,
      verdict: o.memo?.verdict ?? null,
      summary: o.memo?.summary ?? o.reasoning,
    })),
};

const binance = {
  name: "get_binance_portfolio",
  description: "Read-only view of the user's connected Binance account: balances valued in USD and stablecoin cash available. Returns connected:false if no API key is configured.",
  schema: z.object({}),
  run: async () => {
    try {
      return await binanceAccount();
    } catch (e) {
      return { connected: false, reason: `Binance request failed: ${e.message}` };
    }
  },
};

const tiers = {
  name: "get_scaling_ladder",
  description: "All six capital tiers ($100 through $1M plus) with focus, playbook and graduation criteria. Use it to build a plan that scales the user from their current tier upward.",
  schema: z.object({}),
  run: () => TIERS.map((t) => ({ label: t.label, range: t.range, focus: t.focus, playbook: t.playbook, graduate: t.graduate })),
};

// Anthropic-hosted web search for live research (news behind a price move, 10-K figures, local market data).
export const webSearch = { type: "web_search_20260209", name: "web_search", max_uses: 6 };

export const researchTools = [marketSnapshot, quote, fundamentalsTool, vehicles, calculator, profile, opportunities, binance, tiers];
export const advisorTools = [...researchTools, updateProfile];
