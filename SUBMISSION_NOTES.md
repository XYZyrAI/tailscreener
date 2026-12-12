# TailScreener — Hackathon Submission Notes

**Hackathon:** Long Tail: CoinGecko x Superteam Solana Hackathon  
**Track:** Trading & Financial Markets  
**Project Name:** TailScreener  
**Live Demo:** [https://tailscreener.vercel.app](https://tailscreener.vercel.app)  
**GitHub Repository:** [https://github.com/XYZyrAI/tailscreener](https://github.com/XYZyrAI/tailscreener)

---

## Superteam Earn Form Answers

### 1. Project Name
`TailScreener`

### 2. One-Line Pitch / Tagline
Slippage-aware Solana long-tail DEX screener with global DEX search, 4-point AMM slippage depth curves, CoinGecko Pro hourly OHLCV + live swap tape, and Jupiter Swap V1 + Solana Mainnet RPC simulation.

### 3. Track
Trading & Financial Markets

### 4. Problem Statement
Traders discovering emerging and long-tail Solana tokens often rely on raw 24h price-change leaderboards that ignore pool depth relative to actual order size. Submitting a 1–25 SOL swap into a shallow pool can incur massive constant-product price impact, while brand-new or low-liquidity pools hide severe dilution (`Low Liq/FDV`), wash-trading churn (`Vol/Liq > 25x`), one-sided sell pressure, or failing onchain routes.

### 5. Solution & How It Works
**TailScreener** unifies global discovery, multi-size slippage modeling, live pool charting, and verified DEX execution in one terminal (`https://tailscreener.vercel.app` / local port `3004`):
1. **Global Solana DEX Search & Pool Feeds (`GET /api/screener`)**: Streams Solana **Trending Pools (`1h`)**, **New Pools**, and **Global DEX Search (`?q=...`)** via `CoinGeckoAnalystClient` (`/onchain/networks/solana/trending_pools`, `/new_pools`, and `/onchain/search/pools`), enriched with live Wrapped SOL (`So11111111111111111111111111111111111111112`) USD pricing.
2. **4-Point AMM Slippage Depth Curve (`0.25 | 1 | 5 | 25 SOL`) (`src/lib/screener-math.ts`)**: Computes constant-product AMM slippage across four order sizes (`impactCurve`) alongside active `estimatedImpactPct`:
   $$\text{impact} \approx \frac{\text{tradeUsd}}{\frac{\text{reserveUsd}}{2} + \text{tradeUsd}} \times 100$$
3. **CoinGecko Pro Hourly OHLCV Chart & Live DEX Swap Tape (`GET /api/pool/[pool]`)**: Selecting any pool concurrently fetches up to 36 hourly OHLCV candles (`/onchain/networks/solana/pools/{pool}/ohlcv/hour`, rendered via `OhlcvChart.tsx`) and the 10 most recent onchain DEX swaps (`/onchain/networks/solana/pools/{pool}/trades`) with maker addresses and Solscan transaction links.
4. **Deterministic Pulse Score & Pre-Trade Risk Guard (`src/lib/risk-scoring.ts`)**: Computes a transparent `0–100` `pulseScore`, assigns a `riskTier` (`LOW`, `MODERATE`, `ELEVATED`, `EXTREME`), computes `1h` buy/sell ratio (`buys1h / max(1, sells1h)`), and surfaces explainable risk flags.
5. **Jupiter Swap V1 Router, Decimals, RPC Simulation & Wallet Signing (`POST /api/quote`)**: Validates mint, `outputDecimals`, SOL amount (`0 < amountSol <= 100`), and slippage tolerance (`0.5%`, `1.5%`, `3.0%` presets; `10–2000 bps` server range); calculates human-readable `outAmountUi`; compiles a Jupiter Swap V1 transaction; runs `simulateBase64Transaction` against Solana Mainnet RPC (`simulateTransaction`) to report **Compute Units (`unitsConsumed`)** and execution status; and signs/broadcasts via Phantom or Solflare `@solana/web3.js` `VersionedTransaction`.

### 6. CoinGecko API Integration Details
- **Server-side only (`src/lib/coingecko-analyst.ts`)**: `COINGECKO_API_KEY` is never exposed to client bundles. Supports both `COINGECKO_API_TIER=pro` (`https://pro-api.coingecko.com/api/v3` + `x-cg-pro-api-key`) and `demo` (`https://api.coingecko.com/api/v3` + `x-cg-demo-api-key`).
- **Endpoints actively called**:
  - `GET /key` (header badge via `/api/health` showing plan and live remaining monthly credits)
  - `GET /onchain/networks/solana/trending_pools` (`include=base_token,quote_token,dex`, `duration=1h`)
  - `GET /onchain/networks/solana/new_pools` (`include=base_token,quote_token,dex`)
  - `GET /onchain/search/pools` (`network=solana`, `include=base_token,quote_token,dex`)
  - `GET /onchain/networks/solana/tokens/multi/{addresses}` (live SOL/USD price for trade-size USD conversion)
  - `GET /onchain/networks/solana/pools/{pool}/ohlcv/hour` (`aggregate=1`, `limit=36`)
  - `GET /onchain/networks/solana/pools/{pool}/trades` (last 10 onchain fills for the live DEX swap tape)
- Includes in-memory TTL caching (`20s–60s`) and automatic backoff retry on HTTP `429`.

### 7. Solana, Jupiter & Framework Stack
- **Jupiter Swap V1 API**: Server-side proxy at `/api/quote` hits `https://lite-api.jup.ag/swap/v1/quote` and `/swap` by default, and automatically upgrades to `https://api.jup.ag/swap/v1` with `x-api-key` when `JUPITER_API_KEY` is set (`wrapAndUnwrapSol: true`, `dynamicComputeUnitLimit: true`).
- **Solana Execution & VM Simulation**: `@solana/web3.js` (`^1.98.0`, `VersionedTransaction.deserialize`), Solana Mainnet RPC `simulateTransaction` (`sigVerify: false`, `replaceRecentBlockhash: true`), and injected browser wallet support (`window.phantom.solana`, `window.solflare`, `window.solana`) with Solscan receipt links.
- **Framework**: Next.js `^15.5.9` (App Router), React `^19.3.1`, TypeScript `5.7.3`.
- **Address Validation**: Base58 Solana public key validation in `src/lib/solana-onchain.ts` before any pool telemetry, quote, or swap call.

### 8. How to Run & Test Locally
```bash
npm install
cp .env.example .env.local   # Add COINGECKO_API_KEY
npm test                     # Runs node --experimental-strip-types --test tests/*.test.ts (2/2 passing)
npm run dev                  # Serves TailScreener at http://localhost:3004
```

---

## Timed 2m45s Demo Video Script (0:00 – 2:45)

**Target Runtime:** 2 minutes 45 seconds (`165s`)  
**Recording Resolution:** 1920x1080, browser open to `https://tailscreener.vercel.app` (or `http://localhost:3004`), terminal ready in background for `npm test`.

| Timecode | Visual / On-Screen Action | Spoken Narration |
| :--- | :--- | :--- |
| **0:00 – 0:20** | Show `https://tailscreener.vercel.app` loaded cleanly. Hover over the **TailScreener** header, **Trading & Markets** badge, and the live green **CoinGecko Pro · remaining credits** pill in the top-right. | "Hi everyone, this is **TailScreener**—a slippage-aware Solana long-tail DEX screener, OHLCV execution desk, and Jupiter Swap V1 router built with the CoinGecko Analyst API. Up top, `/api/health` verifies our server-side CoinGecko Pro key and displays live remaining monthly credits." |
| **0:20 – 0:45** | Type a ticker (e.g. `BONK` or `WIF`) into the search bar and click **Screen** (`?q=...`), then clear back to **Trending** and **New Pools**. Point out the columns: `Pair`, `Price / 24h`, `Liquidity`, `Est. Impact`, `1h B/S`, and `Pulse`. | "Traders can search any Solana token globally via `/api/screener?q=...` or toggle between 1-hour **Trending** and **New Pools**. Every row pairs CoinGecko pool liquidity and 1-hour buy/sell ratio with our deterministic 0-to-100 **Pulse Score**." |
| **0:45 – 1:15** | Click the trade-size selector buttons (`0.25 SOL` → `1 SOL` → `5 SOL` → `25 SOL`) and inspect the **AMM Slippage Depth Curve** 4-point matrix on the right. Switch the liquidity filter to `≥ $50K`. | "Clicking `0.25`, `1`, `5`, or `25 SOL` recalculates constant-product AMM slippage in real time using live Wrapped SOL pricing from CoinGecko. On the right, our **4-Point AMM Slippage Depth Curve** shows expected price impact across all four sizes at a glance so shallow pools turn amber or rose before you trade." |
| **1:15 – 1:45** | Select a pool row and point to the **CoinGecko Pro Hourly OHLCV Chart** (`OhlcvChart`), the **Pre-Trade Risk Guard** warnings (if thin/new), and the **Live DEX Swap Tape** (`BUY` / `SELL` fills with Solscan links) below. | "Selecting any pool loads `/api/pool/[pool]`—pulling 36 hourly OHLCV candles from CoinGecko Pro alongside a **Live DEX Swap Tape** of recent onchain fills and our **Pre-Trade Risk Guard**." |
| **1:45 – 2:20** | Set **Max Slippage Tolerance** to `1.5%` and click **Route & Simulate Swap**. Point out human-readable **Expected Output** (with token decimals), **Jupiter Price Impact**, **Route Hops**, **Mainnet RPC Simulation (`PASS · ... CU`)**, and **Sign & Swap** (`VersionedTransaction`). | "Clicking **Route & Simulate Swap** queries Jupiter Swap V1 `/quote` with exact token decimals for human-readable output, compiles a swap transaction, and runs `simulateTransaction` on Solana Mainnet RPC to report real Compute Units—even before connecting Phantom or Solflare to **Sign & Swap**." |
| **2:20 – 2:45** | Briefly switch to the terminal window, run `npm test` showing both unit tests passing in `tests/screener.test.ts`, then cut back to `TailScreener`. | "Under the hood, it's clean Next.js 15, TypeScript, and deterministic math covered by unit tests in `tests/screener.test.ts`—all passing with `npm test`. That's **TailScreener**: CoinGecko Analyst intelligence, slippage curves, and verified Solana execution in one terminal. Thanks for watching!" |
