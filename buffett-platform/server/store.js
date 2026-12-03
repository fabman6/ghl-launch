// Small JSON-file persistence layer plus an in-process event bus for the dashboard (SSE).
import { EventEmitter } from "node:events";
import crypto from "node:crypto";
import { readJson, writeJson } from "./config.js";

export const bus = new EventEmitter();
bus.setMaxListeners(100);
export const emit = (type, payload) => bus.emit("event", { type, payload, at: new Date().toISOString() });

export const newId = (prefix) => `${prefix}_${crypto.randomBytes(6).toString("hex")}`;

// ---- Investor profile ----------------------------------------------------

export const DEFAULT_PROFILE = {
  capital: 1000, // investable dollars right now
  monthlyContribution: 200,
  horizonYears: 10,
  hoursPerWeek: 5, // time available for active ventures
  riskTolerance: "moderate", // conservative | moderate | aggressive
  highInterestDebt: 0,
  emergencyFundMonths: 3,
  country: "US",
  skills: "",
  circleOfCompetence: "", // industries and assets the user actually understands
  goals: "",
};

export const getProfile = () => ({ ...DEFAULT_PROFILE, ...readJson("profile.json", {}) });
export function saveProfile(patch) {
  const next = { ...getProfile() };
  for (const k of Object.keys(DEFAULT_PROFILE)) {
    if (patch[k] === undefined) continue;
    next[k] = typeof DEFAULT_PROFILE[k] === "number" ? Math.max(0, Number(patch[k]) || 0) : String(patch[k]).slice(0, 2000);
  }
  writeJson("profile.json", next);
  return next;
}

// ---- Opportunities (watcher alerts + analyst memos) ----------------------

const MAX_OPPS = 300;
let opps = null;
const load = () => (opps ??= readJson("opportunities.json", []));
const persist = () => writeJson("opportunities.json", opps);

export function listOpportunities({ limit = 50, status } = {}) {
  let rows = load();
  if (status) rows = rows.filter((o) => o.status === status);
  return rows.slice(0, limit);
}

export const getOpportunity = (id) => load().find((o) => o.id === id);

export function addOpportunity(opp) {
  const row = { id: newId("opp"), createdAt: new Date().toISOString(), status: "new", memo: null, ...opp };
  load().unshift(row);
  if (opps.length > MAX_OPPS) opps.length = MAX_OPPS;
  persist();
  emit("opportunity", row);
  return row;
}

export function updateOpportunity(id, patch) {
  const row = getOpportunity(id);
  if (!row) return null;
  Object.assign(row, patch, { updatedAt: new Date().toISOString() });
  persist();
  emit("opportunity", row);
  return row;
}

/** True if the same dedupe key fired within the cooldown window. */
export function recentlyAlerted(key, cooldownHours) {
  const cutoff = Date.now() - cooldownHours * 3600_000;
  return load().some((o) => o.key === key && Date.parse(o.createdAt) > cutoff);
}

export function escalationsInLastHour() {
  const cutoff = Date.now() - 3600_000;
  return load().filter((o) => o.escalatedAt && Date.parse(o.escalatedAt) > cutoff).length;
}

// ---- Watcher run log -----------------------------------------------------

let runs = null;
export function logRun(run) {
  runs ??= readJson("watcher-runs.json", []);
  runs.unshift(run);
  if (runs.length > 200) runs.length = 200;
  writeJson("watcher-runs.json", runs);
  emit("watcher_run", run);
}
export const listRuns = (limit = 30) => (runs ??= readJson("watcher-runs.json", [])).slice(0, limit);

// ---- Chat sessions (full API-format message history, append-only) --------

const safeId = (id) => String(id).replace(/[^a-zA-Z0-9_]/g, "");
export const getChat = (id) => readJson(`chats/${safeId(id)}.json`, null);
export function saveChat(chat) {
  chat.updatedAt = new Date().toISOString();
  writeJson(`chats/${safeId(chat.id)}.json`, chat);
}
export const newChat = () => ({ id: newId("chat"), createdAt: new Date().toISOString(), messages: [], transcript: [] });
