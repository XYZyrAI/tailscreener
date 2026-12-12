import { NextRequest, NextResponse } from 'next/server';
import {
  CoinGeckoAnalystClient,
  CoinGeckoApiError,
} from '@/lib/coingecko-analyst';
import { screenPoolsForTradeSize } from '@/lib/screener-math';
import { WRAPPED_SOL_MINT } from '@/lib/solana-onchain';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const feed = searchParams.get('feed') === 'new' ? 'new' : 'trending';
  const tradeSol = Math.max(0.05, Number(searchParams.get('tradeSol') ?? '1'));
  const client = new CoinGeckoAnalystClient();

  try {
    const [pools, solMulti] = await Promise.all([
      feed === 'new'
        ? client.getSolanaNewPools(1)
        : client.getSolanaTrendingPools('1h', 1),
      client.getSolanaTokensMulti([WRAPPED_SOL_MINT]).catch(() => []),
    ]);

    const solPriceUsd = Number(solMulti[0]?.price_usd ?? 180);
    const tradeUsd = tradeSol * (solPriceUsd > 0 ? solPriceUsd : 180);
    const screened = screenPoolsForTradeSize(pools, tradeUsd);

    return NextResponse.json({
      feed,
      tradeSol,
      solPriceUsd,
      tradeUsd,
      fetchedAt: new Date().toISOString(),
      pools: screened,
    });
  } catch (error) {
    if (error instanceof CoinGeckoApiError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status }
      );
    }
    return NextResponse.json(
      { error: 'Failed to load TailScreener pools.' },
      { status: 500 }
    );
  }
}
