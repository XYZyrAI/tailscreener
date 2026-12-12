import { NextRequest, NextResponse } from 'next/server';
import {
  isValidSolanaAddress,
  simulateBase64Transaction,
  type SolanaSimulationResult,
  WRAPPED_SOL_MINT,
} from '@/lib/solana-onchain';

export const dynamic = 'force-dynamic';

const SIMULATION_REFERENCE_PAYER =
  '86xCnPeV69n6t3DnyGvkKobf9FdN2H9oiVDdaMpo2MMY';

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as {
      outputMint?: string;
      outputDecimals?: number;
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

    const decimals =
      typeof body.outputDecimals === 'number' &&
      body.outputDecimals >= 0 &&
      body.outputDecimals <= 18
        ? body.outputDecimals
        : 6;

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

    const hasConnectedWallet =
      Boolean(body.userPublicKey) && isValidSolanaAddress(body.userPublicKey!);
    const payerForBuild = hasConnectedWallet
      ? body.userPublicKey!
      : SIMULATION_REFERENCE_PAYER;

    let swapTransaction: string | null = null;
    let simulation: SolanaSimulationResult | null = null;

    const swapRes = await fetch(`${jupBase}/swap`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(jupApiKey ? { 'x-api-key': jupApiKey } : {}),
      },
      body: JSON.stringify({
        quoteResponse: quote,
        userPublicKey: payerForBuild,
        wrapAndUnwrapSol: true,
        dynamicComputeUnitLimit: true,
      }),
      cache: 'no-store',
    });

    if (swapRes.ok) {
      const swapJson = (await swapRes.json()) as { swapTransaction?: string };
      const builtTx = swapJson.swapTransaction ?? null;
      if (builtTx) {
        simulation = await simulateBase64Transaction(builtTx).catch(() => null);
        // Only return signable tx to client when built for the user's actual connected wallet
        if (hasConnectedWallet) {
          swapTransaction = builtTx;
        }
      }
    }

    const routeLabels = (quote.routePlan ?? [])
      .map((r) => r.swapInfo?.label)
      .filter(Boolean);

    const outRaw = Number(quote.outAmount ?? 0);
    const outAmountUi = Number.isFinite(outRaw)
      ? outRaw / Math.pow(10, decimals)
      : 0;

    return NextResponse.json({
      outputMint,
      amountSol,
      slippageBps,
      outAmountRaw: quote.outAmount ?? '0',
      outAmountUi,
      outputDecimals: decimals,
      priceImpactPct: Number(quote.priceImpactPct ?? 0),
      routeLabels,
      swapTransaction,
      simulation,
      jupiterUrl: `https://jup.ag/swap/SOL-${outputMint}`,
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Quote error' },
      { status: 500 }
    );
  }
}
