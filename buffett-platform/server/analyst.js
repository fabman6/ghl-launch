// The analyst is the agent the watcher wakes up. It investigates one flagged
// opportunity with tools and files a Buffett-style memo with a verdict.
import { z } from "zod";
import { getSettings, getSecret } from "./config.js";
import { runAgent, systemBlocks, describeError } from "./llm.js";
import { researchTools, webSearch } from "./tools.js";
import { getProfile, updateOpportunity, getOpportunity, emit } from "./store.js";
import { tierFor } from "./vehicles.js";

const ROLE = `ROLE: ANALYST. The market watcher has woken you to investigate one flagged opportunity.

Do the work a careful analyst would do before bringing an idea to Buffett:
1. Establish the facts. Pull the quote and market snapshot. Use web search to find out WHY the price moved and whether the news changes long-term economics. Get fundamentals where they exist.
2. Run the four filters: understandable, durable advantage, trustworthy management or operator, sensible price with a margin of safety. For non-productive assets (crypto, gold), state plainly that they cannot be valued by cash flows and treat the question as sizing of a speculative sleeve.
3. Value it roughly with the calculator when there are earnings to value. State your assumptions. Compare the yield to the T-bill rate.
4. Decide. Most flagged moves deserve PASS or WATCH. Use ACT only when the facts support buying with a margin of safety for an ordinary investor.
5. Say what it means at each capital tier, because readers range from $100 to $1M plus. If the best expression for small accounts is an index fund or "nothing, keep building your base", say that.

When you are done, call submit_memo exactly once. That is how your work is delivered. Never use em dashes.`;

const memoSchema = z.object({
  verdict: z.enum(["ACT", "WATCH", "PASS"]).describe("ACT: worth buying now with a margin of safety. WATCH: interesting, name the price or event to wait for. PASS: no."),
  conviction: z.number().int().min(1).max(5),
  summary: z.string().describe("Two or three sentences a busy person can act on."),
  thesis: z.string().describe("Markdown. What happened, why, and the Buffett-lens analysis: understandability, moat, management, value versus price."),
  valuation: z.string().describe("Markdown. Rough intrinsic value reasoning and margin of safety, or why it cannot be valued."),
  risks: z.array(z.string()).describe("Ways this loses money permanently."),
  sizing: z.object({
    under_1k: z.string(),
    from_1k_to_10k: z.string(),
    from_10k_to_100k: z.string(),
    over_100k: z.string(),
  }),
  for_this_user: z.string().describe("One concrete recommendation for the saved profile's capital and situation."),
  next_steps: z.array(z.string()),
  change_my_mind: z.string().describe("What fact or price would flip the verdict."),
  time_sensitivity: z.enum(["none", "days", "weeks"]),
});

const running = new Set();

export async function wakeAnalyst(oppId) {
  const opp = getOpportunity(oppId);
  if (!opp || running.has(oppId)) return;
  running.add(oppId);
  const escalatedAt = opp.escalatedAt || new Date().toISOString();
  updateOpportunity(oppId, { status: "analyzing", escalatedAt, error: null });

  let memo = null;
  const submit = {
    name: "submit_memo",
    description: "File the finished investment memo. Call exactly once, at the end.",
    schema: memoSchema,
    run: (input) => {
      memo = input;
      return "Memo filed.";
    },
  };

  const profile = getProfile();
  const prompt = `The watcher flagged this at ${opp.createdAt}:

Asset: ${opp.asset}
Vehicle class: ${opp.vehicle}
Signal: ${opp.headline}
Facts: ${(opp.facts || []).join(" ")}
Watcher's reasoning: ${opp.reasoning || "n/a"}
${opp.speculative ? "Note: this is a non-productive asset in Buffett's framework.\n" : ""}${opp.demo ? "WARNING: the market data behind this flag is DEMO data, not live. Say so in the summary.\n" : ""}
Saved user profile: capital $${profile.capital}, tier ${tierFor(profile.capital).label}, adds $${profile.monthlyContribution}/month, horizon ${profile.horizonYears} years, ${profile.hoursPerWeek} hours/week, risk ${profile.riskTolerance}, high interest debt $${profile.highInterestDebt}, emergency fund ${profile.emergencyFundMonths} months. Circle of competence: ${profile.circleOfCompetence || "not stated"}.

Today is ${new Date().toISOString().slice(0, 10)}. Investigate and file the memo.`;

  try {
    const s = getSettings();
    const tools = [...researchTools, submit, ...(s.webSearch === false ? [] : [webSearch])];
    const messages = [{ role: "user", content: prompt }];
    const result = await runAgent({
      model: s.models.analyst,
      system: systemBlocks(ROLE),
      messages,
      tools,
      effort: "high",
      onTool: (t) => emit("analyst_activity", { oppId, tool: t.name }),
    });
    if (!memo) {
      // The model answered in prose without filing. Keep the work rather than lose it.
      memo = { verdict: "WATCH", conviction: 2, summary: result.text.slice(0, 400), thesis: result.text, valuation: "", risks: [], sizing: null, for_this_user: "", next_steps: [], change_my_mind: "", time_sensitivity: "none", unstructured: true };
    }
    memo.model = s.models.analyst;
    memo.completedAt = new Date().toISOString();
    memo.usage = result.usage;
    const row = updateOpportunity(oppId, { status: "analyzed", memo });
    notify(row).catch(() => {});
    return row;
  } catch (err) {
    updateOpportunity(oppId, { status: "error", error: describeError(err) });
  } finally {
    running.delete(oppId);
  }
}

/** Optional Slack / Discord webhook for analyzed opportunities with an ACT or WATCH verdict. */
async function notify(opp) {
  const url = getSecret("ALERT_WEBHOOK_URL");
  if (!url || !opp?.memo || opp.memo.verdict === "PASS") return;
  const text = `[${opp.memo.verdict}] ${opp.asset}: ${opp.memo.summary}`;
  await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text, content: text }), // Slack reads `text`, Discord reads `content`
    signal: AbortSignal.timeout(8000),
  });
}
