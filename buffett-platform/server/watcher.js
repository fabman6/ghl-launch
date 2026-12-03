// The watcher: every N minutes (default 5) it pulls a market snapshot, computes
// rule-based signals, and has a Haiku model triage them through the Buffett lens.
// Candidates worth real work wake the analyst agent (the larger model).
import { z } from "zod";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { getSettings } from "./config.js";
import { claude, hasClaude, knowledge, describeError } from "./llm.js";
import { getSnapshot, snapshotDigest } from "./market/index.js";
import { detectSignals } from "./signals.js";
import { addOpportunity, recentlyAlerted, escalationsInLastHour, listOpportunities, logRun, emit } from "./store.js";
import { wakeAnalyst } from "./analyst.js";
import { VEHICLES } from "./vehicles.js";

const WATCHER_SYSTEM = `You are the market watcher for an investment desk that follows Warren Buffett's methodology. You run every few minutes. Your job is triage: read the market snapshot and the rule-based signals, and decide which items, if any, are worth surfacing to the humans and which deserve waking the senior analyst (an expensive model that does deep research).

Think like Buffett's screening instinct:
- A price drop is only interesting if value probably has not dropped as much. Quality businesses on sale, broad market fear, and forced selling are interesting. Speculative assets moving around are mostly noise.
- Crypto, gold and other non-productive assets are speculation in this framework. Surface extreme fear or extreme froth as context for people who hold a small sleeve, but escalate them to the analyst only at genuine extremes.
- Most ticks, nothing deserves escalation. Returning zero candidates is a good answer. Do not manufacture urgency.
- Prefer one strong candidate over five weak ones. Merge related signals about the same asset into one candidate.
- Do not repeat items listed under "already alerted recently" unless the situation has materially worsened or improved.
- If the snapshot is marked DEMO DATA, still triage it, but say in market_note that the data is not live.

For each candidate set "key" to the exact key of the main signal it is based on. Set escalate true only when a senior analyst's time is justified: a meaningful dislocation in a quality asset or the broad market, or an extreme in sentiment. Never use em dashes.

Reference: condensed Buffett method
${condense(knowledge())}`;

// The watcher only needs the decision rules, not the full history. Keeps Haiku prompts small.
function condense(kb) {
  const start = kb.indexOf("# The Decision Process");
  return start >= 0 ? kb.slice(start) : kb.slice(0, 12000);
}

const TriageSchema = z.object({
  market_note: z.string().describe("One or two sentences on overall conditions through the Buffett lens."),
  candidates: z.array(
    z.object({
      key: z.string().describe("Exact key of the primary signal this candidate is based on."),
      asset: z.string(),
      vehicle: z.string().describe("Vehicle id such as stocks, index, tbills, bitcoin, altcoins, reits."),
      headline: z.string().describe("Under 90 characters. What happened."),
      reasoning: z.string().describe("Two to four sentences: why this might matter to a Buffett-style investor and what must be checked."),
      urgency: z.enum(["low", "medium", "high"]),
      escalate: z.boolean().describe("Wake the senior analyst for a full memo."),
    }),
  ),
});

const state = { timer: null, running: false, lastRun: null, nextRunAt: null, lastError: null };
export const watcherState = () => ({ ...state, timer: undefined, enabled: getSettings().watcher.enabled, intervalMinutes: getSettings().watcher.intervalMinutes, mode: hasClaude() ? "haiku" : "rules-only" });

export function startWatcher() {
  stopWatcher();
  const { enabled, intervalMinutes } = getSettings().watcher;
  if (!enabled) return;
  const ms = intervalMinutes * 60_000;
  state.nextRunAt = new Date(Date.now() + 5000).toISOString();
  // First scan shortly after boot, then on the interval.
  state.timer = setTimeout(function loop() {
    state.nextRunAt = new Date(Date.now() + ms).toISOString();
    state.timer = setTimeout(loop, ms);
    tick().catch(() => {});
  }, 5000);
  state.timer.unref?.();
}

export function stopWatcher() {
  if (state.timer) clearTimeout(state.timer);
  state.timer = null;
  state.nextRunAt = null;
}

export async function tick({ manual = false } = {}) {
  if (state.running) return { skipped: "A scan is already running." };
  state.running = true;
  const startedAt = new Date();
  const s = getSettings();
  const run = { at: startedAt.toISOString(), manual, mode: "rules-only", signals: 0, surfaced: 0, escalated: 0, note: "", demo: false, error: null };
  emit("watcher_status", { running: true });
  try {
    const snapshot = await getSnapshot({ force: true });
    run.demo = snapshot.demo;
    const signals = detectSignals(snapshot, s.thresholds);
    run.signals = signals.length;
    const fresh = signals.filter((sig) => !recentlyAlerted(sig.key, s.watcher.cooldownHours));

    let candidates;
    if (hasClaude()) {
      run.mode = "haiku";
      try {
        const triage = await haikuTriage(snapshot, signals, fresh, s);
        run.note = triage.market_note;
        run.usage = triage.usage;
        candidates = triage.candidates;
      } catch (err) {
        run.error = `Haiku triage failed, used rules instead: ${describeError(err)}`;
        run.mode = "rules-fallback";
        candidates = rulesTriage(fresh);
      }
    } else {
      run.note = "No Claude API key configured. Running on rules only: add a key under Settings to enable Haiku triage and analyst memos.";
      candidates = rulesTriage(fresh);
    }

    const byKey = Object.fromEntries(signals.map((sig) => [sig.key, sig]));
    const knownVehicles = new Set(VEHICLES.map((v) => v.id));
    for (const c of candidates) {
      const sig = byKey[c.key];
      const key = sig ? sig.key : `ai:${c.asset}:${c.headline}`.toLowerCase().slice(0, 120);
      if (recentlyAlerted(key, s.watcher.cooldownHours)) continue;
      const related = sig ? signals.filter((x) => x.asset === sig.asset) : [];
      const opp = addOpportunity({
        key,
        asset: c.asset || sig?.asset,
        symbol: sig?.symbol || null,
        vehicle: knownVehicles.has(c.vehicle) ? c.vehicle : sig?.vehicle || "stocks",
        kind: sig?.kind || "ai_flag",
        headline: c.headline,
        reasoning: c.reasoning,
        urgency: c.urgency,
        speculative: Boolean(sig?.speculative),
        facts: related.map((x) => x.fact),
        source: run.mode,
        demo: snapshot.demo,
      });
      run.surfaced++;
      // The analyst is the expensive step: needs a key, and is rate limited per hour.
      if (c.escalate && hasClaude() && escalationsInLastHour() < s.watcher.maxEscalationsPerHour) {
        run.escalated++;
        wakeAnalyst(opp.id).catch(() => {});
      }
    }
    state.lastError = run.error;
  } catch (err) {
    run.error = describeError(err);
    state.lastError = run.error;
  } finally {
    run.durationMs = Date.now() - startedAt.getTime();
    state.running = false;
    state.lastRun = run;
    logRun(run);
    emit("watcher_status", { running: false });
  }
  return run;
}

async function haikuTriage(snapshot, signals, fresh, s) {
  const recent = listOpportunities({ limit: 15 }).map((o) => `- ${o.key} | ${o.asset} | ${o.headline} | ${o.createdAt}`);
  const freshKeys = new Set(fresh.map((x) => x.key));
  const content = `${snapshotDigest(snapshot)}

RULE-BASED SIGNALS (key | severity | fact | lens)
${signals.map((x) => `${x.key} | ${x.severity} | ${x.fact} | ${x.lens}${freshKeys.has(x.key) ? "" : " | (already alerted recently)"}`).join("\n") || "none firing"}

ALREADY ALERTED RECENTLY
${recent.join("\n") || "nothing yet"}

Triage this tick.`;

  const response = await claude().messages.parse({
    model: s.models.watcher,
    max_tokens: 4000,
    system: [{ type: "text", text: WATCHER_SYSTEM, cache_control: { type: "ephemeral", ttl: "1h" } }],
    messages: [{ role: "user", content }],
    output_config: { effort: "low", format: zodOutputFormat(TriageSchema) },
  });
  if (response.stop_reason === "refusal" || !response.parsed_output) throw new Error("Watcher model returned no usable triage.");
  return {
    ...response.parsed_output,
    usage: { input: response.usage.input_tokens, output: response.usage.output_tokens, cacheRead: response.usage.cache_read_input_tokens || 0 },
  };
}

/** Without a model: surface medium and high severity signals as they are. Nothing is escalated. */
function rulesTriage(fresh) {
  const seen = new Set();
  return fresh
    .filter((sig) => sig.severity !== "low")
    .filter((sig) => !seen.has(sig.asset) && seen.add(sig.asset)) // signals arrive sorted by severity: keep the strongest per asset
    .slice(0, 6)
    .map((sig) => ({ key: sig.key, asset: sig.asset, vehicle: sig.vehicle, headline: sig.fact.slice(0, 90), reasoning: sig.lens, urgency: sig.severity, escalate: sig.severity === "high" }));
}
