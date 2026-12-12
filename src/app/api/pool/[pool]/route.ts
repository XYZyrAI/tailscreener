import { NextRequest, NextResponse } from 'next/server';
import {
  CoinGeckoAnalystClient,
  CoinGeckoApiError,
} from '@/lib/coingecko-analyst';
import { isValidSolanaAddress } from '@/lib/solana-onchain';

export const dynamic = 'force-dynamic';

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ pool: string }> }
) {
  const { pool } = await context.params;
  if (!isValidSolanaAddress(pool)) {
    return NextResponse.json(
      { error: 'Invalid Solana pool address.' },
      { status: 400 }
    );
  }

  const client = new CoinGeckoAnalystClient();
  try {
    const [ohlcv, trades] = await Promise.all([
      client.getSolanaPoolOhlcv(pool, 'hour', 36).catch(() => []),
      client.getSolanaPoolTrades(pool, 10).catch(() => []),
    ]);
    return NextResponse.json({ pool, ohlcv, trades });
  } catch (error) {
    if (error instanceof CoinGeckoApiError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status }
      );
    }
    return NextResponse.json(
      { error: 'Failed to load pool telemetry.' },
      { status: 500 }
    );
  }
}
