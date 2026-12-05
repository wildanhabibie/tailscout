#!/usr/bin/env node
/**
 * Record a fixture set from the public GeckoTerminal API (CoinGecko's free
 * onchain API, same response shapes as the CoinGecko onchain endpoints).
 *
 * Usage: node scripts/fetch-fixture.mjs <mint> <fixture-name>
 *
 * Writes fixtures/<name>/*.json keyed by the CoinGecko request paths the
 * client will ask for, plus a SOURCE.md provenance note. Fixture mode is
 * always labelled as recorded data in the memo — these files exist so the
 * pipeline can run offline (and so judges can run it with no API key).
 */
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

const [mint, name] = process.argv.slice(2);
if (!mint || !name) {
  console.error("usage: node scripts/fetch-fixture.mjs <mint> <fixture-name>");
  process.exit(1);
}

const GT = "https://api.geckoterminal.com/api/v2";

function fixtureKeyFor(requestPath) {
  const slug = requestPath
    .replace(/^\//, "")
    .replace(/[^a-zA-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  return `${slug}.json`;
}

async function getJson(url) {
  const res = await fetch(url, { headers: { accept: "application/json" } });
  if (!res.ok) throw new Error(`GET ${url} -> HTTP ${res.status}`);
  return res.json();
}

const outDir = path.resolve("fixtures", name);
await mkdir(outDir, { recursive: true });

const jobs = [
  {
    cgPath: `/onchain/networks/solana/tokens/${mint}`,
    gtUrl: `${GT}/networks/solana/tokens/${mint}`,
  },
  {
    cgPath: `/onchain/networks/solana/tokens/${mint}/pools?page=1`,
    gtUrl: `${GT}/networks/solana/tokens/${mint}/pools?page=1`,
  },
  {
    cgPath: `/onchain/networks/solana/new_pools?page=1&include=base_token,quote_token`,
    gtUrl: `${GT}/networks/solana/new_pools?include=base_token,quote_token&page=1`,
  },
];

let topPoolAddress = null;
for (const job of jobs) {
  const body = await getJson(job.gtUrl);
  await writeFile(
    path.join(outDir, fixtureKeyFor(job.cgPath)),
    JSON.stringify(body, null, 2),
    "utf8",
  );
  console.log(`saved ${job.cgPath}`);
  if (job.cgPath.endsWith("/pools?page=1")) {
    const pools = body.data ?? [];
    let best = null;
    for (const p of pools) {
      const reserve = Number(p.attributes.reserve_in_usd ?? 0);
      if (!best || reserve > best.reserve) {
        best = { reserve, address: p.attributes.address };
      }
    }
    topPoolAddress = best?.address ?? null;
  }
}

if (topPoolAddress) {
  const cgPath = `/onchain/networks/solana/pools/${topPoolAddress}/ohlcv/day?aggregate=1&limit=30`;
  const body = await getJson(
    `${GT}/networks/solana/pools/${topPoolAddress}/ohlcv/day?aggregate=1&limit=30`,
  );
  await writeFile(
    path.join(outDir, fixtureKeyFor(cgPath)),
    JSON.stringify(body, null, 2),
    "utf8",
  );
  console.log(`saved ${cgPath}`);
}

await writeFile(
  path.join(outDir, "SOURCE.md"),
  `# Fixture provenance\n\nRecorded ${new Date().toISOString()} from the public GeckoTerminal API\n(https://api.geckoterminal.com/api/v2), CoinGecko's free onchain API whose\nresponse shapes match the CoinGecko onchain endpoints this client calls.\nToken mint: ${mint}\n\nThese are real API responses recorded on the date above. Fixture mode is\nalways labelled as recorded data in TailScout memos.\n`,
  "utf8",
);
console.log(`fixture "${name}" complete in ${outDir}`);
