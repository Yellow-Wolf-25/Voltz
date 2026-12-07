import type { Metadata } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import { SolanaProviders } from "@/components/SolanaProviders";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { MobileBottomNav } from "@/components/MobileBottomNav";

const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-inter",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-jetbrains-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Voltz — Event Prediction Markets & Crypto Perps on Solana",
  description:
    "Zero-liquidation IPO, Macro, Equities & Catalyst prediction markets, 5m/15m/1h crypto rounds, and up to 50x Perpetuals on Solana under one unified share-accounted vault.",
  manifest: "/manifest.json",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      data-theme="dark"
      suppressHydrationWarning
      className={`${inter.variable} ${jetbrainsMono.variable}`}
    >
      <body className="flex min-h-screen flex-col antialiased pb-16 lg:pb-0">
        <a href="#main-content" className="skip-to-content">
          Skip to main content
        </a>
        <SolanaProviders>
          <Navbar />
          <main id="main-content" className="min-w-0 flex-1">
            {children}
          </main>
          <Footer />
          <MobileBottomNav />
        </SolanaProviders>
      </body>
    </html>
  );
}
