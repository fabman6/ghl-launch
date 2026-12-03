// Dashboard front end. Plain ES modules, no build step.
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const money = (n) => (n === null || n === undefined ? "n/a" : "$" + Number(n).toLocaleString(undefined, { maximumFractionDigits: 0 }));
const pctCls = (v) => (v === null || v === undefined ? "" : v >= 0 ? "up" : "down");
const pct = (v) => (v === null || v === undefined ? "n/a" : `${v > 0 ? "+" : ""}${v}%`);
const ago = (iso) => {
  const s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
};

// Optional shared token: open the dashboard once with ?token=... and it is remembered.
const urlToken = new URLSearchParams(location.search).get("token");
if (urlToken) localStorage.setItem("dashToken", urlToken);
const TOKEN = localStorage.getItem("dashToken") || "";
const headers = (extra = {}) => ({ ...(TOKEN ? { "x-dashboard-token": TOKEN } : {}), ...extra });

async function api(path, { method = "GET", body } = {}) {
  const res = await fetch(`/api${path}`, { method, headers: headers(body ? { "Content-Type": "application/json" } : {}), body: body ? JSON.stringify(body) : undefined });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

let toastTimer;
function toast(msg) {
  const t = $("#toast");
  t.textContent = msg;
  t.classList.remove("hidden");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.add("hidden"), 3500);
}

// ---- Tiny safe markdown renderer (escapes first, then formats) ----
function md(src) {
  const inline = (t) => esc(t).replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>").replace(/(^|[^*])\*([^*\n]+)\*/g, "$1<em>$2</em>").replace(/`([^`]+)`/g, "<code>$1</code>");
  const lines = String(src || "").split("\n");
  let html = "";
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { i++; continue; }
    const h = line.match(/^(#{1,4})\s+(.*)/);
    if (h) { html += `<h${Math.min(4, h[1].length + 2)}>${inline(h[2])}</h${Math.min(4, h[1].length + 2)}>`; i++; continue; }
    if (/^\s*\|.*\|\s*$/.test(line) && /^\s*\|[\s:|-]+\|\s*$/.test(lines[i + 1] || "")) {
      const cells = (l) => l.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
      html += `<table><thead><tr>${cells(line).map((c) => `<th>${inline(c)}</th>`).join("")}</tr></thead><tbody>`;
      i += 2;
      while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) { html += `<tr>${cells(lines[i]).map((c) => `<td>${inline(c)}</td>`).join("")}</tr>`; i++; }
      html += "</tbody></table>";
      continue;
    }
    const isUl = (l) => /^\s*[-*]\s+/.test(l);
    const isOl = (l) => /^\s*\d+[.)]\s+/.test(l);
    if (isUl(line) || isOl(line)) {
      const ordered = isOl(line);
      const test = ordered ? isOl : isUl;
      html += ordered ? "<ol>" : "<ul>";
      while (i < lines.length && test(lines[i])) { html += `<li>${inline(lines[i].replace(/^\s*(?:[-*]|\d+[.)])\s+/, ""))}</li>`; i++; }
      html += ordered ? "</ol>" : "</ul>";
      continue;
    }
    const para = [];
    while (i < lines.length && lines[i].trim() && !/^(#{1,4})\s/.test(lines[i]) && !isUl(lines[i]) && !isOl(lines[i]) && !/^\s*\|.*\|\s*$/.test(lines[i])) para.push(lines[i++]);
    html += `<p>${para.map(inline).join("<br>")}</p>`;
  }
  return html;
}

// ---- State ----
const S = { state: null, opps: [], runs: [], snapshot: null, signals: [], chatId: localStorage.getItem("chatId") || null, pbCategory: null, calcKind: "compound" };

// ---- Navigation ----
function show(view) {
  $$("#nav button").forEach((b) => b.classList.toggle("on", b.dataset.view === view));
  $$(".view").forEach((v) => v.classList.toggle("on", v.id === `view-${view}`));
  if (view === "playbook") loadPlaybook();
  if (view === "advisor") $("#chatInput").focus();
  location.hash = view;
}
$("#nav").addEventListener("click", (e) => e.target.dataset.view && show(e.target.dataset.view));

// ---- Header status ----
function renderStatus() {
  const w = S.state.watcher;
  const pill = $("#watchPill");
  pill.className = `pill ${w.running ? "busy" : w.enabled ? "live" : ""}`;
  pill.lastElementChild.textContent = !w.enabled ? "Watcher off" : w.running ? "Scanning markets" : `Watcher on, ${w.mode === "haiku" ? "Haiku triage" : "rules only"}, every ${w.intervalMinutes} min`;
  $("#sideTier").textContent = S.state.tier.label;
  $("#sideCapital").textContent = `${money(S.state.profile.capital)} to deploy`;
  const b = $("#banner");
  const msgs = [];
  if (!S.state.claudeReady) msgs.push("No Claude API key yet: the watcher is running on rules only and the advisor is offline. Add a key under Settings.");
  b.textContent = msgs.join(" ");
  b.classList.toggle("hidden", !msgs.length);
}
setInterval(() => {
  const next = S.state?.watcher?.nextRunAt;
  if (!next || !S.state.watcher.enabled) return ($("#nextScan").textContent = "");
  const s = Math.max(0, Math.round((Date.parse(next) - Date.now()) / 1000));
  $("#nextScan").textContent = `Next scan in ${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}, 1000);

$("#scanNow").addEventListener("click", async () => {
  $("#scanNow").disabled = true;
  try {
    const run = await api("/watcher/run", { method: "POST" });
    toast(run.skipped || `Scan complete: ${run.signals} signals, ${run.surfaced} surfaced, ${run.escalated} sent to the analyst.`);
    await Promise.all([loadSnapshot(), loadOpps(), loadRuns()]);
  } catch (e) { toast(e.message); }
  $("#scanNow").disabled = false;
});

// ---- Desk ----
function renderPulse() {
  const s = S.snapshot;
  if (!s) return;
  $("#demoPill").classList.toggle("hidden", !s.demo);
  $("#demoPill").title = s.demoReason || "";
  const m = s.macro || {};
  const btc = (s.crypto || []).find((c) => c.symbol === "BTC");
  const tiles = [
    ["S&P 500", m.sp500?.price?.toLocaleString() ?? "n/a", m.sp500 ? `<span class="${pctCls(m.sp500.offHighPct)}">${pct(m.sp500.offHighPct)}</span> from 52w high` : ""],
    ["VIX (fear gauge)", m.vix ?? "n/a", m.vix >= 30 ? "Fear is elevated" : m.vix ? "Calm" : ""],
    ["3m T-bill: the hurdle", m.tbill3mYieldPct !== null && m.tbill3mYieldPct !== undefined ? `${m.tbill3mYieldPct}%` : "n/a", "Every idea must beat this"],
    ["10y Treasury", m.treasury10yYieldPct !== null && m.treasury10yYieldPct !== undefined ? `${m.treasury10yYieldPct}%` : "n/a", "Gravity for asset prices"],
    ["Crypto fear and greed", m.cryptoFearGreed?.value ?? "n/a", esc(m.cryptoFearGreed?.label || "")],
    ["Bitcoin", btc ? `$${btc.price.toLocaleString()}` : "n/a", btc ? `<span class="${pctCls(btc.dayChangePct)}">${pct(btc.dayChangePct)}</span> 24h` : ""],
  ];
  $("#pulse").innerHTML = tiles.map(([k, v, sub]) => `<div class="tile"><small>${k}</small><strong>${v}</strong><span>${sub}</span></div>`).join("");

  $("#signals").innerHTML = S.signals.length
    ? S.signals.map((x) => `<div><span class="badge ${x.severity === "high" ? "PASS" : x.severity === "medium" ? "WATCH" : ""}">${x.severity}</span> ${esc(x.fact)}</div>`).join("")
    : `<div class="muted">Nothing unusual. That is the normal state: no action needed.</div>`;

  const rows = [...(s.stocks || []), ...(s.funds || [])].sort((a, b) => (a.offHighPct ?? 0) - (b.offHighPct ?? 0));
  $("#watchTable").innerHTML =
    `<thead><tr><th>Asset</th><th>Price</th><th>Day</th><th>Week</th><th>Month</th><th>From 52w high</th></tr></thead><tbody>` +
    rows.map((r) => `<tr><td><strong>${esc(r.symbol)}</strong> <span class="muted">${esc(r.name)}</span></td><td>${r.price ?? "n/a"}</td><td class="${pctCls(r.dayChangePct)}">${pct(r.dayChangePct)}</td><td class="${pctCls(r.weekChangePct)}">${pct(r.weekChangePct)}</td><td class="${pctCls(r.monthChangePct)}">${pct(r.monthChangePct)}</td><td class="${pctCls(r.offHighPct)}">${pct(r.offHighPct)}</td></tr>`).join("") +
    (s.crypto || []).map((c) => `<tr><td><strong>${esc(c.symbol)}</strong> <span class="muted">${esc(c.name)}</span> <span class="badge spec">speculative</span></td><td>${c.price?.toLocaleString() ?? "n/a"}</td><td class="${pctCls(c.dayChangePct)}">${pct(c.dayChangePct)}</td><td class="${pctCls(c.weekChangePct)}">${pct(c.weekChangePct)}</td><td class="${pctCls(c.monthChangePct)}">${pct(c.monthChangePct)}</td><td class="${pctCls(c.offAthPct)}">${pct(c.offAthPct)} <span class="muted">ATH</span></td></tr>`).join("") +
    "</tbody>";
}

function oppCard(o) {
  const verdict = o.memo?.verdict;
  const status =
    o.status === "analyzing" ? `<span class="badge WATCH">Analyst working${o.activity ? `: ${esc(o.activity)}` : ""}</span>`
    : o.status === "error" ? `<span class="badge PASS" title="${esc(o.error)}">Analyst error</span>`
    : verdict ? `<span class="badge ${verdict}">${verdict}</span>` : "";
  return `<article class="card opp ${esc(o.urgency)} ${o.status === "dismissed" ? "dismissed" : ""}" data-id="${esc(o.id)}">
    <div class="opp-head"><strong>${esc(o.asset)}</strong><span class="muted">${ago(o.createdAt)}</span></div>
    <div class="headline">${esc(o.headline)} ${o.speculative ? '<span class="badge spec">speculative</span>' : ""} ${o.demo ? '<span class="badge spec">demo data</span>' : ""}</div>
    <p>${esc(o.memo?.summary || o.reasoning || "")}</p>
    <div class="opp-actions">
      ${status}
      ${o.memo ? `<button class="btn small" data-act="memo">Read memo</button>` : ""}
      ${!o.memo && o.status !== "analyzing" ? `<button class="btn small" data-act="analyze">Wake analyst</button>` : ""}
      <button class="btn small" data-act="ask">Ask advisor</button>
      ${o.status !== "dismissed" ? `<button class="link" data-act="dismiss">Dismiss</button>` : ""}
    </div>
    ${o.status === "error" ? `<p class="down">${esc(o.error)}</p>` : ""}
  </article>`;
}
function renderOpps() {
  const live = S.opps.filter((o) => o.status !== "dismissed");
  $("#oppCount").textContent = live.length ? `${live.length} open` : "";
  $("#opps").innerHTML = S.opps.length ? S.opps.slice(0, 40).map(oppCard).join("") : `<div class="card pad muted">Nothing flagged yet. The watcher scans every few minutes and stays quiet unless something is worth your attention. Most days, the right move is to do nothing.</div>`;
}
$("#opps").addEventListener("click", async (e) => {
  const act = e.target.dataset.act;
  if (!act) return;
  const id = e.target.closest(".opp").dataset.id;
  const o = S.opps.find((x) => x.id === id);
  try {
    if (act === "memo") openMemo(o);
    if (act === "analyze") { await api(`/opportunities/${id}/analyze`, { method: "POST" }); toast("Analyst woken. The memo will appear here when it is done."); }
    if (act === "dismiss") await api(`/opportunities/${id}/dismiss`, { method: "POST" });
    if (act === "ask") { show("advisor"); sendChat(`The watcher flagged this: ${o.asset}: ${o.headline}. ${o.memo ? `The analyst's verdict was ${o.memo.verdict}. ` : ""}What should I do about it given my situation?`); }
  } catch (err) { toast(err.message); }
});

function openMemo(o) {
  const m = o.memo;
  const list = (arr) => (arr?.length ? `<ul class="tight">${arr.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : "");
  const sizing = m.sizing ? `<h3>What it means at each capital level</h3><dl class="kv">${[["Under $1k", m.sizing.under_1k], ["$1k to $10k", m.sizing.from_1k_to_10k], ["$10k to $100k", m.sizing.from_10k_to_100k], ["Over $100k", m.sizing.over_100k]].map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join("")}</dl>` : "";
  $("#drawerContent").innerHTML = `<div class="memo">
    <span class="badge ${m.verdict}">${m.verdict}</span> <span class="muted">Conviction ${m.conviction}/5 · ${esc(m.time_sensitivity || "")} · ${ago(m.completedAt)}</span>
    <h1>${esc(o.asset)}</h1>
    <p class="lead">${esc(m.summary)}</p>
    ${o.demo ? `<div class="banner">This memo was written from demo data, not live prices. Do not act on it.</div>` : ""}
    ${m.for_this_user ? `<div class="note"><strong>For you:</strong> ${esc(m.for_this_user)}</div>` : ""}
    <h3>Thesis</h3><div class="md">${md(m.thesis)}</div>
    ${m.valuation ? `<h3>Valuation and margin of safety</h3><div class="md">${md(m.valuation)}</div>` : ""}
    ${m.risks?.length ? `<h3>How this loses money</h3>${list(m.risks)}` : ""}
    ${sizing}
    ${m.next_steps?.length ? `<h3>Next steps</h3>${list(m.next_steps)}` : ""}
    ${m.change_my_mind ? `<h3>What would change the verdict</h3><p>${esc(m.change_my_mind)}</p>` : ""}
    <p class="fine">Written by the analyst agent (${esc(m.model || "")}). Analysis for your own decision making, not licensed financial advice.</p>
  </div>`;
  $("#drawer").classList.remove("hidden");
}
$("#drawerClose").addEventListener("click", () => $("#drawer").classList.add("hidden"));
$("#drawer").addEventListener("click", (e) => e.target.id === "drawer" && $("#drawer").classList.add("hidden"));

function renderRuns() {
  $("#runs").innerHTML = S.runs.length
    ? S.runs.slice(0, 20).map((r) => `<div><time>${new Date(r.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</time> · ${r.signals} signals, ${r.surfaced} surfaced${r.escalated ? `, <strong>${r.escalated} to analyst</strong>` : ""} <span class="muted">(${esc(r.mode)}${r.manual ? ", manual" : ""})</span>${r.note ? `<br><span class="muted">${esc(r.note)}</span>` : ""}${r.error ? `<br><span class="down">${esc(r.error)}</span>` : ""}</div>`).join("")
    : `<div class="muted">No scans yet.</div>`;
}

const loadSnapshot = async () => { const d = await api("/snapshot"); S.snapshot = d.snapshot; S.signals = d.signals; renderPulse(); };
const loadOpps = async () => { S.opps = await api("/opportunities"); renderOpps(); };
const loadRuns = async () => { S.runs = await api("/watcher/runs"); renderRuns(); };
const loadState = async () => { S.state = await api("/state"); renderStatus(); };

// ---- Live events ----
function connectEvents() {
  const es = new EventSource(`/api/events${TOKEN ? `?token=${encodeURIComponent(TOKEN)}` : ""}`);
  es.addEventListener("opportunity", (e) => {
    const o = JSON.parse(e.data);
    const i = S.opps.findIndex((x) => x.id === o.id);
    if (i >= 0) S.opps[i] = o;
    else { S.opps.unshift(o); if (o.urgency === "high") toast(`New flag: ${o.asset}`); }
    if (o.status === "analyzed" && o.memo && i >= 0) toast(`Analyst memo ready: ${o.asset} (${o.memo.verdict})`);
    renderOpps();
  });
  es.addEventListener("analyst_activity", (e) => {
    const { oppId, tool } = JSON.parse(e.data);
    const o = S.opps.find((x) => x.id === oppId);
    if (o) { o.activity = tool.replace(/_/g, " "); renderOpps(); }
  });
  es.addEventListener("watcher_run", (e) => { S.runs.unshift(JSON.parse(e.data)); renderRuns(); loadSnapshot().catch(() => {}); });
  es.addEventListener("watcher_status", (e) => { if (S.state) { S.state.watcher.running = JSON.parse(e.data).running; loadState().catch(() => {}); } });
}

// ---- Advisor chat ----
const SUGGEST = [
  "I have $500. What is the smartest first move?",
  "What opportunities do you see in the market right now?",
  "Evaluate a vending machine: $1,800 used, about $400 a month in sales.",
  "How do I get from $10k to $100k the Buffett way?",
  "Should I put anything in Bitcoin?",
  "Build me a plan for $250,000.",
];
$("#suggest").innerHTML = SUGGEST.map((s) => `<button class="chip" type="button">${esc(s)}</button>`).join("");
$("#suggest").addEventListener("click", (e) => e.target.classList.contains("chip") && sendChat(e.target.textContent));

function addMsg(role, text) {
  $("#chatEmpty")?.remove();
  const el = document.createElement("div");
  el.className = `msg ${role}`;
  if (role === "user") el.textContent = text;
  else el.innerHTML = `<div class="tools"></div><div class="md">${md(text)}</div>`;
  $("#chatLog").append(el);
  $("#chatLog").scrollTop = $("#chatLog").scrollHeight;
  return el;
}

let chatBusy = false;
async function sendChat(text, viaVoice = false) {
  text = text.trim();
  if (!text || chatBusy) return;
  chatBusy = true;
  $("#sendBtn").disabled = true;
  addMsg("user", text);
  const el = addMsg("assistant", "");
  const body = $(".md", el);
  const tools = $(".tools", el);
  body.innerHTML = `<span class="muted">Thinking...</span>`;
  let full = "";
  try {
    const res = await fetch("/api/chat", { method: "POST", headers: headers({ "Content-Type": "application/json" }), body: JSON.stringify({ chatId: S.chatId, text, viaVoice }) });
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `Request failed (${res.status})`);
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let buf = "";
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let idx;
      while ((idx = buf.indexOf("\n\n")) >= 0) {
        const frame = buf.slice(0, idx);
        buf = buf.slice(idx + 2);
        const ev = frame.match(/^event: (.*)$/m)?.[1];
        const data = JSON.parse(frame.match(/^data: (.*)$/m)?.[1] || "{}");
        if (ev === "chat") { S.chatId = data.id; localStorage.setItem("chatId", data.id); }
        if (ev === "text") { full += data.delta; body.innerHTML = md(full); }
        if (ev === "tool") tools.textContent = `Checking: ${data.name.replace(/_/g, " ")}`;
        if (ev === "done") { tools.textContent = ""; full = data.text || full; body.innerHTML = md(full); }
        if (ev === "error") throw new Error(data.message);
        $("#chatLog").scrollTop = $("#chatLog").scrollHeight;
      }
    }
    if ($("#speak").checked) speak(full);
    loadState().catch(() => {}); // the advisor may have updated the profile
  } catch (e) {
    tools.textContent = "";
    body.innerHTML = `<span class="down">${esc(e.message)}</span>`;
  }
  chatBusy = false;
  $("#sendBtn").disabled = false;
}
$("#composer").addEventListener("submit", (e) => { e.preventDefault(); const t = $("#chatInput"); sendChat(t.value); t.value = ""; t.style.height = "auto"; });
$("#chatInput").addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); $("#composer").requestSubmit(); } });
$("#chatInput").addEventListener("input", (e) => { e.target.style.height = "auto"; e.target.style.height = `${e.target.scrollHeight}px`; });
$("#newChat").addEventListener("click", () => { S.chatId = null; localStorage.removeItem("chatId"); $("#chatLog").innerHTML = ""; speechSynthesis?.cancel(); toast("Started a new conversation."); });

async function restoreChat() {
  if (!S.chatId) return;
  try {
    const chat = await api(`/chat/${S.chatId}`);
    chat.transcript.forEach((m) => addMsg(m.role, m.text));
  } catch { S.chatId = null; localStorage.removeItem("chatId"); }
}

// ---- Voice: Whisper on the server, browser speech recognition as fallback ----
function speak(text) {
  if (!("speechSynthesis" in window)) return;
  speechSynthesis.cancel();
  const plain = text.replace(/[#*`|]/g, " ").replace(/\s+/g, " ").slice(0, 2500);
  speechSynthesis.speak(new SpeechSynthesisUtterance(plain));
}
let recorder = null;
let recognition = null;
const voiceStatus = (t) => ($("#voiceStatus").textContent = t);
$("#mic").addEventListener("click", async () => {
  const mic = $("#mic");
  speechSynthesis?.cancel();
  if (recorder) return recorder.stop();
  if (recognition) return recognition.stop();

  if (!S.state.whisperReady) {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) return toast("Add an OpenAI key under Settings to enable Whisper voice input.");
    recognition = new SR();
    recognition.lang = navigator.language || "en-US";
    recognition.onresult = (e) => sendChat(e.results[0][0].transcript, true);
    recognition.onend = () => { recognition = null; mic.classList.remove("rec"); voiceStatus(""); };
    recognition.onerror = () => toast("Could not hear that. Try again.");
    recognition.start();
    mic.classList.add("rec");
    voiceStatus("Listening (browser speech recognition; add an OpenAI key for Whisper)");
    return;
  }

  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const chunks = [];
    recorder = new MediaRecorder(stream);
    recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    recorder.onstop = async () => {
      stream.getTracks().forEach((t) => t.stop());
      const type = recorder.mimeType || "audio/webm";
      recorder = null;
      mic.classList.remove("rec");
      voiceStatus("Transcribing with Whisper...");
      try {
        const res = await fetch("/api/transcribe", { method: "POST", headers: headers({ "Content-Type": type }), body: new Blob(chunks, { type }) });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error);
        voiceStatus("");
        if (data.text) sendChat(data.text, true);
        else toast("No speech detected.");
      } catch (err) { voiceStatus(""); toast(err.message || "Transcription failed."); }
    };
    recorder.start();
    mic.classList.add("rec");
    voiceStatus("Recording. Click the mic again to send.");
  } catch { toast("Microphone access was blocked."); }
});

// ---- Playbook ----
async function loadPlaybook() {
  const input = $("#pbCapital");
  if (input.value === "") input.value = S.state.profile.capital;
  const d = await api(`/vehicles?capital=${encodeURIComponent(input.value || 0)}`);
  const presets = [250, 750, 5000, 50000, 500000, 2000000];
  $("#tierChips").innerHTML = d.tiers.map((t, i) => `<button class="chip ${t.id === d.tier.id ? "on" : ""}" data-cap="${presets[i]}">${esc(t.label)} <span class="muted">${esc(t.range)}</span></button>`).join("");
  $("#tierCard").innerHTML = `<h2>${esc(d.tier.label)} tier · ${esc(d.tier.range)}</h2><p><strong>${esc(d.tier.focus)}</strong></p><ul class="tight">${d.tier.playbook.map((p) => `<li>${esc(p)}</li>`).join("")}</ul><div class="note">${esc(d.tier.graduate)}</div>`;
  $("#unlockCard").innerHTML = d.next.next
    ? `<h2>Next: ${esc(d.next.next.label)} tier</h2><p>${money(d.next.next.needed)} more capital unlocks:</p><ul class="tight">${d.next.unlocks.slice(0, 8).map((v) => `<li><strong>${esc(v.name)}</strong> <span class="muted">from ${money(v.min)}</span></li>`).join("") || "<li>More size in what already works.</li>"}</ul>`
    : `<h2>Top tier</h2><p>You are allocating like a holding company. The job is preservation plus intelligent reinvestment.</p>`;
  $("#catChips").innerHTML = [`<button class="chip ${S.pbCategory ? "" : "on"}" data-cat="">All</button>`, ...d.categories.map((c) => `<button class="chip ${S.pbCategory === c ? "on" : ""}" data-cat="${esc(c)}">${esc(c)}</button>`)].join("");
  const list = d.reachable.filter((v) => !S.pbCategory || v.category === S.pbCategory);
  $("#vehGrid").innerHTML = list.map((v) => `<article class="card veh">
      <div class="veh-head"><div><div class="cat">${esc(v.category)}</div><strong>${esc(v.name)}</strong></div>
      <span class="fit ${v.buffettFit <= 2 ? "low" : ""}" title="Buffett fit ${v.buffettFit} of 5">${[1, 2, 3, 4, 5].map((n) => `<i class="${n <= v.buffettFit ? "f" : ""}"></i>`).join("")}</span></div>
      <div class="view-b">${esc(v.buffettView)}</div>
      <dl class="kv"><dt>Minimum</dt><dd>${money(v.min)}</dd><dt>Returns</dt><dd>${esc(v.returns)}</dd><dt>Liquidity</dt><dd>${esc(v.liquidity)}</dd><dt>Effort</dt><dd>${esc(v.effort)}</dd><dt>Risks</dt><dd>${esc(v.risks)}</dd><dt>Start</dt><dd>${esc(v.start)}</dd></dl>
    </article>`).join("") || `<p class="muted">Nothing in this category at this capital level yet.</p>`;
  $("#ladder").innerHTML = d.tiers.map((t) => `<div class="card rung ${t.id === d.tier.id ? "on" : ""}"><small>${esc(t.range)}</small><strong>${esc(t.label)}</strong>${esc(t.focus)}</div>`).join("");
}
$("#pbCapital").addEventListener("change", loadPlaybook);
$("#tierChips").addEventListener("click", (e) => { const b = e.target.closest(".chip"); if (b) { $("#pbCapital").value = b.dataset.cap; loadPlaybook(); } });
$("#catChips").addEventListener("click", (e) => { const b = e.target.closest(".chip"); if (b) { S.pbCategory = b.dataset.cat || null; loadPlaybook(); } });

// ---- Calculators ----
const CALCS = {
  compound: { label: "Compound growth", fields: [["principal", "Starting amount ($)", 1000], ["monthlyContribution", "Monthly contribution ($)", 200], ["annualReturnPct", "Annual return (%)", 9], ["years", "Years", 20], ["inflationPct", "Inflation (%)", 3]] },
  intrinsic_value: { label: "Intrinsic value", fields: [["ownerEarnings", "Owner earnings per share or total ($)", 6], ["growthPct", "Growth during stage one (%)", 6], ["growthYears", "Stage one years", 10], ["terminalGrowthPct", "Terminal growth (%)", 2.5], ["discountPct", "Discount rate (%)", 10], ["marginOfSafetyPct", "Margin of safety (%)", 30], ["price", "Current price ($)", 90]] },
  rental_property: { label: "Rental property", fields: [["price", "Purchase price ($)", 200000], ["closingAndRepairs", "Closing and repairs ($)", 10000], ["monthlyRent", "Monthly rent ($)", 2000], ["vacancyPct", "Vacancy (%)", 7], ["monthlyOperatingExpenses", "Monthly operating expenses ($)", 600], ["downPaymentPct", "Down payment (%)", 25], ["loanRatePct", "Loan rate (%)", 7], ["loanYears", "Loan years", 30]] },
  unit_business: { label: "Vending / route business", fields: [["units", "Units", 3], ["costPerUnit", "Cost per unit, installed and stocked ($)", 1800], ["monthlyRevenuePerUnit", "Monthly sales per unit ($)", 400], ["costOfGoodsPct", "Cost of goods (%)", 50], ["locationCommissionPct", "Location commission (%)", 10], ["otherMonthlyCostsPerUnit", "Other monthly costs per unit ($)", 15], ["hoursPerMonthPerUnit", "Your hours per unit per month", 4], ["hourlyValueOfYourTime", "Value of your time ($/hour)", 25]] },
  flip: { label: "Flip", fields: [["buyPrice", "Buy price ($)", 300], ["improvementCosts", "Repairs and improvements ($)", 40], ["otherCosts", "Shipping and other costs ($)", 25], ["sellingFeesPct", "Selling fees (%)", 13], ["expectedSalePrice", "Expected sale price ($)", 550], ["pessimisticSalePrice", "Pessimistic sale price ($)", 420], ["holdingDays", "Days to sell", 21], ["hoursOfWork", "Hours of work", 3]] },
  debt_vs_invest: { label: "Pay debt vs invest", fields: [["debtBalance", "Debt balance ($)", 4000], ["debtRatePct", "Debt interest rate (%)", 22], ["expectedInvestReturnPct", "Expected investment return (%)", 9], ["taxRateOnGainsPct", "Tax on gains (%)", 15]] },
};
const labelize = (k) => k.replace(/Pct$/, " %").replace(/([A-Z])/g, " $1").replace(/^./, (c) => c.toUpperCase());
function renderCalc() {
  $("#calcTabs").innerHTML = Object.entries(CALCS).map(([k, c]) => `<button class="chip ${k === S.calcKind ? "on" : ""}" data-kind="${k}">${c.label}</button>`).join("");
  $("#calcForm").innerHTML = `<h2>${CALCS[S.calcKind].label}</h2><div class="two">${CALCS[S.calcKind].fields.map(([k, label, def]) => `<label>${label}<input type="number" step="any" name="${k}" value="${def}"></label>`).join("")}</div><button class="btn primary">Calculate</button>`;
  $("#calcOut").innerHTML = `<p class="muted">Fill in the numbers and calculate.</p>`;
}
$("#calcTabs").addEventListener("click", (e) => { if (e.target.dataset.kind) { S.calcKind = e.target.dataset.kind; renderCalc(); } });
$("#calcForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const inputs = Object.fromEntries([...new FormData(e.target)].filter(([, v]) => v !== "").map(([k, v]) => [k, Number(v)]));
  try {
    const r = await api(`/calc/${S.calcKind}`, { method: "POST", body: inputs });
    if (r.error) throw new Error(r.error);
    const fmt = (k, v) => (v === null ? "n/a" : typeof v !== "number" ? esc(v) : /Pct|Rule/.test(k) ? `${v}%` : /Months|Coverage|Hours/.test(k) ? v : money(v));
    const rows = Object.entries(r).filter(([, v]) => typeof v !== "object" || v === null);
    $("#calcOut").innerHTML = `<h2>Result</h2><dl class="result">${rows.map(([k, v]) => `<dt>${esc(labelize(k))}</dt><dd>${fmt(k, v)}</dd>`).join("")}</dl>${(r.notes || []).map((n) => `<div class="note">${esc(n)}</div>`).join("")}${r.recommendation ? "" : ""}<p style="margin-top:14px"><button class="btn small" id="calcAsk">Ask the advisor about this</button></p>`;
    $("#calcAsk").onclick = () => { show("advisor"); sendChat(`I ran the ${CALCS[S.calcKind].label} calculator with ${JSON.stringify(inputs)} and got ${JSON.stringify(Object.fromEntries(rows))}. Is this a good deal through the Buffett lens, and what am I missing?`); };
  } catch (err) { $("#calcOut").innerHTML = `<p class="down">${esc(err.message)}</p>`; }
});

// ---- Settings ----
function renderSettings() {
  const p = S.state.profile;
  const f = (name, label, type = "number") => `<label>${label}<input type="${type}" name="${name}" value="${esc(p[name])}" ${type === "number" ? 'min="0" step="any"' : ""}></label>`;
  $("#profileFields").innerHTML = `<div class="two">
    ${f("capital", "Capital to deploy ($)")}${f("monthlyContribution", "Monthly contribution ($)")}
    ${f("horizonYears", "Time horizon (years)")}${f("hoursPerWeek", "Hours per week for active ventures")}
    ${f("highInterestDebt", "High interest debt ($)")}${f("emergencyFundMonths", "Emergency fund (months)")}
    <label>Risk tolerance<select name="riskTolerance">${["conservative", "moderate", "aggressive"].map((r) => `<option ${p.riskTolerance === r ? "selected" : ""}>${r}</option>`).join("")}</select></label>
    ${f("country", "Country", "text")}</div>
    <label>Skills<textarea name="skills" rows="2">${esc(p.skills)}</textarea></label>
    <label>Circle of competence: industries and assets you truly understand<textarea name="circleOfCompetence" rows="2">${esc(p.circleOfCompetence)}</textarea></label>
    <label>Goals<textarea name="goals" rows="2">${esc(p.goals)}</textarea></label>`;

  const s = S.state.settings;
  const n = (path, label, v) => `<label>${label}<input type="number" step="any" data-path="${path}" value="${v}"></label>`;
  const t = (path, label, v) => `<label>${label}<input type="text" data-path="${path}" value="${esc(v)}"></label>`;
  $("#watcherFields").innerHTML = `
    <label class="check"><input type="checkbox" data-path="watcher.enabled" ${s.watcher.enabled ? "checked" : ""}> Watcher enabled</label>
    <label class="check"><input type="checkbox" data-path="webSearch" ${s.webSearch !== false ? "checked" : ""}> Let the analyst and advisor search the web</label>
    <div class="two">
    ${n("watcher.intervalMinutes", "Scan every (minutes)", s.watcher.intervalMinutes)}${n("watcher.cooldownHours", "Repeat alert cooldown (hours)", s.watcher.cooldownHours)}
    ${n("watcher.maxEscalationsPerHour", "Max analyst wake-ups per hour", s.watcher.maxEscalationsPerHour)}${n("thresholds.stockDrawdownPct", "Flag stocks this % below 52w high", s.thresholds.stockDrawdownPct)}
    ${n("thresholds.stockDayMovePct", "Flag stock day drops of (%)", s.thresholds.stockDayMovePct)}${n("thresholds.indexCorrectionPct", "Flag S&P this % below high", s.thresholds.indexCorrectionPct)}
    ${n("thresholds.cryptoDayDropPct", "Flag crypto day drops of (%)", s.thresholds.cryptoDayDropPct)}${n("thresholds.vixFear", "VIX fear level", s.thresholds.vixFear)}
    ${t("models.watcher", "Watcher model", s.models.watcher)}${t("models.analyst", "Analyst model", s.models.analyst)}
    ${t("models.advisor", "Advisor model", s.models.advisor)}${t("binance.baseUrl", "Binance API base URL", s.binance.baseUrl)}
    </div>
    <label>Stock watchlist (Yahoo symbols, comma separated)<textarea rows="2" data-path="watchlist.stocks" data-list>${esc(s.watchlist.stocks.join(", "))}</textarea></label>
    <label>Funds, sectors, bonds, gold<textarea rows="2" data-path="watchlist.funds" data-list>${esc(s.watchlist.funds.join(", "))}</textarea></label>
    <label>Crypto (CoinGecko ids)<textarea rows="1" data-path="watchlist.crypto" data-list>${esc(s.watchlist.crypto.join(", "))}</textarea></label>`;

  $("#secretFields").innerHTML = S.state.secrets.map((k) => `<label>${esc(k.name)} ${k.set ? `<span class="ok">connected${k.source === "env" ? " (from environment)" : ""}</span>` : ""}
    <input type="password" name="${esc(k.name)}" autocomplete="off" placeholder="${k.set ? "Saved. Enter a new value to replace it" : "Not set"}"><span class="fine">${esc(k.description)}</span></label>`).join("");
}
$("#profileForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  try { await api("/profile", { method: "PUT", body: Object.fromEntries(new FormData(e.target)) }); await loadState(); $("#pbCapital").value = ""; toast("Profile saved."); } catch (err) { toast(err.message); }
});
$("#watcherForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const patch = {};
  $$("[data-path]", e.target).forEach((el) => {
    const [a, b] = el.dataset.path.split(".");
    const v = el.type === "checkbox" ? el.checked : el.hasAttribute("data-list") ? el.value.split(",").map((x) => x.trim()).filter(Boolean) : el.type === "number" ? Number(el.value) : el.value.trim();
    if (b) (patch[a] ??= {})[b] = v; else patch[a] = v;
  });
  try { await api("/settings", { method: "PUT", body: patch }); await loadState(); toast("Watcher settings saved."); } catch (err) { toast(err.message); }
});
$("#secretsForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const body = Object.fromEntries([...new FormData(e.target)].filter(([, v]) => v.trim()));
  if (!Object.keys(body).length) return toast("Nothing to save.");
  try { await api("/secrets", { method: "PUT", body }); await loadState(); renderSettings(); toast("Keys saved."); } catch (err) { toast(err.message); }
});
$("#binanceRefresh").addEventListener("click", async () => {
  const out = $("#binanceOut");
  out.textContent = "Loading...";
  try {
    const b = await api("/binance");
    if (!b.connected) return (out.textContent = b.reason);
    out.classList.remove("muted");
    out.innerHTML = `${b.warning ? `<div class="banner">${esc(b.warning)}</div>` : ""}<dl class="result"><dt>Total value</dt><dd>${money(b.totalUsd)}</dd><dt>Stablecoin cash</dt><dd>${money(b.stablecoinUsd)}</dd><dt>Key can trade</dt><dd>${b.canTrade ? "yes (read-only is safer)" : "no"}</dd></dl>
      <table style="margin-top:12px"><thead><tr><th>Asset</th><th>Amount</th><th>Value</th></tr></thead><tbody>${b.balances.map((x) => `<tr><td>${esc(x.asset)}</td><td>${x.total}</td><td>${money(x.usdValue)}</td></tr>`).join("")}</tbody></table>
      <p class="fine">Read-only. The platform has no code path that can place orders or withdraw.</p>`;
  } catch (err) { out.textContent = err.message; }
});

// ---- Boot ----
(async function boot() {
  try {
    await loadState();
  } catch (e) {
    $("#banner").textContent = `Could not reach the server: ${e.message}${/token/i.test(e.message) ? " Open the dashboard with ?token=YOUR_DASHBOARD_TOKEN once." : ""}`;
    $("#banner").classList.remove("hidden");
    return;
  }
  renderSettings();
  renderCalc();
  await Promise.allSettled([loadSnapshot(), loadOpps(), loadRuns(), restoreChat()]);
  connectEvents();
  const view = location.hash.slice(1);
  if (["advisor", "playbook", "calc", "settings"].includes(view)) show(view);
})();
