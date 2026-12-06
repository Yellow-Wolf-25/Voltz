"use client";

import React, { useEffect, useMemo } from "react";
import { ConnectionProvider, WalletProvider } from "@solana/wallet-adapter-react";
import { WalletModalProvider } from "@solana/wallet-adapter-react-ui";
import { PrivyProvider, usePrivy } from "@privy-io/react-auth";
import { VoltStateProvider, useVolt } from "@/context/VoltContext";
import "@solana/wallet-adapter-react-ui/styles.css";

const PRIVY_APP_ID = (process.env.NEXT_PUBLIC_PRIVY_APP_ID || "").trim();

/** Syncs real Privy Google / Email OAuth sessions into VoltContext when NEXT_PUBLIC_PRIVY_APP_ID is set */
function PrivyBridge({ children }: { children: React.ReactNode }) {
  const { ready, authenticated, user, login } = usePrivy();
  const { setPrivyTriggerLogin, loginWithWeb2Email, web2User } = useVolt();

  useEffect(() => {
    if (ready) {
      setPrivyTriggerLogin(() => login);
    }
    return () => setPrivyTriggerLogin(null);
  }, [ready, login, setPrivyTriggerLogin]);

  useEffect(() => {
    if (ready && authenticated && user && !web2User) {
      const email =
        user.google?.email ||
        user.email?.address ||
        `${user.id.slice(-8)}@privy.voltz`;
      const linkedSolana = user.linkedAccounts?.find(
        (a) => a.type === "wallet" && "chainType" in a && a.chainType === "solana"
      );
      const solAddr =
        linkedSolana && "address" in linkedSolana ? String(linkedSolana.address) : undefined;
      void loginWithWeb2Email(email, "privy", solAddr);
    }
  }, [ready, authenticated, user, web2User, loginWithWeb2Email]);

  return <>{children}</>;
}

export function SolanaProviders({ children }: { children: React.ReactNode }) {
  const endpoint = useMemo(
    () => process.env.NEXT_PUBLIC_SOLANA_RPC_URL || "https://api.devnet.solana.com",
    []
  );
  const wallets = useMemo(() => [], []);

  const coreTree = (
    <ConnectionProvider endpoint={endpoint}>
      <WalletProvider wallets={wallets} autoConnect>
        <WalletModalProvider>
          <VoltStateProvider>
            {PRIVY_APP_ID ? <PrivyBridge>{children}</PrivyBridge> : children}
          </VoltStateProvider>
        </WalletModalProvider>
      </WalletProvider>
    </ConnectionProvider>
  );

  if (PRIVY_APP_ID) {
    return (
      <PrivyProvider
        appId={PRIVY_APP_ID}
        config={{
          loginMethods: ["google", "email", "wallet"],
          appearance: {
            theme: "dark",
            accentColor: "#E8FF00",
          },
          embeddedWallets: {
            solana: {
              createOnLogin: "users-without-wallets",
            },
          },
          externalWallets: {
            solana: {
              chain: "solana:devnet",
            },
          },
        }}
      >
        {coreTree}
      </PrivyProvider>
    );
  }

  return coreTree;
}
