import assert from "node:assert/strict";
import { test } from "node:test";
import { evaluateBreaches, type WatchEntry } from "../src/watch/monitor.js";
import { evaluatePool } from "../src/screen/screen.js";
import type { PoolResource } from "../src/coingecko/types.js";
import type { TokenSnapshot } from "../src/scout/pipeline.js";

const baseline: WatchEntry["baseline"] = {
  priceUsd: 100,
  liquidityUsd: 1_000_000,
  top10HolderSharePct: 20,
  capturedAt: "2026-12-05T00:00:00.000Z",
};

function snap(overrides: Partial<TokenSnapshot> = {}): TokenSnapshot {
  return {
    priceUsd: 100,
    liquidityUsd: 1_000_000,
    top10HolderSharePct: 20,
    ...overrides,
  };
}

test("no breach when values are steady", () => {
  assert.equal(evaluateBreaches(baseline, snap()).length, 0);
});

test("liquidity drop of exactly 30% breaches", () => {
  const b = evaluateBreaches(baseline, snap({ liquidityUsd: 700_000 }));
  assert.equal(b.length, 1);
  assert.equal(b[0].rule, "liquidityDrop");
});

test("liquidity drop of 29% does not breach", () => {
  assert.equal(
    evaluateBreaches(baseline, snap({ liquidityUsd: 710_000 })).length,
    0,
  );
});

test("price move of 25% in either direction breaches", () => {
  assert.equal(evaluateBreaches(baseline, snap({ priceUsd: 125 })).length, 1);
  assert.equal(evaluateBreaches(baseline, snap({ priceUsd: 75 })).length, 1);
  assert.equal(evaluateBreaches(baseline, snap({ priceUsd: 124 })).length, 0);
});

test("holder share jump of 10 points breaches; missing data skips", () => {
  const b = evaluateBreaches(baseline, snap({ top10HolderSharePct: 30 }));
  assert.equal(b.length, 1);
  assert.equal(b[0].rule, "holderJump");
  assert.equal(
    evaluateBreaches(baseline, snap({ top10HolderSharePct: null })).length,
    0,
  );
});

// ------------------------------------------------------------- screen ----

function pool(overrides: Partial<PoolResource["attributes"]> = {}): PoolResource {
  return {
    id: "solana_PoolAddr",
    type: "pool",
    attributes: {
      address: "PoolAddr",
      name: "TEST / SOL",
      pool_created_at: new Date(Date.now() - 10 * 86_400_000).toISOString(),
      reserve_in_usd: "50000",
      volume_usd: { h24: "20000" },
      ...overrides,
    },
    relationships: {
      base_token: { data: { id: "solana_MintAddr" } },
    },
  };
}

const noInfo = new Map<string, { symbol: string; gtScore: number | null }>();

test("screen drops pools with almost no liquidity", () => {
  const { dropReason } = evaluatePool(
    pool({ reserve_in_usd: "500" }),
    noInfo,
    Date.now(),
  );
  assert.match(dropReason ?? "", /no liquidity/);
});

test("screen drops brand-new pools without traction", () => {
  const { dropReason } = evaluatePool(
    pool({
      pool_created_at: new Date(Date.now() - 3_600_000).toISOString(),
      volume_usd: { h24: "100" },
    }),
    noInfo,
    Date.now(),
  );
  assert.match(dropReason ?? "", /no traction/);
});

test("screen keeps a healthy pool and ranks by reserve + volume", () => {
  const { row } = evaluatePool(pool(), noInfo, Date.now());
  assert.ok(row);
  assert.equal(row.rankScore, 70_000);
  assert.equal(row.baseMint, "MintAddr");
});

test("screen drops very low gt_score tokens when the score is reported", () => {
  const info = new Map([["MintAddr", { symbol: "TEST", gtScore: 5 }]]);
  const { dropReason } = evaluatePool(pool(), info, Date.now());
  assert.match(dropReason ?? "", /GeckoTerminal score/);
});
