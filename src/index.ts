#!/usr/bin/env node
/**
 * TailScout CLI entry point.
 *
 * Commands:
 *   scout <mint|ticker> [--fixture <name>] [--no-anchor] [--watch]
 *       Run the full due-diligence pipeline, write a memo (Markdown + HTML)
 *       to reports/, anchor its hash on Solana devnet, and optionally record
 *       the token as a watchlist baseline (--watch).
 *   screen [--fixture <name>] [--pages <n>]
 *       Scan new Solana pools, drop obvious risks, print a ranked shortlist.
 *   watch [--fixture <name>] [--once] [--interval <seconds>]
 *       Monitor watchlist.json and emit alert briefs when a rule breaks.
 *   verify <tx-signature> [--memo <file>]
 *       Fetch an anchor transaction and re-check a memo against it.
 *
 * Data by CoinGecko API.
 */

import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { Connection } from "@solana/web3.js";
import { loadConfig, type AppConfig } from "./config.js";
import {
  CoinGeckoClient,
  fixtureTransport,
} from "./coingecko/client.js";
import { runScout } from "./scout/pipeline.js";
import { renderMemo, renderMemoBody, memoBodyOf } from "./report/memo.js";
import { renderMemoHtml } from "./report/html.js";
import {
  anchorMemo,
  explorerTxUrl,
  hashMemo,
  verifyAnchor,
} from "./solana/anchor.js";
import { ensureFunds, loadKeypair } from "./solana/wallet.js";
import {
  loadWatchlist,
  runMonitor,
  saveWatchlist,
  upsertBaseline,
} from "./watch/monitor.js";
import { runScreen } from "./screen/screen.js";
import { fmtUsd } from "./report/memo.js";

interface Flags {
  fixture?: string;
  noAnchor: boolean;
  watch: boolean;
  once: boolean;
  intervalSec?: number;
  pages?: number;
  memo?: string;
  positional: string[];
}

function parseFlags(args: string[]): Flags {
  const flags: Flags = { noAnchor: false, watch: false, once: false, positional: [] };
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    switch (a) {
      case "--fixture":
        flags.fixture = args[++i];
        break;
      case "--no-anchor":
        flags.noAnchor = true;
        break;
      case "--watch":
        flags.watch = true;
        break;
      case "--once":
        flags.once = true;
        break;
      case "--interval":
        flags.intervalSec = Number(args[++i]);
        break;
      case "--pages":
        flags.pages = Number(args[++i]);
        break;
      case "--memo":
        flags.memo = args[++i];
        break;
      default:
        flags.positional.push(a);
    }
  }
  return flags;
}

function buildClient(cfg: AppConfig, fixture: string | undefined): CoinGeckoClient {
  if (fixture) {
    return new CoinGeckoClient({
      plan: cfg.coingecko.plan,
      transport: fixtureTransport(cfg.fixturesDir, fixture),
    });
  }
  const cg = cfg.coingecko;
  const { apiKey } = cg;
  return new CoinGeckoClient({
    apiKey,
    plan: cg.plan,
    baseUrl: cg.baseUrl,
    minIntervalMs: cg.minIntervalMs,
    cacheDir: cg.cacheDir,
    cacheTtlMs: cg.cacheTtlMs,
  });
}

function stamp(d: Date): string {
  return d.toISOString().replace(/[:.]/g, "-").slice(0, 19);
}

async function cmdScout(cfg: AppConfig, flags: Flags): Promise<void> {
  const input = flags.positional[0];
  if (!input) {
    console.error("usage: tailscout scout <mint|ticker> [--fixture <name>] [--no-anchor] [--watch]");
    process.exitCode = 1;
    return;
  }
  const client = buildClient(cfg, flags.fixture);
  const mode = flags.fixture ? "fixture" : "live";
  console.log(
    `TailScout: scouting ${input} (${mode}${flags.fixture ? ` "${flags.fixture}"` : ""})...`,
  );
  const report = await runScout(client, input);
  const generatedAt = new Date();
  const opts = { mode: mode as "live" | "fixture", fixtureName: flags.fixture, generatedAt };

  // Render the body first; the anchor hash covers the body exactly.
  const body = renderMemoBody(report, opts);

  let anchor = null as null | { signature: string; hash: string; explorerUrl: string };
  let anchorNote: string | undefined;
  if (flags.noAnchor) {
    anchorNote = "skipped by --no-anchor";
  } else {
    try {
      const keypair = await loadKeypair(
        path.resolve(process.cwd(), cfg.solana.keypairPath),
      );
      const connection = new Connection(cfg.solana.rpcUrl, "confirmed");
      await ensureFunds(connection, keypair);
      const result = await anchorMemo({
        connection,
        keypair,
        mint: report.facts.mint,
        memoBody: body,
      });
      anchor = {
        signature: result.signature,
        hash: result.hash,
        explorerUrl: result.explorerUrl,
      };
      console.log(`TailScout: anchored on devnet: ${result.signature}`);
    } catch (err) {
      anchorNote = `anchor unavailable (${err instanceof Error ? err.message : String(err)})`;
      console.log(`TailScout: ${anchorNote}`);
    }
  }

  const full = renderMemo(report, opts, anchor, anchorNote);
  const html = renderMemoHtml(report, opts, anchor, anchorNote);

  await mkdir(cfg.reportsDir, { recursive: true });
  const base = `${report.facts.symbol.toLowerCase()}-${stamp(generatedAt)}`;
  const mdPath = path.join(cfg.reportsDir, `${base}.md`);
  const htmlPath = path.join(cfg.reportsDir, `${base}.html`);
  await writeFile(mdPath, full, "utf8");
  await writeFile(htmlPath, html, "utf8");

  console.log(
    `TailScout: ${report.facts.name} (${report.facts.symbol}) scored ` +
      `${report.score.total === null ? "unscored" : report.score.total.toFixed(1)} — ${report.score.band}`,
  );
  console.log(`TailScout: memo written to ${mdPath} and ${htmlPath}`);

  if (flags.watch) {
    const watchlistPath = path.resolve(process.cwd(), "watchlist.json");
    const list = await loadWatchlist(watchlistPath);
    const next = upsertBaseline(list, {
      mint: report.facts.mint,
      label: `${report.facts.name} (${report.facts.symbol})`,
      baseline: {
        priceUsd: report.facts.priceUsd,
        liquidityUsd: report.facts.totalReserveUsd,
        top10HolderSharePct: report.facts.top10HolderSharePct,
        capturedAt: generatedAt.toISOString(),
      },
    });
    await saveWatchlist(watchlistPath, next);
    console.log(`TailScout: watchlist baseline updated in ${watchlistPath}`);
  }
}

async function cmdScreen(cfg: AppConfig, flags: Flags): Promise<void> {
  const client = buildClient(cfg, flags.fixture);
  const pages = flags.pages && flags.pages > 0 ? flags.pages : 2;
  console.log(`TailScout: screening new Solana pools (${pages} page(s))...`);
  const { survivors, dropped, warnings } = await runScreen(client, pages);
  for (const w of warnings) console.log(`TailScout: warning: ${w}`);
  console.log(`\nShortlist (${survivors.length} survivor(s), ${dropped.length} dropped):`);
  for (const [i, s] of survivors.entries()) {
    console.log(
      `${String(i + 1).padStart(2)}. ${s.poolName} — reserve ${fmtUsd(s.reserveUsd)}, 24h vol ${fmtUsd(s.volume24hUsd)}` +
        (s.baseMint ? `\n    scout: npm run scout -- ${s.baseMint}` : ""),
    );
  }
  if (dropped.length > 0) {
    console.log(`\nDropped:`);
    for (const d of dropped.slice(0, 15)) {
      console.log(`- ${d.poolName}: ${d.reason}`);
    }
    if (dropped.length > 15) console.log(`- ... and ${dropped.length - 15} more`);
  }
  console.log("\nData by CoinGecko API.");
}

async function cmdWatch(cfg: AppConfig, flags: Flags): Promise<void> {
  const client = buildClient(cfg, flags.fixture);
  await runMonitor(client, {
    watchlistPath: path.resolve(process.cwd(), "watchlist.json"),
    alertsDir: cfg.alertsDir,
    intervalMs: (flags.intervalSec ?? 300) * 1000,
    once: flags.once,
  });
}

async function cmdVerify(cfg: AppConfig, flags: Flags): Promise<void> {
  const signature = flags.positional[0];
  if (!signature) {
    console.error("usage: tailscout verify <tx-signature> [--memo <file>]");
    process.exitCode = 1;
    return;
  }
  const connection = new Connection(cfg.solana.rpcUrl, "confirmed");
  const parsed = await verifyAnchor(connection, signature);
  if (!parsed) {
    console.log(`No TailScout anchor payload found in ${signature}.`);
    console.log(`Explorer: ${explorerTxUrl(signature)}`);
    process.exitCode = 1;
    return;
  }
  console.log(`Anchor found: mint ${parsed.mint}`);
  console.log(`Memo SHA-256 in tx: ${parsed.memoHash}`);
  console.log(`Anchored at: ${new Date(parsed.unixTs * 1000).toISOString()}`);
  if (flags.memo) {
    const text = await readFile(flags.memo, "utf8");
    const actual = hashMemo(memoBodyOf(text));
    const ok = actual === parsed.memoHash;
    console.log(`Local memo body hash: ${actual}`);
    console.log(ok ? "MATCH — the memo is exactly the anchored report." : "MISMATCH — the memo differs from the anchored report.");
    if (!ok) process.exitCode = 1;
  }
}

async function main(): Promise<void> {
  const [command, ...args] = process.argv.slice(2);
  const cfg = loadConfig();
  const flags = parseFlags(args);
  switch (command) {
    case "scout":
      await cmdScout(cfg, flags);
      break;
    case "screen":
      await cmdScreen(cfg, flags);
      break;
    case "watch":
      await cmdWatch(cfg, flags);
      break;
    case "verify":
      await cmdVerify(cfg, flags);
      break;
    default:
      console.log(
        "Usage: tailscout <scout|screen|watch|verify> [args]\n" +
          "See README.md for the full quickstart.",
      );
      process.exitCode = command ? 1 : 0;
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
});
