# TailScreener

> **Slippage-aware Solana long-tail DEX screener and Jupiter Swap V1 quote + swap router powered by the CoinGecko Analyst API.**

Built for the **Trading & Financial Markets** track of the **Long Tail: CoinGecko x Superteam Solana Hackathon**.

---

## Why TailScreener?

Long-tail Solana pools often look attractive on 24h percentage gainers lists, yet a modest 1–10 SOL order can suffer severe slippage on shallow AMM liquidity or run into thin-liquidity traps. **TailScreener** screens live Solana trending and newly created pools through a trade-size-aware constant-product AMM slippage model, pairs each pool with a deterministic **Pulse Score (0–100)** and **Pre-Trade Risk Guard**, and routes directly into **Jupiter Swap V1** (`quote` + `swap`) with live route hops and actual quoted price impact.

---

## Core Features

- **Live Solana Pool Feeds (`GET /api/screener`)**: Switch between **Trending Pools** (`1h`) and **New Pools** with one-click refresh and client-side minimum liquidity filters (`Any Liquidity`, `Liq ≥ $10K`, `Liq ≥ $50K`, `Liq ≥ $250K`).
- **Trade-Size Slippage Simulator**: Toggle order sizes (`0.25 SOL`, `1 SOL`, `5 SOL`, `10 SOL`) converted dynamically to USD using live Wrapped SOL (`So11111111111111111111111111111111111111112`) pricing.
- **Deterministic Pulse Score & Pre-Trade Risk Guard**: Scores every pool from `0–100` (`LOW`, `MODERATE`, `ELEVATED`, `EXTREME` risk tiers) across liquidity depth, liquidity-to-FDV ratio, 24h transaction count, 1h buy pressure, volume-to-liquidity churn, pool age, and CoinGecko catalog indexing.
- **1h Buy/Sell Ratio (`buySellRatio1h`)**: Surfaces short-term orderflow imbalance as `buys1h / max(1, sells1h)`.
- **Jupiter Swap V1 Quote + Swap Router (`POST /api/quote`)**: Fetches live Jupiter Swap V1 quotes, displays actual `priceImpactPct` and DEX `routeLabels`, constructs a serialized `swapTransaction` when a Phantom/Solflare/injected Solana wallet is connected, and links directly to `https://jup.ag/swap/SOL-<mint>`.
- **API Credit & Plan Health Badge (`GET /api/health`)**: Verifies `COINGECKO_API_KEY` server-side and displays plan tier and remaining monthly call credits in the header.

---

## AMM Price-Impact Estimation Formula

Implemented in [`src/lib/screener-math.ts`](src/lib/screener-math.ts) (`estimateAmmPriceImpactPct`):

$$\text{sideDepth} = \frac{\text{reserveUsd}}{2}$$

$$\text{estimatedImpactPct} = \min\!\left(100,\; \frac{\text{tradeUsd}}{\text{sideDepth} + \text{tradeUsd}} \times 100\right)$$

- **Trade USD conversion** (`src/app/api/screener/route.ts`): `tradeUsd = tradeSol * solPriceUsd`, where `tradeSol = Math.max(0.05, input)` and `solPriceUsd` is resolved live via CoinGecko for `WRAPPED_SOL_MINT` (`So11111111111111111111111111111111111111112`, falling back to `180` if unavailable).
- **Edge-case guards**: Returns `0` when `tradeUsd <= 0` (or non-finite), returns `100` when `reserveUsd <= 0` (or non-finite), and rounds to 2 decimal places.
- **UI color thresholds** (`src/components/ScreenerTerminal.tsx`): `< 1.5%` (green), `1.5% – 4.99%` (amber), `≥ 5%` (rose).

---

## CoinGecko Analyst API Endpoints

All CoinGecko calls run **server-side only** through `CoinGeckoAnalystClient` in [`src/lib/coingecko-analyst.ts`](src/lib/coingecko-analyst.ts) (Pro base URL `https://pro-api.coingecko.com/api/v3` with `x-cg-pro-api-key`, or Demo base URL `https://api.coingecko.com/api/v3` with `x-cg-demo-api-key`), featuring in-memory TTL caching and automatic retry on HTTP `429`:

| App Route | CoinGecko Analyst API Endpoint | Purpose |
| :--- | :--- | :--- |
| `GET /api/health` | `GET /key` | Validates API key, detects plan (`plan`), rate limit, and remaining monthly credits (`current_remaining_monthly_calls`). |
| `GET /api/screener?feed=trending` | `GET /onchain/networks/solana/trending_pools?include=base_token,quote_token,dex&duration=1h&page=1` | Streams trending Solana pools with included base/quote token metadata and DEX labels. |
| `GET /api/screener?feed=new` | `GET /onchain/networks/solana/new_pools?include=base_token,quote_token,dex&page=1` | Streams newly created Solana pools for early long-tail discovery. |
| `GET /api/screener` | `GET /onchain/networks/solana/tokens/multi/{addresses}` | Queries `So11111111111111111111111111111111111111112` (Wrapped SOL) for live USD pricing. |

*(The shared `CoinGeckoAnalystClient` also exposes typed helpers for `/onchain/networks/solana/tokens/{address}/info`, `/onchain/networks/solana/pools/{pool}/ohlcv/{timeframe}`, `/coins/top_gainers_losers`, `/coins/list/new`, and `/news`.)*

---

## Jupiter Swap V1 Quote + Swap Router

Implemented in [`src/app/api/quote/route.ts`](src/app/api/quote/route.ts) and wired to the right-hand execution panel in [`src/components/ScreenerTerminal.tsx`](src/components/ScreenerTerminal.tsx). Uses `https://lite-api.jup.ag/swap/v1` by default and automatically upgrades to `https://api.jup.ag/swap/v1` with `x-api-key` when `JUPITER_API_KEY` is set:

1. **Input validation**:
   - `outputMint`: validated as a base58 Solana public key (`isValidSolanaAddress`).
   - `amountSol`: finite number in `(0, 100]` (defaults to `0.5`), converted to lamports via `Math.round(amountSol * 1_000_000_000)`.
   - `slippageBps`: clamped to `[10, 2000]` bps (defaults to `150`; UI presets: `0.5%` / `50 bps`, `1.5%` / `150 bps`, `3.0%` / `300 bps`).
2. **Jupiter Swap V1 Quote**:
   - Calls `GET https://lite-api.jup.ag/swap/v1/quote?inputMint=So11111111111111111111111111111111111111112&outputMint=<outputMint>&amount=<lamports>&slippageBps=<slippageBps>` (or `https://api.jup.ag/swap/v1/quote` with `x-api-key` when `JUPITER_API_KEY` is set).
   - Extracts `outAmount`, `priceImpactPct`, and `routePlan[].swapInfo.label` (`routeLabels`).
3. **Jupiter Swap V1 Swap Transaction**:
   - If the user connects an injected Solana wallet (`window.phantom?.solana`, `window.solflare`, or `window.solana`), `userPublicKey` is included in `POST /api/quote`.
   - The server calls `POST https://lite-api.jup.ag/swap/v1/swap` (or `https://api.jup.ag/swap/v1/swap`) with `{ quoteResponse: quote, userPublicKey, wrapAndUnwrapSol: true, dynamicComputeUnitLimit: true }` and returns the serialized `swapTransaction` alongside `jupiterUrl` (`https://jup.ag/swap/SOL-<outputMint>`).

---

## 60-Second Setup (Port 3004)

**Prerequisites:** Node.js 22+ (native `--experimental-strip-types` test support) and a CoinGecko API key.

```bash
# 1. Install dependencies
npm install

# 2. Configure environment variables
cp .env.example .env.local
```

Edit `.env.local`:

```env
COINGECKO_API_KEY=CG-YOUR-ANALYST-API-KEY-HERE
COINGECKO_API_TIER=pro
SOLANA_RPC_URL=https://api.mainnet-beta.solana.com
# Optional: upgrades Jupiter Swap V1 to https://api.jup.ag/swap/v1 with x-api-key
# JUPITER_API_KEY=
```

> Use `COINGECKO_API_TIER=pro` for Analyst/Lite/Enterprise keys, or `COINGECKO_API_TIER=demo` for Demo keys.

```bash
# 3. Start the development server on port 3004
npm run dev
```

Open **[http://localhost:3004](http://localhost:3004)**.

Other scripts from `package.json`:
- `npm run build` — Production Next.js build
- `npm run start` — Start production server on port `3004`
- `npm run lint` — Run Next.js ESLint checks

---

## Running Tests

```bash
npm test
```

Executes `node --experimental-strip-types --test tests/*.test.ts` ([`tests/screener.test.ts`](tests/screener.test.ts)), verifying:
- `estimateAmmPriceImpactPct` scales inversely with pool reserve depth (`$200` in `$500k` reserve `< 0.2%` vs. `$2,000` in `$4,000` reserve `≥ 50%`).
- `screenPoolsForTradeSize` attaches `signal`, `estimatedImpactPct`, and `buySellRatio1h` cleanly.

---

## Tech Stack

- **Framework:** Next.js 15 (`15.5.7`, App Router, patched against CVE-2025-66478 for Vercel deployment) + React 19 + TypeScript 5.7
- **Styling & Icons:** Tailwind CSS 3.4 + Lucide React
- **Market & Pool Data:** CoinGecko Analyst API (`pro-api.coingecko.com/api/v3`)
- **DEX Execution Routing:** Jupiter Swap V1 API (`https://lite-api.jup.ag/swap/v1` by default; automatically upgrades to `https://api.jup.ag/swap/v1` with `x-api-key` when `JUPITER_API_KEY` is set)
- **Testing:** Node.js built-in test runner (`node --experimental-strip-types --test`)
