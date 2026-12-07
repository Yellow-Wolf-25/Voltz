import crypto from "node:crypto";
import {
  Connection,
  Keypair,
  PublicKey,
  SystemProgram,
  Transaction,
  TransactionInstruction,
  sendAndConfirmTransaction,
} from "@solana/web3.js";

export const TOKEN_PROGRAM_ID = new PublicKey(
  "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
);
export const ASSOCIATED_TOKEN_PROGRAM_ID = new PublicKey(
  "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL"
);
export const SYSVAR_RENT_PUBKEY = new PublicKey(
  "SysvarRent111111111111111111111111111111111"
);

/** Circle Official Solana Devnet USDC Mint (6 decimals) */
export const OFFICIAL_DEVNET_USDC_MINT =
  "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU";

export type VoltzTestSplSymbol = "vUSDC" | "NVDAx" | "TSLAx" | "AAPLx";

export interface SupportedSplTokenMeta {
  symbol: "USDC" | VoltzTestSplSymbol;
  name: string;
  mintAddress: string;
  decimals: number;
  priceUsd: number;
  sector: "STABLE" | "EQUITIES";
  isOfficialUsdc: boolean;
  mintableOnDevnet: boolean;
  targetVaultId?: string;
}

export interface SubAccountSplBalance {
  symbol: "USDC" | VoltzTestSplSymbol;
  name: string;
  mint: string;
  ata: string;
  decimals: number;
  rawAmount: string;
  uiAmount: number;
  priceUsd: number;
  usdValue: number;
  isOfficialUsdc: boolean;
  mintableOnDevnet: boolean;
  targetVaultId?: string;
}

const VOLTZ_TEST_MINT_SPECS: ReadonlyArray<{
  symbol: VoltzTestSplSymbol;
  name: string;
  decimals: number;
  priceUsd: number;
  sector: "STABLE" | "EQUITIES";
  targetVaultId?: string;
}> = [
  {
    symbol: "vUSDC",
    name: "Voltz Devnet Test USDC",
    decimals: 6,
    priceUsd: 1.0,
    sector: "STABLE",
  },
  {
    symbol: "NVDAx",
    name: "NVIDIA Tokenized Equity (Devnet)",
    decimals: 6,
    priceUsd: 138.5,
    sector: "EQUITIES",
    targetVaultId: "EARN-NVDAX",
  },
  {
    symbol: "TSLAx",
    name: "Tesla Tokenized Equity (Devnet)",
    decimals: 6,
    priceUsd: 342.0,
    sector: "EQUITIES",
    targetVaultId: "EARN-TSLAX",
  },
  {
    symbol: "AAPLx",
    name: "Apple Tokenized Equity (Devnet)",
    decimals: 6,
    priceUsd: 228.0,
    sector: "EQUITIES",
    targetVaultId: "EARN-AAPLX",
  },
];

export function deriveVoltzSplMintKeypair(
  masterSeed: Buffer,
  symbol: VoltzTestSplSymbol
): Keypair {
  const derived = crypto
    .createHmac("sha256", masterSeed)
    .update(`voltz:spl-mint:v1:${symbol}`)
    .digest();
  return Keypair.fromSeed(Uint8Array.from(derived));
}

export function getSupportedSplTokensForSeed(
  masterSeed: Buffer
): SupportedSplTokenMeta[] {
  const officialUsdc: SupportedSplTokenMeta = {
    symbol: "USDC",
    name: "USD Coin (Circle Solana Devnet)",
    mintAddress: OFFICIAL_DEVNET_USDC_MINT,
    decimals: 6,
    priceUsd: 1.0,
    sector: "STABLE",
    isOfficialUsdc: true,
    mintableOnDevnet: false,
  };

  const derived = VOLTZ_TEST_MINT_SPECS.map((spec) => {
    const kp = deriveVoltzSplMintKeypair(masterSeed, spec.symbol);
    return {
      symbol: spec.symbol,
      name: spec.name,
      mintAddress: kp.publicKey.toBase58(),
      decimals: spec.decimals,
      priceUsd: spec.priceUsd,
      sector: spec.sector,
      isOfficialUsdc: false,
      mintableOnDevnet: true,
      targetVaultId: spec.targetVaultId,
    };
  });

  return [officialUsdc, ...derived];
}

export function findAssociatedTokenAddress(
  owner: PublicKey,
  mint: PublicKey
): PublicKey {
  return PublicKey.findProgramAddressSync(
    [owner.toBuffer(), TOKEN_PROGRAM_ID.toBuffer(), mint.toBuffer()],
    ASSOCIATED_TOKEN_PROGRAM_ID
  )[0];
}

export function createAtaIdempotentIx(
  payer: PublicKey,
  ata: PublicKey,
  owner: PublicKey,
  mint: PublicKey
): TransactionInstruction {
  return new TransactionInstruction({
    programId: ASSOCIATED_TOKEN_PROGRAM_ID,
    keys: [
      { pubkey: payer, isSigner: true, isWritable: true },
      { pubkey: ata, isSigner: false, isWritable: true },
      { pubkey: owner, isSigner: false, isWritable: false },
      { pubkey: mint, isSigner: false, isWritable: false },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
      { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
    ],
    data: Buffer.from([1]), // CreateIdempotent
  });
}

export function createInitializeMintIx(
  mint: PublicKey,
  decimals: number,
  authority: PublicKey
): TransactionInstruction {
  const data = Buffer.alloc(67);
  data[0] = 0; // InitializeMint
  data[1] = decimals;
  authority.toBuffer().copy(data, 2);
  data[34] = 0; // COption::None for freezeAuthority
  return new TransactionInstruction({
    programId: TOKEN_PROGRAM_ID,
    keys: [
      { pubkey: mint, isSigner: false, isWritable: true },
      { pubkey: SYSVAR_RENT_PUBKEY, isSigner: false, isWritable: false },
    ],
    data,
  });
}

export function createMintToIx(
  mint: PublicKey,
  destAta: PublicKey,
  authority: PublicKey,
  amountRaw: bigint
): TransactionInstruction {
  const data = Buffer.alloc(9);
  data[0] = 7; // MintTo
  data.writeBigUInt64LE(amountRaw, 1);
  return new TransactionInstruction({
    programId: TOKEN_PROGRAM_ID,
    keys: [
      { pubkey: mint, isSigner: false, isWritable: true },
      { pubkey: destAta, isSigner: false, isWritable: true },
      { pubkey: authority, isSigner: true, isWritable: false },
    ],
    data,
  });
}

export async function ensureVoltzSplMintOnChain(
  connection: Connection,
  keeper: Keypair,
  mintKeypair: Keypair,
  decimals = 6
): Promise<boolean> {
  const existing = await connection.getAccountInfo(
    mintKeypair.publicKey,
    "confirmed"
  );
  if (existing && existing.data.length >= 82) {
    return false;
  }

  const mintSpace = 82;
  const lamports = await connection.getMinimumBalanceForRentExemption(
    mintSpace
  );
  const tx = new Transaction().add(
    SystemProgram.createAccount({
      fromPubkey: keeper.publicKey,
      newAccountPubkey: mintKeypair.publicKey,
      space: mintSpace,
      lamports,
      programId: TOKEN_PROGRAM_ID,
    }),
    createInitializeMintIx(mintKeypair.publicKey, decimals, keeper.publicKey)
  );
  await sendAndConfirmTransaction(connection, tx, [keeper, mintKeypair], {
    commitment: "confirmed",
  });
  return true;
}

export async function mintDevnetTestSplToOwner(params: {
  connection: Connection;
  keeper: Keypair;
  mintKeypair: Keypair;
  recipientOwner: PublicKey;
  uiAmount: number;
  decimals?: number;
}): Promise<{ txSig: string; ata: string; mint: string }> {
  const decimals = params.decimals ?? 6;
  await ensureVoltzSplMintOnChain(
    params.connection,
    params.keeper,
    params.mintKeypair,
    decimals
  );

  const ata = findAssociatedTokenAddress(
    params.recipientOwner,
    params.mintKeypair.publicKey
  );
  const amountRaw = BigInt(
    Math.max(1, Math.round(params.uiAmount * 10 ** decimals))
  );

  const tx = new Transaction().add(
    createAtaIdempotentIx(
      params.keeper.publicKey,
      ata,
      params.recipientOwner,
      params.mintKeypair.publicKey
    ),
    createMintToIx(
      params.mintKeypair.publicKey,
      ata,
      params.keeper.publicKey,
      amountRaw
    )
  );
  const txSig = await sendAndConfirmTransaction(
    params.connection,
    tx,
    [params.keeper],
    { commitment: "confirmed" }
  );
  return {
    txSig,
    ata: ata.toBase58(),
    mint: params.mintKeypair.publicKey.toBase58(),
  };
}
