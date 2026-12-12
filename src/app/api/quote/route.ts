import { NextRequest, NextResponse } from 'next/server';
import { isValidSolanaAddress, WRAPPED_SOL_MINT } from '@/lib/solana-onchain';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as {
      outputMint?: string;
      amountSol?: number;
      slippageBps?: number;
      userPublicKey?: string;
    };

    const outputMint = (body.outputMint ?? '').trim();
    if (!isValidSolanaAddress(outputMint)) {
      return NextResponse.json(
        { error: 'Invalid output token mint address.' },
        { status: 400 }
      );
    }

    const amountSol = Number(body.amountSol ?? 0.5);
    if (!Number.isFinite(amountSol) || amountSol <= 0 || amountSol > 100) {
      return NextResponse.json(
        { error: 'SOL amount must be between 0.001 and 100.' },
        { status: 400 }
      );
    }

    const slippageBps = Math.min(2000, Math.max(10, Number(body.slippageBps ?? 150)));
    const lamports = Math.round(amountSol * 1_000_000_000);
    const jupApiKey = (process.env.JUPITER_API_KEY ?? '').trim();
    const jupBase = jupApiKey
      ? 'https://api.jup.ag/swap/v1'
      : 'https://lite-api.jup.ag/swap/v1';

    const quoteUrl = `${jupBase}/quote?inputMint=${WRAPPED_SOL_MINT}&outputMint=${encodeURIComponent(outputMint)}&amount=${lamports}&slippageBps=${slippageBps}`;
    const quoteRes = await fetch(quoteUrl, {
      headers: jupApiKey ? { 'x-api-key': jupApiKey } : undefined,
      cache: 'no-store',
    });

    if (!quoteRes.ok) {
      const txt = await quoteRes.text().catch(() => '');
      return NextResponse.json(
        { error: `Jupiter quote unavailable (${quoteRes.status}): ${txt.slice(0, 120)}` },
        { status: 502 }
      );
    }

    const quote = (await quoteRes.json()) as {
      outAmount?: string;
      priceImpactPct?: string;
      routePlan?: Array<{ swapInfo?: { label?: string } }>;
    };

    let swapTransaction: string | null = null;
    if (body.userPublicKey && isValidSolanaAddress(body.userPublicKey)) {
      const swapRes = await fetch(`${jupBase}/swap`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(jupApiKey ? { 'x-api-key': jupApiKey } : {}),
        },
        body: JSON.stringify({
          quoteResponse: quote,
          userPublicKey: body.userPublicKey,
          wrapAndUnwrapSol: true,
          dynamicComputeUnitLimit: true,
        }),
        cache: 'no-store',
      });
      if (swapRes.ok) {
        const swapJson = (await swapRes.json()) as { swapTransaction?: string };
        swapTransaction = swapJson.swapTransaction ?? null;
      }
    }

    const routeLabels = (quote.routePlan ?? [])
      .map((r) => r.swapInfo?.label)
      .filter(Boolean);

    return NextResponse.json({
      outputMint,
      amountSol,
      slippageBps,
      outAmountRaw: quote.outAmount ?? '0',
      priceImpactPct: Number(quote.priceImpactPct ?? 0),
      routeLabels,
      swapTransaction,
      jupiterUrl: `https://jup.ag/swap/SOL-${outputMint}`,
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Quote error' },
      { status: 500 }
    );
  }
}
