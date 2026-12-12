'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowRightLeft,
  CandlestickChart,
  ExternalLink,
  Flame,
  Loader2,
  Radio,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Wallet,
} from 'lucide-react';
import type { ScreenedPool } from '@/lib/screener-math';
import { formatPct, formatUsd, shortenAddress } from '@/lib/format';

interface ScreenerResponse {
  feed: 'trending' | 'new';
  tradeSol: number;
  solPriceUsd: number;
  tradeUsd: number;
  fetchedAt: string;
  pools: ScreenedPool[];
  error?: string;
}

interface QuoteResult {
  outputMint: string;
  amountSol: number;
  slippageBps: number;
  outAmountRaw: string;
  priceImpactPct: number;
  routeLabels: string[];
  swapTransaction: string | null;
  jupiterUrl: string;
  error?: string;
}

interface HealthResponse {
  configured: boolean;
  plan?: string;
  remainingCredits?: number;
}

interface InjectedSolanaProvider {
  connect: () => Promise<{ publicKey: { toString: () => string } }>;
  publicKey?: { toString: () => string };
}

declare global {
  interface Window {
    phantom?: { solana?: InjectedSolanaProvider };
    solflare?: InjectedSolanaProvider;
    solana?: InjectedSolanaProvider;
  }
}

export function ScreenerTerminal() {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [feed, setFeed] = useState<'trending' | 'new'>('trending');
  const [tradeSol, setTradeSol] = useState<number>(1);
  const [slippageBps, setSlippageBps] = useState<number>(150);
  const [minLiquidityUsd, setMinLiquidityUsd] = useState<number>(0);

  const [data, setData] = useState<ScreenerResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedPool, setSelectedPool] = useState<ScreenedPool | null>(null);
  const [walletAddress, setWalletAddress] = useState<string | null>(null);
  const [quote, setQuote] = useState<QuoteResult | null>(null);
  const [quoting, setQuoting] = useState(false);
  const [quoteError, setQuoteError] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/health')
      .then((r) => r.json() as Promise<HealthResponse>)
      .then(setHealth)
      .catch(() => setHealth({ configured: false }));
  }, []);

  const loadScreener = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/screener?feed=${feed}&tradeSol=${tradeSol}`);
      const json = (await res.json()) as ScreenerResponse;
      if (!res.ok) throw new Error(json.error ?? `Request failed (${res.status})`);
      setData(json);
      if (!selectedPool && json.pools[0]) {
        setSelectedPool(json.pools[0]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load screener.');
    } finally {
      setLoading(false);
    }
  }, [feed, tradeSol, selectedPool]);

  useEffect(() => {
    loadScreener();
  }, [loadScreener]);

  const connectWallet = async () => {
    const provider =
      window.phantom?.solana ?? window.solflare ?? window.solana ?? null;
    if (!provider) return;
    try {
      const res = await provider.connect();
      const pubkey = res?.publicKey?.toString() ?? provider.publicKey?.toString();
      if (pubkey) setWalletAddress(pubkey);
    } catch {
      // canceled
    }
  };

  const fetchJupiterQuote = async (pool: ScreenedPool) => {
    setSelectedPool(pool);
    setQuoting(true);
    setQuoteError(null);
    setQuote(null);
    try {
      const res = await fetch('/api/quote', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          outputMint: pool.baseTokenAddress,
          amountSol: tradeSol,
          slippageBps,
          userPublicKey: walletAddress ?? undefined,
        }),
      });
      const json = (await res.json()) as QuoteResult;
      if (!res.ok) throw new Error(json.error ?? `Quote failed (${res.status})`);
      setQuote(json);
    } catch (err) {
      setQuoteError(err instanceof Error ? err.message : 'Quote unavailable');
    } finally {
      setQuoting(false);
    }
  };

  const visiblePools = useMemo(() => {
    return (data?.pools ?? []).filter((p) => p.reserveUsd >= minLiquidityUsd);
  }, [data, minLiquidityUsd]);

  return (
    <div className="min-h-screen pb-16">
      <header className="sticky top-0 z-30 border-b border-borderline/80 bg-obsidian/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-solana-green to-gecko text-obsidian shadow-lg">
              <CandlestickChart className="h-6 w-6 stroke-[2.3]" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-lg font-extrabold text-white">TailScreener</h1>
                <span className="rounded-md border border-gecko/40 bg-gecko/10 px-2 py-0.5 font-mono text-[11px] font-semibold text-gecko">
                  Trading &amp; Markets
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Slippage-Aware Solana Long-Tail Screener · CoinGecko Pro + Jupiter Swap V1 Router
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div
              className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium ${
                health?.configured
                  ? 'border-gecko/40 bg-gecko/10 text-gecko'
                  : 'border-amber-500/40 bg-amber-500/10 text-amber-200'
              }`}
            >
              <Radio className="h-3.5 w-3.5 animate-pulse" />
              {health?.configured ? (
                <span className="font-mono">
                  {health.plan ?? 'CoinGecko Pro'} ·{' '}
                  {health.remainingCredits?.toLocaleString() ?? 'Live'} credits
                </span>
              ) : (
                <span>Add COINGECKO_API_KEY in .env.local</span>
              )}
            </div>

            {walletAddress ? (
              <button
                onClick={() => setWalletAddress(null)}
                className="inline-flex items-center gap-2 rounded-xl border border-solana-green/40 bg-solana-green/10 px-3.5 py-2 font-mono text-xs font-semibold text-solana-green"
              >
                <Wallet className="h-4 w-4" />
                {shortenAddress(walletAddress, 4)}
              </button>
            ) : (
              <button
                onClick={connectWallet}
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-solana-purple to-solana-green px-4 py-2 text-xs font-bold text-obsidian hover:brightness-110"
              >
                <Wallet className="h-4 w-4" /> Connect Wallet
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto grid max-w-7xl gap-6 px-4 pt-6 sm:px-6 lg:grid-cols-12">
        {/* Screener Table */}
        <section className="space-y-4 lg:col-span-8">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-borderline bg-surface p-4">
            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={() => setFeed('trending')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold ${
                  feed === 'trending'
                    ? 'bg-solana-green text-obsidian'
                    : 'border border-borderline bg-panel text-slate-300'
                }`}
              >
                <Flame className="h-3.5 w-3.5" /> Trending Pools
              </button>
              <button
                onClick={() => setFeed('new')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold ${
                  feed === 'new'
                    ? 'bg-solana-purple text-white'
                    : 'border border-borderline bg-panel text-slate-300'
                }`}
              >
                <Sparkles className="h-3.5 w-3.5" /> New Pools
              </button>
              <button
                onClick={loadScreener}
                className="rounded-lg border border-borderline bg-panel p-1.5 text-slate-300 hover:text-white"
                aria-label="Refresh screener"
              >
                <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="text-slate-400">Size:</span>
              {[0.25, 1, 5, 10].map((sz) => (
                <button
                  key={sz}
                  onClick={() => setTradeSol(sz)}
                  className={`rounded-md px-2.5 py-1 font-mono font-semibold ${
                    tradeSol === sz
                      ? 'bg-solana-green/20 text-solana-green'
                      : 'bg-obsidian text-slate-400 hover:text-white'
                  }`}
                >
                  {sz} SOL
                </button>
              ))}
              <select
                value={minLiquidityUsd}
                onChange={(e) => setMinLiquidityUsd(Number(e.target.value))}
                className="rounded-lg border border-borderline bg-obsidian px-2.5 py-1 text-xs text-slate-200"
              >
                <option value={0}>Any Liquidity</option>
                <option value={10000}>Liq ≥ $10K</option>
                <option value={50000}>Liq ≥ $50K</option>
                <option value={250000}>Liq ≥ $250K</option>
              </select>
            </div>
          </div>

          {error && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-4 text-sm text-rose-200">
              {error}
            </div>
          )}

          <div className="overflow-hidden rounded-2xl border border-borderline bg-surface">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs sm:text-sm">
                <thead className="border-b border-borderline bg-panel/80 text-xs uppercase text-slate-400">
                  <tr>
                    <th className="px-4 py-3">Pair</th>
                    <th className="px-3 py-3 text-right">Price / 24h</th>
                    <th className="px-3 py-3 text-right">Liquidity</th>
                    <th className="px-3 py-3 text-right">Est. Impact ({tradeSol} SOL)</th>
                    <th className="px-3 py-3 text-right">1h B/S</th>
                    <th className="px-3 py-3 text-right">Pulse</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-borderline/60">
                  {visiblePools.map((p) => {
                    const active = selectedPool?.poolAddress === p.poolAddress;
                    return (
                      <tr
                        key={p.id}
                        onClick={() => fetchJupiterQuote(p)}
                        className={`cursor-pointer transition ${
                          active ? 'bg-solana-green/10' : 'hover:bg-panel/70'
                        }`}
                      >
                        <td className="px-4 py-3">
                          <div className="font-bold text-white">{p.baseTokenSymbol}</div>
                          <div className="font-mono text-[11px] text-slate-400">
                            {p.dexName} · {shortenAddress(p.baseTokenAddress, 4)}
                          </div>
                        </td>
                        <td className="px-3 py-3 text-right font-mono tabular-nums">
                          <div className="text-white">{formatUsd(p.priceUsd)}</div>
                          <div
                            className={
                              p.priceChange24hPct >= 0
                                ? 'text-solana-green'
                                : 'text-rose-400'
                            }
                          >
                            {formatPct(p.priceChange24hPct)}
                          </div>
                        </td>
                        <td className="px-3 py-3 text-right font-mono tabular-nums">
                          <div className="text-slate-100">{formatUsd(p.reserveUsd)}</div>
                          <div className="text-[11px] text-slate-400">
                            Vol {formatUsd(p.volume24hUsd)}
                          </div>
                        </td>
                        <td className="px-3 py-3 text-right font-mono font-bold tabular-nums">
                          <span
                            className={
                              p.estimatedImpactPct >= 5
                                ? 'text-rose-400'
                                : p.estimatedImpactPct >= 1.5
                                  ? 'text-amber-300'
                                  : 'text-solana-green'
                            }
                          >
                            ~{p.estimatedImpactPct}%
                          </span>
                        </td>
                        <td className="px-3 py-3 text-right font-mono tabular-nums">
                          <span className="text-slate-200">{p.buySellRatio1h}x</span>
                        </td>
                        <td className="px-3 py-3 text-right font-mono font-bold text-solana-green tabular-nums">
                          {p.signal.pulseScore}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        {/* Right Panel: Jupiter Execution & Risk Guard */}
        <aside className="space-y-4 lg:col-span-4">
          <div className="sticky top-24 rounded-2xl border border-borderline bg-surface p-5">
            <h2 className="flex items-center gap-2 text-base font-bold text-white">
              <ArrowRightLeft className="h-4 w-4 text-solana-green" />
              Jupiter Swap V1 Slippage Router
            </h2>

            {selectedPool ? (
              <div className="mt-4 space-y-4">
                <div className="rounded-xl border border-borderline bg-panel p-3.5">
                  <div className="flex items-center justify-between">
                    <span className="text-base font-extrabold text-white">
                      SOL → {selectedPool.baseTokenSymbol}
                    </span>
                    <span className="font-mono text-xs text-gecko">
                      Pulse {selectedPool.signal.pulseScore}/100
                    </span>
                  </div>
                  <div className="mt-1 font-mono text-xs text-slate-400">
                    Liq {formatUsd(selectedPool.reserveUsd)} · Est. Impact{' '}
                    <span className="text-white">~{selectedPool.estimatedImpactPct}%</span>
                  </div>
                </div>

                {selectedPool.signal.flags.length > 0 && (
                  <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-200">
                    <div className="mb-1 flex items-center gap-1.5 font-semibold">
                      <ShieldAlert className="h-4 w-4" /> Pre-Trade Risk Guard
                    </div>
                    <ul className="list-disc space-y-0.5 pl-4">
                      {selectedPool.signal.flags.map((f) => (
                        <li key={f}>{f}</li>
                      ))}
                    </ul>
                  </div>
                )}

                <div className="space-y-2">
                  <label className="block text-xs font-medium text-slate-400">
                    Max Slippage Tolerance
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    {[50, 150, 300].map((bps) => (
                      <button
                        key={bps}
                        onClick={() => setSlippageBps(bps)}
                        className={`rounded-lg py-1.5 font-mono text-xs font-semibold ${
                          slippageBps === bps
                            ? 'bg-solana-purple text-white'
                            : 'border border-borderline bg-panel text-slate-300'
                        }`}
                      >
                        {(bps / 100).toFixed(1)}%
                      </button>
                    ))}
                  </div>
                </div>

                <button
                  onClick={() => fetchJupiterQuote(selectedPool)}
                  disabled={quoting}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-solana-green px-4 py-2.5 text-sm font-bold text-obsidian hover:brightness-110 disabled:opacity-50"
                >
                  {quoting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" /> Routing Jupiter Swap V1...
                    </>
                  ) : (
                    `Get Live Quote (${tradeSol} SOL)`
                  )}
                </button>

                {quoteError && (
                  <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200">
                    {quoteError}
                  </div>
                )}

                {quote && (
                  <div className="space-y-2.5 rounded-xl border border-solana-green/40 bg-solana-green/10 p-3.5 text-xs">
                    <div className="flex justify-between">
                      <span className="text-slate-300">Jupiter Price Impact</span>
                      <span className="font-mono font-bold text-white">
                        {(quote.priceImpactPct * 100).toFixed(3)}%
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-300">Route Hops</span>
                      <span className="font-mono text-solana-green">
                        {quote.routeLabels.join(' → ') || 'Direct'}
                      </span>
                    </div>
                    <a
                      href={quote.jupiterUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-2 inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-obsidian px-3 py-2 font-semibold text-solana-green hover:bg-panel"
                    >
                      Execute on Jupiter <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  </div>
                )}
              </div>
            ) : (
              <p className="mt-3 text-xs text-slate-400">
                Click any Solana pool row on the left to inspect slippage and fetch a live Jupiter Swap V1 quote.
              </p>
            )}
          </div>
        </aside>
      </main>
    </div>
  );
}
