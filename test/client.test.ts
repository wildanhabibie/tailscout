import assert from "node:assert/strict";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import {
  CoinGeckoClient,
  fixtureKeyFor,
  fixtureTransport,
} from "../src/coingecko/client.js";

test("fixtureKeyFor is deterministic and filesystem-safe", () => {
  const key = fixtureKeyFor("/onchain/networks/solana/tokens/ABC/pools?page=1");
  assert.equal(
    key,
    "onchain_networks_solana_tokens_ABC_pools_page_1.json",
  );
  assert.equal(fixtureKeyFor("/ping"), "ping.json");
});

test("fixture transport serves recorded files and misses cleanly", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "ts-fixtures-"));
  const name = "demo";
  const { mkdir } = await import("node:fs/promises");
  await mkdir(path.join(dir, name), { recursive: true });
  await writeFile(
    path.join(dir, name, fixtureKeyFor("/onchain/networks/solana/tokens/MINT")),
    JSON.stringify({ data: { attributes: { symbol: "MINT" } } }),
    "utf8",
  );
  const client = new CoinGeckoClient({
    plan: "demo",
    transport: fixtureTransport(dir, name),
  });
  const info = await client.tokenInfo("MINT");
  assert.equal(info.data.attributes.symbol, "MINT");

  const gated = await client.tokenTopHolders("MINT");
  assert.equal(gated.available, false);
});

test("gated endpoint soft-fails on HTTP 403 from a live-style transport", async () => {
  const client = new CoinGeckoClient({
    plan: "demo",
    transport: async () => ({ status: 403, body: { error: "forbidden" } }),
  });
  const gated = await client.tokenTopHolders("MINT");
  assert.equal(gated.available, false);
  if (!gated.available) assert.match(gated.reason, /higher CoinGecko plan/);
});

test("non-gated HTTP errors throw", async () => {
  const client = new CoinGeckoClient({
    plan: "demo",
    transport: async () => ({ status: 500, body: {} }),
  });
  await assert.rejects(() => client.tokenInfo("MINT"), /HTTP 500/);
});
