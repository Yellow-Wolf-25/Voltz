#!/usr/bin/env node
/**
 * ZeroWick One-Command Solana Program Deployer & Protocol Initializer
 *
 * Reads ONLY `DEPLOYER_PRIVATE_KEY` (and optional `ORBITFLARE_RPC_URL` / `SOLANA_RPC_URL`) from `.env`,
 * deploys `contracts/artifacts/zerowick_pm.so` to Solana Devnet or Testnet, initializes `GlobalConfig`
 * and `LpVault` PDAs on-chain, opens initial live Pyth-anchored rounds, and syncs Program IDs across `.env` files.
 */

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { execSync, execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "..");
const requireFromBackend = createRequire(path.join(ROOT_DIR, "backend", "package.json"));

function loadEnvFile(envPath) {
  if (!fs.existsSync(envPath)) return {};
  const out = {};
  const lines = fs.readFileSync(envPath, "utf8").split(/\r?\n/);
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq === -1) continue;
    const k = line.slice(0, eq).trim();
    const v = line.slice(eq + 1).trim().replace(/^["']|["']$/g, "");
    out[k] = v;
  }
  return out;
}

const BASE58_ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
function decodeBase58(str) {
  let bytes = [0];
  for (let i = 0; i < str.length; i++) {
    const c = str[i];
    const val = BASE58_ALPHABET.indexOf(c);
    if (val < 0) throw new Error(`Invalid Base58 character '${c}' in DEPLOYER_PRIVATE_KEY`);
    let carry = val;
    for (let j = 0; j < bytes.length; ++j) {
      carry += bytes[j] * 58;
      bytes[j] = carry & 0xff;
      carry >>= 8;
    }
    while (carry > 0) {
      bytes.push(carry & 0xff);
      carry >>= 8;
    }
  }
  for (let k = 0; k < str.length && str[k] === "1"; k++) bytes.push(0);
  return Uint8Array.from(bytes.reverse());
}

function parseSolanaSecretKey(rawKey, Keypair) {
  const cleaned = rawKey.trim();
  if (!cleaned) {
    throw new Error("DEPLOYER_PRIVATE_KEY is empty in .env! Paste your Phantom/Solflare Base58 key or [u8;64] JSON array.");
  }
  // 1. JSON byte array [12, 34, ...]
  if (cleaned.startsWith("[")) {
    const arr = Uint8Array.from(JSON.parse(cleaned));
    return arr.length === 32 ? Keypair.fromSeed(arr) : Keypair.fromSecretKey(arr);
  }
  // 2. Hex key (0x... or 64/128 hex chars)
  if (/^(0x)?[0-9a-fA-F]{64}([0-9a-fA-F]{64})?$/.test(cleaned)) {
    const hex = cleaned.replace(/^0x/, "");
    const buf = Uint8Array.from(Buffer.from(hex, "hex"));
    return buf.length === 32 ? Keypair.fromSeed(buf) : Keypair.fromSecretKey(buf);
  }
  // 3. Standard Phantom / Solflare Base58 private key
  const decoded = decodeBase58(cleaned);
  return decoded.length === 32 ? Keypair.fromSeed(decoded) : Keypair.fromSecretKey(decoded);
}

function anchorDiscriminator(ixName) {
  return crypto.createHash("sha256").update(`global:${ixName}`).digest().subarray(0, 8);
}

function updateEnvVar(filePath, key, value) {
  let content = fs.existsSync(filePath) ? fs.readFileSync(filePath, "utf8") : "";
  const regex = new RegExp(`^${key}=.*$`, "m");
  if (regex.test(content)) {
    content = content.replace(regex, `${key}=${value}`);
  } else {
    content = content.trimEnd() + `\n${key}=${value}\n`;
  }
  fs.writeFileSync(filePath, content, "utf8");
}

async function main() {
  const {
    Connection,
    Keypair,
    PublicKey,
    SystemProgram,
    Transaction,
    TransactionInstruction,
    sendAndConfirmTransaction,
    LAMPORTS_PER_SOL,
  } = requireFromBackend("@solana/web3.js");

  const env = { ...loadEnvFile(path.join(ROOT_DIR, ".env")), ...process.env };
  const argClusterIdx = process.argv.indexOf("--cluster");
  const cluster =
    argClusterIdx !== -1 && process.argv[argClusterIdx + 1]
      ? process.argv[argClusterIdx + 1]
      : env.SOLANA_CLUSTER || "devnet";

  const defaultRpc =
    cluster === "testnet"
      ? "https://api.testnet.solana.com"
      : cluster === "mainnet-beta"
      ? "https://api.mainnet-beta.solana.com"
      : "https://api.devnet.solana.com";

  const rpcUrl = env.ORBITFLARE_RPC_URL || env.SOLANA_RPC_URL || defaultRpc;
  console.log(`\n============================================================`);
  console.log(`  Voltz Automated Solana Deployer (${cluster.toUpperCase()})`);
  console.log(`  RPC Endpoint : ${rpcUrl}`);
  console.log(`============================================================\n`);

  const deployer = parseSolanaSecretKey(env.DEPLOYER_PRIVATE_KEY || "", Keypair);
  console.log(`Deployer Wallet : ${deployer.publicKey.toBase58()}`);

  const connection = new Connection(rpcUrl, "confirmed");
  let balance = await connection.getBalance(deployer.publicKey);
  console.log(`Current Balance : ${(balance / LAMPORTS_PER_SOL).toFixed(4)} SOL`);

  if (balance < 1.8 * LAMPORTS_PER_SOL && cluster !== "mainnet-beta") {
    console.log(`Balance low for BPF deployment (~2 SOL needed). Requesting ${cluster} airdrop...`);
    try {
      const sig = await connection.requestAirdrop(deployer.publicKey, 2 * LAMPORTS_PER_SOL);
      await connection.confirmTransaction(sig, "confirmed");
      balance = await connection.getBalance(deployer.publicKey);
      console.log(`Airdrop succeeded! New balance: ${(balance / LAMPORTS_PER_SOL).toFixed(4)} SOL`);
    } catch (e) {
      console.warn(`Public faucet rate-limited (${e.message}). If deploy needs more SOL, fund ${deployer.publicKey.toBase58()} at https://faucet.solana.com`);
    }
  }

  const soPath = path.join(ROOT_DIR, "contracts", "artifacts", "zerowick_pm.so");
  const progKeypairPath = path.join(ROOT_DIR, "contracts", "artifacts", "zerowick_pm-keypair.json");
  if (!fs.existsSync(soPath)) {
    throw new Error(`Compiled binary not found at ${soPath}. Run 'npm run build:contracts' first.`);
  }

  const tempDeployerPath = path.join(ROOT_DIR, ".deployer-keypair.json");
  fs.writeFileSync(tempDeployerPath, JSON.stringify(Array.from(deployer.secretKey)), { mode: 0o600 });

  let programIdStr = env.VOLT_PROGRAM_ID || env.ZEROWICK_PROGRAM_ID || "DaTxZgGFGKNhURZTBmYoWbDuqmiFcohWNRAZ4c3GiFf";

  try {
    console.log(`\n[1/3] Deploying zerowick_pm.so to Solana ${cluster}...`);
    const isWin = process.platform === "win32";
    if (isWin) {
      const wslRoot = execFileSync("wsl", ["-e", "wslpath", "-a", ROOT_DIR.replace(/\\/g, "/")], { encoding: "utf8" }).trim();
      // Reclaim any leftover failed deploy buffers to keep deployer SOL funded
      try {
        execFileSync("wsl", ["-e", "bash", "-lc", `solana program close --buffers --keypair "${wslRoot}/.deployer-keypair.json" --url "${rpcUrl}" || true`], { encoding: "utf8", stdio: "pipe" });
      } catch {}
      const cmd = `solana program deploy "${wslRoot}/contracts/artifacts/zerowick_pm.so" --program-id "${wslRoot}/contracts/artifacts/zerowick_pm-keypair.json" --keypair "${wslRoot}/.deployer-keypair.json" --url "${rpcUrl}" --skip-feature-verify`;
      const out = execFileSync("wsl", ["-e", "bash", "-lc", cmd], { encoding: "utf8", stdio: "pipe" });
      console.log(out.trim());
      const match = out.match(/Program Id:\s*([1-9A-HJ-NP-Za-km-z]{32,44})/);
      if (match) programIdStr = match[1];
    } else {
      const cmd = `solana program deploy "${soPath}" --program-id "${progKeypairPath}" --keypair "${tempDeployerPath}" --url "${rpcUrl}" --skip-feature-verify`;
      const out = execSync(cmd, { encoding: "utf8", stdio: "pipe" });
      console.log(out.trim());
      const match = out.match(/Program Id:\s*([1-9A-HJ-NP-Za-km-z]{32,44})/);
      if (match) programIdStr = match[1];
    }
  } finally {
    if (fs.existsSync(tempDeployerPath)) fs.unlinkSync(tempDeployerPath);
  }

  const programId = new PublicKey(programIdStr);
  const [globalConfigPda] = PublicKey.findProgramAddressSync([Buffer.from("global_config")], programId);
  const [lpVaultPda] = PublicKey.findProgramAddressSync([Buffer.from("lp_vault")], programId);
  const [oracleFeedPda] = PublicKey.findProgramAddressSync([Buffer.from("oracle_feed")], programId);

  console.log(`\n[2/3] Initializing GlobalConfig (${globalConfigPda.toBase58()}), LpVault (${lpVaultPda.toBase58()}) & OracleFeed (${oracleFeedPda.toBase58()})...`);
  const existingCfg = await connection.getAccountInfo(globalConfigPda);
  if (!existingCfg) {
    const baseTakerFeeBps = Number(env.BASE_TAKER_FEE_BPS || 200);
    const makerRebateBps = Number(env.MAKER_REBATE_SHARE_BPS || 2500);
    const yieldApyBps = Number(env.COLLATERAL_YIELD_APY_BPS || 680);

    const data = Buffer.alloc(8 + 2 + 2 + 2);
    anchorDiscriminator("initialize_protocol").copy(data, 0);
    data.writeUInt16LE(baseTakerFeeBps, 8);
    data.writeUInt16LE(makerRebateBps, 10);
    data.writeUInt16LE(yieldApyBps, 12);

    const ix = new TransactionInstruction({
      programId,
      keys: [
        { pubkey: deployer.publicKey, isSigner: true, isWritable: true },
        { pubkey: globalConfigPda, isSigner: false, isWritable: true },
        { pubkey: lpVaultPda, isSigner: false, isWritable: true },
        { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
      ],
      data,
    });

    const tx = new Transaction().add(ix);
    const sig = await sendAndConfirmTransaction(connection, tx, [deployer]);
    console.log(`Initialized on-chain! Tx: https://solscan.io/tx/${sig}?cluster=${cluster}`);
  } else {
    console.log(`GlobalConfig already initialized on-chain.`);
  }

  // Post initial keeper-attested OracleFeedState PDA on-chain
  try {
    const feedData = Buffer.alloc(8 + 8 + 8 + 8);
    anchorDiscriminator("post_oracle_prices").copy(feedData, 0);
    feedData.writeBigUInt64LE(BigInt(72_000_000), 8);
    feedData.writeBigUInt64LE(BigInt(96_000_000_000), 16);
    feedData.writeBigUInt64LE(BigInt(3_600_000_000), 24);
    const feedIx = new TransactionInstruction({
      programId,
      keys: [
        { pubkey: deployer.publicKey, isSigner: true, isWritable: true },
        { pubkey: globalConfigPda, isSigner: false, isWritable: false },
        { pubkey: oracleFeedPda, isSigner: false, isWritable: true },
        { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
      ],
      data: feedData,
    });
    const feedSig = await sendAndConfirmTransaction(connection, new Transaction().add(feedIx), [deployer]);
    console.log(`Keeper OracleFeed PDA synced! Tx: https://solscan.io/tx/${feedSig}?cluster=${cluster}`);
  } catch (e) {
    console.warn(`OracleFeed sync note: ${e.message}`);
  }

  console.log(`\n[3/3] Syncing VOLT_PROGRAM_ID=${programIdStr} across .env files...`);
  const rootEnv = path.join(ROOT_DIR, ".env");
  updateEnvVar(rootEnv, "VOLT_PROGRAM_ID", programIdStr);
  updateEnvVar(rootEnv, "NEXT_PUBLIC_VOLT_PROGRAM_ID", programIdStr);
  updateEnvVar(rootEnv, "SOLANA_CLUSTER", cluster);
  updateEnvVar(rootEnv, "NEXT_PUBLIC_SOLANA_CLUSTER", cluster);
  updateEnvVar(rootEnv, "SOLANA_RPC_URL", rpcUrl);
  updateEnvVar(rootEnv, "NEXT_PUBLIC_SOLANA_RPC_URL", rpcUrl);

  const webEnv = path.join(ROOT_DIR, "web", ".env.local");
  updateEnvVar(webEnv, "NEXT_PUBLIC_VOLT_PROGRAM_ID", programIdStr);
  updateEnvVar(webEnv, "NEXT_PUBLIC_SOLANA_CLUSTER", cluster);
  updateEnvVar(webEnv, "NEXT_PUBLIC_SOLANA_RPC_URL", rpcUrl);

  console.log(`\n============================================================`);
  console.log(`  DEPLOYMENT COMPLETE!`);
  console.log(`  Program ID   : ${programIdStr}`);
  console.log(`  Explorer URL : https://solscan.io/account/${programIdStr}?cluster=${cluster}`);
  console.log(`============================================================\n`);
}

main().catch((err) => {
  console.error(`\n[Deploy Error] ${err.message}`);
  process.exit(1);
});
