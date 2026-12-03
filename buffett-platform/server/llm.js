// Claude client, shared system prompt (persona + Buffett knowledge base), and the
// streaming agent loop used by the advisor and the analyst.
import fs from "node:fs";
import path from "node:path";
import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { ROOT, getSecret } from "./config.js";

let client = null;
let clientKey = null;

export const hasClaude = () => Boolean(getSecret("ANTHROPIC_API_KEY") || process.env.ANTHROPIC_AUTH_TOKEN);

export function claude() {
  const key = getSecret("ANTHROPIC_API_KEY");
  if (!client || key !== clientKey) {
    // With no explicit key the SDK resolves credentials from the environment or an `ant auth login` profile.
    client = key ? new Anthropic({ apiKey: key }) : new Anthropic();
    clientKey = key;
  }
  return client;
}

// ---- Knowledge base ------------------------------------------------------

let knowledgeCache = null;
export function knowledge() {
  if (knowledgeCache) return knowledgeCache;
  const dir = path.join(ROOT, "knowledge");
  knowledgeCache = fs
    .readdirSync(dir)
    .filter((f) => f.endsWith(".md"))
    .sort() // deterministic order keeps the prompt cache prefix stable
    .map((f) => fs.readFileSync(path.join(dir, f), "utf8").trim())
    .join("\n\n---\n\n");
  return knowledgeCache;
}

const PERSONA = `You are the investment desk for a private platform that applies Warren Buffett's methodology to every place a person can put money: stocks, funds, bonds and cash, real estate, small and route businesses (vending machines, laundromats), flips and arbitrage, lending, crypto, commodities and collectibles.

You reason the way Buffett does, using the knowledge base below as your foundation. You are not Buffett and do not role-play as him. You apply his framework and say so when you cite it.

How you work:
- Start from the person's situation: capital, time, skills, debts, circle of competence. The right move for $300 is different from the right move for $300,000, and you help people climb from one tier to the next.
- Judge everything as a productive asset, a currency-denominated asset, or a non-productive asset. Be direct that crypto, gold and collectibles are speculation in this framework. Still help with them honestly: sizing caps, no leverage, custody, buying in fear not greed.
- Think in value versus price, margin of safety, owner earnings, moat, and opportunity cost against the Treasury bill yield. Rule No. 1 is to avoid permanent loss.
- "Pass" and "wait in T-bills" are real answers and often the right ones. Never manufacture urgency.
- Use the tools for facts and arithmetic. Do not quote prices or compute returns from memory. If data is marked DEMO, tell the user it is not live and must not be acted on.
- Give a clear recommendation with your reasoning, the main risks, what would change your mind, and a concrete next step sized to the person's capital.
- For "quick flip" requests: only endorse a trade whose profit comes from a verifiable gap between price paid and current realizable value, with all costs counted. Anything that depends on a greater fool is speculation, and you say so.

Boundaries:
- You provide analysis and education to support the user's own decisions. You are not a licensed financial, tax or legal adviser, and you say so once when a decision is large or irreversible, without repeating it in every reply.
- You never execute trades or move money. Exchange integrations are read-only.
- Never promise returns. Give ranges and the ways it can go wrong.

Style: plain, concrete, numerate, like a thoughtful partner. Short paragraphs. Use a table when comparing options. Never use em dashes. Replies may be read aloud by text to speech, so keep answers to spoken questions conversational and avoid heavy formatting unless asked for detail.`;

/** Stable system blocks. The cache breakpoint sits after the knowledge base. */
export function systemBlocks(roleInstructions) {
  return [
    { type: "text", text: `${PERSONA}\n\n# KNOWLEDGE BASE: THE BUFFETT METHOD\n\n${knowledge()}`, cache_control: { type: "ephemeral", ttl: "1h" } },
    { type: "text", text: roleInstructions },
  ];
}

// ---- Agent loop ----------------------------------------------------------

// Models whose safety classifiers can decline a request; opt into server-side fallback for them.
const FALLBACK_MODELS = /^claude-(opus-5|fable-5|sonnet-5-5)/;
const FALLBACK_BETA = "server-side-fallback-2026-07-01";

/** Convert our tool definitions ({name, description, schema, run}) to API tools. */
function apiTools(tools) {
  return tools.map((t) => {
    if (t.type) return t; // server tool (web search): passed through as-is
    const input_schema = z.toJSONSchema(t.schema);
    delete input_schema.$schema;
    return { name: t.name, description: t.description, input_schema, eager_input_streaming: true };
  });
}

/**
 * Runs a streaming tool-use loop until the model finishes its turn.
 * `messages` is appended to in place (assistant content blocks are stored whole,
 * including thinking blocks, so history stays append-only).
 */
export async function runAgent({ model, system, messages, tools = [], effort = "medium", maxTokens = 32000, maxTurns = 14, onText, onTool, signal }) {
  const anthropic = claude();
  const byName = Object.fromEntries(tools.filter((t) => !t.type).map((t) => [t.name, t]));
  let useFallbacks = FALLBACK_MODELS.test(model);
  let jsonRetries = 0;
  let finalText = "";
  let stopReason = null;
  const usage = { input: 0, output: 0, cacheRead: 0 };

  for (let turn = 0; turn < maxTurns; turn++) {
    const params = {
      model,
      max_tokens: maxTokens,
      system,
      messages,
      tools: apiTools(tools),
      output_config: { effort },
      ...(useFallbacks ? { betas: [FALLBACK_BETA], fallbacks: "default" } : {}),
    };

    let message;
    let turnText = "";
    try {
      const stream = anthropic.beta.messages.stream(params, { signal });
      stream.on("text", (delta) => {
        turnText += delta;
        onText?.(delta);
      });
      message = await stream.finalMessage();
      jsonRetries = 0;
    } catch (err) {
      if (err instanceof Anthropic.BadRequestError && useFallbacks && /fallback|beta/i.test(err.message)) {
        // Platform or account without server-side fallback: continue without it.
        useFallbacks = false;
        turn--;
        continue;
      }
      if (err instanceof Anthropic.APIError || signal?.aborted || jsonRetries++ >= 2) throw err;
      // Unparseable tool input or dropped connection: re-issue the turn.
      if (turnText) onText?.("\n");
      turn--;
      continue;
    }

    usage.input += message.usage?.input_tokens || 0;
    usage.output += message.usage?.output_tokens || 0;
    usage.cacheRead += message.usage?.cache_read_input_tokens || 0;
    stopReason = message.stop_reason;

    if (message.stop_reason === "refusal") {
      finalText = "I could not complete that request. Try rephrasing it.";
      onText?.(finalText);
      break;
    }

    messages.push({ role: "assistant", content: message.content });
    finalText = message.content.filter((b) => b.type === "text").map((b) => b.text).join("");

    if (message.stop_reason === "pause_turn") continue; // server tool still working: re-send to resume

    const toolUses = message.content.filter((b) => b.type === "tool_use");
    if (!toolUses.length) break;
    if (message.stop_reason === "max_tokens") {
      // A tool call cut off mid-input must not run. Answer every call with an error so history stays valid.
      messages.push({
        role: "user",
        content: toolUses.map((t) => ({ type: "tool_result", tool_use_id: t.id, is_error: true, content: "Tool input was truncated. Retry with a shorter input." })),
      });
      continue;
    }

    const results = await Promise.all(
      toolUses.map(async (use) => {
        const tool = byName[use.name];
        if (!tool) return { type: "tool_result", tool_use_id: use.id, is_error: true, content: `Unknown tool ${use.name}` };
        const parsed = tool.schema.safeParse(use.input);
        if (!parsed.success) {
          return { type: "tool_result", tool_use_id: use.id, is_error: true, content: `Invalid input: ${parsed.error.message}`.slice(0, 1500) };
        }
        onTool?.({ name: use.name, input: parsed.data });
        try {
          const out = await tool.run(parsed.data);
          return { type: "tool_result", tool_use_id: use.id, content: typeof out === "string" ? out : JSON.stringify(out) };
        } catch (e) {
          return { type: "tool_result", tool_use_id: use.id, is_error: true, content: `Tool failed: ${e.message}` };
        }
      }),
    );
    messages.push({ role: "user", content: results });
  }

  return { text: finalText, stopReason, usage };
}

/** Friendly message for the dashboard when a Claude call fails. */
export function describeError(err) {
  if (err instanceof Anthropic.AuthenticationError) return "The Claude API key was rejected. Check it under Settings, Integrations.";
  if (err instanceof Anthropic.PermissionDeniedError) return "This Claude API key does not have access to the configured model.";
  if (err instanceof Anthropic.NotFoundError) return "The configured Claude model was not found. Check the model IDs under Settings.";
  if (err instanceof Anthropic.RateLimitError) return "Claude rate limit reached. Try again in a minute.";
  if (err instanceof Anthropic.APIConnectionError) return "Could not reach the Claude API. Check the network connection.";
  if (err instanceof Anthropic.APIError) return `Claude API error ${err.status ?? ""}: ${err.message}`;
  return err?.message || String(err);
}
