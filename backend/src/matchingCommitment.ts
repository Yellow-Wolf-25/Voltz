/**
 * Voltz 2-Hour Verifiable Matching Batch Commitment Engine
 *
 * - Groups off-chain CLOB / pm-AMM / Catalyst fills into fixed 2-hour windows (`batchId = floor(ts / 7_200_000)`).
 * - Uses domain-separated SHA-256 (`0x00 || canonicalJson` for leaves, `0x01 || left || right` for internal nodes),
 *   matching `contracts/programs/zerowick_pm/src/math.rs` byte-for-byte.
 * - Generates and verifies compact Merkle inclusion proofs (strictly bounded at max depth 32).
 * - Automatically prunes raw order/match payloads after 15 days while retaining immutable batch roots
 *   and compact proof metadata (`leafHash` + sibling `proof`) so any historical match remains
 *   cryptographically verifiable after raw data deletion.
 */

import crypto from "node:crypto";

export const TWO_HOURS_MS = 2 * 60 * 60 * 1000; // 7_200_000 ms
export const FIFTEEN_DAYS_MS = 15 * 24 * 60 * 60 * 1000; // 1_296_000_000 ms
export const MAX_MERKLE_PROOF_DEPTH = 32;
export const ZERO_HASH_HEX = "0".repeat(64);

export interface MatchLeafInput {
  matchId: string;
  batchId: number;
  seriesId: string;
  roundNumber: number;
  wallet: string;
  side: "YES" | "NO";
  orderType: string;
  contractsE6: number;
  execPriceE6: number;
  notionalE6: number;
  feeE6: number;
  tsMs: number;
}

export interface MerkleProofStep {
  hash: string; // 64-char lowercase hex
  position: "left" | "right";
}

export interface CompactMatchProof {
  matchId: string;
  batchId: number;
  leafHash: string;
  proof: MerkleProofStep[];
}

export interface BatchCommitmentSummary {
  batchId: number;
  merkleRoot: string;
  matchCount: number;
  totalVolumeUsd: number;
  windowStartMs: number;
  windowEndMs: number;
  publishedAtMs: number | null;
  onChainTxSig: string | null;
  rawOrdersPruned: boolean;
  sampleMatchIds: string[];
}

export interface VerifyCommitmentRequest {
  batchId: number;
  matchId?: string;
  leafHash?: string;
  proof?: MerkleProofStep[];
}

export interface VerifyCommitmentResult {
  verified: boolean;
  batchId: number;
  merkleRoot: string;
  leafHash: string;
  computedRoot: string;
  rawOrdersPruned: boolean;
  onChainTxSig: string | null;
  error?: string;
}

interface InternalBatch {
  batchId: number;
  windowStartMs: number;
  windowEndMs: number;
  sealed: boolean;
  merkleRoot: string;
  matchCount: number;
  totalVolumeUsd: number;
  publishedAtMs: number | null;
  onChainTxSig: string | null;
  rawOrdersPruned: boolean;
  /** Raw match records; deleted when `nowMs - windowEndMs > FIFTEEN_DAYS_MS` */
  rawMatches: MatchLeafInput[];
  /** Compact proofs retained indefinitely after raw order pruning */
  compactProofs: Map<string, CompactMatchProof>;
  sampleMatchIds: string[];
}

function sha256Buf(buf: Buffer): Buffer {
  return crypto.createHash("sha256").update(buf).digest();
}

export function canonicalizeMatchLeaf(input: MatchLeafInput): string {
  return JSON.stringify({
    matchId: input.matchId,
    batchId: input.batchId,
    seriesId: input.seriesId,
    roundNumber: input.roundNumber,
    wallet: input.wallet,
    side: input.side,
    orderType: input.orderType,
    contractsE6: Math.round(input.contractsE6),
    execPriceE6: Math.round(input.execPriceE6),
    notionalE6: Math.round(input.notionalE6),
    feeE6: Math.round(input.feeE6),
    tsMs: Math.round(input.tsMs),
  });
}

export function hashMatchLeaf(input: MatchLeafInput): string {
  const preimage = Buffer.from(canonicalizeMatchLeaf(input), "utf8");
  return sha256Buf(Buffer.concat([Buffer.from([0x00]), preimage])).toString("hex");
}

export function hashInternalNode(leftHex: string, rightHex: string): string {
  const left = Buffer.from(leftHex, "hex");
  const right = Buffer.from(rightHex, "hex");
  return sha256Buf(Buffer.concat([Buffer.from([0x01]), left, right])).toString("hex");
}

export function isValidHex32(val: unknown): val is string {
  return typeof val === "string" && /^[0-9a-f]{64}$/i.test(val);
}

/**
 * Builds a binary SHA-256 Merkle tree with odd-node duplication and returns
 * `{ root, proofsByIndex }`.
 */
export function buildMerkleTree(leafHashes: string[]): {
  root: string;
  proofsByIndex: MerkleProofStep[][];
} {
  if (leafHashes.length === 0) {
    return { root: ZERO_HASH_HEX, proofsByIndex: [] };
  }

  const layers: string[][] = [leafHashes.map((h) => h.toLowerCase())];
  while (layers[layers.length - 1].length > 1) {
    const prev = layers[layers.length - 1];
    const next: string[] = [];
    for (let i = 0; i < prev.length; i += 2) {
      const left = prev[i];
      const right = i + 1 < prev.length ? prev[i + 1] : prev[i];
      next.push(hashInternalNode(left, right));
    }
    layers.push(next);
  }

  const root = layers[layers.length - 1][0];
  const proofsByIndex: MerkleProofStep[][] = leafHashes.map((_, leafIdx) => {
    const proof: MerkleProofStep[] = [];
    let idx = leafIdx;
    for (let level = 0; level < layers.length - 1; level++) {
      const layer = layers[level];
      const isRight = idx % 2 === 1;
      const siblingIdx = isRight ? idx - 1 : idx + 1 < layer.length ? idx + 1 : idx;
      proof.push({
        hash: layer[siblingIdx],
        position: isRight ? "left" : "right",
      });
      idx = Math.floor(idx / 2);
    }
    return proof;
  });

  return { root, proofsByIndex };
}

/**
 * Verifies a Merkle inclusion proof in O(log N) SHA-256 steps.
 * Strictly enforces `proof.length <= MAX_MERKLE_PROOF_DEPTH` (32) and hex format.
 */
export function computeRootFromProof(
  leafHash: string,
  proof: MerkleProofStep[]
): { ok: boolean; computedRoot: string; error?: string } {
  if (!isValidHex32(leafHash)) {
    return { ok: false, computedRoot: "", error: "Invalid 32-byte hex leafHash" };
  }
  if (!Array.isArray(proof) || proof.length > MAX_MERKLE_PROOF_DEPTH) {
    return {
      ok: false,
      computedRoot: "",
      error: `Proof depth exceeds maximum (${MAX_MERKLE_PROOF_DEPTH})`,
    };
  }

  let current = leafHash.toLowerCase();
  for (const step of proof) {
    if (!step || !isValidHex32(step.hash) || (step.position !== "left" && step.position !== "right")) {
      return { ok: false, computedRoot: "", error: "Malformed Merkle proof step" };
    }
    const sibling = step.hash.toLowerCase();
    current =
      step.position === "left"
        ? hashInternalNode(sibling, current)
        : hashInternalNode(current, sibling);
  }
  return { ok: true, computedRoot: current };
}

export class MatchingCommitmentEngine {
  private batches: Map<number, InternalBatch> = new Map();

  public static batchIdForTimestamp(tsMs: number): number {
    return Math.floor(tsMs / TWO_HOURS_MS);
  }

  private getOrCreateBatch(batchId: number): InternalBatch {
    let batch = this.batches.get(batchId);
    if (!batch) {
      const windowStartMs = batchId * TWO_HOURS_MS;
      batch = {
        batchId,
        windowStartMs,
        windowEndMs: windowStartMs + TWO_HOURS_MS,
        sealed: false,
        merkleRoot: ZERO_HASH_HEX,
        matchCount: 0,
        totalVolumeUsd: 0,
        publishedAtMs: null,
        onChainTxSig: null,
        rawOrdersPruned: false,
        rawMatches: [],
        compactProofs: new Map(),
        sampleMatchIds: [],
      };
      this.batches.set(batchId, batch);
    }
    return batch;
  }

  /**
   * Appends a new executed match to its 2-hour batch window.
   */
  public recordMatch(params: Omit<MatchLeafInput, "batchId">): {
    batchId: number;
    leafHash: string;
  } {
    const batchId = MatchingCommitmentEngine.batchIdForTimestamp(params.tsMs);
    const batch = this.getOrCreateBatch(batchId);
    if (batch.sealed) {
      // If a late match arrives for an already-sealed window, route to the next open batch
      return this.recordMatch({ ...params, tsMs: batch.windowEndMs });
    }
    const leaf: MatchLeafInput = { ...params, batchId };
    batch.rawMatches.push(leaf);
    batch.matchCount = batch.rawMatches.length;
    batch.totalVolumeUsd = Math.round((batch.totalVolumeUsd + leaf.notionalE6 / 1_000_000) * 1e6) / 1e6;
    if (batch.sampleMatchIds.length < 10) {
      batch.sampleMatchIds.push(leaf.matchId);
    }

    // Recompute live preview root + compact proofs for small/active batches
    const leafHash = hashMatchLeaf(leaf);
    return { batchId, leafHash };
  }

  /**
   * Seals a 2-hour batch: builds the binary SHA-256 Merkle tree, caches compact proofs for every
   * matchId, and marks the batch ready for on-chain `publish_batch_commitment`.
   */
  public sealBatch(batchId: number, nowMs = Date.now(), onChainTxSig?: string | null): BatchCommitmentSummary | null {
    const batch = this.batches.get(batchId);
    if (!batch) return null;

    if (!batch.sealed) {
      const leafHashes = batch.rawMatches.map((m) => hashMatchLeaf(m));
      const { root, proofsByIndex } = buildMerkleTree(leafHashes);
      batch.merkleRoot = root;
      batch.matchCount = batch.rawMatches.length;
      batch.compactProofs.clear();
      for (let i = 0; i < batch.rawMatches.length; i++) {
        const m = batch.rawMatches[i];
        batch.compactProofs.set(m.matchId, {
          matchId: m.matchId,
          batchId: batch.batchId,
          leafHash: leafHashes[i],
          proof: proofsByIndex[i],
        });
      }
      batch.sealed = true;
      batch.publishedAtMs = nowMs;
    }

    if (onChainTxSig) {
      batch.onChainTxSig = onChainTxSig;
    }
    return this.toSummary(batch);
  }

  /**
   * Seals all unsealed batches whose 2-hour window has ended (`windowEndMs <= nowMs`).
   */
  public sealCompletedBatches(nowMs = Date.now()): BatchCommitmentSummary[] {
    const sealed: BatchCommitmentSummary[] = [];
    for (const batch of this.batches.values()) {
      if (!batch.sealed && batch.windowEndMs <= nowMs && batch.rawMatches.length > 0) {
        const summary = this.sealBatch(batch.batchId, nowMs);
        if (summary) sealed.push(summary);
      }
    }
    return sealed;
  }

  public setOnChainTxSig(batchId: number, txSig: string): void {
    const batch = this.batches.get(batchId);
    if (batch) {
      batch.onChainTxSig = txSig;
    }
  }

  /**
   * Prunes raw order/match payloads for sealed batches older than 15 days (`FIFTEEN_DAYS_MS`).
   * Retains `merkleRoot`, batch metadata, and `compactProofs` so any historical match remains
   * cryptographically verifiable after raw data deletion.
   */
  public pruneExpiredRawOrders(nowMs = Date.now()): {
    prunedBatchIds: number[];
    prunedRawRecords: number;
  } {
    const prunedBatchIds: number[] = [];
    let prunedRawRecords = 0;

    for (const batch of this.batches.values()) {
      if (batch.sealed && !batch.rawOrdersPruned && nowMs - batch.windowEndMs > FIFTEEN_DAYS_MS) {
        prunedRawRecords += batch.rawMatches.length;
        batch.rawMatches = [];
        batch.rawOrdersPruned = true;
        prunedBatchIds.push(batch.batchId);
      }
    }

    return { prunedBatchIds, prunedRawRecords };
  }

  public getRawMatchCount(batchId: number): number {
    return this.batches.get(batchId)?.rawMatches.length ?? 0;
  }

  public getCompactProof(batchId: number, matchId: string): CompactMatchProof | null {
    const batch = this.batches.get(batchId);
    if (!batch) return null;
    if (!batch.sealed && batch.rawMatches.length > 0) {
      // Build on-the-fly proof for active unsealed window
      const leafHashes = batch.rawMatches.map((m) => hashMatchLeaf(m));
      const idx = batch.rawMatches.findIndex((m) => m.matchId === matchId);
      if (idx < 0) return null;
      const { proofsByIndex } = buildMerkleTree(leafHashes);
      return {
        matchId,
        batchId,
        leafHash: leafHashes[idx],
        proof: proofsByIndex[idx],
      };
    }
    return batch.compactProofs.get(matchId) ?? null;
  }

  /**
   * Verifies a match inclusion proof against a batch commitment.
   * Works both before and after 15-day raw order pruning, using either:
   * - `(batchId, matchId)` looked up from retained compact proof metadata, OR
   * - `(batchId, leafHash, proof)` supplied directly by a trader/auditor receipt.
   */
  public verifyCommitment(req: VerifyCommitmentRequest): VerifyCommitmentResult {
    const batch = this.batches.get(Number(req.batchId));
    if (!batch) {
      return {
        verified: false,
        batchId: Number(req.batchId) || 0,
        merkleRoot: ZERO_HASH_HEX,
        leafHash: req.leafHash || "",
        computedRoot: "",
        rawOrdersPruned: false,
        onChainTxSig: null,
        error: "Batch commitment not found",
      };
    }

    const expectedRoot = batch.sealed
      ? batch.merkleRoot
      : buildMerkleTree(batch.rawMatches.map((m) => hashMatchLeaf(m))).root;

    let leafHash = req.leafHash;
    let proof = req.proof;

    if ((!leafHash || !proof) && req.matchId) {
      const compact = this.getCompactProof(batch.batchId, req.matchId);
      if (!compact) {
        return {
          verified: false,
          batchId: batch.batchId,
          merkleRoot: expectedRoot,
          leafHash: "",
          computedRoot: "",
          rawOrdersPruned: batch.rawOrdersPruned,
          onChainTxSig: batch.onChainTxSig,
          error: "Match ID not found in batch commitment",
        };
      }
      leafHash = leafHash ?? compact.leafHash;
      proof = proof ?? compact.proof;
    }

    if (!leafHash || !proof) {
      return {
        verified: false,
        batchId: batch.batchId,
        merkleRoot: expectedRoot,
        leafHash: leafHash || "",
        computedRoot: "",
        rawOrdersPruned: batch.rawOrdersPruned,
        onChainTxSig: batch.onChainTxSig,
        error: "Provide either matchId or (leafHash + proof)",
      };
    }

    const res = computeRootFromProof(leafHash, proof);
    if (!res.ok) {
      return {
        verified: false,
        batchId: batch.batchId,
        merkleRoot: expectedRoot,
        leafHash,
        computedRoot: "",
        rawOrdersPruned: batch.rawOrdersPruned,
        onChainTxSig: batch.onChainTxSig,
        error: res.error,
      };
    }

    const verified = res.computedRoot === expectedRoot && expectedRoot !== ZERO_HASH_HEX;
    return {
      verified,
      batchId: batch.batchId,
      merkleRoot: expectedRoot,
      leafHash: leafHash.toLowerCase(),
      computedRoot: res.computedRoot,
      rawOrdersPruned: batch.rawOrdersPruned,
      onChainTxSig: batch.onChainTxSig,
    };
  }

  public getBatchesSummary(limit = 25): BatchCommitmentSummary[] {
    return Array.from(this.batches.values())
      .sort((a, b) => b.batchId - a.batchId)
      .slice(0, Math.max(1, Math.min(100, limit)))
      .map((b) => this.toSummary(b));
  }

  private toSummary(batch: InternalBatch): BatchCommitmentSummary {
    const merkleRoot = batch.sealed
      ? batch.merkleRoot
      : buildMerkleTree(batch.rawMatches.map((m) => hashMatchLeaf(m))).root;
    return {
      batchId: batch.batchId,
      merkleRoot,
      matchCount: batch.matchCount,
      totalVolumeUsd: batch.totalVolumeUsd,
      windowStartMs: batch.windowStartMs,
      windowEndMs: batch.windowEndMs,
      publishedAtMs: batch.publishedAtMs,
      onChainTxSig: batch.onChainTxSig,
      rawOrdersPruned: batch.rawOrdersPruned,
      sampleMatchIds: [...batch.sampleMatchIds],
    };
  }
}
