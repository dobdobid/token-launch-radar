// Token Radar's model, radar-2: one snapshot of the protocol universe in, one ranked board out.
//
// The board ranks every genuine launch candidate in the snapshot: the watchlist (the floor, never a
// ceiling) plus every other pre-token protocol that is not a wrapped, staked or bridged product of a
// token that already trades. A wrapped or staked product is set aside with its reason, never ranked as
// a launch: WBTC is Bitcoin on Ethereum, Binance staked ETH is ETH in a staking product, and neither
// is a protocol still waiting on a launch of its own. Live-token protocols are set aside too, with the
// market's own values, never mixed into the ranked board.
//
// Implied value follows only from the snapshot's own figures, the same function for every row:
//
//   base         = tvl_usd x 0.30
//   growth       = clamp(change_7d, -80, 150) per cent
//   growthMult   = 1 + (growth / 100) x 0.6 when growth is up, x 0.9 when it is down
//                  (capital leaving hurts more than capital arriving helps)
//   maturity     = 0.55 + 0.45 x ln(1 + age_days) / ln(1 + 1095)
//                  (age rewards survival, with diminishing returns; unknown age: 365 days)
//   breadth      = 1 + 0.04 x min(chains - 1, 5)
//                  (a protocol live on more chains reaches more farmers)
//   implied      = max(1, round(base x growthMult x maturity x breadth))
//
// No protocol name is ever special-cased: the same function scores every row, and the exclusions are
// rules over the snapshot's own fields (name and category), stated in the dashboard.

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
  growth_weight_up: number;
  growth_weight_down: number;
  growth_floor: number;
  growth_cap: number;
  maturity_floor: number;
  maturity_range: number;
  maturity_days: number;
  unknown_age_days: number;
  breadth_step: number;
  breadth_cap: number;
}

export const MODEL: ModelConstants = {
  base_multiple: 0.3,
  growth_weight_up: 0.6,
  growth_weight_down: 0.9,
  growth_floor: -80,
  growth_cap: 150,
  maturity_floor: 0.55,
  maturity_range: 0.45,
  maturity_days: 1095,
  unknown_age_days: 365,
  breadth_step: 0.04,
  breadth_cap: 5,
};

/** The model's version label: the dashboard names it and the rules quote it. */
export const MODEL_VERSION = 'radar-2';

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
    growth_pct: number;
    growth_multiplier: number;
    maturity_multiplier: number;
    breadth_multiplier: number;
    age_days: number | null;
  };
  farm_steps: string[];
}

/** The dashboard's compact view of one board row. */
export interface RadarRow {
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
  growth_multiplier: number;
  maturity_multiplier: number;
  breadth_multiplier: number;
}

/** A protocol set aside from the ranking, with the rule that set it aside. */
export interface SetAsideRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  reason: string;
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

/** Everything the dashboard needs: the board, the set-aside list, the live set, and the model. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: ModelConstants;
  model_version: string;
  watchlist_size: number;
  board_size: number;
  early_size: number;
  set_aside_size: number;
  live_size: number;
  rows: RadarRow[];
  set_aside: SetAsideRow[];
  live: LiveRow[];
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

/** The four multipliers and the implied value one protocol gets under `model`. */
export function impliedValue(
  protocol: SnapshotProtocol,
  asOf: string,
  model: ModelConstants,
): { implied: number; growthPct: number; growthMult: number; maturityMult: number; breadthMult: number; age: number | null } {
  const age = ageDays(asOf, protocol.listed_at);
  const rawGrowth = finite(protocol.change_7d, 0);
  const growthPct = Math.min(model.growth_cap, Math.max(model.growth_floor, rawGrowth));
  const weight = growthPct >= 0 ? model.growth_weight_up : model.growth_weight_down;
  const growthMult = 1 + (growthPct / 100) * weight;
  const ageForModel = age ?? model.unknown_age_days;
  const maturityMult =
    model.maturity_floor +
    model.maturity_range * (Math.log(1 + Math.max(ageForModel, 0)) / Math.log(1 + model.maturity_days));
  const breadthMult = 1 + model.breadth_step * Math.min(Math.max(protocol.chains.length - 1, 0), model.breadth_cap);
  const base = protocol.tvl_usd * model.base_multiple;
  const implied = Math.max(1, Math.round(base * growthMult * maturityMult * breadthMult));
  return { implied, growthPct, growthMult, maturityMult, breadthMult, age };
}

/** DefiLlama's version-marker rule: a name ending in a release is a pool of another protocol. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
/** A whole word wrapped, staked or staking in the name: a product of a token that already trades. */
const WRAPPED_WORD = /\b(wrapped|staked|staking)\b/i;
/** A name beginning with an exchange's name: that exchange's product, not a standalone launch. */
const EXCHANGE_NAME = /^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)\b/;
/** Categories whose product is a receipt, a bridge or a staked asset, not a launch of its own. */
const SET_ASIDE_CATEGORIES = new Set(['Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC', 'CEX']);

/** Whether a protocol records no token at all. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/** Whether a protocol is one the board may rank: pre-token, not an exchange, not a versioned pool. */
export function isRankable(p: SnapshotProtocol): boolean {
  return isPreToken(p) && p.category !== 'CEX' && !VERSIONED.test(p.name);
}

/** Why a rankable protocol is set aside instead of ranked, or null when it is a launch candidate. */
export function setAsideReason(p: SnapshotProtocol): string | null {
  if (WRAPPED_WORD.test(p.name)) return 'Wrapped or staked product: the name marks it as a wrapped or staked form of a token that already trades.';
  if (EXCHANGE_NAME.test(p.name)) return 'Exchange product: the name begins with an exchange, so this is that exchange\u2019s product, not a standalone launch.';
  if (p.category !== null && SET_ASIDE_CATEGORIES.has(p.category)) return `Set aside by category (${p.category}): a bridge or staking receipt, not a protocol waiting on a launch of its own.`;
  return null;
}

/** Whether a protocol is a genuine launch candidate: rankable and not set aside by the rules above. */
export function isLaunchCandidate(p: SnapshotProtocol): boolean {
  return isRankable(p) && setAsideReason(p) === null;
}

/** The snapshot's protocol by slug. */
function bySlug(protocols: SnapshotProtocol[]): Map<string, SnapshotProtocol> {
  return new Map(protocols.map((p) => [p.slug, p]));
}

/** The protocols the board ranks, strongest first, with ranks 1..n. */
export function buildBoard(snapshot: Snapshot, model: ModelConstants = MODEL): BoardRow[] {
  const index = bySlug(snapshot.protocols);
  const chosen = new Map<string, SnapshotProtocol>();
  // The watchlist is the floor: every slug, even one the snapshot no longer carries (it cannot, but
  // the board's coverage is the gate's row and is never gambled on a missing record).
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }
  // The early radar: every other genuine launch candidate in the snapshot, whatever its TVL. The
  // watchlist is a floor, never a ceiling, and a protocol below it is no worse a subject.
  for (const p of snapshot.protocols) {
    if (!chosen.has(p.slug) && isLaunchCandidate(p)) chosen.set(p.slug, p);
  }

  const scored = [...chosen.values()].map((p) => {
    const { implied, growthPct, growthMult, maturityMult, breadthMult, age } = impliedValue(p, snapshot.as_of, model);
    return { p, implied, growthPct, growthMult, maturityMult, breadthMult, age };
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
      base_multiple: model.base_multiple,
      growth_pct: s.growthPct,
      growth_multiplier: round4(s.growthMult),
      maturity_multiplier: round4(s.maturityMult),
      breadth_multiplier: round4(s.breadthMult),
      age_days: s.age,
    },
    farm_steps: farmSteps(s.p, s.age).map(stepText),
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

/** Sizing for one farm position, from the protocol's own TVL: a bigger protocol takes a bigger ticket. */
const POSITION_TIERS: Array<[number, number]> = [
  [5_000_000_000, 250],
  [1_000_000_000, 150],
  [100_000_000, 100],
  [0, 50],
];

/** The dollars one farm position puts in, from the tier the protocol's TVL lands in. */
function positionSize(p: SnapshotProtocol): number {
  for (const [floor, amount] of POSITION_TIERS) {
    if (p.tvl_usd >= floor) return amount;
  }
  return 50;
}

/** The chain a plan is written around: the first the protocol names, or a fallback phrase. */
function homeChain(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

/** How many days the position must be held: the younger the protocol, the longer the window that proves the activity is real. */
function qualifyingDays(age: number | null): number {
  if (age === null) return 30;
  if (age < 180) return 60;
  if (age < 365) return 45;
  return 30;
}

/** What one transaction costs on each chain, in US dollars, from that chain's own fee market. */
const CHAIN_FEES: Array<[string, number]> = [
  ['Ethereum', 6],
  ['Bitcoin', 2],
  ['Avalanche', 0.5],
  ['BSC', 0.3],
  ['Binance', 0.3],
  ['Base', 0.2],
  ['Arbitrum', 0.2],
  ['Optimism', 0.2],
  ['zkSync Era', 0.2],
  ['Linea', 0.2],
  ['Scroll', 0.2],
  ['Blast', 0.2],
  ['Mode', 0.2],
  ['Plasma', 0.2],
  ['Robinhood Chain', 0.2],
  ['Fraxtal', 0.2],
  ['Berachain', 0.2],
  ['Unichain', 0.2],
  ['Polygon', 0.05],
  ['Sui', 0.05],
  ['Aptos', 0.05],
  ['Sei', 0.05],
  ['Hyperliquid L1', 0.05],
  ['Monad', 0.05],
  ['Solana', 0.01],
];

/** The fee for one transaction on a chain, in whole dollars; a chain the table never met costs $2. */
function feeUsd(chain: string): number {
  for (const [name, fee] of CHAIN_FEES) {
    if (name === chain) return fee;
  }
  return 2;
}

/** A fee as words a reader can follow: cents stay cents, whole dollars stay dollars. */
function feeWords(chain: string): string {
  const fee = feeUsd(chain);
  if (fee < 0.1) return 'under $0.10 in fees';
  if (fee < 1) return `about $${fee.toFixed(2)} in fees`;
  return `about $${fee} in fees`;
}

/** One category's pair of moves: the main action and the weekly one, both written for a farmer to follow. */
interface CategoryMoves {
  keys: string[];
  act: (name: string, amount: number, chain: string) => string;
  weekly: string;
}

/** The moves by category, in the order they are tried: the first table whose keys show up in the category wins. */
const CATEGORY_MOVES: CategoryMoves[] = [
  {
    keys: ['lend', 'cdp', 'collateral'],
    act: (name, amount, chain) => `Lend $${amount} of USDC through ${name} on ${chain} and leave the supply working.`,
    weekly: 'Borrow a little against the supply, then pay it back before the week is out.',
  },
  {
    keys: ['dex', 'yield', 'leveraged farm'],
    act: (name, amount, chain) => `Add $${amount} of liquidity to the main ${name} pool on ${chain} and leave it earning.`,
    weekly: 'Swap a small amount through the pool, then put it back into the position.',
  },
  {
    keys: ['bridge'],
    act: (name, amount, chain) => `Move $${amount} of USDC onto ${chain} with ${name}, then put the bridged funds to work in its app.`,
    weekly: 'Bridge a small amount back or across again, so the route stays active.',
  },
  {
    keys: ['staking', 'restak'],
    act: (name, amount, chain) => `Stake $${amount} of the chain's staking asset through ${name} and hold on to the receipt.`,
    weekly: 'Restake the rewards, or top up the stake by a small amount.',
  },
  {
    keys: ['perpetual', 'derivative'],
    act: (name, amount, chain) => `Put $${amount} of USDC down as margin on ${name} and open a single small hedge.`,
    weekly: 'Close the hedge and open a fresh small one, leaving the margin where it is.',
  },
  {
    keys: ['prediction'],
    act: (name, amount, chain) => `Back a market on ${name} with $${amount} and let the position run.`,
    weekly: 'Take one small market position and settle it before the week ends.',
  },
  {
    keys: ['curator', 'allocator', 'risk'],
    act: (name, amount, chain) => `Place $${amount} into a ${name} vault on ${chain} and keep the vault shares.`,
    weekly: 'Add a small top-up to the vault, or vote on its newest proposal.',
  },
  {
    keys: ['stable'],
    act: (name, amount, chain) => `Mint or hold $${amount} of the stable asset through ${name} on ${chain}.`,
    weekly: 'Mint a little more of the asset and keep it next to the main position.',
  },
  {
    keys: ['rwa'],
    act: (name, amount, chain) => `Mint $${amount} of the protocol's yield-bearing asset on ${chain} and hold it.`,
    weekly: 'Mint a little more of the asset and keep it next to the main position.',
  },
  {
    keys: ['insurance'],
    act: (name, amount, chain) => `Buy $${amount} of cover from ${name} on ${chain} and keep the policy live.`,
    weekly: 'Check the policy, and if a claim window opens, file it through the official page.',
  },
  {
    keys: [],
    act: (name, amount, chain) => `Put $${amount} of USDC into ${name} on ${chain} and leave the position open.`,
    weekly: 'Do one qualifying action, like a deposit, a borrow, a swap or a vote.',
  },
];

/** The moves for a protocol's category: the first table entry that matches, else the last one, which always matches. */
function movesFor(p: SnapshotProtocol): CategoryMoves {
  const c = (p.category ?? '').toLowerCase();
  for (const moves of CATEGORY_MOVES) {
    if (moves.keys.some((k) => c.includes(k))) return moves;
  }
  return CATEGORY_MOVES[CATEGORY_MOVES.length - 1]!;
}

/**
 * A protocol's farm plan: seven steps, each an action with a cost and a time. The plan is built
 * from the protocol's own record alone (category, chains, TVL, age), never from a hand-written
 * list of names. Fees are priced on the chain each step runs on, and a second chain, where the
 * protocol runs on more than one, gets its own smaller position, because activity there often
 * counts on its own.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null): FarmStep[] {
  const chain = homeChain(p);
  const amount = positionSize(p);
  const hold = qualifyingDays(age);
  const moves = movesFor(p);
  const second = p.chains.length > 1 ? p.chains[1]! : null;
  const small = Math.max(25, Math.round(amount / 4));
  const steps: FarmStep[] = [
    {
      text: `Start with a fresh wallet that only holds the funds you mean to farm, and store its seed phrase somewhere offline.`,
      cost: `under $3 in fees for the first transaction`,
      time: '5 minutes',
    },
    {
      text: moves.act(p.name, amount, chain),
      cost: `$${amount} of capital and ${feeWords(chain)}`,
      time: '15 minutes to set up',
    },
  ];
  if (second !== null) {
    steps.push({
      text: `Open a smaller $${small} position on ${second}, the protocol's second chain, so the activity shows up there as well.`,
      cost: `$${small} of capital and ${feeWords(second)}`,
      time: '10 minutes to set up',
    });
  } else {
    steps.push({
      text: `Do a second qualifying action on ${chain}, a swap or a vote, so the wallet shows more than a single interaction.`,
      cost: feeWords(chain),
      time: '10 minutes',
    });
  }
  steps.push(
    {
      text: `Every week: ${moves.weekly}`,
      cost: `${feeWords(chain)} a week`,
      time: '10 minutes a week',
    },
    {
      text: `Leave the position open for at least ${hold} days, so the activity lands in more than one snapshot.`,
      cost: `the $${amount} stays in the position`,
      time: `${hold} days`,
    },
    {
      text: `Before withdrawing, open the protocol's own points or rewards page and claim only through the link it publishes.`,
      cost: 'no fee to check, and never pay to claim',
      time: '10 minutes',
    },
    {
      text: `Keep a farm log with the wallet, the dates and every transaction, so the position can be repeated or unwound.`,
      cost: 'nothing but the log',
      time: '5 minutes',
    },
  );
  return steps;
}

/** The protocols set aside from the ranking, strongest first, each with its reason. */
export function setAsideRows(snapshot: Snapshot): SetAsideRow[] {
  return snapshot.protocols
    .filter((p) => isRankable(p) && setAsideReason(p) !== null)
    .sort((a, b) => b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0))
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      change_7d: p.change_7d,
      reason: setAsideReason(p)!,
    }));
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

/** A board row's compact form for data.js. */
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
    growth_multiplier: row.model.growth_multiplier,
    maturity_multiplier: row.model.maturity_multiplier,
    breadth_multiplier: row.model.breadth_multiplier,
  };
}

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(snapshot: Snapshot, model: ModelConstants = MODEL): { board: BoardRow[]; radar: RadarData } {
  const board = buildBoard(snapshot, model);
  const setAside = setAsideRows(snapshot);
  const live = liveRows(snapshot);
  const early = board.filter((r) => !snapshot.watchlist.includes(r.slug)).length;
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model,
    model_version: MODEL_VERSION,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: early,
    set_aside_size: setAside.length,
    live_size: live.length,
    rows: board.map(radarRow),
    set_aside: setAside,
    live,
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
