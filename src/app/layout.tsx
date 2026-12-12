import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'TailScreener — Slippage-Aware Solana Long-Tail DEX Screener & Jupiter Router',
  description:
    'Live Solana long-tail pool screener with AMM price-impact estimation, Liq/FDV dilution metrics, and Jupiter Swap V1 routing.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen bg-obsidian text-slate-100 antialiased selection:bg-solana-green/25 selection:text-solana-green">
        {children}
      </body>
    </html>
  );
}
