'use client';

import type { OhlcvCandle } from '@/lib/coingecko-analyst';
import { formatUsd } from '@/lib/format';

interface OhlcvChartProps {
  candles: OhlcvCandle[];
  symbol: string;
}

export function OhlcvChart({ candles, symbol }: OhlcvChartProps) {
  if (!candles || candles.length < 2) {
    return (
      <div className="flex h-44 items-center justify-center rounded-xl border border-borderline bg-obsidian/70 text-sm text-slate-400">
        OHLCV candle history unavailable for this pool yet.
      </div>
    );
  }

  const width = 520;
  const height = 180;
  const padX = 12;
  const padY = 16;

  const prices = candles.map((c) => c.close);
  const minPrice = Math.min(...candles.map((c) => c.low));
  const maxPrice = Math.max(...candles.map((c) => c.high));
  const range = maxPrice - minPrice || maxPrice * 0.01 || 1;

  const first = prices[0];
  const last = prices[prices.length - 1];
  const isUp = last >= first;
  const strokeColor = isUp ? '#14F195' : '#fb7185';
  const pctChange = first > 0 ? ((last - first) / first) * 100 : 0;

  const points = candles.map((c, idx) => {
    const x = padX + (idx / (candles.length - 1)) * (width - padX * 2);
    const y = padY + (1 - (c.close - minPrice) / range) * (height - padY * 2);
    return { x, y, c };
  });

  const linePath = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(' ');

  const areaPath = `${linePath} L ${(width - padX).toFixed(1)} ${(height - padY).toFixed(1)} L ${padX} ${(height - padY).toFixed(1)} Z`;

  return (
    <div className="rounded-xl border border-borderline bg-obsidian/70 p-4">
      <div className="mb-2 flex items-center justify-between text-xs">
        <span className="font-medium text-slate-300">
          {symbol} · Hourly OHLCV ({candles.length}h CoinGecko Pro)
        </span>
        <span
          className={`font-mono font-semibold tabular-nums ${
            isUp ? 'text-solana-green' : 'text-rose-400'
          }`}
        >
          {pctChange >= 0 ? '+' : ''}
          {pctChange.toFixed(2)}%
        </span>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-44 w-full overflow-visible"
        role="img"
        aria-label={`${symbol} price chart`}
      >
        <defs>
          <linearGradient id="pulseAreaGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={strokeColor} stopOpacity="0.28" />
            <stop offset="100%" stopColor={strokeColor} stopOpacity="0.0" />
          </linearGradient>
        </defs>

        <line
          x1={padX}
          y1={padY}
          x2={width - padX}
          y2={padY}
          stroke="#1f2b42"
          strokeDasharray="3 3"
        />
        <line
          x1={padX}
          y1={height - padY}
          x2={width - padX}
          y2={height - padY}
          stroke="#1f2b42"
          strokeDasharray="3 3"
        />

        <path d={areaPath} fill="url(#pulseAreaGrad)" />
        <path
          d={linePath}
          fill="none"
          stroke={strokeColor}
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>

      <div className="mt-1 flex items-center justify-between font-mono text-[11px] text-slate-400 tabular-nums">
        <span>Low: {formatUsd(minPrice)}</span>
        <span>Last: {formatUsd(last)}</span>
        <span>High: {formatUsd(maxPrice)}</span>
      </div>
    </div>
  );
}
