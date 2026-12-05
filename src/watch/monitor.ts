/**
 * Watchlist monitor.
 *
 * Loads watchlist.json (entries carry the baseline captured by their last
 * full scout), re-checks every entry through the CoinGecko client, and
 * compares fresh values against the alert rules:
 *
 *   - total pool liquidity down 30% or more vs baseline
 *   - price moved 25% or more vs baseline (either direction)
 *   - top-10 holder share up 10 points or more vs baseline
 *
 * A breach appends an alert brief (before/after numbers, each cited to its
 * endpoint) to alerts/ and prints it live. Baselines only move after a
 * fresh full scout (scout --watch), never silently inside the monitor.
 */

import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type { CoinGeckoClient } from "../coingecko/client.js";
import { EP } from "../coingecko/types.js";
import { fetchTokenSnapshot, type TokenSnapshot } from "../scout/pipeline.js";
import { fmtPct, fmtPrice, fmtUsd } from "../report/memo.js";

export interface WatchEntry {
  mint: string;
  label?: string;
  baseline: {
    priceUsd: number | null;
    liquidityUsd: number | null;
    top10HolderSharePct: number | null;
    capturedAt: string;
  };
}

export interface WatchlistFile {
  entries: WatchEntry[];
}

export interface Breach {
  rule: "liquidityDrop" | "priceMove" | "holderJump";
  detail: string;
}

/** Pure comparison of a fresh snapshot against a stored baseline. */
export function evaluateBreaches(
  baseline: WatchEntry["baseline"],
  fresh: TokenSnapshot,
): Breach[] {
  const breaches: Breach[] = [];
  if (
    baseline.liquidityUsd !== null &&
    fresh.liquidityUsd !== null &&
    baseline.liquidityUsd > 0
  ) {
    const changePct =
      ((fresh.liquidityUsd - baseline.liquidityUsd) / baseline.liquidityUsd) *
      100;
    if (changePct <= -30) {
      breaches.push({
        rule: "liquidityDrop",
        detail: `liquidity ${fmtUsd(baseline.liquidityUsd)} -> ${fmtUsd(fresh.liquidityUsd)} (${fmtPct(changePct)})`,
      });
    }
  }
  if (
    baseline.priceUsd !== null &&
    fresh.priceUsd !== null &&
    baseline.priceUsd > 0
  ) {
    const changePct =
      ((fresh.priceUsd - baseline.priceUsd) / baseline.priceUsd) * 100;
    if (Math.abs(changePct) >= 25) {
      breaches.push({
        rule: "priceMove",
        detail: `price ${fmtPrice(baseline.priceUsd)} -> ${fmtPrice(fresh.priceUsd)} (${fmtPct(changePct)})`,
      });
    }
  }
  if (
    baseline.top10HolderSharePct !== null &&
    fresh.top10HolderSharePct !== null
  ) {
    const delta = fresh.top10HolderSharePct - baseline.top10HolderSharePct;
    if (delta >= 10) {
      breaches.push({
        rule: "holderJump",
        detail: `top-10 holder share ${baseline.top10HolderSharePct.toFixed(1)}% -> ${fresh.top10HolderSharePct.toFixed(1)}% (+${delta.toFixed(1)} pts)`,
      });
    }
  }
  return breaches;
}

export function renderAlertBrief(
  entry: WatchEntry,
  fresh: TokenSnapshot,
  breaches: Breach[],
  at: Date,
): string {
  const lines: string[] = [];
  lines.push(`# TailScout Alert — ${entry.label ?? entry.mint}`);
  lines.push("");
  lines.push(`- **Mint:** \`${entry.mint}\``);
  lines.push(`- **Detected:** ${at.toISOString()}`);
  lines.push(`- **Baseline captured:** ${entry.baseline.capturedAt}`);
  lines.push("");
  lines.push("## Breaches");
  lines.push("");
  for (const b of breaches) lines.push(`- **${b.rule}:** ${b.detail}`);
  lines.push("");
  lines.push("## Fresh snapshot");
  lines.push("");
  lines.push(
    `- Price: ${fmtPrice(fresh.priceUsd)} (\`${EP.tokenInfo}\`)`,
  );
  lines.push(
    `- Total pool liquidity: ${fmtUsd(fresh.liquidityUsd)} (\`${EP.tokenPools}\`)`,
  );
  lines.push(
    `- Top-10 holder share: ${fresh.top10HolderSharePct === null ? "n/a" : `${fresh.top10HolderSharePct.toFixed(1)}%`} (\`${EP.topHolders}\`)`,
  );
  lines.push("");
  lines.push("Data by CoinGecko API.");
  return lines.join("\n");
}

export async function loadWatchlist(
  watchlistPath: string,
): Promise<WatchlistFile> {
  try {
    const raw = await readFile(watchlistPath, "utf8");
    const parsed = JSON.parse(raw) as WatchlistFile;
    if (!Array.isArray(parsed.entries)) return { entries: [] };
    return parsed;
  } catch {
    return { entries: [] };
  }
}

export async function saveWatchlist(
  watchlistPath: string,
  list: WatchlistFile,
): Promise<void> {
  await writeFile(watchlistPath, JSON.stringify(list, null, 2), "utf8");
}

/** Insert or replace the baseline for a mint (used by scout --watch). */
export function upsertBaseline(
  list: WatchlistFile,
  entry: WatchEntry,
): WatchlistFile {
  const entries = list.entries.filter((e) => e.mint !== entry.mint);
  entries.push(entry);
  return { entries };
}

export interface MonitorOptions {
  watchlistPath: string;
  alertsDir: string;
  intervalMs: number;
  once: boolean;
  log?: (msg: string) => void;
}

/** One pass over the watchlist; returns the number of alerts emitted. */
export async function checkAll(
  client: CoinGeckoClient,
  opts: MonitorOptions,
): Promise<number> {
  const log = opts.log ?? ((m: string) => console.log(m));
  const list = await loadWatchlist(opts.watchlistPath);
  if (list.entries.length === 0) {
    log("watch: watchlist is empty (run `scout <mint> --watch` to add one).");
    return 0;
  }
  let alerts = 0;
  for (const entry of list.entries) {
    try {
      const fresh = await fetchTokenSnapshot(client, entry.mint);
      const breaches = evaluateBreaches(entry.baseline, fresh);
      if (breaches.length === 0) {
        log(`watch: ${entry.label ?? entry.mint} — no breach.`);
        continue;
      }
      const at = new Date();
      const brief = renderAlertBrief(entry, fresh, breaches, at);
      await mkdir(opts.alertsDir, { recursive: true });
      const file = path.join(
        opts.alertsDir,
        `alert-${at.toISOString().replace(/[:.]/g, "-")}-${entry.mint.slice(0, 8)}.md`,
      );
      await writeFile(file, brief, "utf8");
      log(`\n${brief}\n[alert written to ${file}]\n`);
      alerts++;
    } catch (err) {
      log(
        `watch: check failed for ${entry.mint}: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }
  return alerts;
}

export async function runMonitor(
  client: CoinGeckoClient,
  opts: MonitorOptions,
): Promise<void> {
  const log = opts.log ?? ((m: string) => console.log(m));
  await checkAll(client, opts);
  if (opts.once) return;
  log(`watch: monitoring every ${Math.round(opts.intervalMs / 1000)}s (Ctrl-C to stop).`);
  for (;;) {
    await new Promise((r) => setTimeout(r, opts.intervalMs));
    await checkAll(client, opts);
  }
}
