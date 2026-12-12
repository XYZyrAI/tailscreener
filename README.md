# TailScreener

> **Slippage-aware Solana long-tail DEX screener, CoinGecko Pro OHLCV + DEX swap tape desk, and Jupiter Swap V1 quote + Mainnet RPC simulation router powered by the CoinGecko Analyst API.**

- **Live Demo:** [https://tailscreener.vercel.app](https://tailscreener.vercel.app)
- **GitHub Repository:** [https://github.com/XYZyrAI/tailscreener](https://github.com/XYZyrAI/tailscreener)

Built for the **Trading & Financial Markets** track of the **Long Tail: CoinGecko x Superteam Solana Hackathon**.

---

## Why TailScreener?

Long-tail Solana pools often look attractive on 24h percentage gainers lists, yet a modest 1–25 SOL order can suffer severe slippage on shallow AMM liquidity or run into thin-liquidity traps. **TailScreener** screens live Solana trending, newly created, and globally searched DEX pools through a **4-Point AMM Slippage Depth Curve (`0.25 | 1 | 5 | 25 SOL`)**, pairs each pool with a **CoinGecko Pro Hourly OHLCV Chart + Live DEX Swap Tape**, a deterministic **Pulse Score (0–100)** and **Pre-Trade Risk Guard**, and routes directly into **Jupiter Swap V1** (`quote` + `swap`) with human-readable token output decimals, **Live Solana Mainnet RPC VM Simulation**, and native **Phantom/Solflare `VersionedTransaction`** signing.

---

## Core Features

- **Global Solana DEX Search & Live Pool Feeds (`GET /api/screener`)**: Search any Solana token ticker, name, or SPL mint (`?q=...` via CoinGecko `/onchain/search/pools`), or toggle between **Trending Pools** (`1h`) and **New Pools** with one-click refresh and client-side minimum liquidity filters (`Any Liq`, `≥ $10K`, `≥ $50K`, `≥ $250K`).
- **4-Point AMM Slippage Depth Curve (`0.25 | 1 | 5 | 25 SOL`)**: Computes `impactCurve` across `0.25`, `1`, `5`, and `25 SOL` simultaneously in `screenPoolsForTradeSize` (`src/lib/screener-math.ts`), rendered as an interactive 4-card matrix and synchronized with the table's active `Est. Impact` column using live Wrapped SOL (`So11111111111111111111111111111111111111112`) USD pricing.
- **CoinGecko Pro Hourly OHLCV Chart & Live DEX Swap Tape (`GET /api/pool/[pool]`)**: Clicking any pool fetches up to 36 hourly OHLCV candles (`/onchain/networks/solana/pools/{pool}/ohlcv/hour`) rendered by `OhlcvChart` (`src/components/OhlcvChart.tsx`) alongside the last 10 onchain fills (`/onchain/networks/solana/pools/{pool}/trades`) with `BUY` / `SELL` USD amounts and direct Solscan transaction links.
- **Deterministic Pulse Score & Pre-Trade Risk Guard**: Scores every pool from `0–100` (`LOW`, `MODERATE`, `ELEVATED`, `EXTREME` risk tiers) across liquidity depth, liquidity-to-FDV ratio, 24h transaction count, 1h buy pressure (`buys1h / max(1, sells1h)`), volume-to-liquidity churn, pool age, and CoinGecko catalog indexing.
- **Jupiter Swap V1 Router + Human-Readable Decimals + Live RPC VM Simulation (`POST /api/quote`)**: Fetches live Jupiter Swap V1 quotes, converts `outAmountRaw` into human-readable `outAmountUi` using `outputDecimals` (`pool.baseTokenDecimals`), displays `priceImpactPct` and DEX `routeLabels`, and executes `simulateBase64Transaction` against Solana Mainnet RPC (`simulateTransaction`) to return `PASS` / `CHECKED` status and **Compute Units (`unitsConsumed`)**—even before a wallet is connected.
- **Native Phantom / Solflare `VersionedTransaction` Signing (`src/components/ScreenerTerminal.tsx`)**: Deserializes the Base64 `swapTransaction` with `@solana/web3.js` `VersionedTransaction.deserialize(bytes)` and broadcasts via `provider.signAndSendTransaction(tx)`, returning a direct Solscan confirmation link (`https://solscan.io/tx/<signature>`).
- **API Credit & Plan Health Badge (`GET /api/health`)**: Verifies `COINGECKO_API_KEY` server-side and displays plan tier and remaining monthly call credits in the header.

---

## AMM Price-Impact Estimation Formula

Implemented in [`src/lib/screener-math.ts`](src/lib/screener-math.ts) (`estimateAmmPriceImpactPct` & `screenPoolsForTradeSize`):

$$\text{sideDepth} = \frac{\text{reserveUsd}}{2}$$

$$\text{estimatedImpactPct} = \min\!\left(100,\; \frac{\text{tradeUsd}}{\text{sideDepth} + \text{tradeUsd}} \times 100\right)$$

- **4-Point Slippage Curve (`CURVE_SIZES_SOL = [0.25, 1, 5, 25]`)**: Computes `impactCurve` for every pool in `screenPoolsForTradeSize` so traders can compare shallow vs. deep execution across `0.25`, `1`, `5`, and `25 SOL` at a glance.
- **Trade USD conversion** (`src/app/api/screener/route.ts`): `tradeUsd = tradeSol * solPriceUsd`, where `tradeSol = Math.max(0.05, input)` and `solPriceUsd` is resolved live via CoinGecko for `WRAPPED_SOL_MINT` (`So11111111111111111111111111111111111111112`, falling back to `150` if unavailable).
- **Edge-case guards**: Returns `0` when `tradeUsd <= 0` (or non-finite), returns `100` when `reserveUsd <= 0` (or non-finite), and rounds to 2 decimal places.
- **UI color thresholds** (`src/components/ScreenerTerminal.tsx`): `< 1.5%` (green), `1.5% – 4.99%` (amber), `≥ 5%` (rose).

---

## CoinGecko Analyst API Endpoints

All CoinGecko calls run **server-side only** through `CoinGeckoAnalystClient` in [`src/lib/coingecko-analyst.ts`](src/lib/coingecko-analyst.ts) (Pro base URL `https://pro-api.coingecko.com/api/v3` with `x-cg-pro-api-key`, or Demo base URL `https://api.coingecko.com/api/v3` with `x-cg-demo-api-key`), featuring in-memory TTL caching and automatic retry on HTTP `429`:

| App Route | CoinGecko Analyst API Endpoint | Purpose |
| :--- | :--- | :--- |
| `GET /api/health` | `GET /key` | Validates API key, detects plan (`plan`), rate limit, and remaining monthly credits (`current_remaining_monthly_calls`). |
| `GET /api/screener?feed=trending` | `GET /onchain/networks/solana/trending_pools?include=base_token,quote_token,dex&duration=1h&page=1` | Streams trending Solana pools with included base/quote token metadata, decimals, and DEX labels. |
| `GET /api/screener?feed=new` | `GET /onchain/networks/solana/new_pools?include=base_token,quote_token,dex&page=1` | Streams newly created Solana pools for early long-tail discovery. |
| `GET /api/screener?q=...` | `GET /onchain/search/pools?query=...&network=solana&include=base_token,quote_token,dex&page=1` | Global Solana DEX search by token ticker, name, or SPL mint address. |
| `GET /api/screener` | `GET /onchain/networks/solana/tokens/multi/{addresses}` | Queries `So11111111111111111111111111111111111111112` (Wrapped SOL) for live USD pricing. |
| `GET /api/pool/[pool]` | `GET /onchain/networks/solana/pools/{pool}/ohlcv/hour` & `/pools/{pool}/trades` | Fetches 36 hourly OHLCV candles (`aggregate=1`) and the last 10 DEX swaps for the selected pool execution desk. |

---

## Jupiter Swap V1 Quote, VM Simulation & Signing Flow

Implemented in [`src/app/api/quote/route.ts`](src/app/api/quote/route.ts), [`src/lib/solana-onchain.ts`](src/lib/solana-onchain.ts), and [`src/components/ScreenerTerminal.tsx`](src/components/ScreenerTerminal.tsx). Uses `https://lite-api.jup.ag/swap/v1` by default and automatically upgrades to `https://api.jup.ag/swap/v1` with `x-api-key` when `JUPITER_API_KEY` is set:

1. **Input validation**:
   - `outputMint`: validated as a base58 Solana public key (`isValidSolanaAddress`).
   - `outputDecimals`: validated in `[0, 18]` (defaults to `6`, populated from `pool.baseTokenDecimals`).
   - `amountSol`: finite number in `(0, 100]` (defaults to `0.5`), converted to lamports via `Math.round(amountSol * 1_000_000_000)`.
   - `slippageBps`: clamped to `[10, 2000]` bps (defaults to `150`; UI presets: `0.5%` / `50 bps`, `1.5%` / `150 bps`, `3.0%` / `300 bps`).
2. **Jupiter Swap V1 Quote & Human-Readable Output**:
   - Calls `GET .../quote` with `inputMint=So11111111111111111111111111111111111111112` and `outputMint=<outputMint>`.
   - Computes `outAmountUi = Number(quote.outAmount) / Math.pow(10, decimals)` alongside `outAmountRaw`, `priceImpactPct`, and `routePlan[].swapInfo.label` (`routeLabels`).
3. **Swap Transaction Build & Live Solana Mainnet RPC VM Simulation**:
   - Builds a swap transaction via `POST .../swap` (`wrapAndUnwrapSol: true`, `dynamicComputeUnitLimit: true`) using the connected wallet (`userPublicKey`) or a reference liquid SOL payer (`SIMULATION_REFERENCE_PAYER`) when no wallet is connected.
   - Runs `simulateBase64Transaction(builtTx)` (`simulateTransaction` with `sigVerify: false`, `replaceRecentBlockhash: true`, `commitment: 'processed'`) to return `{ success, unitsConsumed, error, logs }`. `swapTransaction` is returned to the client only when built for the user's connected wallet.
4. **Native Wallet Signing (`VersionedTransaction`)**:
   - `signAndExecuteSwap` in `ScreenerTerminal.tsx` connects Phantom, Solflare, or an injected `window.solana` provider, deserializes `swapTransaction` via `@solana/web3.js` `VersionedTransaction.deserialize(bytes)`, calls `provider.signAndSendTransaction(tx)`, and links the signature to Solscan (`https://solscan.io/tx/<signature>`).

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
- `screenPoolsForTradeSize` attaches the 4-point `impactCurve` (`0.25`, `1`, `5`, `25 SOL`), `signal`, `estimatedImpactPct`, and `buySellRatio1h` cleanly.

---

## Tech Stack

- **Framework:** Next.js 15 (`^15.5.9`, App Router) + React `^19.3.1` + TypeScript `5.7`
- **Styling & Icons:** Tailwind CSS `3.4` + Lucide React
- **Market, OHLCV & Trade Tape Data:** CoinGecko Analyst API (`pro-api.coingecko.com/api/v3`)
- **Solana & DEX Execution:** `@solana/web3.js` (`^1.98.0`, `VersionedTransaction`), Solana Mainnet RPC (`simulateTransaction`), Jupiter Swap V1 API (`https://lite-api.jup.ag/swap/v1` default; upgrades to `https://api.jup.ag/swap/v1` with `x-api-key` when `JUPITER_API_KEY` is set)
- **Testing:** Node.js built-in test runner (`node --experimental-strip-types --test`)
