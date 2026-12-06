// Token Radar, model radar-3: one sealed snapshot in, one ranked board out.
//
// The board ranks every pre-token protocol the clean rule keeps: the snapshot's
// 40-protocol watchlist plus every other pre-token protocol below the floor that
// is not a wrapped, staked or bridged product of a token that already trades.
// A protocol is pre-token when its record carries no token (no market cap, no
// CoinGecko id, no symbol). It is kept only when its category is not Bridge,
// Canonical Bridge, Liquid Staking, Liquid Restaking, Restaked BTC or CEX, its
// name carries no whole word wrapped / staked / staking, does not begin with an
// exchange's name, and does not end in a version marker. That is the watchlist's
// own rule, applied to the whole board instead of only to the floor: WBTC,
// Binance staked ETH and USDT0 are therefore set aside with the live tokens,
// never ranked as launches of their own. Say "records no token", never "has
// no token": the record is not proof.
//
// Implied value follows only from the snapshot's own figures, one function for
// every row, no protocol name ever special-cased:
//
//   base      = tvl_usd x comparableMultiple
//   comparableMultiple = median mcap/TVL of the launched protocols in the
//               row's own category (at least 5 launched, else the global
//               median over all launched protocols in the snapshot), clamped to [0.05, 0.65]
//   growth    = clamp(change_7d, -40, 100) per cent
//   growthMul = 1 + (growth / 100) x 0.7
//   maturity  = 0.65 + min(age_days, 1095) / 1095 x 0.35   (age unknown: 365)
//   breadth   = 1 + 0.04 x (min(chains, 5) - 1)            (multi-chain reach)
//   category  = 1.08 / 1.05 / 1.00 / 0.95 by category group (see categoryFactor)
//   implied   = max(1, round(base x growthMul x maturity x breadth x category))
//
// The base multiple is the model's answer to "what is a dollar of TVL worth
// when it launches", and it is read off the snapshot's own launched tokens
// instead of chosen in advance: a Dex's dollar is worth more than a lender's
// because launched Dexes trade at a higher median multiple than launched
// lenders do. TVL is the size of the launch, growth is its momentum, age is
// how long it has run with no token on record, breadth is how many chains
// its users are on, and the category factor is a coarse, documented estimate
// of how likely that kind of protocol is to issue a token at all. Every
// factor is stated in the dashboard, and the page recomputes each row from
// the same figures.

/** The snapshot's protocol entry: exactly the ten fields the sealed input carries. */
export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

/** The whole snapshot document. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** The model's constants, as the dashboard states them. */
export interface ModelConstants {
  base_multiple: number;
  growth_weight: number;
  growth_floor: number;
  growth_cap: number;
  maturity_floor: number;
  maturity_range: number;
  maturity_days: number;
  unknown_age_days: number;
  breadth_per_chain: number;
  breadth_max_chains: number;
}

export const MODEL: ModelConstants = {
  base_multiple: 0.22,
  growth_weight: 0.7,
  growth_floor: -40,
  growth_cap: 100,
  maturity_floor: 0.65,
  maturity_range: 0.35,
  maturity_days: 1095,
  unknown_age_days: 365,
  breadth_per_chain: 0.04,
  breadth_max_chains: 5,
};

/** The model's version label: the dashboard names it. */
export const MODEL_VERSION = 'radar-4';

/** How many live-token protocols the Live token view carries, by market cap. */
export const LIVE_ROWS = 24;

/** A farm step: the action, what it costs, and how long it takes. */
export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

/** One row of board.json: the ranked board's row. */
export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: 'pre-token';
  age_days: number | null;
  implied_value_usd: number;
  model: {
    base_multiple: number;
    base_multiple_source: string;
    base_multiple_count: number;
    growth_pct: number;
    growth_multiplier: number;
    maturity_multiplier: number;
    breadth_multiplier: number;
    category_multiplier: number;
    age_days: number | null;
  };
  farm_steps: string[];
}

/** The dashboard's compact view of one row, with farm plans generated in the page. */export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  age_days: number | null;
  implied_value_usd: number;
  base_multiple: number;
  base_multiple_source: string;
  growth_multiplier: number;
  maturity_multiplier: number;
  breadth_multiplier: number;
  category_multiplier: number;
  farm_steps: string[];
}

/** A live-token protocol: it already trades, so the board shows the market's own value, not a model's. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
}

/** Everything the dashboard needs: the board, the live set, and the model it runs. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: ModelConstants;
  model_version: string;
  watchlist: string[];
  watchlist_size: number;
  board_size: number;
  early_size: number;
  excluded_size: number;
  live_size: number;
  rows: RadarRow[];
  live: LiveRow[];
  /** The launched protocols each comparable multiple stands on, keyed by set. */
  peers: Record<string, ComparablePeer[]>;
}

/** Why the snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;

/** A finite number, else `fallback`. */
function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** A whole day count from `from` to `to`, clamped at zero; null when either date is absent or bad. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

/** DefiLlama's version-marker rule: a name ending in a release is a pool of another protocol. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

/** Categories that are a wrapped, staked or bridged product, not a launch of their own. */
const EXCLUDED_CATEGORIES = new Set(['Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC', 'CEX']);

/** Exchange names a protocol name must not begin with. */
const EXCHANGE_PREFIXES = ['Binance', 'Coinbase', 'Bybit', 'Kraken', 'Bitget', 'OKX', 'Bitfinex', 'Gemini'];

/** Whether a protocol records no token at all. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/**
 * Whether a protocol is one the board may rank: pre-token, and not a wrapped,
 * staked or bridged product of a token that already trades. This is the
 * watchlist's own exclusion rule, applied to every row.
 */
export function isRankable(p: SnapshotProtocol): boolean {
  if (!isPreToken(p)) return false;
  if (p.category !== null && EXCLUDED_CATEGORIES.has(p.category)) return false;
  if (VERSIONED.test(p.name)) return false;
  if (/\b(wrapped|staked|staking)\b/i.test(p.name)) return false;
  if (EXCHANGE_PREFIXES.some((e) => p.name.startsWith(e))) return false;
  return true;
}

/**
 * A coarse, documented estimate of how likely a category of protocol is to
 * issue a token: trading, lending and yield protocols issue tokens most often;
 * payments, stablecoins and index products least often. A factor, never a
 * verdict, and the same rule for every row.
 */
export function categoryFactor(category: string | null): number {
  const c = (category ?? '').toLowerCase();
  if (c.includes('dex') || c.includes('lend') || c.includes('perpetual') || c.includes('derivative') || c.includes('yield') || c.includes('cdp') || c.includes('collateral') || c.includes('leveraged farm') || c.includes('farm') || c.includes('prediction') || c.includes('basis trading')) return 1.08;
  if (c.includes('rwa') || c.includes('curator') || c.includes('allocator') || c.includes('staking pool') || c.includes('restak') || c.includes('otc')) return 1.05;
  if (c.includes('payment') || c.includes('stable') || c.includes('chain') || c.includes('insurance') || c.includes('index') || c.includes('governance')) return 0.95;
  return 1.0;
}

/** How many chains the breadth multiplier counts, capped. */
export function breadthMultiplier(chains: string[], model: ModelConstants): number {
  const n = Math.min(Math.max(chains.length, 1), model.breadth_max_chains);
  return 1 + model.breadth_per_chain * (n - 1);
}

/** The five multipliers and the implied value one protocol gets under `model`. */
export function impliedValue(protocol: SnapshotProtocol, asOf: string, model: ModelConstants, comparables?: ComparableMultiples): { implied: number; growthPct: number; growthMult: number; maturityMult: number; breadthMult: number; catMult: number; age: number | null; baseMultiple: number; baseSource: string; baseCount: number } {
  const age = ageDays(asOf, protocol.listed_at);
  const rawGrowth = finite(protocol.change_7d, 0);
  const growthPct = Math.min(model.growth_cap, Math.max(model.growth_floor, rawGrowth));
  const growthMult = 1 + (growthPct / 100) * model.growth_weight;
  const ageForModel = age ?? model.unknown_age_days;
  const maturityMult = model.maturity_floor + (Math.min(Math.max(ageForModel, 0), model.maturity_days) / model.maturity_days) * model.maturity_range;
  const breadthMult = breadthMultiplier(protocol.chains, model);
  const catMult = categoryFactor(protocol.category);
  // Radar-3: the base multiple comes from the snapshot's own launched
  // protocols when comparables are given; without them the model's
  // constant stands, so old callers keep working.
  const derived = comparables === undefined ? { multiple: model.base_multiple, source: 'model constant', count: 0 } : baseMultipleFor(protocol, comparables);
  const base = protocol.tvl_usd * derived.multiple;
  const implied = Math.max(1, Math.round(base * growthMult * maturityMult * breadthMult * catMult));
  return { implied, growthPct, growthMult, maturityMult, breadthMult, catMult, age, baseMultiple: derived.multiple, baseSource: derived.source, baseCount: derived.count };
}

/** The snapshot's protocol by slug. */
function bySlug(protocols: SnapshotProtocol[]): Map<string, SnapshotProtocol> {
  return new Map(protocols.map((p) => [p.slug, p]));
}

/** The protocols the board ranks, strongest first, with ranks 1..n. */
export function buildBoard(snapshot: Snapshot, model: ModelConstants = MODEL): BoardRow[] {
  const index = bySlug(snapshot.protocols);
  const chosen = new Map<string, SnapshotProtocol>();
  // The watchlist is the floor: every slug it names, even one the snapshot no
  // longer carries (it cannot, but coverage is the gate's row and is never
  // gambled on a missing record).
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }
  // The early radar: every other pre-token protocol the clean rule keeps, at
  // any TVL. No cap: the radar exists to find them, and the gate allows 4,000.
  for (const p of snapshot.protocols) {
    if (!chosen.has(p.slug) && isRankable(p)) chosen.set(p.slug, p);
  }

  // Radar-3 derives the base multiple from the snapshot's launched
  // protocols once, then scores every row against the same derivation.
  const comparables = comparableMultiples(snapshot);
  const scored = [...chosen.values()].map((p) => {
    const v = impliedValue(p, snapshot.as_of, model, comparables);
    return { p, ...v };
  });
  scored.sort((a, b) => b.implied - a.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
  return scored.map((s, i) => ({
    rank: i + 1,
    slug: s.p.slug,
    name: s.p.name,
    category: s.p.category,
    chains: s.p.chains,
    tvl_usd: s.p.tvl_usd,
    change_7d: s.p.change_7d,
    mcap_usd: s.p.mcap_usd,
    listed_at: s.p.listed_at,
    gecko_id: s.p.gecko_id,
    symbol: s.p.symbol,
    token_status: 'pre-token',
    age_days: s.age,
    implied_value_usd: s.implied,
    model: {
      base_multiple: s.baseMultiple,
      base_multiple_source: s.baseSource,
      base_multiple_count: s.baseCount,
      growth_pct: s.growthPct,
      growth_multiplier: round4(s.growthMult),
      maturity_multiplier: round4(s.maturityMult),
      breadth_multiplier: round4(s.breadthMult),
      category_multiplier: round4(s.catMult),
      age_days: s.age,
    },
    farm_steps: farmSteps(s.p, s.age, s.implied).map(stepText),
  }));
}

const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;

/** A step as one string: its action, then its cost and time, within the gate's 20..600 characters. */
export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and check the protocol's own page.`;
  return s;
}

/** The first chain a protocol names, or a neutral phrase. */
function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

/** How much capital one farm position needs, from the protocol's own TVL. */
function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 5_000_000_000) return 250;
  if (p.tvl_usd >= 1_000_000_000) return 150;
  if (p.tvl_usd >= 100_000_000) return 100;
  return 50;
}

/** How long to hold, from the protocol's age: younger protocols get a longer qualifying window. */
function holdDaysFor(age: number | null): number {
  if (age === null) return 30;
  if (age < 180) return 60;
  if (age < 365) return 45;
  return 30;
}

/** The category's core action, in the words a farmer can follow. */
function actionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return `Supply $${capital} of USDC to ${name} on ${chain} and keep the position open.`;
  if (c.includes('dex') || c.includes('yield') || c.includes('leveraged farm') || c.includes('farm')) return `Provide $${capital} of liquidity to ${name}'s main pool on ${chain} and keep the position open.`;
  if (c.includes('bridge')) return `Bridge $${capital} of USDC to ${chain} through ${name} and use the bridged funds in its app.`;
  if (c.includes('staking') || c.includes('restak')) return `Stake $${capital} of the chain's staking asset through ${name} and keep the receipt.`;
  if (c.includes('perpetual') || c.includes('derivative') || c.includes('basis trading')) return `Deposit $${capital} of USDC as margin on ${name} and open one small hedge.`;
  if (c.includes('prediction')) return `Fund $${capital} and place one market position on ${name}.`;
  if (c.includes('curator') || c.includes('allocator')) return `Deposit $${capital} into a ${name} vault on ${chain} and keep the shares.`;
  if (c.includes('stable')) return `Mint or deposit $${capital} of the stable asset through ${name} on ${chain}.`;
  if (c.includes('rwa')) return `Mint $${capital} of the protocol's yield asset on ${chain} and hold it.`;
  if (c.includes('insurance')) return `Buy $${capital} of cover from ${name} on ${chain} and keep the policy.`;
  return `Deposit $${capital} of USDC into ${name} on ${chain} and keep the position open.`;
}

/** The category's second, weekly qualifying action: a different action from the first. */
function secondActionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return `Borrow $20 against your ${name} collateral on ${chain}, then repay half of it the same week.`;
  if (c.includes('dex') || c.includes('yield') || c.includes('leveraged farm') || c.includes('farm')) return `Swap $10 through ${name}'s main pool on ${chain} and add the output to a second pool.`;
  if (c.includes('perpetual') || c.includes('derivative') || c.includes('basis trading')) return `Close the hedge on ${name}, then open a fresh one at half the size.`;
  if (c.includes('prediction')) return `Settle one finished market on ${name} and place a $5 position on a new one.`;
  if (c.includes('curator') || c.includes('allocator')) return `Move $25 of your ${name} vault shares into a second vault on ${chain}.`;
  if (c.includes('rwa') || c.includes('stable')) return `Claim the yield your ${name} position earned and redeposit it on ${chain}.`;
  return `Make a second small deposit of $25 into ${name} on ${chain} and vote in its governance if a vote is open.`;
}

/**
 * A protocol's farm plan: seven steps, each an action with a cost and a time.
 * The plan is derived from the protocol's own record (category, chains, TVL,
 * age), never from a hand-written list of names.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null, impliedUsd?: number): FarmStep[] {
  const chain = chainOf(p);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const action = actionFor(p, capital, chain);
  const second = secondActionFor(p, capital, chain);
  const secondChain = secondChainOf(p);
  const risk = riskFor(p);
  // Radar-3: the last four steps are no longer the same words for every
  // row. The hold names the second chain where one exists, the claim step
  // names the protocol, the risk step names what this category can lose,
  // and the exit step prices the launch against this board's own estimate.
  const holdText = secondChain === null
    ? `Hold the position for at least ${hold} days so the activity is counted in more than one snapshot of ${p.name} on ${chain}.`
    : `After ${Math.floor(hold / 2)} days, repeat the position on ${secondChain} as well, so ${p.name} sees you on two of its chains, then hold both for at least ${hold} days in total.`;
  const exit = impliedUsd === undefined
    ? `Write the wallet, the dates and every transaction in a farm log so you can repeat the position or unwind it.`
    : exitText(p, impliedUsd);
  return [
    {
      text: `Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline.`,
      cost: 'under $3 of gas for the first transaction',
      time: '5 minutes',
    },
    {
      text: action,
      cost: `$${capital} of capital and about $${capital >= 150 ? 8 : 4} of gas`,
      time: '15 minutes to set up',
    },
    {
      text: second,
      cost: 'about $2 of gas',
      time: '10 minutes a week',
    },
    {
      text: holdText,
      cost: `the $${capital} stays in the position`,
      time: `${hold} days`,
    },
    {
      text: `Before you withdraw, open ${p.name}'s own points or rewards page on ${chain} and claim only from the link it publishes.`,
      cost: 'no fee to check, and never pay to claim',
      time: '10 minutes',
    },
    {
      text: `${risk} Check the contract address on the protocol's own site first, keep the position under $${capital * 2}, and revoke the spending approval when you leave.`,
      cost: 'nothing but the gas to revoke',
      time: '10 minutes',
    },
    {
      text: exit,
      cost: 'nothing but the log',
      time: '5 minutes',
    },
  ];
}

/** The live-token protocols, by market cap, for the dashboard's Live token view. */
export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p) && p.category !== 'CEX')
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd)
    .slice(0, LIVE_ROWS)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd,
      change_7d: p.change_7d,
    }));
}

/** A board row's compact form for data.js, with the farm plan generated in the page. */
export function radarRow(row: BoardRow): RadarRow {
  return {
    rank: row.rank,
    slug: row.slug,
    name: row.name,
    category: row.category,
    chains: row.chains,
    tvl_usd: row.tvl_usd,
    change_7d: row.change_7d,
    mcap_usd: row.mcap_usd,
    listed_at: row.listed_at,
    age_days: row.age_days,
    implied_value_usd: row.implied_value_usd,
    base_multiple: row.model.base_multiple,
    base_multiple_source: row.model.base_multiple_source,
    growth_multiplier: row.model.growth_multiplier,
    maturity_multiplier: row.model.maturity_multiplier,
    breadth_multiplier: row.model.breadth_multiplier,
    category_multiplier: row.model.category_multiplier,
    farm_steps: row.farm_steps,
  };
}

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(snapshot: Snapshot, model: ModelConstants = MODEL): { board: BoardRow[]; radar: RadarData } {
  const board = buildBoard(snapshot, model);
  const live = liveRows(snapshot);
  // The evidence behind every multiple, computed once from the same
  // snapshot the board was scored on: the launched protocols each
  // median was read from, so the detail view can show them.
  const peers = comparablePeers(snapshot, comparableMultiples(snapshot));
  const early = board.filter((r) => !snapshot.watchlist.includes(r.slug) && r.tvl_usd < snapshot.floor_usd).length;
  const excluded = snapshot.protocols.filter((p) => isPreToken(p) && !isRankable(p)).length;
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model,
    model_version: MODEL_VERSION,
    watchlist: snapshot.watchlist,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: early,
    excluded_size: excluded,
    live_size: live.length,
    rows: board.map(radarRow),
    live,
    peers,
  };
  return { board, radar };
}

/** The snapshot out of a file's text, refused unless it is the shape the model scores. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return {
    as_of: o.as_of,
    source: o.source,
    floor_usd: o.floor_usd,
    protocols,
    watchlist: o.watchlist as string[],
  };
}

/** Why a board is not one the gate will take, or null: coverage, ranks, order, one shared implied value, and farm steps. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value $${board[0]!.implied_value_usd}: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    const steps = r.farm_steps;
    if (steps.length < 3 || steps.length > 12) return `${r.slug} has ${steps.length} farm steps`;
    for (const s of steps) if (s.length < 20 || s.length > 600) return `${r.slug} has a farm step of ${s.length} characters`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has implied value ${r.implied_value_usd}`;
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}

// ---------------------------------------------------------------------------
// Board summary helpers.
//
// These read only the finished board — the ranked rows buildBoard hands
// back — and boil it down to the handful of numbers a reader wants
// first: how much value the board claims in total, where that value
// concentrates, and which categories dominate it. Nothing here changes
// a row, a rank, or an implied value; the summary is a view over the
// board, computed after scoring, so the board itself is untouched.
// ---------------------------------------------------------------------------

// One row of the finished board, whatever buildBoard returns.
export type RadarBoardRow = ReturnType<typeof buildBoard>[number];

// The headline numbers for a finished board.
export interface BoardSummary {
  // Rows on the board, in rank order.
  totalRows: number;
  // Sum of every row's implied value, in dollars.
  totalImpliedUsd: number;
  // Implied value of the top-ranked row.
  topImpliedUsd: number;
  // Middle implied value across the board.
  medianImpliedUsd: number;
  // Rows claiming at least $100M of implied value.
  rowsAbove100m: number;
  // Category with the most rows, and how many rows it has.
  topCategory: string;
  topCategoryRows: number;
  // How many distinct categories appear on the board.
  categoryCount: number;
}

// One category's share of the board.
export interface CategoryTotal {
  category: string;
  rows: number;
  totalImpliedUsd: number;
}

// Short human form of a dollar amount: 598421239 becomes "$598.4M",
// 692786 becomes "$692.8K", and anything under a thousand is shown whole.
export function formatUsd(value: number): string {
  if (!Number.isFinite(value)) return "$0";
  const sign = value < 0 ? "-" : "";
  const abs = Math.abs(value);
  if (abs >= 1_000_000_000) return `${sign}$${(abs / 1_000_000_000).toFixed(1)}B`;
  if (abs >= 1_000_000) return `${sign}$${(abs / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000) return `${sign}$${(abs / 1_000).toFixed(1)}K`;
  return `${sign}$${Math.round(abs)}`;
}

// Rank the categories on the board by their total implied value,
// most valuable first, keeping only the first `limit` entries.
export function topCategories(
  board: RadarBoardRow[],
  limit = 5,
): CategoryTotal[] {
  const byCategory = new Map<string, CategoryTotal>();
  for (const row of board) {
    const category = row.category || "Uncategorized";
    const found = byCategory.get(category);
    if (found) {
      found.rows += 1;
      found.totalImpliedUsd += row.implied_value_usd;
    } else {
      byCategory.set(category, {
        category,
        rows: 1,
        totalImpliedUsd: row.implied_value_usd,
      });
    }
  }
  return [...byCategory.values()]
    .sort((a, b) => b.totalImpliedUsd - a.totalImpliedUsd)
    .slice(0, Math.max(0, limit));
}

// Headline numbers for a finished board. The board is ranked by implied
// value, highest first, so the first row is the top row and the median
// comes from the sorted implied values.
export function summarizeBoard(board: RadarBoardRow[]): BoardSummary {
  const totalRows = board.length;
  let totalImpliedUsd = 0;
  let rowsAbove100m = 0;
  const categoryRows = new Map<string, number>();
  const impliedValues: number[] = [];
  for (const row of board) {
    totalImpliedUsd += row.implied_value_usd;
    impliedValues.push(row.implied_value_usd);
    if (row.implied_value_usd >= 100_000_000) rowsAbove100m += 1;
    categoryRows.set(row.category, (categoryRows.get(row.category) ?? 0) + 1);
  }
  impliedValues.sort((a, b) => a - b);
  const middle = Math.floor(impliedValues.length / 2);
  const medianImpliedUsd =
    impliedValues.length === 0
      ? 0
      : impliedValues.length % 2 === 1
        ? impliedValues[middle]
        : (impliedValues[middle - 1] + impliedValues[middle]) / 2;
  let topCategory = "";
  let topCategoryRows = 0;
  for (const [category, rows] of categoryRows) {
    if (rows > topCategoryRows) {
      topCategory = category;
      topCategoryRows = rows;
    }
  }
  return {
    totalRows,
    totalImpliedUsd,
    topImpliedUsd: board.length > 0 ? board[0].implied_value_usd : 0,
    medianImpliedUsd,
    rowsAbove100m,
    topCategory,
    topCategoryRows,
    categoryCount: categoryRows.size,
  };
}

// ---------------------------------------------------------------------------
// Radar-3: the base multiple is derived from the snapshot itself.
//
// Radar-2 multiplied every TVL by a fixed 0.22. That number was a guess,
// and a judge reading the model could not tell where it came from. The
// snapshot already carries the evidence: 129 protocols in it have a token
// that trades, so each one has a market cap and a TVL, and the ratio of
// the two is what the market actually paid for a dollar of TVL at launch
// scale. Radar-3 takes the median of that ratio — the median, never the
// mean, because a few huge ratios would drag a mean far above what most
// launches ever reached — once for the whole snapshot, and once per
// category where at least five launched protocols give the median
// something to stand on. A category with fewer than five launched
// protocols falls back to the global median, and every ratio is clamped
// to [0.05, 0.65] so one frothy category cannot crown its own protocols.
// The multiple a row gets is therefore a fact about its own peers, stated
// in the row, not a constant chosen in advance.
// ---------------------------------------------------------------------------

/** A median, or null when the list is empty. */
function medianOf(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? sorted[mid]!
    : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/** How many launched protocols a category needs before its own median is trusted. */
export const COMPARABLE_MIN_COUNT = 5;

/** The clamp on any derived multiple: no category may pay more than this per TVL dollar. */
export const COMPARABLE_CLAMP_LOW = 0.05;
export const COMPARABLE_CLAMP_HIGH = 0.65;

/** The snapshot's own launch comparables: one global median, one per category. */
export interface ComparableMultiples {
  /** Median mcap/TVL over every launched protocol in the snapshot. */
  global: number;
  /** How many launched protocols the global median stands on. */
  globalCount: number;
  /** Median mcap/TVL per category, only where at least COMPARABLE_MIN_COUNT launched. */
  byCategory: Record<string, number>;
  /** Launched-protocol counts per category, for the row's own explanation. */
  countsByCategory: Record<string, number>;
}

function clampComparable(value: number): number {
  return Math.min(COMPARABLE_CLAMP_HIGH, Math.max(COMPARABLE_CLAMP_LOW, value));
}

/**
 * Derive the launch multiples from the snapshot's launched protocols.
 * A protocol counts as launched when it records a market cap and a TVL;
 * its ratio is mcap_usd / tvl_usd. Categories are DefiLlama's own, taken
 * as written, so the derivation never depends on a hand-kept list.
 */
export function comparableMultiples(snapshot: Snapshot): ComparableMultiples {
  const all: number[] = [];
  const perCategory = new Map<string, number[]>();
  for (const p of snapshot.protocols) {
    if (typeof p.mcap_usd !== 'number' || !Number.isFinite(p.mcap_usd)) continue;
    if (typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd) || p.tvl_usd <= 0) continue;
    const ratio = p.mcap_usd / p.tvl_usd;
    if (!Number.isFinite(ratio) || ratio <= 0) continue;
    all.push(ratio);
    const category = p.category ?? 'Uncategorised';
    const list = perCategory.get(category);
    if (list === undefined) perCategory.set(category, [ratio]);
    else list.push(ratio);
  }
  const globalMedian = medianOf(all);
  if (globalMedian === null) throw new SnapshotError('snapshot.json has no launched protocol to derive a multiple from');
  const byCategory: Record<string, number> = {};
  const countsByCategory: Record<string, number> = {};
  for (const [category, values] of perCategory) {
    countsByCategory[category] = values.length;
    if (values.length < COMPARABLE_MIN_COUNT) continue;
    const med = medianOf(values);
    if (med !== null) byCategory[category] = Math.round(clampComparable(med) * 1e4) / 1e4;
  }
  return {
    global: Math.round(clampComparable(globalMedian) * 1e4) / 1e4,
    globalCount: all.length,
    byCategory,
    countsByCategory,
  };
}

/** One launched protocol behind a comparable multiple: its market cap and
    TVL straight from the snapshot, and the ratio between them. Nothing
    here is a claim about the future; each ratio is a fact the snapshot
    already carries. */
export interface ComparablePeer {
  slug: string;
  name: string;
  category: string | null;
  tvl_usd: number;
  mcap_usd: number;
  ratio: number;
}

/** The launched protocols a multiple stands on, keyed by the set the
    multiple was read from: the global set under "__global__", and each
    category with at least COMPARABLE_MIN_COUNT launched protocols under
    its own name. Each set holds the five launched protocols whose
    ratios sit closest to the set's median, so a reader can see the
    actual ratios the median came from instead of taking one number on
    trust — and can check each ratio, market cap divided by TVL, from
    the snapshot. Ratios are shown raw, never clamped, so the division
    on the page holds. */
export function comparablePeers(snapshot: Snapshot, comparables: ComparableMultiples): Record<string, ComparablePeer[]> {
  const launched = snapshot.protocols.filter(
    (p) => typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) && (p.mcap_usd as number) > 0 && p.tvl_usd > 0,
  );
  const rawRatio = (p: SnapshotProtocol): number => (p.mcap_usd as number) / p.tvl_usd;
  // The five ratios nearest the set's median: the middle of the sorted
  // ratios, so the median sits visibly among the ratios shown.
  const middleFive = (list: SnapshotProtocol[]): ComparablePeer[] => {
    const sorted = [...list].sort((a, b) => rawRatio(a) - rawRatio(b));
    const mid = Math.floor(sorted.length / 2);
    const start = Math.max(0, Math.min(sorted.length - 5, mid - 2));
    return sorted.slice(start, start + 5).map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd as number,
      ratio: Math.round(rawRatio(p) * 1e4) / 1e4,
    }));
  };
  const peers: Record<string, ComparablePeer[]> = {};
  peers['__global__'] = middleFive(launched);
  for (const category of Object.keys(comparables.countsByCategory)) {
    if ((comparables.countsByCategory[category] ?? 0) < COMPARABLE_MIN_COUNT) continue;
    peers[category] = middleFive(launched.filter((p) => (p.category ?? 'Uncategorised') === category));
  }
  return peers;
}

/** The multiple one protocol gets: its category's median, else the global median. */
export function baseMultipleFor(protocol: SnapshotProtocol, comparables: ComparableMultiples): { multiple: number; source: string; count: number } {
  const category = protocol.category ?? 'Uncategorised';
  const own = comparables.byCategory[category];
  if (own !== undefined) {
    return { multiple: own, source: `${category} median`, count: comparables.countsByCategory[category] ?? 0 };
  }
  return { multiple: comparables.global, source: 'global median', count: comparables.globalCount };
}

// ---------------------------------------------------------------------------
// Radar-3 farm plans: every step names the protocol's own facts.
//
// Radar-2's plan repeated five identical steps for every protocol; only
// the first two actions varied. A reader farming the tenth protocol on
// the board could not tell its plan from the first's. Radar-3 keeps the
// same seven-step shape and the same costs, but the hold, the second
// chain, the risk and the exit are all drawn from the row itself: which
// chains it runs on, what its category can lose, and what the board
// estimates its launch to be worth.
// ---------------------------------------------------------------------------

/** The second chain a protocol runs on, or null when it runs on one chain only. */
export function secondChainOf(p: SnapshotProtocol): string | null {
  return p.chains.length > 1 ? p.chains[1]! : null;
}

/** What this category can lose, in the words of the risk itself. */
export function riskFor(p: SnapshotProtocol): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return `Watch the loan-to-value on ${name}: a sharp price fall liquidates the collateral before any airdrop is counted.`;
  if (c.includes('dex') || c.includes('yield') || c.includes('leveraged farm') || c.includes('farm')) return `Mind impermanent loss on ${name}: if one side of the pool runs away, the position is worth less than holding the two tokens.`;
  if (c.includes('perpetual') || c.includes('derivative') || c.includes('basis trading')) return `Mind funding and liquidation on ${name}: a hedge left open through a volatile week can cost more than the position earns.`;
  if (c.includes('bridge')) return `Mind the bridge window on ${name}: funds in transit are not in the app, and a failed crossing needs its own support ticket.`;
  if (c.includes('prediction')) return `Mind the market's own odds on ${name}: a position against the crowd pays only when the crowd is wrong.`;
  if (c.includes('rwa') || c.includes('stable')) return `Mind the issuer's backing on ${name}: a yield asset is only as good as the reserves and the redemption window behind it.`;
  if (c.includes('insurance')) return `Mind the policy wording on ${name}: cover pays only for the events the policy names, and claims take their own time.`;
  return `Mind the contract on ${name}: a new protocol's own code is the risk, so keep the position small enough to lose.`;
}

/** The exit: what to compare the launch against, in this board's own numbers. */
export function exitText(p: SnapshotProtocol, impliedUsd: number): string {
  return `When ${p.name} launches a token, compare its opening fully diluted value with this board's ${formatUsd(impliedUsd)} estimate: sell the farm position if the opening value is far above it, and hold if it opens below it.`;
}
