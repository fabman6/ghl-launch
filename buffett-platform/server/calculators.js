// Deterministic calculators. Used by the dashboard and exposed to the agents as a tool,
// so the models never do arithmetic in their heads.

const num = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);
const round = (v, p = 2) => Math.round(v * 10 ** p) / 10 ** p;

/** Future value of a lump sum plus monthly contributions. */
export function compound({ principal = 0, monthlyContribution = 0, annualReturnPct = 8, years = 10, inflationPct = 0 }) {
  const r = num(annualReturnPct) / 100 / 12;
  const n = Math.round(num(years) * 12);
  let balance = num(principal);
  const yearly = [];
  for (let m = 1; m <= n; m++) {
    balance = balance * (1 + r) + num(monthlyContribution);
    if (m % 12 === 0) yearly.push({ year: m / 12, balance: round(balance) });
  }
  const contributed = num(principal) + num(monthlyContribution) * n;
  const real = balance / (1 + num(inflationPct) / 100) ** num(years);
  return {
    futureValue: round(balance),
    totalContributed: round(contributed),
    growth: round(balance - contributed),
    futureValueInTodaysDollars: round(real),
    yearly,
  };
}

/**
 * Two-stage owner earnings discount model with a margin of safety.
 * ownerEarnings: current normalized annual owner earnings (whole business or per share).
 */
export function intrinsicValue({
  ownerEarnings,
  growthPct = 6,
  growthYears = 10,
  terminalGrowthPct = 2.5,
  discountPct = 10,
  marginOfSafetyPct = 30,
  price,
}) {
  const oe = num(ownerEarnings);
  const g = num(growthPct) / 100;
  const tg = num(terminalGrowthPct) / 100;
  const d = num(discountPct) / 100;
  if (d <= tg) return { error: "Discount rate must be greater than terminal growth rate." };
  let pv = 0;
  let cash = oe;
  for (let y = 1; y <= num(growthYears); y++) {
    cash *= 1 + g;
    pv += cash / (1 + d) ** y;
  }
  const terminal = (cash * (1 + tg)) / (d - tg);
  const pvTerminal = terminal / (1 + d) ** num(growthYears);
  const value = pv + pvTerminal;
  const buyBelow = value * (1 - num(marginOfSafetyPct) / 100);
  const out = {
    intrinsicValue: round(value),
    buyBelow: round(buyBelow),
    presentValueOfGrowthPeriod: round(pv),
    presentValueOfTerminal: round(pvTerminal),
    terminalShareOfValuePct: round((pvTerminal / value) * 100, 1),
  };
  if (price !== undefined && price !== null && price !== "") {
    const p = num(price);
    out.price = p;
    out.discountToValuePct = round((1 - p / value) * 100, 1);
    out.ownerEarningsYieldPct = round((oe / p) * 100, 2);
    out.verdict = p <= buyBelow ? "Inside margin of safety" : p <= value ? "Below value, but margin of safety is thin" : "Above estimated value";
  }
  return out;
}

/** Rental property: cap rate, cash-on-cash return, DSCR. */
export function rentalProperty({
  price,
  closingAndRepairs = 0,
  monthlyRent,
  vacancyPct = 7,
  monthlyOperatingExpenses = 0, // taxes, insurance, maintenance, management, HOA
  downPaymentPct = 25,
  loanRatePct = 7,
  loanYears = 30,
}) {
  const p = num(price);
  const gross = num(monthlyRent) * 12;
  const egi = gross * (1 - num(vacancyPct) / 100);
  const noi = egi - num(monthlyOperatingExpenses) * 12;
  const down = (p * num(downPaymentPct)) / 100;
  const loan = p - down;
  const r = num(loanRatePct) / 100 / 12;
  const n = num(loanYears) * 12;
  const payment = loan > 0 ? (r === 0 ? loan / n : (loan * r) / (1 - (1 + r) ** -n)) : 0;
  const debtService = payment * 12;
  const cashIn = down + num(closingAndRepairs);
  const cashFlow = noi - debtService;
  const capRate = (noi / (p + num(closingAndRepairs))) * 100;
  return {
    netOperatingIncome: round(noi),
    capRatePct: round(capRate, 2),
    monthlyMortgagePayment: round(payment),
    annualCashFlow: round(cashFlow),
    cashInvested: round(cashIn),
    cashOnCashReturnPct: cashIn > 0 ? round((cashFlow / cashIn) * 100, 2) : null,
    debtServiceCoverage: debtService > 0 ? round(noi / debtService, 2) : null,
    onePercentRule: round((num(monthlyRent) / p) * 100, 2),
    notes: [
      capRate < num(loanRatePct) ? "Cap rate is below the loan rate: leverage is working against you (negative leverage)." : "Cap rate exceeds the loan rate: leverage adds to returns.",
      cashFlow < 0 ? "Negative cash flow. This only works if the price rises, which is speculation by Buffett's definition." : "Positive cash flow after debt service.",
    ],
  };
}

/** Route / unit business: vending machine, laundromat, ATM, car wash, ice machine. */
export function unitBusiness({
  units = 1,
  costPerUnit, // equipment + install + initial inventory
  monthlyRevenuePerUnit,
  costOfGoodsPct = 50,
  locationCommissionPct = 10,
  otherMonthlyCostsPerUnit = 0, // fuel, card fees, repairs, insurance
  hoursPerMonthPerUnit = 4,
  hourlyValueOfYourTime = 25,
}) {
  const rev = num(monthlyRevenuePerUnit);
  const cogs = (rev * num(costOfGoodsPct)) / 100;
  const commission = (rev * num(locationCommissionPct)) / 100;
  const cashProfit = rev - cogs - commission - num(otherMonthlyCostsPerUnit);
  const labor = num(hoursPerMonthPerUnit) * num(hourlyValueOfYourTime);
  const ownerEarnings = cashProfit - labor; // after paying yourself a wage, per Buffett's owner earnings logic
  const cost = num(costPerUnit);
  const n = num(units, 1);
  return {
    monthlyCashProfitPerUnit: round(cashProfit),
    monthlyOwnerEarningsPerUnitAfterLabor: round(ownerEarnings),
    paybackMonthsCash: cashProfit > 0 ? round(cost / cashProfit, 1) : null,
    paybackMonthsAfterLabor: ownerEarnings > 0 ? round(cost / ownerEarnings, 1) : null,
    annualCashReturnOnCostPct: cost > 0 ? round(((cashProfit * 12) / cost) * 100, 1) : null,
    annualReturnAfterLaborPct: cost > 0 ? round(((ownerEarnings * 12) / cost) * 100, 1) : null,
    totalInvestment: round(cost * n),
    totalAnnualCashProfit: round(cashProfit * 12 * n),
    effectiveHourlyRate: num(hoursPerMonthPerUnit) > 0 ? round(cashProfit / num(hoursPerMonthPerUnit)) : null,
    notes: [
      ownerEarnings <= 0
        ? "After paying yourself for your time this unit earns nothing. It is a job, not an investment."
        : "Positive owner earnings after labor. The return on cost is what you can recycle into more units.",
    ],
  };
}

/** Flip: buy, improve, resell (goods, cars, houses, domains). */
export function flip({ buyPrice, improvementCosts = 0, sellingFeesPct = 10, otherCosts = 0, expectedSalePrice, holdingDays = 30, hoursOfWork = 0, pessimisticSalePrice }) {
  const calc = (sale) => {
    const fees = (num(sale) * num(sellingFeesPct)) / 100;
    const cost = num(buyPrice) + num(improvementCosts) + num(otherCosts);
    const profit = num(sale) - fees - cost;
    return { profit, cost };
  };
  const base = calc(expectedSalePrice);
  const roi = base.cost > 0 ? base.profit / base.cost : 0;
  const days = Math.max(1, num(holdingDays, 30));
  const out = {
    totalCost: round(base.cost),
    netProfit: round(base.profit),
    roiPct: round(roi * 100, 1),
    simpleAnnualizedRoiPct: round(roi * (365 / days) * 100, 1),
    profitPerHour: num(hoursOfWork) > 0 ? round(base.profit / num(hoursOfWork)) : null,
    breakEvenSalePrice: round(base.cost / (1 - num(sellingFeesPct) / 100)),
  };
  out.marginOfSafetyPct = round((1 - out.breakEvenSalePrice / num(expectedSalePrice)) * 100, 1);
  if (pessimisticSalePrice !== undefined && pessimisticSalePrice !== null && pessimisticSalePrice !== "") {
    out.pessimisticNetProfit = round(calc(pessimisticSalePrice).profit);
  }
  out.notes = [
    out.marginOfSafetyPct < 20
      ? "Thin margin of safety: the sale price can fall less than 20 percent before you lose money."
      : "The sale price can fall " + out.marginOfSafetyPct + " percent before you lose money.",
  ];
  return out;
}

/** Compare paying off debt against investing the same money. */
export function debtVsInvest({ debtBalance, debtRatePct, expectedInvestReturnPct = 8, taxRateOnGainsPct = 15 }) {
  const afterTax = num(expectedInvestReturnPct) * (1 - num(taxRateOnGainsPct) / 100);
  const better = num(debtRatePct) >= afterTax ? "pay_debt" : "invest";
  return {
    guaranteedReturnFromPayingDebtPct: num(debtRatePct),
    expectedAfterTaxInvestReturnPct: round(afterTax, 2),
    annualInterestSaved: round((num(debtBalance) * num(debtRatePct)) / 100),
    recommendation:
      better === "pay_debt"
        ? "Pay the debt first. It is a guaranteed, risk-free return that beats the expected after-tax return from investing."
        : "The debt is cheap relative to expected returns. Investing can make sense, but the debt payoff is certain and the investment return is not.",
  };
}

export const CALCULATORS = {
  compound: { fn: compound, label: "Compound growth" },
  intrinsic_value: { fn: intrinsicValue, label: "Intrinsic value (owner earnings)" },
  rental_property: { fn: rentalProperty, label: "Rental property" },
  unit_business: { fn: unitBusiness, label: "Vending / route business" },
  flip: { fn: flip, label: "Flip (buy, improve, resell)" },
  debt_vs_invest: { fn: debtVsInvest, label: "Pay debt vs invest" },
};

export function runCalculator(kind, inputs) {
  const c = CALCULATORS[kind];
  if (!c) return { error: `Unknown calculator "${kind}". Available: ${Object.keys(CALCULATORS).join(", ")}` };
  try {
    return c.fn(inputs || {});
  } catch (e) {
    return { error: String(e.message || e) };
  }
}
