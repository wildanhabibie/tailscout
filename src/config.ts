/**
 * Runtime configuration.
 *
 * Everything secret arrives through the environment (a local .env file,
 * gitignored). No API key is ever read from a committed file, logged, or
 * written to disk by this module.
 */

import { config as loadDotenv } from "dotenv";
import path from "node:path";

loadDotenv();

export interface AppConfig {
  coingecko: {
    /** Undefined when no key is configured (fixture mode still works). */
    apiKey: string | undefined;
    plan: "demo" | "pro";
    /** Optional host override (used by tests); defaults to the plan host. */
    baseUrl: string | undefined;
    /** Minimum spacing between live requests, milliseconds. */
    minIntervalMs: number;
    cacheDir: string;
    /** Default cache freshness window for GET responses, milliseconds. */
    cacheTtlMs: number;
  };
  solana: {
    rpcUrl: string;
    /** Absolute or repo-relative path to the agent's DEVNET keypair JSON. */
    keypairPath: string;
  };
  fixturesDir: string;
  reportsDir: string;
  alertsDir: string;
}

function envInt(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
}

export function loadConfig(cwd: string = process.cwd()): AppConfig {
  const plan = process.env.COINGECKO_API_PLAN === "pro" ? "pro" : "demo";
  const apiKey = process.env.COINGECKO_API_KEY?.trim() || undefined;
  return {
    coingecko: {
      apiKey,
      plan,
      baseUrl: process.env.COINGECKO_BASE_URL?.trim() || undefined,
      // Demo keys are limited to roughly 5-15 calls/minute; space requests
      // out so a full scout run does not trip the limiter. Pro keys are far
      // more generous. Override with COINGECKO_MIN_INTERVAL_MS.
      minIntervalMs: envInt(
        "COINGECKO_MIN_INTERVAL_MS",
        plan === "pro" ? 150 : 2500,
      ),
      cacheDir: path.resolve(cwd, ".cache"),
      cacheTtlMs: envInt("COINGECKO_CACHE_TTL_MS", 5 * 60 * 1000),
    },
    solana: {
      rpcUrl:
        process.env.SOLANA_RPC_URL?.trim() ||
        "https://api.devnet.solana.com",
      keypairPath:
        process.env.AGENT_KEYPAIR_PATH?.trim() || "./.keys/agent-devnet.json",
    },
    fixturesDir: path.resolve(cwd, "fixtures"),
    reportsDir: path.resolve(cwd, "reports"),
    alertsDir: path.resolve(cwd, "alerts"),
  };
}
