# TailScout Memo — Quantum Inu (QI)

- **Mint:** `8TiMkgvsrat9tM2esko8zVTt99LZLpefUM4SnZaziXaQ`
- **Generated:** 2026-12-05T00:42:24.947Z
- **Mode:** fixture ("qi") — recorded API responses, not live data
- **Resolved via:** mint address
- **Data by CoinGecko API**

## Risk score

**74.2 / 100 — Moderate risk**

Scored from 4 of 5 rules; unavailable: holderConcentration.

## Key figures

| Figure | Value | Source |
|---|---|---|
| Price | $0.0008992 | [1] |
| Market cap | $856.58K | [1] |
| Fully diluted valuation | $856.58K | [1] |
| Volume (24h) | $1.85M | [1] |
| Price change (24h) | n/a | [1] |
| Price change (7d) | n/a | [2] |

## Liquidity

- Total pool reserves: **$200.56K** across 20 pool(s) [3]
- Deepest pool reserves: **$98.37K**, 24h volume $1.34M [3]
- Oldest material pool age: 56.8 days [3]

## Holder concentration

Not available on this run (the top-holders endpoint needs an Analyst-tier key or was absent from the fixture set) [4]. The score was renormalised without it.

## History (30d)

- Daily closes: 30 points; period change +605.4% [5]
- Realised daily volatility: 183.6%; max drawdown: 43.4% [5]

## Rule breakdown

| Rule | Score | Weight | Evidence note |
|---|---|---|---|
| liquidityDepth | 100.0 | 25 | Pool reserves are 23.41% of market cap across 20 pool(s). |
| holderConcentration | unavailable | 20 | Holder concentration unavailable on this plan/fixture. |
| volatility | 27.7 | 20 | 30d daily volatility 183.6%, max drawdown 43.4%. |
| poolAge | 58.9 | 15 | Oldest material pool is 56.8 days old. |
| marketActivity | 100.0 | 20 | Market activity: 24h turnover 216.0% of market cap. |

## Risk drivers

- **volatility** (27.7): 30d daily volatility 183.6%, max drawdown 43.4%.

Data gaps this run: top holders (not present in the recorded fixture set); classic coin data. Figures depending on them are marked n/a rather than estimated.

## Sources

1. `GET /onchain/networks/solana/tokens/{mint}` (CoinGecko API)
2. `GET /coins/{id}` (CoinGecko API)
3. `GET /onchain/networks/solana/tokens/{mint}/pools` (CoinGecko API)
4. `GET /onchain/networks/solana/tokens/{mint}/top_holders` (CoinGecko API)
5. `GET /onchain/networks/solana/pools/{pool}/ohlcv/day` (CoinGecko API)

_TailScout is a hackathon research tool, not financial advice. Data by CoinGecko API._

<!-- tailscout-anchor -->
## Onchain anchor (Solana devnet)

- Not anchored: anchor unavailable (410 Gone:  {"jsonrpc":"2.0","error":{"code": 410, "message":"The RPC faucet is closed on this cluster. Request test SOL at https://faucet.solana.com"}, "id": "ed323f56-d4e6-4a8e-aa75-4d322c92b362" } 
)

Data by CoinGecko API.