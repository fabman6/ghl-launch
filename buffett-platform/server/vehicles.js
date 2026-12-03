// Catalog of investment vehicles across every sector, each scored through the Buffett lens,
// plus the capital tiers and the scaling ladder between them.
//
// buffettFit: 5 = core Buffett territory (productive asset, understandable, durable)
//             3 = acceptable when bought right, needs skill or work
//             1 = speculation in Buffett's framework; cap the size or skip
// Return ranges are rough long-run planning figures, not promises. Every one can lose money.

export const TIERS = [
  {
    id: "seed",
    label: "Seed",
    min: 0,
    max: 500,
    range: "$100 to $500",
    focus: "Earning power, a cash buffer, and one tiny productive asset.",
    playbook: [
      "Pay off any credit card or payday debt first. That is a guaranteed 20 percent plus return.",
      "Park a starter emergency fund in a high-yield savings account or T-bills.",
      "Spend on a skill that raises your income (Buffett's own best investment was a $100 public speaking course).",
      "Start a micro flip: buy underpriced goods locally, resell where demand is. Verify the resale price before you buy.",
      "Open a brokerage account and automate even $25 a month into a broad index fund to build the habit.",
    ],
    graduate: "Graduate when: no high interest debt, one month of expenses saved, and a repeatable way to turn $100 into $130.",
  },
  {
    id: "starter",
    label: "Starter",
    min: 500,
    max: 1000,
    range: "$500 to $1,000",
    focus: "Repeatable small flips, first income-producing unit, index habit.",
    playbook: [
      "Scale the flip that already works. Reinvest every dollar of profit.",
      "Consider one used productive unit (gumball or snack machine, pressure washer, tool rental) with a payback under 6 months.",
      "Keep the index fund auto-investment running. Raise it as income rises.",
      "Study one business a week: read an annual report, write a one page view.",
    ],
    graduate: "Graduate when: three months of expenses saved and side income is consistent for 3 months.",
  },
  {
    id: "builder",
    label: "Builder",
    min: 1000,
    max: 10000,
    range: "$1,000 to $10,000",
    focus: "Index fund core, a small route or service business, first stock picks at small size.",
    playbook: [
      "Core: 60 to 80 percent in a low cost S&P 500 or total market index fund.",
      "Build a route: 2 to 5 vending machines or similar units in good locations, bought used, payback under 12 months.",
      "Practice stock picking with 5 to 10 percent positions in businesses you understand deeply.",
      "Hold T-bills as dry powder for market panics.",
      "Avoid leverage, options buying, and anything you cannot explain to a twelve year old.",
    ],
    graduate: "Graduate when: six months of expenses saved, capital over $10k, and at least one asset paying you monthly.",
  },
  {
    id: "accumulator",
    label: "Accumulator",
    min: 10000,
    max: 100000,
    range: "$10,000 to $100,000",
    focus: "Concentrated quality stocks, special situations, first real estate or business purchase.",
    playbook: [
      "Index core plus 5 to 10 individual businesses bought with a margin of safety.",
      "Use your size advantage: small caps, spin-offs, odd-lot tenders, merger arbitrage on announced deals.",
      "First rental property or house hack with a fixed-rate mortgage and positive cash flow from day one.",
      "Expand the route business or buy a small existing one at 2 to 3 times owner earnings.",
      "Sell cash-secured puts only on businesses you want to own at the strike.",
    ],
    graduate: "Graduate when: capital over $100k, multiple income streams, and a written process you actually follow.",
  },
  {
    id: "investor",
    label: "Investor",
    min: 100000,
    max: 1000000,
    range: "$100,000 to $1M",
    focus: "Own businesses and property outright. Concentrate in best ideas. Keep a crisis reserve.",
    playbook: [
      "Concentrate: your best 5 to 8 ideas, sized by conviction and downside.",
      "Buy a cash-flowing small business (SBA financing possible) with management or systems in place.",
      "Small multifamily, self storage, or commercial property at a cap rate above your borrowing cost.",
      "Private lending against good collateral at conservative loan to value.",
      "Hold 10 to 25 percent in T-bills so you are a buyer, never a forced seller, in a panic.",
    ],
    graduate: "Graduate when: assets produce more than your living costs and you are redeploying surplus cash flow.",
  },
  {
    id: "allocator",
    label: "Allocator",
    min: 1000000,
    max: Infinity,
    range: "$1M and up",
    focus: "Think like a holding company: capital allocation across wholly and partly owned businesses.",
    playbook: [
      "Own a few excellent businesses and properties. Redeploy their cash flow to the best available use.",
      "Acquire private businesses with durable earnings at sensible multiples. Keep management in place.",
      "Provide capital on your terms when others are stressed (preferred equity, secured loans).",
      "Minimize friction: low turnover, tax-aware holding, low fees.",
      "Keep a large liquidity reserve. Opportunity comes in clusters during panics.",
    ],
    graduate: "No graduation. The job is now preservation plus intelligent reinvestment.",
  },
];

export const tierFor = (capital) => TIERS.find((t) => capital >= t.min && capital < t.max) || TIERS[TIERS.length - 1];

export const VEHICLES = [
  // ---- Foundation ----
  { id: "debt-payoff", name: "Pay off high interest debt", category: "Foundation", min: 1, liquidity: "n/a", effort: "none", buffettFit: 5, returns: "Guaranteed return equal to the interest rate (often 18 to 30 percent)", buffettView: "Buffett: 'I do not know how to make 18 percent.' Do this before anything else.", risks: "None.", start: "List debts by rate, pay the highest first." },
  { id: "self", name: "Invest in your own skills", category: "Foundation", min: 20, liquidity: "none", effort: "high", buffettFit: 5, returns: "Often the highest return available at small capital", buffettView: "Buffett calls this the best investment: it cannot be taxed or inflated away.", risks: "Wasted spend on courses with no path to higher income.", start: "Pick one skill tied to income: sales, a trade license, coding, communication." },
  { id: "hysa", name: "High-yield savings / money market", category: "Cash and bonds", min: 1, liquidity: "instant", effort: "none", buffettFit: 4, returns: "Roughly the short-term interest rate", buffettView: "A parking place and emergency reserve, not a wealth builder. Cash is a call option on future bargains.", risks: "Inflation erodes purchasing power over long periods.", start: "FDIC or NCUA insured account. Hold 3 to 6 months of expenses." },
  { id: "tbills", name: "Treasury bills and notes", category: "Cash and bonds", min: 100, liquidity: "days", effort: "low", buffettFit: 5, returns: "The risk-free rate. This is the hurdle every other idea must beat.", buffettView: "Where Berkshire keeps its reserve. Safety and optionality.", risks: "Reinvestment risk. Long maturities fall when rates rise.", start: "TreasuryDirect or any brokerage. Ladder 3 to 12 month bills." },
  { id: "ibonds-cds", name: "I-bonds and CDs", category: "Cash and bonds", min: 25, liquidity: "locked 1 to 5 years", effort: "low", buffettFit: 3, returns: "Inflation plus a fixed rate (I-bonds) or a fixed yield (CDs)", buffettView: "Fine for money with a known date. Still a currency-denominated asset.", risks: "Early withdrawal penalties. Purchase limits.", start: "TreasuryDirect for I-bonds. Compare brokered CD rates." },
  { id: "bonds", name: "Corporate and municipal bonds", category: "Cash and bonds", min: 1000, liquidity: "days", effort: "medium", buffettFit: 3, returns: "Treasury yield plus a credit spread", buffettView: "Attractive only when you are paid well for the credit risk. Buffett buys them in crises.", risks: "Default, rising rates, inflation.", start: "Investment grade bond funds or individual bonds held to maturity." },

  // ---- Public equities ----
  { id: "index", name: "S&P 500 / total market index fund", category: "Stocks", min: 1, liquidity: "days", effort: "none", buffettFit: 5, returns: "About 9 to 10 percent a year nominal over long periods, with deep drawdowns on the way", buffettView: "Buffett's explicit recommendation for most people: 90 percent in a low cost S&P 500 fund.", risks: "50 percent drawdowns happen. Only for money you will not need for 5 plus years.", start: "Any low fee broker. Automate monthly purchases. Never sell in a panic." },
  { id: "stocks", name: "Individual stocks (quality at a fair price)", category: "Stocks", min: 100, liquidity: "days", effort: "high", buffettFit: 5, returns: "Depends entirely on skill and price paid", buffettView: "The core of the method: wonderful businesses, inside your circle of competence, with a margin of safety.", risks: "Overconfidence, paying too much, misjudging the moat.", start: "Read 10-K filings. Value before you look at the price. Start with businesses you use." },
  { id: "dividend", name: "Dividend growth stocks", category: "Stocks", min: 100, liquidity: "days", effort: "medium", buffettFit: 4, returns: "Yield plus dividend growth", buffettView: "Coca-Cola's dividend now returns over half of Berkshire's original cost every year. The power is in the growth, not the starting yield.", risks: "Yield traps: high payouts from weak businesses.", start: "Look for payout ratios under 60 percent and a decade of growth." },
  { id: "small-caps", name: "Small and micro cap value (cigar butts, net-nets)", category: "Stocks", min: 500, liquidity: "days to weeks", effort: "very high", buffettFit: 4, returns: "Historically the highest for skilled small investors", buffettView: "Where Buffett says he could earn 50 percent a year on small sums. Institutions cannot fish here.", risks: "Illiquidity, fraud, value traps. Demands real work.", start: "Screen for companies below net current asset value or under 5 times owner earnings. Read everything." },
  { id: "special-sits", name: "Merger arbitrage and special situations", category: "Stocks", min: 2000, liquidity: "weeks to months", effort: "high", buffettFit: 4, returns: "Often high single to low double digits annualized, uncorrelated with the market", buffettView: "Buffett's 'workouts': returns from an announced corporate event with a timetable.", risks: "Deal breaks cause sharp losses. Only announced deals.", start: "Follow announced mergers, spin-offs, odd-lot tender offers, liquidations." },
  { id: "intl", name: "International stocks", category: "Stocks", min: 100, liquidity: "days", effort: "medium", buffettFit: 3, returns: "Similar to US over very long periods, with currency swings", buffettView: "Buffett bought the Japanese trading houses when they were cheap and shareholder friendly. Same rules everywhere.", risks: "Currency, governance, political risk.", start: "Broad international index fund or individual companies you can analyze." },
  { id: "options-income", name: "Cash-secured puts and covered calls", category: "Stocks", min: 3000, liquidity: "weeks", effort: "medium", buffettFit: 3, returns: "Option premium, in exchange for an obligation", buffettView: "Buffett sold puts on Coca-Cola: paid to agree to buy what he wanted at a lower price. Never naked, never levered.", risks: "Assignment in a falling market. Capped upside.", start: "Only on businesses you have valued and want to own at the strike." },
  { id: "options-spec", name: "Buying options, margin, day trading", category: "Speculation", min: 100, liquidity: "instant", effort: "high", buffettFit: 1, returns: "Negative for most participants", buffettView: "Leverage plus short time frames is how smart people go broke.", risks: "Total loss, repeatedly.", start: "Do not." },

  // ---- Real estate ----
  { id: "reits", name: "REITs", category: "Real estate", min: 50, liquidity: "days", effort: "low", buffettFit: 3, returns: "Dividend yield plus modest growth", buffettView: "Judge like any business: property quality, debt, payout coverage, price versus asset value.", risks: "Rate sensitive. Leverage.", start: "Broad REIT index fund, or individual REITs with low debt." },
  { id: "house-hack", name: "House hacking (live in one unit, rent the rest)", category: "Real estate", min: 10000, liquidity: "months", effort: "high", buffettFit: 4, returns: "Reduced or free housing plus equity build", buffettView: "A fixed-rate 30 year mortgage on a home you can afford is the one leverage Buffett praises.", risks: "Being a landlord next door. Vacancy. Repairs.", start: "Duplex to fourplex with an owner-occupant loan. Run the numbers as if you moved out." },
  { id: "rental", name: "Rental property", category: "Real estate", min: 25000, liquidity: "months", effort: "medium", buffettFit: 5, returns: "Cap rate plus rent growth, amplified or reduced by financing", buffettView: "Buffett's farm and NYU property: buy for the yield on cost, with income likely to grow. Ignore the daily price.", risks: "Negative leverage when rates exceed cap rates. Concentration. Repairs.", start: "Positive cash flow on day one with conservative vacancy and maintenance assumptions." },
  { id: "house-flip", name: "House flipping", category: "Real estate", min: 30000, liquidity: "months", effort: "very high", buffettFit: 3, returns: "10 to 20 percent of sale price when it works", buffettView: "A business with inventory risk, not passive investing. Margin of safety comes from the purchase price.", risks: "Cost overruns, market turns, carrying costs, hard money leverage.", start: "The 70 percent rule: pay no more than 70 percent of after-repair value minus repairs." },
  { id: "wholesale-re", name: "Real estate wholesaling", category: "Real estate", min: 500, liquidity: "weeks", effort: "very high", buffettFit: 2, returns: "Assignment fees of a few thousand dollars per deal", buffettView: "A sales job more than an investment. Sound only when you truly lock a price below verifiable value.", risks: "Legal limits in many states. Deals that do not close.", start: "Learn local contract law. Build a buyer list before chasing sellers." },
  { id: "re-crowdfund", name: "Real estate crowdfunding", category: "Real estate", min: 100, liquidity: "years", effort: "low", buffettFit: 2, returns: "Advertised 6 to 12 percent, with wide dispersion", buffettView: "You are relying on a sponsor you cannot inspect. Fees and incentives matter more than the pitch.", risks: "Illiquid, sponsor risk, optimistic projections.", start: "Read the full offering document. Size it small." },
  { id: "land-farmland", name: "Farmland and income-producing land", category: "Real estate", min: 5000, liquidity: "months to years", effort: "medium", buffettFit: 4, returns: "Rent yield of 2 to 5 percent plus appreciation", buffettView: "Buffett bought a Nebraska farm in 1986 on a 10 percent normalized yield. Productive land is a classic productive asset.", risks: "Low current yields at today's prices. Raw land without income is speculation.", start: "Buy on the yield from crops or leases, not on hoped-for development." },
  { id: "storage-parks", name: "Self storage, mobile home parks, small commercial", category: "Real estate", min: 100000, liquidity: "months to years", effort: "high", buffettFit: 4, returns: "Cap rates of 6 to 10 percent with operational upside", buffettView: "Simple, sticky-customer businesses with pricing power when bought at sensible yields.", risks: "Local oversupply. Regulation. Management intensity.", start: "Underwrite on in-place income. Verify with actual bank statements." },
  { id: "str", name: "Short-term rentals", category: "Real estate", min: 5000, liquidity: "months", effort: "high", buffettFit: 2, returns: "Higher gross yields than long-term rentals, with more volatility", buffettView: "A hospitality business. No moat: supply can be added next door and platforms control demand.", risks: "Regulation bans, seasonality, platform dependence.", start: "Underwrite it to still work as a long-term rental." },

  // ---- Small business and route businesses ----
  { id: "vending", name: "Vending machines", category: "Small business", min: 1500, liquidity: "weeks", effort: "medium", buffettFit: 4, returns: "Good locations pay back used machines in 6 to 18 months", buffettView: "The direct descendant of Buffett's teenage pinball machine route. The location is the moat.", risks: "Bad locations, theft, time creep. A poor location never pays back.", start: "Secure the location first, then buy a used machine. Reinvest profits into more units." },
  { id: "laundromat", name: "Laundromats", category: "Small business", min: 50000, liquidity: "months", effort: "medium", buffettFit: 4, returns: "Often 20 to 35 percent cash-on-cash when bought right", buffettView: "Simple, necessary, repeat customers. Value it on owner earnings after real equipment replacement costs.", risks: "Utility costs, lease terms, aging equipment hidden in the price.", start: "Verify revenue through water bills. Demand a long lease." },
  { id: "car-wash", name: "Car washes", category: "Small business", min: 100000, liquidity: "months to years", effort: "medium", buffettFit: 3, returns: "Wide range. Subscription models have improved economics", buffettView: "Capital heavy. Returns depend on location and local competition.", risks: "New competitors, weather, heavy capex.", start: "Self-serve bays are the low-cost entry. Study traffic counts." },
  { id: "atm-ice", name: "ATMs, ice and water kiosks, arcade and claw machines", category: "Small business", min: 2500, liquidity: "weeks", effort: "low", buffettFit: 3, returns: "Location dependent. Payback of 12 to 30 months is common", buffettView: "Pinball-machine economics again. Cash usage is declining for ATMs, so check the trend.", risks: "Contract loss, vandalism, falling transaction counts.", start: "Get the location agreement in writing before buying equipment." },
  { id: "service-biz", name: "Service business (cleaning, lawn, pressure washing, mobile detailing)", category: "Small business", min: 300, liquidity: "n/a", effort: "very high", buffettFit: 3, returns: "High return on tiny capital because the main input is labor", buffettView: "At small capital, your labor is the asset. Becomes an investment once it runs without you.", risks: "It is a job until you build systems and hire.", start: "Used equipment, first ten customers door to door, then referrals." },
  { id: "buy-business", name: "Buy an existing small business", category: "Small business", min: 30000, liquidity: "years", effort: "very high", buffettFit: 5, returns: "Purchases at 2 to 4 times owner earnings imply 25 to 50 percent earnings yields before your labor", buffettView: "Berkshire's acquisition criteria scale down: consistent earnings, good returns on capital, simple, fair price.", risks: "Customer concentration, owner dependence, hidden liabilities. Diligence is everything.", start: "SBA 7(a) loans finance up to 90 percent. Verify earnings with tax returns, not the broker's summary." },
  { id: "franchise", name: "Franchises", category: "Small business", min: 50000, liquidity: "years", effort: "very high", buffettFit: 3, returns: "Varies widely by brand", buffettView: "You rent someone else's moat and pay royalties for it. Berkshire owns Dairy Queen, the franchisor side.", risks: "Royalties and required remodels can absorb the profit.", start: "Read Item 19 of the disclosure document. Call existing franchisees." },
  { id: "online-biz", name: "Content sites, e-commerce, digital products", category: "Small business", min: 100, liquidity: "months", effort: "very high", buffettFit: 3, returns: "Uncapped upside, most earn little", buffettView: "A real business when it has loyal customers and pricing power. Platform dependence is a weak moat.", risks: "Algorithm and platform changes. Low barriers to entry.", start: "Start with a problem you understand. Sites sell for 2 to 4 times annual profit." },

  // ---- Flipping ----
  { id: "retail-arb", name: "Retail and online arbitrage, used goods flipping", category: "Flipping", min: 50, liquidity: "days to weeks", effort: "high", buffettFit: 3, returns: "20 to 100 percent per turn on small amounts when sourced well", buffettView: "Young Buffett bought Coke six-packs for 25 cents and sold bottles for a nickel each. Sound when the resale price is verified before you buy.", risks: "Unsold inventory, fees, returns, account suspensions.", start: "Check sold listings, not asking prices. Count every fee and your time." },
  { id: "liquidation", name: "Liquidation pallets and bulk lots", category: "Flipping", min: 300, liquidity: "weeks", effort: "high", buffettFit: 2, returns: "Highly variable", buffettView: "You are buying a mystery box. Hard to have a margin of safety on what you cannot inspect.", risks: "Damaged or unsellable goods. Storage.", start: "Buy manifested lots only. Start with one small pallet." },
  { id: "car-flip", name: "Vehicle flipping", category: "Flipping", min: 2000, liquidity: "weeks", effort: "high", buffettFit: 3, returns: "$500 to $2,000 per vehicle for skilled buyers", buffettView: "Works inside a real circle of competence (you can diagnose a car). Otherwise you are the patsy.", risks: "Hidden mechanical problems. State limits on sales without a dealer license.", start: "Know one segment deeply. Verify value with actual recent sales." },
  { id: "domains-sites", name: "Domain and website flipping", category: "Flipping", min: 50, liquidity: "months", effort: "medium", buffettFit: 2, returns: "Lumpy. A few wins pay for many holdings", buffettView: "Domains produce nothing while held: closer to speculation. Sites with earnings are small businesses.", risks: "Renewal costs on names that never sell.", start: "Prefer sites with verified earnings over bare names." },

  // ---- Lending and alternatives ----
  { id: "private-lending", name: "Private and hard money lending", category: "Lending", min: 10000, liquidity: "months", effort: "medium", buffettFit: 3, returns: "8 to 12 percent secured by property", buffettView: "Return OF principal before return ON principal. Buffett's crisis deals were loans with strong collateral or terms.", risks: "Default, foreclosure cost and time, fraud.", start: "First lien only, conservative loan to value, title insurance." },
  { id: "tax-liens", name: "Tax liens and deeds", category: "Lending", min: 500, liquidity: "months to years", effort: "high", buffettFit: 2, returns: "Statutory rates of 8 to 18 percent in some states", buffettView: "Attractive on paper. The edge belongs to those who inspect the property and know local law.", risks: "Worthless properties, redemption, legal complexity.", start: "Study one county's rules. Inspect every parcel before bidding." },
  { id: "p2p", name: "Peer-to-peer and marketplace lending", category: "Lending", min: 25, liquidity: "years", effort: "low", buffettFit: 2, returns: "Advertised yields shrink after defaults", buffettView: "Unsecured lending to strangers who could not borrow cheaply elsewhere.", risks: "Defaults spike in recessions. Platform risk.", start: "If at all: tiny diversified notes." },
  { id: "royalties", name: "Royalties (music, books, patents, mineral rights)", category: "Alternatives", min: 500, liquidity: "months", effort: "medium", buffettFit: 3, returns: "8 to 15 percent yields on declining income streams", buffettView: "A cash-flowing asset you can value. The decline curve is the whole question.", risks: "Faster decay than projected. Thin markets.", start: "Value on trailing income with a decay assumption." },
  { id: "startups", name: "Angel investing and startups", category: "Alternatives", min: 1000, liquidity: "5 to 10 years", effort: "high", buffettFit: 1, returns: "Most go to zero. A few return many times", buffettView: "No earnings record to value. Outside the method. Only inside your professional circle and with money you can lose.", risks: "Total loss is the base case.", start: "Small checks, many bets, industries you work in." },

  // ---- Non-productive assets (Buffett's category 2) ----
  { id: "bitcoin", name: "Bitcoin", category: "Crypto", min: 10, liquidity: "instant", effort: "low", buffettFit: 1, returns: "Unknowable. Past: huge gains with 70 to 85 percent drawdowns", buffettView: "Buffett: 'rat poison squared.' Produces nothing, so value rests on the next buyer. If held, keep it small, unlevered, bought in fear.", risks: "Deep drawdowns, custody loss, regulation.", start: "Small capped sleeve. Self custody or a top regulated venue. Never leverage." },
  { id: "altcoins", name: "Altcoins and tokens", category: "Crypto", min: 10, liquidity: "instant to none", effort: "medium", buffettFit: 1, returns: "Most go to zero", buffettView: "Speculation on speculation. Pass.", risks: "Total loss, rug pulls, illiquidity.", start: "Treat as entertainment money only." },
  { id: "crypto-yield", name: "Staking and stablecoin yield", category: "Crypto", min: 50, liquidity: "days to locked", effort: "low", buffettFit: 1, returns: "3 to 12 percent quoted, before counterparty and token risk", buffettView: "Ask who pays the yield and why. A 10 percent yield on an asset that can fall 80 percent is not a 10 percent return.", risks: "Platform failure, depegs, smart contract bugs.", start: "Compare to T-bills. Only take the extra yield if you understand its source." },
  { id: "gold", name: "Gold and precious metals", category: "Commodities", min: 50, liquidity: "days", effort: "low", buffettFit: 1, returns: "Roughly inflation over very long periods", buffettView: "The 68 foot cube that produces nothing. Buffett prefers all the farmland and businesses the same money buys.", risks: "Long flat decades. Storage costs.", start: "If wanted as insurance: small allocation via a low cost fund." },
  { id: "collectibles", name: "Collectibles, sneakers, cards, watches, art", category: "Alternatives", min: 50, liquidity: "weeks to years", effort: "high", buffettFit: 1, returns: "Dealers with expertise earn spreads. Holders rely on fashion", buffettView: "Non-productive. Works as a flipping business for experts, not as an investment.", risks: "Fakes, fads, wide spreads.", start: "Only as a dealer inside a niche you know cold." },
];

export const CATEGORIES = [...new Set(VEHICLES.map((v) => v.category))];

/** Vehicles reachable with the given capital, best Buffett fit first. */
export function vehiclesFor(capital, { category, minFit = 1 } = {}) {
  return VEHICLES.filter((v) => v.min <= capital && v.buffettFit >= minFit && (!category || v.category === category)).sort(
    (a, b) => b.buffettFit - a.buffettFit || a.min - b.min,
  );
}

/** What the next tier unlocks that the current capital cannot reach. */
export function nextUnlocks(capital) {
  const tier = tierFor(capital);
  const idx = TIERS.indexOf(tier);
  const next = TIERS[idx + 1];
  if (!next) return { next: null, unlocks: [] };
  return {
    next: { id: next.id, label: next.label, range: next.range, needed: Math.max(0, next.min - capital) },
    unlocks: VEHICLES.filter((v) => v.min > capital && v.min <= next.max && v.buffettFit >= 3).sort((a, b) => a.min - b.min),
  };
}
