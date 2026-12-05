#!/usr/bin/env node
/**
 * One-time setup: generate the agent's DEVNET keypair.
 *
 * Usage: node scripts/setup-wallet.mjs <output-path>
 *
 * Writes the secret key as a JSON byte array (the Solana CLI format) with
 * mode 600 and prints ONLY the public key. Keep the file outside version
 * control. This wallet is for Solana devnet only and must never hold real
 * funds.
 */
import { chmod, writeFile } from "node:fs/promises";
import { Keypair } from "@solana/web3.js";

const out = process.argv[2];
if (!out) {
  console.error("usage: node scripts/setup-wallet.mjs <output-path>");
  process.exit(1);
}

const keypair = Keypair.generate();
await writeFile(out, JSON.stringify(Array.from(keypair.secretKey)), {
  encoding: "utf8",
  mode: 0o600,
});
await chmod(out, 0o600);
console.log(`Wrote devnet keypair to ${out}`);
console.log(`Public key: ${keypair.publicKey.toBase58()}`);
