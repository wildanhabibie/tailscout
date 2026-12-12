# TailScout

**An autonomous due-diligence agent for long-tail Solana tokens.**
Built for the **AI Agents** track of the Long Tail × CoinGecko hackathon on Superteam Earn
(1–15 December 2026).

> Demo video (≤ 3 min): _link added before submission_
> Live demo: sample report from a live run — https://wildanhabibie.github.io/tailscout/
> (TailScout itself is a CLI agent; run it below.)

## Screenshots

Live run on 12 December 2026 — scout by ticker, memo anchored on Solana devnet:

![Terminal scout run](docs/screenshots/terminal-scout.png)

![Generated due-diligence memo](docs/screenshots/memo-report.png)

Autonomous screening of new Solana pools, with drop reasons:

![Terminal screen run](docs/screenshots/terminal-screen.png)

Anchor verification — the memo on disk is exactly the anchored report:

![Terminal verify run](docs/screenshots/terminal-verify.png)

## What it does

Thousands of long-tail tokens trade on Solana and nobody can research them all by hand.
TailScout is the researcher that never sleeps:

1. **Scout** — give it a Solana token mint and it runs a fixed investigation pipeline
   over live CoinGecko market and onchain data: price and market snapshot, DEX pool
   liquidity, top-holder concentration, 30-day OHLCV history, and same-category
   comparables.
2. **Score** — a transparent rule set turns that data into a 0–100 risk score. Every
   figure in the output cites the exact API endpoint it came from. No invented numbers.
3. **Anchor** — the agent signs a Solana devnet transaction (Memo program) carrying the
   SHA-256 hash of its report, from its own wallet. The report is provably the one the
   agent wrote, at that time, checkable by anyone on Solana Explorer.
4. **Watch** — it keeps monitoring scored tokens and issues an alert brief the moment a
   rule breaks: liquidity drains, price dislocates, holder concentration jumps.
5. **Screen** — it scans new Solana pools on its own, drops the obvious risks, and
   queues the survivors for a full scout.

## Quickstart

Prerequisites: Node.js 22+ and a CoinGecko API key (a free demo key works; an Analyst
key unlocks holder and screening endpoints).

```bash
npm install
cp .env.example .env   # then put your CoinGecko API key in .env
npm run scout -- <SOLANA_TOKEN_MINT>
npm run watch          # monitor the watchlist in watchlist.json
npm run scout -- --fixture <name>   # full pipeline with recorded data, no key needed
```

## How CoinGecko API is used

CoinGecko data is the core of this product — the agent has no other source of market
truth. Every figure in a memo carries a footnote marker resolving to one of these
endpoints.

| Endpoint group | Feeds | Shows up as |
|---|---|---|
| Search + coin market data | token resolution, price/market snapshot | memo header, score inputs |
| Onchain token info + top pools (network: `solana`) | liquidity analysis | liquidity sub-score |
| Onchain top holders | holder concentration | concentration sub-score |
| OHLCV / market chart | 30-day volatility, max drawdown | history sub-score |
| Categories | same-category comparables | context section of the memo |
| Onchain megafilter / new pools | autonomous screening feed | `screen` shortlist |

Data by CoinGecko API.

## How Solana is used

- **Onchain data:** all token, pool and holder data above is Solana data, read through
  CoinGecko's onchain endpoints (network id `solana`).
- **The agent acts on Solana:** TailScout holds its own **devnet** wallet and signs a
  Memo-program transaction anchoring every report's SHA-256 hash. The transaction
  signature is printed in the report footer; paste it into Solana Explorer (devnet) to
  verify the anchor. `npm run verify -- <tx-signature>` re-checks a report against its
  anchor locally.
- No mainnet funds are used or needed.

## Scoring methodology

Five transparent rules, each a pure function over fetched data, each publishing the
raw value it saw. Scores are piecewise-linear over the anchor points below
(0 = worst, 100 = best). The total is the weighted mean **renormalised over the
rules that could be scored** — if an endpoint is unavailable on your plan (e.g.
top holders on a free key), that rule is reported as unavailable and never
replaced by an invented default.

| Rule | Weight | What it measures | Anchors (raw value → score) |
|---|---|---|---|
| liquidityDepth | 25 | total pool reserves ÷ market cap | 0%→0, 0.5%→20, 1%→35, 2%→50, 5%→70, 10%→85, 20%→100 |
| holderConcentration | 20 | top-10 holders' share of supply | 10%→100, 20%→85, 30%→70, 40%→55, 50%→40, 60%→25, 70%→12, 80%→0 |
| volatility | 20 | 30d realised daily volatility + max drawdown from pool OHLCV (averaged) | vol: 2%→100 … 25%→0; drawdown: 10%→100 … 85%→0 |
| poolAge | 15 | age of the oldest pool with ≥ $1,000 reserves | 0d→2, 7d→20, 30d→50, 90d→70, 180d→85, 365d→100 |
| marketActivity | 20 | 24h turnover (volume ÷ market cap) and price vs ATH (averaged over whichever exist) | turnover: 0→5, 0.3→100; ATH ratio: 0→5, 0.8→100 |

Bands: 80+ "Lower risk (for the long tail)", 60–79 "Moderate", 40–59 "Elevated",
20–39 "High", below 20 "Extreme".

## Screening and watch rules

`screen` reads the newest Solana pools and drops, with the reason printed:
reserves below **$10,000** ("no liquidity"); pools younger than 24h with 24h
volume below **$1,000** ("brand-new pool, no traction"); base tokens with a
GeckoTerminal score below **20** when reported. Survivors are ranked by
reserve + 24h volume.

`watch` compares each watchlist entry against the baseline captured by its last
full scout and raises an alert brief when: liquidity falls **30%+**, price moves
**25%+** either way, or the top-10 holder share rises **10 points+**. Baselines
only move when you run `scout --watch` again — never silently.

## Fixture mode (no API key needed)

```bash
npm run scout -- 8TiMkgvsrat9tM2esko8zVTt99LZLpefUM4SnZaziXaQ --fixture qi
npm run screen -- --fixture qi --pages 3
```

The `qi` fixture set is real API responses recorded on 5 Dec 2026 from
CoinGecko's public onchain API family (see `fixtures/qi/SOURCE.md`), for the
long-tail token Quantum Inu (QI). Fixture memos are always labelled as recorded
data. A committed sample output is at `reports/sample-report.md`, and a sample
watch alert at `alerts/sample-alert.md`.

## Architecture

```
src/
  index.ts            CLI entry (scout / watch / screen / verify)
  coingecko/          typed CoinGecko REST client, rate limiting, response cache
  scoring/            transparent risk rules over fetched data
  report/             memo writer (deterministic; numbers only from fetched data)
  solana/             agent devnet wallet + Memo-program anchoring
  watch/              watchlist monitor + alert rules
```

## Built during the hackathon

TailScout was designed and built from scratch during the Long Tail build window,
5–15 December 2026. The commit history is the build log.

## License

MIT. Market data by CoinGecko API — this project is a hackathon entry, not financial
advice.
