import type { Metadata } from "next";
import "./globals.css";
import { SolanaProviders } from "@/components/SolanaProviders";
import { Navbar } from "@/components/Navbar";

export const metadata: Metadata = {
  title: "Voltz — 5m/15m/1h Leveraged Predictions & Crypto Perps on Solana",
  description:
    "Clean, fast prediction markets (BTC, ETH, SOL 5m/15m/1h with up to 10x leverage) and 50x Perpetuals on Solana. 0% Maker fees, boundary-safe taker fees, 6.8% APY yield-bearing collateral, and instant Gmail login.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" data-theme="dark" suppressHydrationWarning>
      <body className="min-h-screen antialiased">
        <a href="#main-content" className="skip-to-content">
          Skip to main content
        </a>
        <SolanaProviders>
          <Navbar />
          <main id="main-content" className="min-w-0">
            {children}
          </main>
        </SolanaProviders>
      </body>
    </html>
  );
}
