/**
 * Screen mode: the agent's autonomous discovery loop.
 *
 * Pulls the newest Solana pools from CoinGecko's onchain new-pools feed,
 * drops obvious risks with transparent rules, and ranks the survivors.
 * Survivors are candidates for a full `scout` run.
 *
 * Drop rules (published in the README):
 *   - reserve below $10,000            -> "no liquidity"
 *   - pool younger than 24h AND 24h volume below $1,000
 *                                      -> "brand-new pool, no traction"
 *   - base token gt_score below 20 (when reported)
 *                                      -> "very low GeckoTerminal score"
 * Rank: reserve + 24h volume (USD), descending — deliberately simple and
 * explainable; the full scout does the real due diligence.
 */

import type { CoinGeckoClient } from "../coingecko/client.js";
import type { PoolResource } from "../coingecko/types.js";
import { num } from "../scout/pipeline.js";

export interface ScreenRow {
  poolAddress: string;
  poolName: string;
  baseMint: string | null;
  baseSymbol: string | null;
  reserveUsd: number;
  volume24hUsd: number;
  ageHours: number | null;
  rankScore: number;
}

export interface DroppedRow {
  poolName: string;
  reason: string;
}

export interface ScreenResult {
  survivors: ScreenRow[];
  dropped: DroppedRow[];
  /** Non-fatal problems, e.g. a later new-pools page failing to load. */
  warnings: string[];
}

export const MIN_RESERVE_USD = 10_000;
export const NEW_POOL_MIN_VOLUME_USD = 1_000;
export const MIN_GT_SCORE = 20;

function baseMintOf(pool: PoolResource): string | null {
  const id = pool.relationships?.base_token?.data?.id;
  if (!id) return null;
  // JSON:API ids look like "solana_<mint>".
  return id.includes("_") ? id.slice(id.indexOf("_") + 1) : id;
}

export function evaluatePool(
  pool: PoolResource,
  includedInfo: Map<string, { symbol: string; gtScore: number | null }>,
  nowMs: number,
): { row?: ScreenRow; dropReason?: string } {
  const attrs = pool.attributes;
  const reserve = num(attrs.reserve_in_usd) ?? 0;
  const volume = num(attrs.volume_usd?.h24) ?? 0;
  const created = attrs.pool_created_at
    ? Date.parse(attrs.pool_created_at)
    : NaN;
  const ageHours = Number.isFinite(created)
    ? (nowMs - created) / 3_600_000
    : null;

  if (reserve < MIN_RESERVE_USD) {
    return { dropReason: `no liquidity (reserve $${reserve.toFixed(0)} < $${MIN_RESERVE_USD})` };
  }
  if (ageHours !== null && ageHours < 24 && volume < NEW_POOL_MIN_VOLUME_USD) {
    return {
      dropReason: `brand-new pool, no traction (age ${ageHours.toFixed(1)}h, 24h volume $${volume.toFixed(0)})`,
    };
  }
  const mint = baseMintOf(pool);
  const info = mint ? includedInfo.get(mint) : undefined;
  if (info && info.gtScore !== null && info.gtScore < MIN_GT_SCORE) {
    return {
      dropReason: `very low GeckoTerminal score (${info.gtScore.toFixed(1)} < ${MIN_GT_SCORE})`,
    };
  }
  const symbol = info?.symbol ?? null;
  return {
    row: {
      poolAddress: attrs.address,
      poolName: attrs.name,
      baseMint: mint,
      baseSymbol: symbol,
      reserveUsd: reserve,
      volume24hUsd: volume,
      ageHours,
      rankScore: reserve + volume,
    },
  };
}

export async function runScreen(
  client: CoinGeckoClient,
  pages = 2,
): Promise<ScreenResult> {
  const survivors: ScreenRow[] = [];
  const dropped: DroppedRow[] = [];
  const warnings: string[] = [];
  const seenPools = new Set<string>();
  const nowMs = Date.now();
  for (let page = 1; page <= pages; page++) {
    let res;
    try {
      res = await client.newPools(page);
    } catch (err) {
      // Page 1 failing means no feed at all — fatal. A later page failing
      // (the live API has answered HTTP 400 for page 2) must not throw away
      // the pages already screened: stop paginating and say so.
      if (page === 1) throw err;
      warnings.push(
        `new_pools page ${page} failed (${err instanceof Error ? err.message : String(err)}); ` +
          `screened ${page - 1} page(s) only`,
      );
      break;
    }
    if ((res.data ?? []).length === 0) break;
    const symbols = new Map<string, { symbol: string; gtScore: number | null }>();
    for (const inc of res.included ?? []) {
      if (inc.type === "token") {
        const addr = inc.attributes.address;
        if (addr) {
          symbols.set(addr, {
            symbol: inc.attributes.symbol,
            gtScore:
              typeof inc.attributes.gt_score === "number"
                ? inc.attributes.gt_score
                : null,
          });
        }
      }
    }
    for (const pool of res.data ?? []) {
      // The feed shifts between page fetches; never screen a pool twice.
      if (seenPools.has(pool.attributes.address)) continue;
      seenPools.add(pool.attributes.address);
      const { row, dropReason } = evaluatePool(pool, symbols, nowMs);
      if (row) survivors.push(row);
      else if (dropReason) {
        dropped.push({ poolName: pool.attributes.name, reason: dropReason });
      }
    }
  }
  survivors.sort((a, b) => b.rankScore - a.rankScore);
  return { survivors, dropped, warnings };
}
