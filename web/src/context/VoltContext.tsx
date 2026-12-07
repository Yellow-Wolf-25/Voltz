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
  demoUnlocked: boolean;
  switchMode: (mode: AccountMode) => Promise<void>;
  unlockDemoWithWallet: () => Promise<void>;
  syncSubAccountDemoUnlock: () => Promise<void>;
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
  demoModalOpen: boolean;
  setDemoModalOpen: (v: boolean) => void;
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
  logoutWeb2: () => void;
  authModalOpen: boolean;
  setAuthModalOpen: (v: boolean) => void;
  privyTriggerLogin: (() => void) | null;
  setPrivyTriggerLogin: (fn: (() => void) | null) => void;
  setPrivyLogout: (fn: (() => Promise<void>) | null) => void;
  faucetTopUp: () => Promise<void>;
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
  const guestKeypairRef = useRef<Keypair | null>(null);
  const [guestWallet, setGuestWallet] = useState<string>(
    "8PuxKTKCugqADTCEnPEMJzTP5Qmfs4CRGY61SUWXTEBr"
  );
  const [web2User, setWeb2User] = useState<Web2UserSession | null>(null);
  const [walletSolBalance, setWalletSolBalance] = useState<number>(0);
  const [subAccount, setSubAccount] = useState<DepositSubAccountInfo | null>(null);

  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [demoModalOpen, setDemoModalOpen] = useState(false);
  const [collateralModalOpen, setCollateralModalOpen] = useState(false);
  const [privyTriggerLogin, setPrivyTriggerLoginState] = useState<(() => void) | null>(null);
  const privyLogoutRef = useRef<(() => Promise<void>) | null>(null);

  const setPrivyTriggerLogin = useCallback((fn: (() => void) | null) => {
    setPrivyTriggerLoginState(() => fn);
  }, []);

  const setPrivyLogout = useCallback((fn: (() => Promise<void>) | null) => {
    privyLogoutRef.current = fn;
  }, []);

  // Load saved theme, local guest Ed25519 keypair, and Web2 session
  useEffect(() => {
    try {
      const savedTheme = localStorage.getItem("volt_theme") as ThemeMode | null;
      const initialTheme = savedTheme === "light" ? "light" : "dark";
      setTheme(initialTheme);
      document.documentElement.setAttribute("data-theme", initialTheme);

      const savedSecret = localStorage.getItem("volt_guest_secret_v2");
      if (savedSecret) {
        const kp = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(savedSecret)));
        guestKeypairRef.current = kp;
        setGuestWallet(kp.publicKey.toBase58());
      } else {
        const kp = Keypair.generate();
        guestKeypairRef.current = kp;
        localStorage.setItem("volt_guest_secret_v2", JSON.stringify(Array.from(kp.secretKey)));
        setGuestWallet(kp.publicKey.toBase58());
      }

      const savedWeb2 = localStorage.getItem("volt_web2_session");
      if (savedWeb2) {
        setWeb2User(JSON.parse(savedWeb2));
      }
    } catch {
      const kp = Keypair.generate();
      guestKeypairRef.current = kp;
      setGuestWallet(kp.publicKey.toBase58());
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
    if (web2User) return web2User.embeddedSolanaPubkey;
    return guestWallet;
  }, [connected, publicKey, web2User, guestWallet]);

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

  const refreshState = useCallback(async () => {
    if (!backendLiveRef.current) return;
    try {
      const res = await fetch(
        `${BACKEND_URL}/api/state?wallet=${encodeURIComponent(activeWallet)}`
      );
      if (res.ok) {
        setState(await res.json());
      }
    } catch {
      // ignore
    }
  }, [activeWallet]);

  /**
   * Resolves a local signing Keypair if user is using Embedded Gmail/Email or Guest Sandbox keypair.
   */
  const getLocalKeypairIfAvailable = useCallback(async (): Promise<Keypair | null> => {
    if (connected && publicKey) return null; // Browser wallet signs via adapter
    if (web2User && web2User.provider !== "privy") {
      return deriveEmbeddedKeypair(web2User.email);
    }
    return guestKeypairRef.current;
  }, [connected, publicKey, web2User]);

  /**
   * Obtains or refreshes a cryptographic Ed25519-verified Bearer session token for `activeWallet`.
   */
  const ensureAuthToken = useCallback(
    async (forceRefresh = false): Promise<string> => {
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
        throw new Error(
          "Please sign in with Gmail or a Solana wallet that supports message signing."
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
    [activeWallet, connected, publicKey, signMessage, getLocalKeypairIfAvailable, web2User?.email]
  );

  // Silent auto-login for local/Gmail embedded keypairs once backend connects
  useEffect(() => {
    if (!backendLive) return;
    void (async () => {
      try {
        const localKp = await getLocalKeypairIfAvailable();
        if (localKp && localKp.publicKey.toBase58() === activeWallet) {
          await ensureAuthToken(false);
          await refreshState();
        }
      } catch {
        // ignore silent pre-auth
      }
    })();
  }, [backendLive, activeWallet, getLocalKeypairIfAvailable, ensureAuthToken, refreshState]);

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

  const activeMode: AccountMode = state.user?.account.activeMode ?? "DEVNET_LIVE";
  const demoUnlocked = Boolean(state.user?.account.demoUnlocked);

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
    if (collateralModalOpen || demoModalOpen) {
      void refreshSubAccount();
    }
  }, [collateralModalOpen, demoModalOpen, refreshSubAccount]);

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

  const switchMode = useCallback(
    async (mode: AccountMode) => {
      if (mode === "DEMO" && !demoUnlocked) {
        setDemoModalOpen(true);
        return;
      }
      if (!backendLiveRef.current) {
        setState((prev) =>
          prev.user
            ? {
                ...prev,
                user: {
                  ...prev.user,
                  account: {
                    ...prev.user.account,
                    activeMode: mode,
                    balanceUsd:
                      mode === "DEMO"
                        ? prev.user.account.demoBalanceUsd
                        : prev.user.account.liveBalanceUsd,
                  },
                },
              }
            : prev
        );
        return;
      }

      try {
        const res = await authedPost("/api/mode/switch", { mode });
        if (!res.ok) {
          if (mode === "DEMO") setDemoModalOpen(true);
          throw new Error(res.error || "Could not switch mode");
        }
        await refreshState();
        showToast(
          "ok",
          mode === "DEMO"
            ? "Switched to Counterpart Demo Mode"
            : "Switched to Real Devnet Live Mode"
        );
      } catch (e) {
        showToast("err", (e as Error).message);
      }
    },
    [demoUnlocked, authedPost, refreshState, showToast]
  );

  const syncSubAccountDemoUnlock = useCallback(async () => {
    try {
      const res = await authedPost<{ explorerUrl?: string }>("/api/mode/unlock-demo/sync", {
        emailOrSocial: web2User?.email,
      });
      if (!res.ok) throw new Error(res.error || "Could not detect 2.5 Devnet SOL in your sub-account");
      setDemoModalOpen(false);
      await Promise.all([refreshState(), refreshSubAccount()]);
      showToast(
        "ok",
        "2.5 Devnet SOL verified in your seed-derived sub-account! Demo Mode unlocked with $2,500.00 counterpart funds.",
        res.explorerUrl
      );
    } catch (e) {
      showToast("err", (e as Error).message);
    }
  }, [authedPost, web2User?.email, refreshState, refreshSubAccount, showToast]);

  const unlockDemoWithWallet = useCallback(async () => {
    try {
      const info = subAccount || (await refreshSubAccount());
      if (!info?.subAccountAddress) {
        throw new Error("Could not derive your personal Solana Devnet sub-account");
      }
      await sendSolToAddress(info.subAccountAddress, 2.5);
      await syncSubAccountDemoUnlock();
      await refreshWalletSolBalance();
    } catch (e) {
      showToast("err", (e as Error).message);
    }
  }, [subAccount, refreshSubAccount, sendSolToAddress, syncSubAccountDemoUnlock, refreshWalletSolBalance, showToast]);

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

  const logoutWeb2 = useCallback(() => {
    setWeb2User(null);
    setSubAccount(null);
    try {
      localStorage.removeItem("volt_web2_session");
    } catch {
      // ignore
    }
    if (privyLogoutRef.current) {
      void privyLogoutRef.current().catch(() => {});
    }
    if (connected) {
      void disconnect();
    }
    showToast("ok", "Signed out");
  }, [connected, disconnect, showToast]);

  const faucetTopUp = useCallback(async () => {
    if (activeMode === "DEVNET_LIVE") {
      setCollateralModalOpen(true);
      return;
    }
    if (!demoUnlocked) {
      setDemoModalOpen(true);
      return;
    }
    try {
      const json = await authedPost("/api/faucet", {
        amountUsd: 1000,
        emailOrSocial: web2User?.email,
      });
      if (!json.ok) throw new Error(json.error || "Faucet request declined");
      await refreshState();
      showToast("ok", "+$1,000.00 Demo Counterpart Funds added (24h cooldown)!");
    } catch (e) {
      showToast("err", (e as Error).message);
    }
  }, [activeMode, demoUnlocked, authedPost, web2User?.email, refreshState, showToast]);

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
        demoUnlocked,
        switchMode,
        unlockDemoWithWallet,
        syncSubAccountDemoUnlock,
        depositDevnetWithWallet,
        depositSplWithWallet,
        mintDevnetTestSpl,
        syncSubAccountDeposit,
        withdrawDevnetUsd,
        demoModalOpen,
        setDemoModalOpen,
        collateralModalOpen,
        setCollateralModalOpen,
        authedPost,
        authLabel,
        isAuthenticated,
        web2User,
        loginWithWeb2Email,
        logoutWeb2,
        authModalOpen,
        setAuthModalOpen,
        privyTriggerLogin,
        setPrivyTriggerLogin,
        setPrivyLogout,
        faucetTopUp,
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
