# TailScreener — Hackathon Submission Notes

**Hackathon:** Long Tail: CoinGecko x Superteam Solana Hackathon  
**Track:** Trading & Financial Markets  
**Project Name:** TailScreener  

---

## Superteam Earn Form Answers

### 1. Project Name
`TailScreener`

### 2. One-Line Pitch / Tagline
Slippage-aware Solana long-tail DEX screener and Jupiter Swap V1 router powered by the CoinGecko Analyst API.

### 3. Track
Trading & Financial Markets

### 4. Problem Statement
Traders discovering emerging and long-tail Solana tokens often rely on raw 24h price-change leaderboards that ignore pool depth relative to actual order size. Submitting even a 1–10 SOL swap into a shallow pool can incur massive constant-product price impact, while brand-new or low-liquidity pools hide severe dilution (`Low Liq/FDV`), wash-trading churn (`Vol/Liq > 25x`), or one-sided sell pressure.

### 5. Solution & How It Works
**TailScreener** unifies discovery, pre-trade execution risk modeling, and live DEX routing in a single terminal on port `3004`:
1. **CoinGecko Analyst Onchain Discovery (`GET /api/screener`)**: Streams Solana **Trending Pools (`1h`)** and **New Pools** via `CoinGeckoAnalystClient` (`/onchain/networks/solana/trending_pools` and `/onchain/networks/solana/new_pools`), enriched with live Wrapped SOL (`So11111111111111111111111111111111111111112`) pricing via `/onchain/networks/solana/tokens/multi/{addresses}`.
2. **Trade-Size AMM Impact Estimation (`src/lib/screener-math.ts`)**: Converts the user's selected SOL trade size (`0.25`, `1`, `5`, or `10 SOL`) into USD and calculates expected constant-product AMM slippage:
   $$\text{impact} \approx \frac{\text{tradeUsd}}{\frac{\text{reserveUsd}}{2} + \text{tradeUsd}} \times 100$$
3. **Deterministic Pulse Score & Pre-Trade Risk Guard (`src/lib/risk-scoring.ts`)**: Computes a transparent `0–100` `pulseScore`, assigns a `riskTier` (`LOW`, `MODERATE`, `ELEVATED`, `EXTREME`), computes `1h` buy/sell ratio (`buys1h / max(1, sells1h)`), and surfaces explainable warnings (thin liquidity `<$15k` / `<$5k`, low Liq/FDV `<2%`, extreme Vol/Liq churn, heavy 1h sell pressure, brand-new `<1h` pools).
4. **Jupiter Swap V1 Slippage Router (`POST /api/quote`)**: Validates mint and SOL amount (`0 < amountSol <= 100`), clamps slippage tolerance (`0.5%`, `1.5%`, `3.0%` presets; `10–2000 bps` server range), queries `https://lite-api.jup.ag/swap/v1/quote` by default (automatically upgrading to `https://api.jup.ag/swap/v1/quote` with `x-api-key` when `JUPITER_API_KEY` is set) for exact `priceImpactPct` and `routePlan` DEX hops, optionally builds a serialized `swapTransaction` via `/swap`, and provides a one-click `Execute on Jupiter` link.

### 6. CoinGecko API Integration Details
- **Server-side only (`src/lib/coingecko-analyst.ts`)**: `COINGECKO_API_KEY` is never exposed to client bundles. Supports both `COINGECKO_API_TIER=pro` (`https://pro-api.coingecko.com/api/v3` + `x-cg-pro-api-key`) and `demo` (`https://api.coingecko.com/api/v3` + `x-cg-demo-api-key`).
- **Endpoints actively called**:
  - `GET /key` (header badge via `/api/health` showing plan and live remaining monthly credits)
  - `GET /onchain/networks/solana/trending_pools` (`include=base_token,quote_token,dex`, `duration=1h`)
  - `GET /onchain/networks/solana/new_pools` (`include=base_token,quote_token,dex`)
  - `GET /onchain/networks/solana/tokens/multi/{addresses}` (live SOL/USD price for trade-size USD conversion)
- Includes in-memory TTL caching (`25s–60s`) and automatic backoff retry on HTTP `429`.

### 7. Solana, Jupiter & Framework Stack
- **Jupiter Swap V1 API**: Server-side proxy at `/api/quote` hits `https://lite-api.jup.ag/swap/v1/quote` and `/swap` by default, and automatically upgrades to `https://api.jup.ag/swap/v1` with `x-api-key` when `JUPITER_API_KEY` is set (`wrapAndUnwrapSol: true`, `dynamicComputeUnitLimit: true`).
- **Framework**: Next.js `15.5.7` (App Router, patched against CVE-2025-66478 for Vercel deployment), React `19.0.1`, TypeScript `5.7.3`.
- **Wallet Support**: Connects to injected Solana browser wallets (`window.phantom.solana`, `window.solflare`, `window.solana`) in `ScreenerTerminal.tsx` to attach `userPublicKey` for swap transaction construction.
- **Address Validation**: Base58 Solana public key validation in `src/lib/solana-onchain.ts` before any quote or swap call.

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
**Recording Resolution:** 1920x1080, browser open to `http://localhost:3004`, terminal ready in background for `npm test`.

| Timecode | Visual / On-Screen Action | Spoken Narration |
| :--- | :--- | :--- |
| **0:00 – 0:20** | Show `http://localhost:3004` loaded cleanly. Hover over the **TailScreener** header, the **Trading & Markets** badge, and the live green **CoinGecko Pro · remaining credits** pill in the top-right. | "Hi everyone, this is **TailScreener**—a slippage-aware Solana long-tail DEX screener and Jupiter Swap V1 router built with the CoinGecko Analyst API. Up top, our `/api/health` route verifies our server-side CoinGecko Pro key and displays live remaining monthly credits without ever exposing credentials to the browser." |
| **0:20 – 0:45** | Scroll down the **Trending Pools** table. Point out the columns: `Pair` (base symbol, DEX name, shortened mint), `Price / 24h`, `Liquidity` + `Vol`, `Est. Impact`, `1h B/S`, and `Pulse`. | "Most token screeners sort purely by 24-hour price hype. In long-tail Solana pools, that hides execution risk. TailScreener streams Solana `trending_pools` from CoinGecko Onchain and evaluates every pool across liquidity depth, 1-hour buy/sell orderflow, and a deterministic 0-to-100 **Pulse Score**." |
| **0:45 – 1:15** | Click the trade-size selector buttons from `0.25 SOL` → `1 SOL` → `5 SOL` → `10 SOL`. Watch the `Est. Impact` column update dynamically from green (`<1.5%`) to amber (`≥1.5%`) or rose (`≥5%`). Then change the liquidity dropdown from `Any Liquidity` to `Liq ≥ $50K`. | "Watch what happens when we change our order size from `0.25 SOL` up to `5` and `10 SOL`. TailScreener fetches live Wrapped SOL USD pricing from CoinGecko's multi-token endpoint and runs our constant-product AMM impact formula—`tradeUsd / (reserveUsd / 2 + tradeUsd)`—so shallow pools immediately turn amber or red before you ever sign a transaction. We can also filter out thin pools with the `Liq ≥ $50K` threshold." |
| **1:15 – 1:40** | Click the **New Pools** tab (`new_pools` feed). Click a newly launched or lower-liquidity pool row so the right-hand **Jupiter Swap V1 Slippage Router** panel populates and displays the amber **Pre-Trade Risk Guard** box. | "Switching to **New Pools** queries CoinGecko's `new_pools` endpoint for fresh Solana launches. Selecting a lower-depth pool triggers our **Pre-Trade Risk Guard** on the right—flagging exact deterministic risks like thin liquidity, low Liquidity-to-FDV ratio, extreme Vol/Liq churn, or brand-new pool age." |
| **1:40 – 2:15** | Switch back to **Trending Pools** and click a healthy pool. Click **Connect Wallet** (Phantom/Solflare) in the header to show the connected address badge. Select `1.5%` (150 bps) under **Max Slippage Tolerance** and click **Get Live Quote**. Show the live `Jupiter Price Impact`, `Route Hops` (e.g., `Raydium → Orca`), and hover over **Execute on Jupiter**. | "Now let's pick a deeper trending pool, connect our Solana wallet, set max slippage tolerance to `1.5%`, and hit **Get Live Quote**. Our `/api/quote` route validates the mint, converts SOL to lamports, queries Jupiter Swap V1 `/quote` for exact price impact and multi-hop DEX routing, and calls `/swap` with our connected public key to prepare the transaction—or jump straight into **Execute on Jupiter**." |
| **2:15 – 2:45** | Briefly switch to the terminal window, run `npm test` showing both unit tests passing in `tests/screener.test.ts`, then cut back to the `TailScreener` UI. | "Under the hood, the entire project is clean Next.js 15 (15.5.7), TypeScript, and deterministic math covered by unit tests in `tests/screener.test.ts`—all passing with `npm test`. That's **TailScreener**: CoinGecko Analyst data, transparent slippage math, and Jupiter Swap V1 execution in one fast terminal. Thanks for watching!" |
