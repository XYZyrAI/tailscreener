import { computePoolSignal, type LongTailSignal } from './risk-scoring.ts';
import type { EnrichedSolanaPool } from './coingecko-analyst.ts';

export interface SlippageCurvePoint {
  sizeSol: number;
  impactPct: number;
}

export interface ScreenedPool extends EnrichedSolanaPool {
  signal: LongTailSignal;
  /** Estimated AMM price impact % for the active trade USD size */
  estimatedImpactPct: number;
  /** Multi-size slippage curve (0.25, 1, 5, 25 SOL) */
  impactCurve: SlippageCurvePoint[];
  /** Buy-to-sell ratio (1h) */
  buySellRatio1h: number;
}

/**
 * Constant-product AMM slippage approximation:
 * impact ≈ tradeUsd / (reserveUsd / 2 + tradeUsd) * 100
 */
export function estimateAmmPriceImpactPct(
  tradeUsd: number,
  reserveUsd: number
): number {
  if (!Number.isFinite(tradeUsd) || tradeUsd <= 0) return 0;
  if (!Number.isFinite(reserveUsd) || reserveUsd <= 0) return 100;
  const sideDepth = reserveUsd / 2;
  const impact = (tradeUsd / (sideDepth + tradeUsd)) * 100;
  return Number(Math.min(100, impact).toFixed(2));
}

const CURVE_SIZES_SOL = [0.25, 1, 5, 25];

export function screenPoolsForTradeSize(
  pools: EnrichedSolanaPool[],
  tradeUsd: number,
  solPriceUsd = 150
): ScreenedPool[] {
  const unitSolUsd = solPriceUsd > 0 ? solPriceUsd : 150;
  return pools.map((pool) => {
    const signal = computePoolSignal(pool);
    const estimatedImpactPct = estimateAmmPriceImpactPct(tradeUsd, pool.reserveUsd);
    const impactCurve = CURVE_SIZES_SOL.map((sizeSol) => ({
      sizeSol,
      impactPct: estimateAmmPriceImpactPct(sizeSol * unitSolUsd, pool.reserveUsd),
    }));
    const sells = Math.max(1, pool.sells1h);
    const buySellRatio1h = Number((pool.buys1h / sells).toFixed(2));
    return {
      ...pool,
      signal,
      estimatedImpactPct,
      impactCurve,
      buySellRatio1h,
    };
  });
}
