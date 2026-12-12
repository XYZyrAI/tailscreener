'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { VersionedTransaction } from '@solana/web3.js';
import {
  Activity,
  ArrowRightLeft,
  CandlestickChart,
  Cpu,
  ExternalLink,
  Flame,
  Loader2,
  Radio,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  Sparkles,
  Wallet,
  X,
} from 'lucide-react';
import type { OhlcvCandle, OnchainPoolTrade } from '@/lib/coingecko-analyst';
import type { ScreenedPool } from '@/lib/screener-math';
import type { SolanaSimulationResult } from '@/lib/solana-onchain';
import { formatPct, formatUsd, shortenAddress } from '@/lib/format';
import { OhlcvChart } from './OhlcvChart';

interface ScreenerResponse {
  feed: 'trending' | 'new' | 'search';
  query?: string | null;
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
  outAmountUi: number;
  outputDecimals: number;
  priceImpactPct: number;
  routeLabels: string[];
  swapTransaction: string | null;
  simulation: SolanaSimulationResult | null;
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
  signAndSendTransaction?: (
    tx: VersionedTransaction
  ) => Promise<{ signature: string }>;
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
  const [searchInput, setSearchInput] = useState('');
  const [activeQuery, setActiveQuery] = useState('');
  const [tradeSol, setTradeSol] = useState<number>(1);
  const [slippageBps, setSlippageBps] = useState<number>(150);
  const [minLiquidityUsd, setMinLiquidityUsd] = useState<number>(0);

  const [data, setData] = useState<ScreenerResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedPool, setSelectedPool] = useState<ScreenedPool | null>(null);
  const [poolOhlcv, setPoolOhlcv] = useState<OhlcvCandle[]>([]);
  const [poolTrades, setPoolTrades] = useState<OnchainPoolTrade[]>([]);
  const [loadingTelemetry, setLoadingTelemetry] = useState(false);

  const [walletAddress, setWalletAddress] = useState<string | null>(null);
  const [quote, setQuote] = useState<QuoteResult | null>(null);
  const [quoting, setQuoting] = useState(false);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [signing, setSigning] = useState(false);
  const [txSignature, setTxSignature] = useState<string | null>(null);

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
      const params = new URLSearchParams({
        tradeSol: String(tradeSol),
      });
      if (activeQuery) {
        params.set('q', activeQuery);
      } else {
        params.set('feed', feed);
      }
      const res = await fetch(`/api/screener?${params.toString()}`);
      const json = (await res.json()) as ScreenerResponse;
      if (!res.ok) throw new Error(json.error ?? `Request failed (${res.status})`);
      setData(json);
      if (json.pools[0]) {
        setSelectedPool((prev) =>
          prev && json.pools.some((p) => p.poolAddress === prev.poolAddress)
            ? json.pools.find((p) => p.poolAddress === prev.poolAddress)!
            : json.pools[0]
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load screener.');
    } finally {
      setLoading(false);
    }
  }, [feed, tradeSol, activeQuery]);

  useEffect(() => {
    loadScreener();
  }, [loadScreener]);

  // Load hourly OHLCV + swap tape whenever selectedPool changes
  useEffect(() => {
    if (!selectedPool?.poolAddress) return;
    let cancelled = false;
    setLoadingTelemetry(true);
    fetch(`/api/pool/${encodeURIComponent(selectedPool.poolAddress)}`)
      .then((r) => r.json() as Promise<{ ohlcv?: OhlcvCandle[]; trades?: OnchainPoolTrade[] }>)
      .then((json) => {
        if (!cancelled) {
          setPoolOhlcv(json.ohlcv ?? []);
          setPoolTrades(json.trades ?? []);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setPoolOhlcv([]);
          setPoolTrades([]);
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingTelemetry(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedPool?.poolAddress]);

  const connectWallet = async () => {
    const provider =
      window.phantom?.solana ?? window.solflare ?? window.solana ?? null;
    if (!provider) {
      setQuoteError('No Phantom/Solflare wallet found. Live Jupiter quotes & Mainnet RPC VM simulation still work without a wallet!');
      return;
    }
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
    setTxSignature(null);
    try {
      const res = await fetch('/api/quote', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          outputMint: pool.baseTokenAddress,
          outputDecimals: pool.baseTokenDecimals,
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

  const signAndExecuteSwap = async () => {
    if (!selectedPool) return;
    const provider =
      window.phantom?.solana ?? window.solflare ?? window.solana ?? null;
    if (!provider?.signAndSendTransaction) {
      setQuoteError('Connect Phantom or Solflare to sign & broadcast onchain.');
      return;
    }

    setSigning(true);
    setQuoteError(null);
    try {
      let pubkey = walletAddress;
      if (!pubkey) {
        const res = await provider.connect();
        pubkey = res?.publicKey?.toString() ?? provider.publicKey?.toString() ?? null;
        if (!pubkey) throw new Error('Wallet connection required.');
        setWalletAddress(pubkey);
      }

      // Build fresh swap tx specifically for user's connected wallet if needed
      let base64Tx = quote?.swapTransaction ?? null;
      if (!base64Tx) {
        const res = await fetch('/api/quote', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            outputMint: selectedPool.baseTokenAddress,
            outputDecimals: selectedPool.baseTokenDecimals,
            amountSol: tradeSol,
            slippageBps,
            userPublicKey: pubkey,
          }),
        });
        const fresh = (await res.json()) as QuoteResult;
        if (!res.ok || !fresh.swapTransaction) {
          throw new Error(fresh.error ?? 'Could not build wallet swap transaction.');
        }
        setQuote(fresh);
        base64Tx = fresh.swapTransaction;
      }

      const bytes = Uint8Array.from(atob(base64Tx), (c) => c.charCodeAt(0));
      const tx = VersionedTransaction.deserialize(bytes);
      const { signature } = await provider.signAndSendTransaction(tx);
      setTxSignature(signature);
    } catch (err) {
      setQuoteError(err instanceof Error ? err.message : 'Swap signing failed.');
    } finally {
      setSigning(false);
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
                Slippage-Curve DEX Screener · OHLCV &amp; Tape · Jupiter Swap V1 + Live VM Simulation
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
        {/* Screener Table + Global Search */}
        <section className="space-y-4 lg:col-span-7">
          <div className="rounded-2xl border border-borderline bg-surface p-4">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setActiveQuery(searchInput.trim());
              }}
              className="flex gap-2"
            >
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
                <input
                  type="text"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Search any Solana token ticker, name, or SPL mint..."
                  className="w-full rounded-xl border border-borderline bg-obsidian py-2 pl-9 pr-8 text-xs text-slate-100 placeholder:text-slate-500 focus:border-solana-green focus:outline-none"
                />
                {(searchInput || activeQuery) && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchInput('');
                      setActiveQuery('');
                    }}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
              <button
                type="submit"
                className="rounded-xl bg-solana-green px-4 py-2 text-xs font-bold text-obsidian hover:brightness-110"
              >
                Screen
              </button>
            </form>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  onClick={() => {
                    setActiveQuery('');
                    setSearchInput('');
                    setFeed('trending');
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold ${
                    !activeQuery && feed === 'trending'
                      ? 'bg-solana-green text-obsidian'
                      : 'border border-borderline bg-panel text-slate-300'
                  }`}
                >
                  <Flame className="h-3.5 w-3.5" /> Trending
                </button>
                <button
                  onClick={() => {
                    setActiveQuery('');
                    setSearchInput('');
                    setFeed('new');
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold ${
                    !activeQuery && feed === 'new'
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

              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <span className="text-slate-400">Size:</span>
                {[0.25, 1, 5, 25].map((sz) => (
                  <button
                    key={sz}
                    onClick={() => setTradeSol(sz)}
                    className={`rounded-md px-2 py-1 font-mono font-semibold ${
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
                  className="rounded-lg border border-borderline bg-obsidian px-2 py-1 text-xs text-slate-200"
                >
                  <option value={0}>Any Liq</option>
                  <option value={10000}>≥ $10K</option>
                  <option value={50000}>≥ $50K</option>
                  <option value={250000}>≥ $250K</option>
                </select>
              </div>
            </div>
          </div>

          {error && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-4 text-sm text-rose-200">
              {error}
            </div>
          )}

          <div className="overflow-hidden rounded-2xl border border-borderline bg-surface">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-borderline bg-panel/80 uppercase text-slate-400">
                  <tr>
                    <th className="px-3.5 py-3">Pair</th>
                    <th className="px-3.5 py-3 text-right">Price / 24h</th>
                    <th className="px-3.5 py-3 text-right">Liquidity</th>
                    <th className="px-3.5 py-3 text-right">Est. Impact ({tradeSol} SOL)</th>
                    <th className="px-3.5 py-3 text-right">1h B/S</th>
                    <th className="px-3.5 py-3 text-right">Pulse</th>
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
                        <td className="px-3.5 py-3">
                          <div className="font-bold text-white">{p.baseTokenSymbol}</div>
                          <div className="font-mono text-[11px] text-slate-400">
                            {p.dexName} · {shortenAddress(p.baseTokenAddress, 4)}
                          </div>
                        </td>
                        <td className="px-3.5 py-3 text-right font-mono tabular-nums">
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
                        <td className="px-3.5 py-3 text-right font-mono tabular-nums">
                          <div className="text-slate-100">{formatUsd(p.reserveUsd)}</div>
                          <div className="text-[11px] text-slate-400">
                            Vol {formatUsd(p.volume24hUsd)}
                          </div>
                        </td>
                        <td className="px-3.5 py-3 text-right font-mono font-bold tabular-nums">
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
                        <td className="px-3.5 py-3 text-right font-mono tabular-nums">
                          <span className="text-slate-200">{p.buySellRatio1h}x</span>
                        </td>
                        <td className="px-3.5 py-3 text-right font-mono font-bold text-solana-green tabular-nums">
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

        {/* Right Panel: OHLCV Chart, Slippage Curve, Jupiter Swap V1 + VM Simulation */}
        <aside className="space-y-4 lg:col-span-5">
          <div className="space-y-4 rounded-2xl border border-borderline bg-surface p-5">
            <h2 className="flex items-center justify-between text-base font-bold text-white">
              <span className="flex items-center gap-2">
                <ArrowRightLeft className="h-4 w-4 text-solana-green" />
                {selectedPool
                  ? `SOL → ${selectedPool.baseTokenSymbol} Execution Desk`
                  : 'Jupiter Swap V1 Slippage Router'}
              </span>
              {selectedPool && (
                <span className="rounded-full bg-panel px-2.5 py-0.5 font-mono text-xs text-gecko">
                  Pulse {selectedPool.signal.pulseScore}/100
                </span>
              )}
            </h2>

            {selectedPool ? (
              <div className="space-y-4">
                {/* CoinGecko Pro Hourly OHLCV Chart */}
                {loadingTelemetry ? (
                  <div className="flex h-44 items-center justify-center rounded-xl border border-borderline bg-obsidian/70 text-xs text-slate-400">
                    <Loader2 className="mr-2 h-4 w-4 animate-spin text-solana-green" />
                    Loading CoinGecko Pro OHLCV &amp; tape...
                  </div>
                ) : (
                  <OhlcvChart
                    candles={poolOhlcv}
                    symbol={selectedPool.baseTokenSymbol}
                  />
                )}

                {/* 4-Size Slippage Curve Matrix */}
                {selectedPool.impactCurve && (
                  <div className="rounded-xl border border-borderline bg-panel/80 p-3">
                    <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      AMM Slippage Depth Curve (Reserve: {formatUsd(selectedPool.reserveUsd)})
                    </div>
                    <div className="grid grid-cols-4 gap-2 text-center font-mono text-xs tabular-nums">
                      {selectedPool.impactCurve.map((pt) => (
                        <button
                          key={pt.sizeSol}
                          onClick={() => setTradeSol(pt.sizeSol)}
                          className={`rounded-lg border p-2 transition ${
                            tradeSol === pt.sizeSol
                              ? 'border-solana-green bg-solana-green/10'
                              : 'border-borderline bg-obsidian/70 hover:border-slate-500'
                          }`}
                        >
                          <div className="text-[11px] text-slate-400">{pt.sizeSol} SOL</div>
                          <div
                            className={`mt-0.5 font-bold ${
                              pt.impactPct >= 5
                                ? 'text-rose-400'
                                : pt.impactPct >= 1.5
                                  ? 'text-amber-300'
                                  : 'text-solana-green'
                            }`}
                          >
                            ~{pt.impactPct}%
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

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
                      <Loader2 className="h-4 w-4 animate-spin" /> Routing &amp; Simulating on Solana RPC...
                    </>
                  ) : (
                    `Route & Simulate Swap (${tradeSol} SOL)`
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
                      <span className="text-slate-300">Expected Output</span>
                      <span className="font-mono text-sm font-extrabold text-solana-green tabular-nums">
                        {quote.outAmountUi.toLocaleString(undefined, {
                          maximumFractionDigits: 4,
                        })}{' '}
                        {selectedPool.baseTokenSymbol}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-300">Jupiter Price Impact</span>
                      <span className="font-mono font-bold text-white tabular-nums">
                        {(quote.priceImpactPct * 100).toFixed(3)}%
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-300">Route Hops</span>
                      <span className="font-mono text-solana-green">
                        {quote.routeLabels.join(' → ') || 'Direct'}
                      </span>
                    </div>

                    {quote.simulation && (
                      <div className="flex items-center justify-between rounded-lg border border-borderline bg-obsidian/80 px-3 py-2 font-mono text-[11px]">
                        <span className="inline-flex items-center gap-1.5 text-slate-300">
                          <Cpu className="h-3.5 w-3.5 text-solana-purple" />
                          Mainnet RPC Simulation
                        </span>
                        <span
                          className={
                            quote.simulation.success
                              ? 'font-bold text-solana-green'
                              : 'font-bold text-amber-300'
                          }
                        >
                          {quote.simulation.success ? 'PASS' : 'CHECKED'} ·{' '}
                          {quote.simulation.unitsConsumed?.toLocaleString() ?? '—'} CU
                        </span>
                      </div>
                    )}

                    <div className="grid gap-2 pt-1 sm:grid-cols-2">
                      <button
                        onClick={signAndExecuteSwap}
                        disabled={signing}
                        className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-gradient-to-r from-solana-purple to-solana-green px-3 py-2 font-bold text-obsidian hover:brightness-110 disabled:opacity-50"
                      >
                        {signing ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Send className="h-3.5 w-3.5" />
                        )}
                        Sign &amp; Swap
                      </button>
                      <a
                        href={quote.jupiterUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-borderline bg-obsidian px-3 py-2 font-semibold text-solana-green hover:bg-panel"
                      >
                        Open Jupiter <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    </div>

                    {txSignature && (
                      <a
                        href={`https://solscan.io/tx/${txSignature}`}
                        target="_blank"
                        rel="noreferrer"
                        className="block pt-1 text-center font-mono text-xs font-bold text-solana-green underline"
                      >
                        Swap Broadcast! Solscan ({shortenAddress(txSignature, 6)}) ↗
                      </a>
                    )}
                  </div>
                )}

                {/* Recent Onchain DEX Swap Tape */}
                {poolTrades.length > 0 && (
                  <div className="rounded-xl border border-borderline bg-panel/70 p-3">
                    <div className="mb-2 flex items-center justify-between text-xs font-semibold text-slate-300">
                      <span className="flex items-center gap-1.5">
                        <Activity className="h-3.5 w-3.5 text-solana-purple" />
                        Live DEX Swap Tape
                      </span>
                      <span className="font-mono text-[10px] text-slate-400">
                        Last {poolTrades.length} fills
                      </span>
                    </div>
                    <div className="max-h-40 space-y-1 overflow-y-auto pr-1 font-mono text-[11px] tabular-nums">
                      {poolTrades.map((tr) => (
                        <div
                          key={tr.id}
                          className="flex items-center justify-between rounded bg-obsidian/60 px-2.5 py-1"
                        >
                          <span
                            className={`font-bold uppercase ${
                              tr.kind === 'buy' ? 'text-solana-green' : 'text-rose-400'
                            }`}
                          >
                            {tr.kind} {formatUsd(tr.volumeUsd)}
                          </span>
                          <a
                            href={`https://solscan.io/tx/${tr.txHash}`}
                            target="_blank"
                            rel="noreferrer"
                            className="text-slate-400 hover:text-gecko"
                          >
                            {shortenAddress(tr.makerAddress, 3)} ↗
                          </a>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <p className="mt-3 text-xs text-slate-400">
                Click any Solana pool row on the left to inspect its OHLCV chart, slippage curve, and live Jupiter Swap V1 quote.
              </p>
            )}
          </div>
        </aside>
      </main>
    </div>
  );
}
