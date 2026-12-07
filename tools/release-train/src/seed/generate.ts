import { mulberry32, pick, randomInt, type Random } from './random.js';
import { INDUSTRIES, LOCATIONS, PLACES, SUFFIXES, TRADES } from './words.js';

const SEED = 548;
const DAY_MS = 86_400_000;

/** Row counts per target org. */
export const SIZES = {
  uat: { accounts: 400, opportunities: 2_000 },
  'prod-like': { accounts: 4_000, opportunities: 20_000 },
} as const;

export type Size = keyof typeof SIZES;

export interface SeedAccount {
  name: string;
  seedKey: string;
  industry: string;
}

export interface SeedOpportunity {
  name: string;
  seedKey: string;
  accountSeedKey: string;
  stageName: string;
  amount: number;
  closeDate: string;
  lastCustomerTouch: string;
}

/** Open values of the standard Opportunity StageName picklist. */
const OPEN_STAGES = [
  'Prospecting', 'Qualification', 'Needs Analysis', 'Value Proposition', 'Id. Decision Makers',
  'Perception Analysis', 'Proposal/Price Quote', 'Negotiation/Review',
] as const;
const CLOSED_STAGES = ['Closed Won', 'Closed Lost'] as const;

/**
 * Shares of all opportunities, as cumulative limits of one random draw:
 * 22% stale beyond 120 days, 8% stale between 91 and 120, 40% other open, 30% closed.
 */
const STALE_OVER_120 = 0.22;
const STALE_OVER_90 = 0.3;
const OPEN = 0.7;

/** Parses a strict yyyy-mm-dd date to epoch milliseconds (UTC). */
function parseAsOf(asOf: string): number {
  const time = Date.parse(`${asOf}T00:00:00Z`);
  // The round trip rejects dates such as 2026-02-30, which Date.parse can roll over.
  if (!/^\d{4}-\d{2}-\d{2}$/.test(asOf) || Number.isNaN(time) || toDate(time) !== asOf) {
    throw new Error(`as-of must be a real date in yyyy-mm-dd form, got "${asOf}"`);
  }
  return time;
}

function toDate(time: number): string {
  return new Date(time).toISOString().slice(0, 10);
}

/**
 * The version 1 stale rule: open, close date before as-of, and last touch more than `days` days
 * before as-of. Matches the SOQL `Last_Customer_Touch__c < LAST_N_DAYS:n`.
 */
export function isStale(
  opportunity: Pick<SeedOpportunity, 'stageName' | 'closeDate' | 'lastCustomerTouch'>,
  asOf: string,
  days: number,
): boolean {
  const cutoff = toDate(parseAsOf(asOf) - days * DAY_MS);
  return (
    !(CLOSED_STAGES as readonly string[]).includes(opportunity.stageName) &&
    opportunity.closeDate < asOf &&
    opportunity.lastCustomerTouch < cutoff
  );
}

/** Picks `count` different business names with a partial Fisher-Yates shuffle. */
function businessNames(random: Random, count: number): string[] {
  const all = PLACES.flatMap((place) =>
    LOCATIONS.flatMap((location) => TRADES.map((trade) => `${place} ${location} ${trade}`)),
  );
  if (count > all.length) throw new Error(`word lists give only ${all.length} names`);
  for (let i = 0; i < count; i++) {
    const j = randomInt(random, i, all.length - 1);
    [all[i], all[j]] = [all[j] as string, all[i] as string];
  }
  return all.slice(0, count).map((name) => `${name} ${pick(random, SUFFIXES)}`);
}

/** Chooses stage and the two dates (as day offsets from as-of) for one opportunity. */
function lifecycle(random: Random): { stageName: string; closeOffset: number; touchAge: number } {
  const draw = random();
  if (draw < STALE_OVER_90) {
    return {
      stageName: pick(random, OPEN_STAGES),
      closeOffset: randomInt(random, -400, -1),
      touchAge: draw < STALE_OVER_120 ? randomInt(random, 121, 365) : randomInt(random, 91, 120),
    };
  }
  if (draw < OPEN) {
    // Open but not stale: touched within 90 days.
    return {
      stageName: pick(random, OPEN_STAGES),
      closeOffset: randomInt(random, -400, 60),
      touchAge: randomInt(random, 0, 90),
    };
  }
  return {
    stageName: pick(random, CLOSED_STAGES),
    closeOffset: randomInt(random, -400, 0),
    touchAge: randomInt(random, 0, 365),
  };
}

/**
 * Generates the synthetic accounts and opportunities. Pure and deterministic: the same size and
 * as-of date always give the same rows.
 *
 * @throws Error when `asOf` is not a real yyyy-mm-dd date.
 */
export function generate({ size, asOf }: { size: Size; asOf: string }): {
  accounts: SeedAccount[];
  opportunities: SeedOpportunity[];
} {
  const today = parseAsOf(asOf);
  const random = mulberry32(SEED);
  const counts = SIZES[size];

  const accounts = businessNames(random, counts.accounts).map((name, i) => ({
    name,
    seedKey: `ACC-${String(i + 1).padStart(6, '0')}`,
    industry: pick(random, INDUSTRIES),
  }));

  const opportunities = Array.from({ length: counts.opportunities }, (_, i) => {
    const account = pick(random, accounts);
    const { stageName, closeOffset, touchAge } = lifecycle(random);
    const seedKey = `OPP-${String(i + 1).padStart(6, '0')}`;
    return {
      name: `${account.name} - ${seedKey}`,
      seedKey,
      accountSeedKey: account.seedKey,
      stageName,
      amount: randomInt(random, 500, 60_000),
      closeDate: toDate(today + closeOffset * DAY_MS),
      lastCustomerTouch: toDate(today - touchAge * DAY_MS),
    };
  });

  return { accounts, opportunities };
}
