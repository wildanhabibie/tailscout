import assert from "node:assert/strict";
import { test } from "node:test";
import { CoinGeckoClient } from "../src/coingecko/client.js";
import type { PoolListResponse, PoolResource } from "../src/coingecko/types.js";
import { resolveToken } from "../src/scout/pipeline.js";
import { runScreen } from "../src/screen/screen.js";

// Regression tests for the two bugs found live on 2026-12-05:
//  1. new_pools page 2 answering HTTP 400 killed the whole screen run.
//  2. A ticker with no onchain match died with a raw "HTTP 404" error.

const MINT = "8TiMkgvsrat9tM2esko8zVTt99LZLpefUM4SnZaziXaQ";

test("onchain search 404 is an empty result, not a throw", async () => {
  const client = new CoinGeckoClient({
    plan: "demo",
    transport: async () => ({ status: 404, body: { error: "not found" } }),
  });
  assert.deepEqual(await client.onchainSearchTokens("ZZZQQQ"), []);
});

test("onchain search still throws on non-404 HTTP errors", async () => {
  const client = new CoinGeckoClient({
    plan: "demo",
    transport: async () => ({ status: 500, body: {} }),
  });
  await assert.rejects(() => client.onchainSearchTokens("QI"), /HTTP 500/);
});

function fakeClient(overrides: Record<string, unknown>): CoinGeckoClient {
  return overrides as unknown as CoinGeckoClient;
}

test("ticker resolution falls back to classic search platforms.solana", async () => {
  const client = fakeClient({
    onchainSearchTokens: async () => [],
    searchCoins: async () => ({
      coins: [
        { id: "other-coin", name: "Other", symbol: "OTHER" },
        { id: "quantum-inu", name: "Quantum Inu", symbol: "QI" },
      ],
    }),
    coinById: async (id: string) =>
      id === "quantum-inu"
        ? { id, symbol: "qi", name: "Quantum Inu", platforms: { solana: MINT } }
        : { id, symbol: "other", name: "Other", platforms: { ethereum: "0xabc" } },
  });
  const res = await resolveToken(client, "QI");
  assert.equal(res.mint, MINT);
  assert.match(res.via, /classic search fallback/);
});

test("unresolvable ticker fails friendly, never raw HTTP", async () => {
  const client = fakeClient({
    onchainSearchTokens: async () => [],
    searchCoins: async () => ({ coins: [] }),
    coinById: async () => {
      throw new Error("should not be called");
    },
  });
  await assert.rejects(
    () => resolveToken(client, "ZZZQQQ"),
    /Could not resolve "ZZZQQQ".*Pass a mint address instead/s,
  );
});

function poolPage(addresses: string[]): PoolListResponse {
  const data: PoolResource[] = addresses.map((address) => ({
    id: `solana_${address}`,
    type: "pool",
    attributes: {
      address,
      name: `${address} / SOL`,
      pool_created_at: new Date(Date.now() - 10 * 86_400_000).toISOString(),
      reserve_in_usd: "50000",
      volume_usd: { h24: "20000" },
    },
    relationships: { base_token: { data: { id: `solana_${MINT}` } } },
  }));
  return { data, included: [] };
}

test("screen keeps page 1 results when page 2 fails with HTTP 400", async () => {
  const client = fakeClient({
    newPools: async (page: number) => {
      if (page === 1) return poolPage(["PoolA", "PoolB"]);
      throw new Error(
        "CoinGecko HTTP 400 for /onchain/networks/solana/new_pools?page=2",
      );
    },
  });
  const result = await runScreen(client, 3);
  assert.equal(result.survivors.length, 2);
  assert.equal(result.warnings.length, 1);
  assert.match(result.warnings[0], /page 2 failed.*screened 1 page/);
});

test("screen page 1 failure is still fatal", async () => {
  const client = fakeClient({
    newPools: async () => {
      throw new Error("CoinGecko HTTP 400 for page 1");
    },
  });
  await assert.rejects(() => runScreen(client, 2), /HTTP 400/);
});

test("screen dedupes pools that shift across pages and stops on empty page", async () => {
  const pages: Record<number, PoolListResponse> = {
    1: poolPage(["PoolA", "PoolB"]),
    2: poolPage(["PoolB", "PoolC"]),
    3: poolPage([]),
  };
  const client = fakeClient({
    newPools: async (page: number) => pages[page] ?? poolPage([]),
  });
  const result = await runScreen(client, 5);
  assert.deepEqual(
    result.survivors.map((s) => s.poolAddress).sort(),
    ["PoolA", "PoolB", "PoolC"],
  );
  assert.equal(result.warnings.length, 0);
});
