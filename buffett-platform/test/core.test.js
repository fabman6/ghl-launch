import test from "node:test";
import assert from "node:assert/strict";
import os from "node:os";
import fs from "node:fs";
import path from "node:path";

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "desk-test-"));

const calc = await import("../server/calculators.js");
const { detectSignals } = await import("../server/signals.js");
const { demoSnapshot } = await import("../server/market/demo.js");
const { DEFAULT_SETTINGS } = await import("../server/config.js");
const v = await import("../server/vehicles.js");
const { snapshotDigest } = await import("../server/market/index.js");

test("compound growth matches the closed form for a lump sum", () => {
  const r = calc.compound({ principal: 1000, monthlyContribution: 0, annualReturnPct: 12, years: 1 });
  assert.equal(r.futureValue, Math.round(1000 * 1.01 ** 12 * 100) / 100);
  assert.equal(r.yearly.length, 1);
});

test("intrinsic value: price below buy-below is inside the margin of safety", () => {
  const r = calc.intrinsicValue({ ownerEarnings: 10, growthPct: 0, growthYears: 10, terminalGrowthPct: 0, discountPct: 10, marginOfSafetyPct: 30, price: 60 });
  assert.ok(Math.abs(r.intrinsicValue - 100) < 0.01, "a flat $10 perpetuity at 10% is worth $100");
  assert.equal(r.buyBelow, 70);
  assert.equal(r.verdict, "Inside margin of safety");
  assert.ok(calc.intrinsicValue({ ownerEarnings: 1, discountPct: 2, terminalGrowthPct: 3 }).error);
});

test("rental property flags negative leverage", () => {
  const r = calc.rentalProperty({ price: 200000, monthlyRent: 1200, monthlyOperatingExpenses: 400, loanRatePct: 7 });
  assert.ok(r.capRatePct < 7);
  assert.match(r.notes[0], /negative leverage/);
  assert.ok(r.annualCashFlow < 0);
});

test("unit business separates cash profit from owner earnings after labor", () => {
  const r = calc.unitBusiness({ costPerUnit: 1800, monthlyRevenuePerUnit: 400 });
  assert.equal(r.monthlyCashProfitPerUnit, 160);
  assert.equal(r.monthlyOwnerEarningsPerUnitAfterLabor, 60);
  assert.equal(r.paybackMonthsCash, 11.3);
});

test("flip computes break-even and margin of safety", () => {
  const r = calc.flip({ buyPrice: 100, sellingFeesPct: 10, expectedSalePrice: 200 });
  assert.equal(r.netProfit, 80);
  assert.equal(r.breakEvenSalePrice, 111.11);
});

test("debt payoff beats investing at credit card rates", () => {
  assert.match(calc.debtVsInvest({ debtBalance: 1000, debtRatePct: 22 }).recommendation, /Pay the debt first/);
});

test("signals fire on the demo snapshot and are sorted by severity", () => {
  const sigs = detectSignals(demoSnapshot("test"), DEFAULT_SETTINGS.thresholds);
  const keys = sigs.map((s) => s.key);
  assert.ok(keys.includes("index:sp500:correction"));
  assert.ok(keys.includes("stock:AXP:drawdown"));
  assert.ok(keys.includes("crypto:feargreed:fear"));
  assert.ok(sigs.filter((s) => s.key.startsWith("crypto:")).every((s) => s.speculative));
  const rank = { high: 0, medium: 1, low: 2 };
  assert.deepEqual(sigs.map((s) => rank[s.severity]), sigs.map((s) => rank[s.severity]).sort());
});

test("no signals on a calm market", () => {
  const calm = demoSnapshot("test");
  for (const r of [...calm.stocks, ...calm.funds]) Object.assign(r, { offHighPct: -2, dayChangePct: 0.1, aboveLowPct: 30 });
  calm.crypto.forEach((c) => (c.dayChangePct = 0.5));
  calm.macro = { ...calm.macro, sp500: { offHighPct: -1 }, vix: 14, tbill3mYieldPct: 4, cryptoFearGreed: { value: 50, label: "Neutral" } };
  assert.equal(detectSignals(calm, DEFAULT_SETTINGS.thresholds).length, 0);
});

test("tiers cover every capital amount and vehicles respect minimums", () => {
  assert.equal(v.tierFor(100).id, "seed");
  assert.equal(v.tierFor(750).id, "starter");
  assert.equal(v.tierFor(5000).id, "builder");
  assert.equal(v.tierFor(50000).id, "accumulator");
  assert.equal(v.tierFor(500000).id, "investor");
  assert.equal(v.tierFor(5e6).id, "allocator");
  assert.ok(v.vehiclesFor(300).every((x) => x.min <= 300));
  assert.ok(!v.vehiclesFor(300).some((x) => x.id === "rental"));
  assert.ok(v.nextUnlocks(300).unlocks.length > 0);
  assert.equal(new Set(v.VEHICLES.map((x) => x.id)).size, v.VEHICLES.length);
});

test("digest marks demo data", () => {
  assert.match(snapshotDigest(demoSnapshot("x")), /DEMO DATA/);
});

test("no em dashes anywhere in shipped text", () => {
  const root = path.resolve(import.meta.dirname, "..");
  for (const dir of ["server", "server/market", "knowledge", "public"]) {
    for (const f of fs.readdirSync(path.join(root, dir))) {
      const full = path.join(root, dir, f);
      if (fs.statSync(full).isFile()) assert.ok(!fs.readFileSync(full, "utf8").includes("—"), `${dir}/${f} contains an em dash`);
    }
  }
});
