# TailScout Memo — Quantum Inu (QI)

- **Mint:** `8TiMkgvsrat9tM2esko8zVTt99LZLpefUM4SnZaziXaQ`
- **Generated:** 2026-12-05T06:20:37.159Z
- **Mode:** live CoinGecko API data
- **Resolved via:** mint address
- **Data by CoinGecko API**

## Risk score

**65.2 / 100 — Moderate risk**

Scored from 5 of 5 rules.

## Key figures

| Figure | Value | Source |
|---|---|---|
| Price | $0.0006418 | [1] |
| Market cap | $611.36K | [1] |
| Fully diluted valuation | $611.36K | [1] |
| Volume (24h) | $1.50M | [1] |
| Price change (24h) | n/a | [1] |
| Price change (7d) | +371.5% | [2] |
| All-time high | $0.003847 (now 16.7% of ATH) | [2] |

## Liquidity

- Total pool reserves: **$167.04K** across 20 pool(s) [3]
- Deepest pool reserves: **$84.54K**, 24h volume $1.03M [3]
- Oldest material pool age: 57.1 days [3]

## Holder concentration

Top 10 holders control **26.3%** of supply [4].

## History (30d)

- Daily closes: 30 points; period change +409.2% [5]
- Realised daily volatility: 183.9%; max drawdown: 59.2% [5]

## Comparables — category "Meme"

Median of 50 other tokens in the category [6]: market cap $41.69M, 24h volume $9.37M, 24h change -11.7%. This token: market cap $611.36K, 24h volume $1.50M, 24h change n/a.

## Rule breakdown

| Rule | Score | Weight | Evidence note |
|---|---|---|---|
| liquidityDepth | 100.0 | 25 | Pool reserves are 27.32% of market cap across 20 pool(s). |
| holderConcentration | 75.5 | 20 | Top 10 holders control 26.3% of supply. |
| volatility | 17.2 | 20 | 30d daily volatility 183.9%, max drawdown 59.2%. |
| poolAge | 59.0 | 15 | Oldest material pool is 57.1 days old. |
| marketActivity | 64.0 | 20 | Market activity: 24h turnover 245.0% of market cap; price is 16.7% of ATH. |

## Risk drivers

- **volatility** (17.2): 30d daily volatility 183.9%, max drawdown 59.2%.

## Sources

1. `GET /onchain/networks/solana/tokens/{mint}` (CoinGecko API)
2. `GET /coins/{id}` (CoinGecko API)
3. `GET /onchain/networks/solana/tokens/{mint}/pools` (CoinGecko API)
4. `GET /onchain/networks/solana/tokens/{mint}/top_holders` (CoinGecko API)
5. `GET /onchain/networks/solana/pools/{pool}/ohlcv/day` (CoinGecko API)
6. `GET /coins/markets` (CoinGecko API)

_TailScout is a hackathon research tool, not financial advice. Data by CoinGecko API._

<!-- tailscout-anchor -->
## Onchain anchor (Solana devnet)

- **Memo SHA-256:** `5fc082409282f1a0da73e4f9d067aba28c65a8bc7ef1272871c89e4b69ce49db`
- **Anchor transaction:** `59VDoQyor7tw2UrJaFtcP4CvHMWcEmFs7u2SFnQTdQ6v2eHQiaeFuu5vxYM3YfbED8jjbth39oHrA5UkMJ7SNVFK`
- **Verify:** https://explorer.solana.com/tx/59VDoQyor7tw2UrJaFtcP4CvHMWcEmFs7u2SFnQTdQ6v2eHQiaeFuu5vxYM3YfbED8jjbth39oHrA5UkMJ7SNVFK?cluster=devnet
- Re-check locally: `npm run verify -- <tx-signature> --memo <memo-file>`

Data by CoinGecko API.