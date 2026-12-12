import assert from 'node:assert/strict';
import test from 'node:test';
import {
  estimateAmmPriceImpactPct,
  screenPoolsForTradeSize,
} from '../src/lib/screener-math.ts';

test('estimateAmmPriceImpactPct scales inversely with pool reserve depth', () => {
  const lowImpact = estimateAmmPriceImpactPct(200, 500_000);
  const highImpact = estimateAmmPriceImpactPct(2_000, 4_000);
  assert.ok(lowImpact < 0.2);
  assert.ok(highImpact >= 50);
});

test('screenPoolsForTradeSize attaches impact and buy/sell ratio', () => {
  const result = screenPoolsForTradeSize(
    [
      {
        id: 'p1',
        poolAddress: 'Pool1',
        name: 'TAIL / SOL',
        dexName: 'Raydium',
        baseTokenAddress: 'Mint1',
        baseTokenSymbol: 'TAIL',
        baseTokenName: 'Tail',
        baseTokenImage: null,
        coingeckoCoinId: null,
        priceUsd: 0.1,
        fdvUsd: 1_000_000,
        marketCapUsd: null,
        reserveUsd: 100_000,
        volume24hUsd: 250_000,
        volume1hUsd: 25_000,
        priceChange1hPct: 5,
        priceChange24hPct: 12,
        buys24h: 300,
        sells24h: 200,
        buys1h: 40,
        sells1h: 20,
        poolCreatedAt: null,
        ageHours: 48,
      },
    ],
    200
  );

  assert.equal(result.length, 1);
  assert.equal(result[0].buySellRatio1h, 2);
  assert.ok(result[0].estimatedImpactPct < 1);
});
