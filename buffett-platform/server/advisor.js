// The core advisor: the agent users talk to (typed or by voice).
import { getSettings } from "./config.js";
import { runAgent, systemBlocks, hasClaude, describeError } from "./llm.js";
import { advisorTools, webSearch } from "./tools.js";
import { getChat, newChat, saveChat, getProfile, listOpportunities } from "./store.js";
import { tierFor } from "./vehicles.js";

const ROLE = `ROLE: CORE ADVISOR. You are talking directly with the platform's owner or a member, by text or voice.

- Each user message starts with a <context> block the platform adds (date, saved profile, open opportunities). Treat it as background, not as something the user said. Do not recite it back.
- If you do not know their capital, time and debts, ask briefly or call get_profile. When they tell you facts about their situation, save them with update_profile.
- When asked "what should I invest in" or "what opportunities are there", combine: their tier playbook (list_vehicles), current conditions (get_market_snapshot), and what the watcher has flagged (get_opportunities). Rank a short list. Lead with the single best next move.
- When asked to evaluate a specific deal (a vending route, a rental, a flip, a stock), collect the few numbers you need, run the calculator, and give a verdict with the margin of safety.
- Always show how the person scales: what this move earns, when to reinvest, and what the next tier unlocks.
- Voice questions arrive as transcribed speech and may contain transcription errors. Infer the sensible meaning.`;

function contextBlock() {
  const p = getProfile();
  const tier = tierFor(p.capital);
  const opps = listOpportunities({ limit: 5 })
    .map((o) => `- ${o.asset}: ${o.headline}${o.memo ? ` [analyst: ${o.memo.verdict}]` : ""}`)
    .join("\n");
  return `<context>
Date: ${new Date().toISOString().slice(0, 16).replace("T", " ")} UTC
Profile: capital $${p.capital} (tier: ${tier.label}, ${tier.range}); adds $${p.monthlyContribution}/month; horizon ${p.horizonYears}y; ${p.hoursPerWeek}h/week available; risk ${p.riskTolerance}; high interest debt $${p.highInterestDebt}; emergency fund ${p.emergencyFundMonths} months; skills: ${p.skills || "n/a"}; circle of competence: ${p.circleOfCompetence || "n/a"}; goals: ${p.goals || "n/a"}
Latest watcher flags:
${opps || "- none"}
</context>`;
}

/**
 * Handles one chat turn. `send(event, data)` streams events to the browser.
 * History is stored in API format and only ever appended to.
 */
export async function chatTurn({ chatId, text, viaVoice = false, send, signal }) {
  const chat = (chatId && getChat(chatId)) || newChat();
  send("chat", { id: chat.id });

  if (!hasClaude()) {
    const msg = "The advisor needs a Claude API key. Add one under Settings, Integrations, then ask again. The dashboard, calculators, playbook and rule-based watcher work without it.";
    send("text", { delta: msg });
    send("done", { text: msg });
    return;
  }

  const userText = String(text).slice(0, 8000);
  chat.messages.push({ role: "user", content: `${contextBlock()}\n\n${viaVoice ? "(spoken) " : ""}${userText}` });
  chat.transcript.push({ role: "user", text: userText, at: new Date().toISOString(), viaVoice });
  const rollbackTo = chat.messages.length - 1;

  try {
    const s = getSettings();
    const result = await runAgent({
      model: s.models.advisor,
      system: systemBlocks(ROLE),
      messages: chat.messages,
      tools: [...advisorTools, ...(s.webSearch === false ? [] : [webSearch])],
      effort: "medium",
      onText: (delta) => send("text", { delta }),
      onTool: (t) => send("tool", { name: t.name }),
      signal,
    });
    chat.transcript.push({ role: "assistant", text: result.text, at: new Date().toISOString() });
    if (!chat.title) chat.title = userText.slice(0, 60);
    saveChat(chat);
    send("done", { text: result.text, usage: result.usage });
  } catch (err) {
    // Drop the failed turn so the stored history stays valid for the next request.
    chat.messages.length = rollbackTo;
    chat.transcript.pop();
    saveChat(chat);
    send("error", { message: signal?.aborted ? "Stopped." : describeError(err) });
  }
}
