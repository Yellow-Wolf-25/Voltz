"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import {
  Keypair,
  LAMPORTS_PER_SOL,
  PublicKey,
  SystemProgram,
  Transaction,
  TransactionInstruction,
} from "@solana/web3.js";
import nacl from "tweetnacl";
import { AccountMode, FullPlatformState } from "@/lib/types";
import {
  createInitialFallbackState,
  fetchDirectPythPrices,
  stepClientFallbackState,
} from "@/lib/clientFallback";

export const BACKEND_URL = (
  process.env.NEXT_PUBLIC_BACKEND_URL || "http://localhost:4000"
).replace(/\/$/, "");
export const WS_URL =
  process.env.NEXT_PUBLIC_WS_URL || BACKEND_URL.replace(/^http/, "ws") + "/ws";

export type ThemeMode = "dark" | "light";

export interface Web2UserSession {
  email: string;
  provider: "google" | "email" | "privy";
  embeddedSolanaPubkey: string;
}

interface StoredTokenEntry {
  token: string;
  exp: number;
}

export interface SubAccountSplTokenInfo {
  symbol: string;
  name: string;
  mint: string;
  ata: string;
  decimals: number;
  priceUsd: number;
  onChainUi: number;
  creditedUi: number;
  uncreditedUi: number;
  uncreditedUsd: number;
  isOfficialUsdc: boolean;
  mintableOnDevnet: boolean;
  targetVaultId?: string;
}

export interface DepositSubAccountInfo {
  wallet: string;
  subAccountAddress: string;
  seedLabel: string;
  onChainSol: number;
  creditedSol: number;
  uncreditedSol: number;
  splTokens?: SubAccountSplTokenInfo[];
  totalUncreditedUsd?: number;
  demoUnlockFeeSol: number;
  demoUnlocked: boolean;
  explorerUrl: string;
}

const TOKEN_PROGRAM_ID = new PublicKey("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");
const ASSOCIATED_TOKEN_PROGRAM_ID = new PublicKey(
  "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL"
);

function deriveAta(owner: PublicKey, mint: PublicKey): PublicKey {
  return PublicKey.findProgramAddressSync(
    [owner.toBuffer(), TOKEN_PROGRAM_ID.toBuffer(), mint.toBuffer()],
    ASSOCIATED_TOKEN_PROGRAM_ID
  )[0];
}

interface VoltContextValue {
  theme: ThemeMode;
  toggleTheme: () => void;
  state: FullPlatformState;
  setState: React.Dispatch<React.SetStateAction<FullPlatformState>>;
  backendLive: boolean;
  activeWallet: string;
  walletSolBalance: number;
  subAccount: DepositSubAccountInfo | null;
  refreshSubAccount: () => Promise<DepositSubAccountInfo | null>;
  activeMode: AccountMode;
  depositDevnetWithWallet: (solAmount: number) => Promise<void>;
  depositSplWithWallet: (params: {
    mint: string;
    decimals: number;
    uiAmount: number;
    symbol: string;
  }) => Promise<void>;
  mintDevnetTestSpl: (
    symbol: "vUSDC" | "NVDAx" | "TSLAx" | "AAPLx",
    uiAmount: number
  ) => Promise<void>;
  syncSubAccountDeposit: () => Promise<void>;
  withdrawDevnetUsd: (amountUsd: number) => Promise<void>;
  collateralModalOpen: boolean;
  setCollateralModalOpen: (v: boolean) => void;
  authedPost: <T = Record<string, unknown>>(
    endpoint: string,
    body: Record<string, unknown>
  ) => Promise<T & { ok: boolean; error?: string }>;
  authLabel: string;
  isAuthenticated: boolean;
  web2User: Web2UserSession | null;
  loginWithWeb2Email: (
    email: string,
    provider: "google" | "email" | "privy",
    existingAddress?: string
  ) => Promise<void>;
  syncPrivySession: (params: {
    email: string;
    preferredSolanaWallet?: string;
    getAccessToken: () => Promise<string | null>;
  }) => Promise<void>;
  logoutWeb2: () => void;
  authModalOpen: boolean;
  setAuthModalOpen: (v: boolean) => void;
  privyTriggerLogin: (() => void) | null;
  setPrivyTriggerLogin: (fn: (() => void) | null) => void;
  setPrivyLogout: (fn: (() => Promise<void>) | null) => void;
  setPrivyAccessTokenGetter: (fn: (() => Promise<string | null>) | null) => void;
  toast: { type: "ok" | "err"; text: string; url?: string | null } | null;
  showToast: (type: "ok" | "err", text: string, url?: string | null) => void;
  refreshState: () => Promise<void>;
}

const VoltContext = createContext<VoltContextValue | null>(null);

/**
 * Embedded Gmail/Email wallet. SECURITY: the key is generated randomly and kept on this device only
 * (never derived from the email, which anyone could reproduce). Use Privy (NEXT_PUBLIC_PRIVY_APP_ID)
 * for cross-device recovery.
 */
async function deriveEmbeddedKeypair(email: string): Promise<Keypair> {
  const storageKey = `volt_embedded_sk_v2:${email.trim().toLowerCase()}`;
  try {
    const saved = localStorage.getItem(storageKey);
    if (saved) return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(saved)));
    const kp = Keypair.generate();
    localStorage.setItem(storageKey, JSON.stringify(Array.from(kp.secretKey)));
    return kp;
  } catch {
    return Keypair.generate();
  }
}

function uint8ToBase64(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin);
}

export function VoltStateProvider({ children }: { children: React.ReactNode }) {
  const { connection } = useConnection();
  const { publicKey, connected, disconnect, signMessage, sendTransaction } = useWallet();

  const [theme, setTheme] = useState<ThemeMode>("dark");
  const [web2User, setWeb2User] = useState<Web2UserSession | null>(null);
  const [walletSolBalance, setWalletSolBalance] = useState<number>(0);
  const [subAccount, setSubAccount] = useState<DepositSubAccountInfo | null>(null);

  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [collateralModalOpen, setCollateralModalOpen] = useState(false);
  const [privyTriggerLogin, setPrivyTriggerLoginState] = useState<(() => void) | null>(null);
  const privyLogoutRef = useRef<(() => Promise<void>) | null>(null);
  const privyAccessTokenGetterRef = useRef<(() => Promise<string | null>) | null>(null);
  const privySyncingRef = useRef<boolean>(false);

  const setPrivyTriggerLogin = useCallback((fn: (() => void) | null) => {
    setPrivyTriggerLoginState(() => fn);
  }, []);

  const setPrivyLogout = useCallback((fn: (() => Promise<void>) | null) => {
    privyLogoutRef.current = fn;
  }, []);

  const setPrivyAccessTokenGetter = useCallback(
    (fn: (() => Promise<string | null>) | null) => {
      privyAccessTokenGetterRef.current = fn;
    },
    []
  );

  // Load saved theme and authenticated Web2/Privy session
  useEffect(() => {
    try {
      const savedTheme = localStorage.getItem("volt_theme") as ThemeMode | null;
      const initialTheme = savedTheme === "light" ? "light" : "dark";
      setTheme(initialTheme);
      document.documentElement.setAttribute("data-theme", initialTheme);

      const savedWeb2 = localStorage.getItem("volt_web2_session");
      if (savedWeb2) {
        const parsed = JSON.parse(savedWeb2) as Web2UserSession;
        if (parsed && parsed.embeddedSolanaPubkey) {
          setWeb2User(parsed);
        }
      }
    } catch {
      // ignore corrupted localStorage
    }
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next: ThemeMode = prev === "dark" ? "light" : "dark";
      try {
        localStorage.setItem("volt_theme", next);
      } catch {
        // ignore
      }
      document.documentElement.setAttribute("data-theme", next);
      return next;
    });
  }, []);

  const activeWallet = useMemo(() => {
    if (connected && publicKey) return publicKey.toBase58();
    if (web2User?.embeddedSolanaPubkey) return web2User.embeddedSolanaPubkey;
    return "";
  }, [connected, publicKey, web2User]);

  const isAuthenticated = Boolean((connected && publicKey) || web2User);

  const authLabel = useMemo(() => {
    if (connected && publicKey) {
      const b = publicKey.toBase58();
      return `${b.slice(0, 4)}...${b.slice(-4)}`;
    }
    if (web2User) {
      return web2User.email.length > 18
        ? `${web2User.email.slice(0, 15)}...`
        : web2User.email;
    }
    return "Sign In";
  }, [connected, publicKey, web2User]);

  const [state, setState] = useState<FullPlatformState>(() =>
    createInitialFallbackState("8PuxKTKCugqADTCEnPEMJzTP5Qmfs4CRGY61SUWXTEBr")
  );
  const [backendLive, setBackendLive] = useState(false);
  const [toast, setToast] = useState<{
    type: "ok" | "err";
    text: string;
    url?: string | null;
  } | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const backendLiveRef = useRef(false);

  const showToast = useCallback((type: "ok" | "err", text: string, url?: string | null) => {
    setToast({ type, text, url });
    setTimeout(() => {
      setToast((cur) => (cur?.text === text ? null : cur));
    }, 5200);
  }, []);

  // Poll live Solana Devnet SOL balance for activeWallet
  const refreshWalletSolBalance = useCallback(async () => {
    if (!activeWallet) {
      setWalletSolBalance(0);
      return;
    }
    try {
      const pk = new PublicKey(activeWallet);
      const lamports = await connection.getBalance(pk, "confirmed");
      setWalletSolBalance(lamports / LAMPORTS_PER_SOL);
    } catch {
      // ignore invalid or offline RPC
    }
  }, [activeWallet, connection]);

  useEffect(() => {
    void refreshWalletSolBalance();
    const id = setInterval(() => void refreshWalletSolBalance(), 8000);
    return () => clearInterval(id);
  }, [refreshWalletSolBalance]);

  const refreshState = useCallback(
    async (overrideWallet?: string) => {
      if (!backendLiveRef.current) return;
      const targetWallet = overrideWallet !== undefined ? overrideWallet : activeWallet;
      try {
        const qs = targetWallet ? `?wallet=${encodeURIComponent(targetWallet)}` : "";
        const res = await fetch(`${BACKEND_URL}/api/state${qs}`);
        if (res.ok) {
          setState(await res.json());
        }
      } catch {
        // ignore
      }
    },
    [activeWallet]
  );

  /**
   * Resolves a local signing Keypair if user is using a non-Privy local embedded keypair.
   */
  const getLocalKeypairIfAvailable = useCallback(async (): Promise<Keypair | null> => {
    if (connected && publicKey) return null; // Browser wallet signs via adapter
    if (web2User && web2User.provider !== "privy") {
      return deriveEmbeddedKeypair(web2User.email);
    }
    return null;
  }, [connected, publicKey, web2User]);

  /**
   * Exchanges a Privy ES256 access token on the backend to obtain the user's canonical
   * cross-device Solana wallet address and Voltz session bearer token.
   */
  const exchangePrivyTokenWithBackend = useCallback(
    async (params: {
      accessToken: string;
      email: string;
      preferredSolanaWallet?: string;
    }): Promise<{ token: string; wallet: string }> => {
      const res = await fetch(`${BACKEND_URL}/api/auth/privy`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          accessToken: params.accessToken,
          solanaWallet: params.preferredSolanaWallet,
          emailOrSocial: params.email,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok || !json.token || !json.wallet) {
        throw new Error(json.error || "Privy session verification failed");
      }
      const wallet = String(json.wallet);
      const token = String(json.token);
      const exp = Date.now() + 6.9 * 86_400_000;
      try {
        localStorage.setItem(`volt_auth_tok_${wallet}`, JSON.stringify({ token, exp }));
      } catch {
        // ignore
      }
      return { token, wallet };
    },
    []
  );

  /**
   * Obtains or refreshes a verified Bearer session token for `activeWallet`.
   */
  const ensureAuthToken = useCallback(
    async (forceRefresh = false): Promise<string> => {
      if (!activeWallet) {
        if (privyTriggerLogin) {
          privyTriggerLogin();
        } else {
          setAuthModalOpen(true);
        }
        throw new Error(
          "Please sign in with Google, Email, or a Solana Wallet so your portfolio syncs across devices."
        );
      }

      const storageKey = `volt_auth_tok_${activeWallet}`;
      if (!forceRefresh) {
        try {
          const cachedRaw = localStorage.getItem(storageKey);
          if (cachedRaw) {
            const parsed = JSON.parse(cachedRaw) as StoredTokenEntry;
            if (parsed.token && parsed.exp > Date.now() + 60_000) {
              return parsed.token;
            }
          }
        } catch {
          // ignore
        }
      }

      // Path 1: Privy authenticated user -> verify ES256 Privy JWT on backend for cross-device canonical wallet
      if (web2User?.provider === "privy" && privyAccessTokenGetterRef.current) {
        const accessToken = await privyAccessTokenGetterRef.current();
        if (accessToken) {
          const exchanged = await exchangePrivyTokenWithBackend({
            accessToken,
            email: web2User.email,
            preferredSolanaWallet: web2User.embeddedSolanaPubkey,
          });
          if (exchanged.wallet !== web2User.embeddedSolanaPubkey) {
            const updated: Web2UserSession = {
              ...web2User,
              embeddedSolanaPubkey: exchanged.wallet,
            };
            setWeb2User(updated);
            try {
              localStorage.setItem("volt_web2_session", JSON.stringify(updated));
            } catch {
              // ignore
            }
          }
          return exchanged.token;
        }
      }

      const expiryMs = Date.now() + 7 * 86_400_000;
      const loginMsg = `voltz-login:${activeWallet}:${expiryMs}`;
      const msgBytes = new TextEncoder().encode(loginMsg);

      let sigBytes: Uint8Array;
      const localKp = await getLocalKeypairIfAvailable();
      if (localKp && localKp.publicKey.toBase58() === activeWallet) {
        sigBytes = nacl.sign.detached(msgBytes, localKp.secretKey);
      } else if (connected && publicKey && signMessage) {
        sigBytes = await signMessage(msgBytes);
      } else {
        if (privyTriggerLogin) {
          privyTriggerLogin();
        } else {
          setAuthModalOpen(true);
        }
        throw new Error(
          "Session expired — please sign in again with Google, Email, or a Solana Wallet."
        );
      }

      const signatureBase64 = uint8ToBase64(sigBytes);
      const res = await fetch(`${BACKEND_URL}/api/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          wallet: activeWallet,
          expiryMs,
          signatureBase64,
          emailOrSocial: web2User?.email,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok || !json.token) {
        throw new Error(json.error || "Wallet signature authentication failed");
      }

      try {
        localStorage.setItem(
          storageKey,
          JSON.stringify({ token: json.token, exp: expiryMs - 120_000 })
        );
      } catch {
        // ignore
      }
      return json.token as string;
    },
    [
      activeWallet,
      connected,
      publicKey,
      signMessage,
      getLocalKeypairIfAvailable,
      web2User,
      privyTriggerLogin,
      exchangePrivyTokenWithBackend,
    ]
  );

  // Silent auto-auth sync when backend connects and user has an active session
  useEffect(() => {
    if (!backendLive || !activeWallet) return;
    void (async () => {
      try {
        if (web2User?.provider === "privy" && privyAccessTokenGetterRef.current) {
          await ensureAuthToken(false);
          await refreshState();
          return;
        }
        const localKp = await getLocalKeypairIfAvailable();
        if (localKp && localKp.publicKey.toBase58() === activeWallet) {
          await ensureAuthToken(false);
          await refreshState();
        }
      } catch {
        // ignore silent pre-auth
      }
    })();
  }, [backendLive, activeWallet, web2User?.provider, getLocalKeypairIfAvailable, ensureAuthToken, refreshState]);

  const authedPost = useCallback(
    async <T = Record<string, unknown>>(
      endpoint: string,
      body: Record<string, unknown>
    ): Promise<T & { ok: boolean; error?: string }> => {
      let token = await ensureAuthToken(false);
      let res = await fetch(`${BACKEND_URL}${endpoint}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(body),
      });

      if (res.status === 401) {
        token = await ensureAuthToken(true);
        res = await fetch(`${BACKEND_URL}${endpoint}`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(body),
        });
      }

      const json = await res.json();
      return json as T & { ok: boolean; error?: string };
    },
    [ensureAuthToken]
  );

  // WebSocket + Cold-Boot-Immune Direct Price Stream
  useEffect(() => {
    let unmounted = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    function connectWs() {
      if (unmounted) return;
      try {
        const ws = new WebSocket(`${WS_URL}?wallet=${encodeURIComponent(activeWallet)}`);
        wsRef.current = ws;

        ws.onopen = () => {
          if (unmounted) return;
          backendLiveRef.current = true;
          setBackendLive(true);
          ws.send(JSON.stringify({ type: "SET_WALLET", wallet: activeWallet }));
        };

        ws.onmessage = (ev) => {
          try {
            const msg = JSON.parse(ev.data);
            if (msg.type === "STATE_SNAPSHOT" && msg.data) {
              setState(msg.data);
            }
          } catch {
            // ignore
          }
        };

        ws.onclose = () => {
          backendLiveRef.current = false;
          if (!unmounted) {
            setBackendLive(false);
            reconnectTimer = setTimeout(connectWs, 3500);
          }
        };

        ws.onerror = () => ws.close();
      } catch {
        reconnectTimer = setTimeout(connectWs, 4000);
      }
    }

    connectWs();

    const fallbackInterval = setInterval(() => {
      if (backendLiveRef.current || unmounted) return;
      setState((prev) => {
        void fetchDirectPythPrices(prev.oracles).then((fresh) => {
          if (!backendLiveRef.current && !unmounted) {
            setState((cur) => stepClientFallbackState(cur, fresh));
          }
        });
        return prev;
      });
    }, 1500);

    return () => {
      unmounted = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      clearInterval(fallbackInterval);
      wsRef.current?.close();
    };
  }, [activeWallet]);

  // Always run in unified Real Devnet mode (Demo Mode removed)
  const activeMode: AccountMode = "DEVNET_LIVE";

  // Automatically migrate any legacy backend account still marked DEMO to DEVNET_LIVE
  useEffect(() => {
    if (backendLive && activeWallet && state.user?.account.activeMode === "DEMO") {
      void authedPost("/api/mode/switch", { mode: "DEVNET_LIVE" })
        .then(() => refreshState())
        .catch(() => {});
    }
  }, [backendLive, activeWallet, state.user?.account.activeMode, authedPost, refreshState]);

  const refreshSubAccount = useCallback(async (): Promise<DepositSubAccountInfo | null> => {
    if (!activeWallet) return null;
    try {
      const token = await ensureAuthToken();
      const res = await fetch(`${BACKEND_URL}/api/collateral/subaccount`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json();
      if (json.ok && json.subAccountAddress) {
        const info: DepositSubAccountInfo = {
          wallet: json.wallet,
          subAccountAddress: json.subAccountAddress,
          seedLabel: json.seedLabel || "voltz:subaccount:v1",
          onChainSol: Number(json.onChainSol || 0),
          creditedSol: Number(json.creditedSol || 0),
          uncreditedSol: Number(json.uncreditedSol || 0),
          splTokens: Array.isArray(json.splTokens) ? json.splTokens : [],
          totalUncreditedUsd: Number(json.totalUncreditedUsd || 0),
          demoUnlockFeeSol: Number(json.demoUnlockFeeSol || 2.5),
          demoUnlocked: Boolean(json.demoUnlocked),
          explorerUrl: json.explorerUrl,
        };
        setSubAccount(info);
        return info;
      }
    } catch {
      // offline or unauthenticated
    }
    return null;
  }, [activeWallet, ensureAuthToken]);

  useEffect(() => {
    if (collateralModalOpen && activeWallet) {
      void refreshSubAccount();
    }
  }, [collateralModalOpen, activeWallet, refreshSubAccount]);

  const sendSolToAddress = useCallback(
    async (recipientStr: string, solAmount: number): Promise<string> => {
      const toPubkey = new PublicKey(recipientStr);
      const lamports = Math.round(solAmount * LAMPORTS_PER_SOL);

      if (connected && publicKey) {
        const tx = new Transaction().add(
          SystemProgram.transfer({
            fromPubkey: publicKey,
            toPubkey,
            lamports,
          })
        );
        const sig = await sendTransaction(tx, connection);
        await connection.confirmTransaction(sig, "confirmed");
        return sig;
      }

      const localKp = await getLocalKeypairIfAvailable();
      if (localKp) {
        const bal = await connection.getBalance(localKp.publicKey, "confirmed");
        if (bal < lamports + 10_000) {
          throw new Error(
            `Wallet (${localKp.publicKey.toBase58().slice(0, 6)}..) has ${(
              bal / LAMPORTS_PER_SOL
            ).toFixed(3)} Devnet SOL. Send ${solAmount} Devnet SOL to your personal sub-account address below and click Sync Balance.`
          );
        }
        const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash("confirmed");
        const tx = new Transaction({
          feePayer: localKp.publicKey,
          blockhash,
          lastValidBlockHeight,
        }).add(
          SystemProgram.transfer({
            fromPubkey: localKp.publicKey,
            toPubkey,
            lamports,
          })
        );
        tx.sign(localKp);
        const sig = await connection.sendRawTransaction(tx.serialize());
        await connection.confirmTransaction({ signature: sig, blockhash, lastValidBlockHeight }, "confirmed");
        return sig;
      }

      throw new Error("Connect Phantom/Solflare/WalletConnect or send Devnet SOL directly to your personal sub-account address.");
    },
    [connected, publicKey, sendTransaction, connection, getLocalKeypairIfAvailable]
  );

  const syncSubAccountDeposit = useCallback(async () => {
    try {
      const res = await authedPost<{
        creditedUsd?: number;
        solDeposited?: number;
        splCredited?: Array<{ symbol: string; uiAmount: number; usdValue: number }>;
        explorerUrl?: string;
      }>("/api/collateral/sync", {
        emailOrSocial: web2User?.email,
      });
      if (!res.ok) throw new Error(res.error || "No new Devnet SOL, USDC, or SPL tokens detected in your sub-account");
      setCollateralModalOpen(false);
      await Promise.all([refreshState(), refreshSubAccount()]);
      const parts: string[] = [];
      if (res.solDeposited && res.solDeposited > 0) {
        parts.push(`+${res.solDeposited.toFixed(3)} SOL`);
      }
      if (Array.isArray(res.splCredited)) {
        for (const sp of res.splCredited) {
          parts.push(`+${sp.uiAmount.toFixed(2)} ${sp.symbol}`);
        }
      }
      showToast(
        "ok",
        `Synced ${parts.join(", ") || "Devnet deposit"} (+$${res.creditedUsd?.toFixed(2)} Real Devnet margin)!`,
        res.explorerUrl
      );
    } catch (e) {
      showToast("err", (e as Error).message);
    }
  }, [authedPost, web2User?.email, refreshState, refreshSubAccount, showToast]);

  const depositDevnetWithWallet = useCallback(
    async (solAmount: number) => {
      if (!Number.isFinite(solAmount) || solAmount < 0.01) {
        showToast("err", "Minimum Real Devnet deposit is 0.01 SOL");
        return;
      }
      try {
        const info = subAccount || (await refreshSubAccount());
        if (!info?.subAccountAddress) {
          throw new Error("Could not derive your personal Solana Devnet sub-account");
        }
        await sendSolToAddress(info.subAccountAddress, solAmount);
        await syncSubAccountDeposit();
        await refreshWalletSolBalance();
      } catch (e) {
        showToast("err", (e as Error).message);
      }
    },
    [subAccount, refreshSubAccount, sendSolToAddress, syncSubAccountDeposit, refreshWalletSolBalance, showToast]
  );

  const depositSplWithWallet = useCallback(
    async (params: { mint: string; decimals: number; uiAmount: number; symbol: string }) => {
      if (!Number.isFinite(params.uiAmount) || params.uiAmount <= 0) {
        showToast("err", `Enter a valid ${params.symbol} amount`);
        return;
      }
      try {
        const info = subAccount || (await refreshSubAccount());
        if (!info?.subAccountAddress) {
          throw new Error("Could not derive your personal Solana Devnet sub-account");
        }
        if (!connected || !publicKey) {
          throw new Error(
            `Connect Phantom/Solflare on Devnet, or send ${params.symbol} directly to your personal sub-account address below and click Sync.`
          );
        }

        const mintPk = new PublicKey(params.mint);
        const destOwnerPk = new PublicKey(info.subAccountAddress);
        const sourceAta = deriveAta(publicKey, mintPk);
        const destAta = deriveAta(destOwnerPk, mintPk);
        const rawAmount = BigInt(Math.max(1, Math.round(params.uiAmount * 10 ** params.decimals)));

        const createAtaIx = new TransactionInstruction({
          programId: ASSOCIATED_TOKEN_PROGRAM_ID,
          keys: [
            { pubkey: publicKey, isSigner: true, isWritable: true },
            { pubkey: destAta, isSigner: false, isWritable: true },
            { pubkey: destOwnerPk, isSigner: false, isWritable: false },
            { pubkey: mintPk, isSigner: false, isWritable: false },
            { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
            { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
          ],
          data: Buffer.from([1]),
        });

        const transferBytes = new Uint8Array(10);
        const dv = new DataView(transferBytes.buffer);
        dv.setUint8(0, 12); // TransferChecked
        dv.setBigUint64(1, rawAmount, true);
        dv.setUint8(9, params.decimals);

        const transferIx = new TransactionInstruction({
          programId: TOKEN_PROGRAM_ID,
          keys: [
            { pubkey: sourceAta, isSigner: false, isWritable: true },
            { pubkey: mintPk, isSigner: false, isWritable: false },
            { pubkey: destAta, isSigner: false, isWritable: true },
            { pubkey: publicKey, isSigner: true, isWritable: false },
          ],
          data: Buffer.from(transferBytes),
        });

        const tx = new Transaction().add(createAtaIx, transferIx);
        const sig = await sendTransaction(tx, connection);
        await connection.confirmTransaction(sig, "confirmed");
        await syncSubAccountDeposit();
      } catch (e) {
        showToast("err", (e as Error).message);
      }
    },
    [subAccount, refreshSubAccount, connected, publicKey, sendTransaction, connection, syncSubAccountDeposit, showToast]
  );

  const mintDevnetTestSpl = useCallback(
    async (symbol: "vUSDC" | "NVDAx" | "TSLAx" | "AAPLx", uiAmount: number) => {
      try {
        const res = await authedPost<{
          minted?: { txSig: string; explorerUrl: string; symbol: string; uiAmount: number };
          synced?: { creditedUsd?: number } | null;
        }>("/api/collateral/mint-devnet-spl", { symbol, uiAmount });
        if (!res.ok) throw new Error(res.error || `Could not mint Devnet ${symbol}`);
        await Promise.all([refreshState(), refreshSubAccount()]);
        showToast(
          "ok",
          `Minted ${uiAmount} Devnet ${symbol} to your sub-account${
            res.synced?.creditedUsd ? ` (+$${res.synced.creditedUsd.toFixed(2)} credited)` : ""
          }!`,
          res.minted?.explorerUrl
        );
      } catch (e) {
        showToast("err", (e as Error).message);
      }
    },
    [authedPost, refreshState, refreshSubAccount, showToast]
  );

  const withdrawDevnetUsd = useCallback(
    async (amountUsd: number) => {
      try {
        const res = await authedPost<{
          withdrawnUsd?: number;
          solSent?: number;
          explorerUrl?: string;
        }>("/api/collateral/withdraw", { amountUsd });
        if (!res.ok) throw new Error(res.error || "Withdrawal failed");
        setCollateralModalOpen(false);
        await Promise.all([refreshState(), refreshWalletSolBalance()]);
        showToast(
          "ok",
          `Sent ${res.solSent?.toFixed(4)} Devnet SOL ($${res.withdrawnUsd?.toFixed(2)}) to your wallet!`,
          res.explorerUrl
        );
      } catch (e) {
        showToast("err", (e as Error).message);
      }
    },
    [authedPost, refreshState, refreshWalletSolBalance, showToast]
  );

  const loginWithWeb2Email = useCallback(
    async (
      email: string,
      provider: "google" | "email" | "privy",
      existingAddress?: string
    ) => {
      const cleanEmail = email.trim().toLowerCase();
      if (!cleanEmail || !cleanEmail.includes("@")) {
        showToast("err", "Please enter a valid email or Gmail address");
        return;
      }
      const kp = await deriveEmbeddedKeypair(cleanEmail);
      const pubkey = existingAddress || kp.publicKey.toBase58();
      const session: Web2UserSession = {
        email: cleanEmail,
        provider,
        embeddedSolanaPubkey: pubkey,
      };
      setWeb2User(session);
      try {
        localStorage.setItem("volt_web2_session", JSON.stringify(session));
      } catch {
        // ignore
      }
      setAuthModalOpen(false);
      showToast(
        "ok",
        `Signed in as ${cleanEmail} — Embedded Solana Wallet (${pubkey.slice(0, 4)}..${pubkey.slice(-4)}) ready!`
      );
    },
    [showToast]
  );

  const syncPrivySession = useCallback(
    async (params: {
      email: string;
      preferredSolanaWallet?: string;
      getAccessToken: () => Promise<string | null>;
    }) => {
      if (privySyncingRef.current) return;
      privySyncingRef.current = true;
      const cleanEmail = params.email.trim().toLowerCase();
      try {
        const accessToken = await params.getAccessToken();
        let canonicalWallet = params.preferredSolanaWallet;

        if (accessToken) {
          try {
            const exchanged = await exchangePrivyTokenWithBackend({
              accessToken,
              email: cleanEmail,
              preferredSolanaWallet: params.preferredSolanaWallet,
            });
            canonicalWallet = exchanged.wallet;
          } catch {
            // Backend may still be waking up; ensureAuthToken will retry /api/auth/privy automatically
          }
        }

        if (!canonicalWallet) {
          const kp = await deriveEmbeddedKeypair(cleanEmail);
          canonicalWallet = kp.publicKey.toBase58();
        }

        const session: Web2UserSession = {
          email: cleanEmail,
          provider: "privy",
          embeddedSolanaPubkey: canonicalWallet,
        };
        setWeb2User(session);
        try {
          localStorage.setItem("volt_web2_session", JSON.stringify(session));
        } catch {
          // ignore
        }
        setAuthModalOpen(false);
        await refreshState(canonicalWallet);
        showToast(
          "ok",
          `Signed in as ${cleanEmail} — synced wallet (${canonicalWallet.slice(0, 4)}..${canonicalWallet.slice(-4)})!`
        );
      } finally {
        privySyncingRef.current = false;
      }
    },
    [exchangePrivyTokenWithBackend, refreshState, showToast]
  );

  const logoutWeb2 = useCallback(() => {
    const prevWallet = activeWallet;
    setWeb2User(null);
    setSubAccount(null);
    setState((prev) => ({ ...prev, user: null }));
    try {
      localStorage.removeItem("volt_web2_session");
      if (prevWallet) {
        localStorage.removeItem(`volt_auth_tok_${prevWallet}`);
      }
    } catch {
      // ignore
    }
    if (privyLogoutRef.current) {
      void privyLogoutRef.current().catch(() => {});
    }
    if (connected) {
      void disconnect();
    }
    showToast("ok", "Signed out — sign back in anytime on any device to restore your portfolio");
  }, [activeWallet, connected, disconnect, showToast]);

  return (
    <VoltContext.Provider
      value={{
        theme,
        toggleTheme,
        state,
        setState,
        backendLive,
        activeWallet,
        walletSolBalance,
        subAccount,
        refreshSubAccount,
        activeMode,
        depositDevnetWithWallet,
        depositSplWithWallet,
        mintDevnetTestSpl,
        syncSubAccountDeposit,
        withdrawDevnetUsd,
        collateralModalOpen,
        setCollateralModalOpen,
        authedPost,
        authLabel,
        isAuthenticated,
        web2User,
        loginWithWeb2Email,
        syncPrivySession,
        logoutWeb2,
        authModalOpen,
        setAuthModalOpen,
        privyTriggerLogin,
        setPrivyTriggerLogin,
        setPrivyLogout,
        setPrivyAccessTokenGetter,
        toast,
        showToast,
        refreshState,
      }}
    >
      {children}
    </VoltContext.Provider>
  );
}

export function useVolt() {
  const ctx = useContext(VoltContext);
  if (!ctx) throw new Error("useVolt must be used inside VoltStateProvider");
  return ctx;
}
