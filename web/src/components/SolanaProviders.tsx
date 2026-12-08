"use client";

import React, { useEffect, useMemo } from "react";
import { ConnectionProvider, WalletProvider } from "@solana/wallet-adapter-react";
import { WalletModalProvider } from "@solana/wallet-adapter-react-ui";
import { PrivyProvider, usePrivy } from "@privy-io/react-auth";
import { VoltStateProvider, useVolt } from "@/context/VoltContext";
import "@solana/wallet-adapter-react-ui/styles.css";

const DEFAULT_PRIVY_APP_ID = "cmx6e6re001ic0gl0hk8yglp2";
const PRIVY_APP_ID = (
  process.env.NEXT_PUBLIC_PRIVY_APP_ID || DEFAULT_PRIVY_APP_ID
).trim();

/** Syncs real Privy Google / Email / WalletConnect / Solana sessions into VoltContext */
function PrivyBridge({ children }: { children: React.ReactNode }) {
  const { ready, authenticated, user, login, logout, getAccessToken } = usePrivy();
  const {
    setPrivyTriggerLogin,
    setPrivyLogout,
    setPrivyAccessTokenGetter,
    syncPrivySession,
    web2User,
  } = useVolt();

  useEffect(() => {
    if (ready) {
      setPrivyAccessTokenGetter(getAccessToken);
      setPrivyTriggerLogin(() => {
        if (authenticated && user) {
          const email =
            user.google?.email ||
            user.email?.address ||
            `${user.id.slice(-8)}@privy.voltz`;
          const linkedSolana = user.linkedAccounts?.find(
            (a) => a.type === "wallet" && "chainType" in a && a.chainType === "solana"
          );
          const solAddr =
            linkedSolana && "address" in linkedSolana ? String(linkedSolana.address) : undefined;
          void syncPrivySession({
            email,
            preferredSolanaWallet: solAddr,
            getAccessToken,
          });
          return;
        }
        login();
      });
      setPrivyLogout(() => logout());
    }
    return () => {
      setPrivyTriggerLogin(null);
      setPrivyLogout(null);
      setPrivyAccessTokenGetter(null);
    };
  }, [
    ready,
    authenticated,
    user,
    login,
    logout,
    getAccessToken,
    setPrivyTriggerLogin,
    setPrivyLogout,
    setPrivyAccessTokenGetter,
    syncPrivySession,
  ]);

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
      void syncPrivySession({
        email,
        preferredSolanaWallet: solAddr,
        getAccessToken,
      });
    }
  }, [ready, authenticated, user, web2User, getAccessToken, syncPrivySession]);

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
            walletChainType: "solana-only",
            walletList: [
              "detected_solana_wallets",
              "phantom",
              "solflare",
              "backpack",
              "wallet_connect_qr",
            ],
          },
          embeddedWallets: {
            solana: {
              createOnLogin: "users-without-wallets",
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
