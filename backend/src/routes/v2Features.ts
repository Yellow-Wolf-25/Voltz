import crypto from "node:crypto";
import express, { Request, Response, Router } from "express";
import { AccountMode, ComboLeg, HttpStatusError, VoltEngine } from "../engine";
import {
  assertFinitePositive,
  logSecurityEvent,
  requireAuth,
} from "../auth";
import {
  CATALOG_MARKETS,
  getCatalogMarketById,
  getCatalogMarkets,
  getMarketDisputeInfo,
  recordCatalogMarketVolume,
} from "../marketsCatalog";
import { registerCommunityRoutes } from "../communityMarkets";
import {
  SPARK_PM_AMM_PROGRAM_ID,
  VOLTZ_PROGRAM_ID,
  computeLvrComparisonCurve,
  quoteSmartRoute,
} from "../router";
import { registerV3Routes } from "../v3Features";

// ============================================================================
// SHA-256 2-Hour Match Commitment Merkle Utilities (Bounded & Safe by Design)
// ============================================================================

export interface MerkleProofStep {
  hash: string;
  position: "left" | "right";
}

export interface MatchCommitmentLeaf {
  matchId: string;
  marketId: string;
  side: "YES" | "NO";
  price: number;
  sizeUsd: number;
  matchedAtMs: number;
  leafHash: string;
}

export interface MatchCommitmentBatch {
  batchId: string;
  merkleRoot: string;
  matchCount: number;
  totalVolumeUsd: number;
  windowStartMs: number;
  windowEndMs: number;
  publishedAtMs: number;
  onChainTxSig: string;
  /** True once >15 days old and raw orderbook rows have been pruned */
  rawOrdersPruned: boolean;
  retentionPolicy: string;
  sampleMatchIds: string[];
}

interface StoredBatchRecord extends MatchCommitmentBatch {
  /** Compact leaf hashes + proofs retained even after raw orders are pruned at 15 days */
  leafHashesByMatchId: Map<string, string>;
  proofsByMatchId: Map<string, MerkleProofStep[]>;
  /** Raw order payloads (cleared when rawOrdersPruned = true) */
  rawMatches: MatchCommitmentLeaf[] | null;
}

const HEX_64_RE = /^[a-f0-9]{64}$/i;
const MAX_PROOF_DEPTH = 32;
const MAX_STORED_CATALYST_POSITIONS = 5_000;
const MAX_STORED_SHIELDS = 5_000;

export function sha256Hex(input: string | Buffer): string {
  return crypto.createHash("sha256").update(input).digest("hex");
}

export function hashMerklePair(leftHex: string, rightHex: string): string {
  const payload = Buffer.concat([
    Buffer.from([0x01]),
    Buffer.from(leftHex.toLowerCase(), "hex"),
    Buffer.from(rightHex.toLowerCase(), "hex"),
  ]);
  return sha256Hex(payload);
}

export function computeMatchLeafHash(params: {
  matchId: string;
  marketId: string;
  side: "YES" | "NO";
  price: number;
  sizeUsd: number;
  matchedAtMs: number;
}): string {
  const canonical = JSON.stringify({
    matchId: params.matchId,
    marketId: params.marketId,
    side: params.side,
    price: Number(params.price.toFixed(6)),
    sizeUsd: Number(params.sizeUsd.toFixed(2)),
    matchedAtMs: params.matchedAtMs,
  });
  return sha256Hex(
    Buffer.concat([Buffer.from([0x00]), Buffer.from(`voltz-match-v1:${canonical}`, "utf8")])
  );
}

export function buildMerkleTree(leafHashes: string[]): {
  root: string;
  proofs: MerkleProofStep[][];
} {
  if (leafHashes.length === 0) {
    return { root: sha256Hex("voltz-empty-batch"), proofs: [] };
  }
  const levels: string[][] = [leafHashes.map((h) => h.toLowerCase())];
  while (levels[levels.length - 1].length > 1) {
    const cur = levels[levels.length - 1];
    const next: string[] = [];
    for (let i = 0; i < cur.length; i += 2) {
      const left = cur[i];
      const right = i + 1 < cur.length ? cur[i + 1] : cur[i];
      next.push(hashMerklePair(left, right));
    }
    levels.push(next);
  }

  const proofs: MerkleProofStep[][] = leafHashes.map((_, leafIdx) => {
    const steps: MerkleProofStep[] = [];
    let idx = leafIdx;
    for (let lvl = 0; lvl < levels.length - 1; lvl++) {
      const layer = levels[lvl];
      const isRight = idx % 2 === 1;
      const siblingIdx = isRight ? idx - 1 : idx + 1;
      const siblingHash = siblingIdx < layer.length ? layer[siblingIdx] : layer[idx];
      steps.push({
        hash: siblingHash,
        position: isRight ? "left" : "right",
      });
      idx = Math.floor(idx / 2);
    }
    return steps;
  });

  return {
    root: levels[levels.length - 1][0],
    proofs,
  };
}

export function verifyMerkleProof(
  leafHash: string,
  proof: MerkleProofStep[],
  expectedRoot: string
): { verified: boolean; computedRoot: string } {
  if (!HEX_64_RE.test(leafHash) || !HEX_64_RE.test(expectedRoot)) {
    return { verified: false, computedRoot: "" };
  }
  if (!Array.isArray(proof) || proof.length > MAX_PROOF_DEPTH) {
    return { verified: false, computedRoot: "" };
  }
  let current = leafHash.toLowerCase();
  for (const step of proof) {
    if (!step || !HEX_64_RE.test(step.hash)) {
      return { verified: false, computedRoot: "" };
    }
    if (step.position !== "left" && step.position !== "right") {
      return { verified: false, computedRoot: "" };
    }
    current =
      step.position === "left"
        ? hashMerklePair(step.hash, current)
        : hashMerklePair(current, step.hash);
  }
  return {
    verified: current === expectedRoot.toLowerCase(),
    computedRoot: current,
  };
}

function createSeededCommitmentBatches(): Map<string, StoredBatchRecord> {
  const now = Date.now();
  const twoHoursMs = 2 * 3600 * 1000;
  const sixteenDaysMs = 16 * 86_400_000;

  const buildBatch = (opts: {
    batchId: string;
    windowStartMs: number;
    onChainTxSig: string;
    pruneRawOrders: boolean;
    seedMatches: Array<{
      matchId: string;
      marketId: string;
      side: "YES" | "NO";
      price: number;
      sizeUsd: number;
      offsetMs: number;
    }>;
  }): StoredBatchRecord => {
    const leaves: MatchCommitmentLeaf[] = opts.seedMatches.map((m) => {
      const matchedAtMs = opts.windowStartMs + m.offsetMs;
      return {
        matchId: m.matchId,
        marketId: m.marketId,
        side: m.side,
        price: m.price,
        sizeUsd: m.sizeUsd,
        matchedAtMs,
        leafHash: computeMatchLeafHash({
          matchId: m.matchId,
          marketId: m.marketId,
          side: m.side,
          price: m.price,
          sizeUsd: m.sizeUsd,
          matchedAtMs,
        }),
      };
    });

    const { root, proofs } = buildMerkleTree(leaves.map((l) => l.leafHash));
    const leafHashesByMatchId = new Map<string, string>();
    const proofsByMatchId = new Map<string, MerkleProofStep[]>();
    leaves.forEach((l, idx) => {
      leafHashesByMatchId.set(l.matchId, l.leafHash);
      proofsByMatchId.set(l.matchId, proofs[idx]);
    });

    const totalVolumeUsd = Number(
      leaves.reduce((acc, l) => acc + l.sizeUsd, 0).toFixed(2)
    );

    return {
      batchId: opts.batchId,
      merkleRoot: root,
      matchCount: leaves.length,
      totalVolumeUsd,
      windowStartMs: opts.windowStartMs,
      windowEndMs: opts.windowStartMs + twoHoursMs,
      publishedAtMs: opts.windowStartMs + twoHoursMs + 4_500,
      onChainTxSig: opts.onChainTxSig,
      rawOrdersPruned: opts.pruneRawOrders,
      retentionPolicy:
        "Raw order rows pruned after 15 days; on-chain Merkle root & compact inclusion proofs retained permanently.",
      sampleMatchIds: leaves.map((l) => l.matchId),
      leafHashesByMatchId,
      proofsByMatchId,
      rawMatches: opts.pruneRawOrders ? null : leaves,
    };
  };

  const recentBatch = buildBatch({
    batchId: "BATCH-2H-LIVE-0142",
    windowStartMs: now - twoHoursMs - 60_000,
    onChainTxSig: "5vK9mXq2pR7nTz4wL8yB3cF6hJ1dG9eA2sN4uP8qW3xV7kM",
    pruneRawOrders: false,
    seedMatches: [
      { matchId: "M-0142-001", marketId: "BTC-5M", side: "YES", price: 0.54, sizeUsd: 1250, offsetMs: 120_000 },
      { matchId: "M-0142-002", marketId: "SOL-15M", side: "NO", price: 0.41, sizeUsd: 840, offsetMs: 640_000 },
      { matchId: "M-0142-003", marketId: "IPO-STRIPE-VAL", side: "YES", price: 0.62, sizeUsd: 2400, offsetMs: 1_900_000 },
      { matchId: "M-0142-004", marketId: "CAT-NVDA-EARNINGS", side: "YES", price: 0.47, sizeUsd: 3100, offsetMs: 4_200_000 },
    ],
  });

  const prunedHistoricalBatch = buildBatch({
    batchId: "BATCH-2H-ARCH-0018",
    windowStartMs: now - sixteenDaysMs,
    onChainTxSig: "3nR8pL2xT6vM9kQ4wY7cH1jF5dB8gA3sE2uN6zP9qK4mX8w",
    pruneRawOrders: true,
    seedMatches: [
      { matchId: "M-0018-001", marketId: "ETH-1H", side: "NO", price: 0.49, sizeUsd: 1750, offsetMs: 210_000 },
      { matchId: "M-0018-002", marketId: "MACRO-FED-RATE", side: "YES", price: 0.58, sizeUsd: 920, offsetMs: 1_450_000 },
      { matchId: "M-0018-003", marketId: "CAT-TSLA-EARNINGS", side: "NO", price: 0.49, sizeUsd: 2150, offsetMs: 3_600_000 },
      { matchId: "M-0018-004", marketId: "SOL-5M", side: "YES", price: 0.52, sizeUsd: 680, offsetMs: 5_800_000 },
    ],
  });

  const map = new Map<string, StoredBatchRecord>();
  map.set(recentBatch.batchId, recentBatch);
  map.set(prunedHistoricalBatch.batchId, prunedHistoricalBatch);
  return map;
}

// ============================================================================
// Catalyst & Voltz Shield Records
// ============================================================================

export interface CatalystPositionRecord {
  id: string;
  wallet: string;
  marketId: string;
  marketTitle: string;
  ticker: string;
  side: "YES" | "NO";
  collateralUsd: number;
  maxLossUsd: number;
  entryPrice: number;
  shares: number;
  maxPayoutUsd: number;
  zeroLiquidation: true;
  autoSettleCurrency: "USDC";
  autoSettleAtIso: string;
  status: "OPEN" | "SETTLED" | "REFUNDED";
  openedAtMs: number;
}

export interface VoltzShieldRecord {
  shieldId: string;
  wallet: string;
  perpMarketId: "SOL-PERP" | "ETH-PERP" | "BTC-PERP";
  perpSide: "LONG" | "SHORT";
  perpMarginUsd: number;
  perpLeverage: number;
  perpNotionalUsd: number;
  perpEntryPrice: number;
  perpPositionId: string | null;
  shieldSeriesId: string;
  shieldSide: "YES" | "NO";
  shieldMarginUsd: number;
  shieldPositionId: string | null;
  totalMarginUsd: number;
  protectedDownsideSummary: string;
  openedAtMs: number;
}

function handleV2Error(res: Response, err: unknown): void {
  if (err instanceof HttpStatusError) {
    res.status(err.statusCode).json({ ok: false, error: err.message });
    return;
  }
  res.status(400).json({ ok: false, error: (err as Error).message || "Invalid request" });
}

export function createV2FeaturesRouter(
  engine: VoltEngine,
  onMutate?: () => void
): Router {
  const router = express.Router();

  const commitmentBatches = createSeededCommitmentBatches();
  const shieldRecords: VoltzShieldRecord[] = [];
  const claimedInvalidRefunds = new Set<string>();
  const communityManager = registerCommunityRoutes(router, engine, onMutate);

  engine.registerPersistenceModule("v2Features", {
    dump: () => ({
      shieldRecords: shieldRecords.slice(-1000),
      claimedInvalidRefunds: Array.from(claimedInvalidRefunds),
    }),
    load: (raw) => {
      if (!raw || typeof raw !== "object") return;
      const data = raw as {
        shieldRecords?: VoltzShieldRecord[];
        claimedInvalidRefunds?: string[];
      };
      if (Array.isArray(data.shieldRecords)) {
        shieldRecords.splice(0, shieldRecords.length, ...data.shieldRecords);
      }
      if (Array.isArray(data.claimedInvalidRefunds)) {
        claimedInvalidRefunds.clear();
        for (const k of data.claimedInvalidRefunds) claimedInvalidRefunds.add(k);
      }
    },
  });

  // --------------------------------------------------------------------------
  // 1. Markets Catalog (IPO, Macro, Equities, Crypto, Catalyst & Community) — Public GET
  // --------------------------------------------------------------------------
  router.get("/markets", (req: Request, res: Response) => {
    const category =
      typeof req.query.category === "string" ? req.query.category.slice(0, 24) : undefined;
    const markets = getCatalogMarkets(category);
    res.json({
      ok: true,
      count: markets.length,
      categories: ["IPO", "CATALYST", "MACRO", "EQUITIES", "CRYPTO", "COMMUNITY"],
      markets,
    });
  });

  router.get("/markets/:id", (req: Request, res: Response) => {
    const id = String(req.params.id || "").slice(0, 48);
    const market = getCatalogMarketById(id);
    if (!market) {
      res.status(404).json({ ok: false, error: `Market '${id}' not found` });
      return;
    }
    res.json({ ok: true, market });
  });

  router.get("/markets/:id/dispute-info", (req: Request, res: Response) => {
    const id = String(req.params.id || "").slice(0, 48);
    const info = getMarketDisputeInfo(id);
    if (!info) {
      res.status(404).json({ ok: false, error: `Market '${id}' not found` });
      return;
    }
    res.json({ ok: true, ...info });
  });

  // Safe Invalid-Market Refund Claim (Double-claim guarded, requireAuth)
  router.post("/markets/:id/claim-refund", requireAuth, (req: Request, res: Response) => {
    try {
      const id = String(req.params.id || "").slice(0, 48);
      const market = getCatalogMarketById(id);
      if (!market) {
        throw new HttpStatusError(404, `Market '${id}' not found`);
      }
      if (market.status !== "INVALID_REFUND") {
        throw new HttpStatusError(
          409,
          `Market '${market.id}' is currently ${market.status}; invalid-market refunds are only claimable when status is INVALID_REFUND.`
        );
      }
      const claimKey = `${req.auth!.wallet}:${market.id}`;
      if (claimedInvalidRefunds.has(claimKey)) {
        throw new HttpStatusError(409, "Invalid-market refund already claimed for this wallet");
      }
      claimedInvalidRefunds.add(claimKey);
      onMutate?.();
      res.json({
        ok: true,
        marketId: market.id,
        wallet: req.auth!.wallet,
        refundPercentage: 100,
        currency: market.autoSettleCurrency,
      });
    } catch (e) {
      handleV2Error(res, e);
    }
  });

  // --------------------------------------------------------------------------
  // 2. 2-Hour Match Commitment Proofs & Verifier — Public Read/Verify
  // --------------------------------------------------------------------------
  router.get("/commitments", (_req: Request, res: Response) => {
    const seededBatches: MatchCommitmentBatch[] = Array.from(commitmentBatches.values()).map(
      ({ leafHashesByMatchId: _l, proofsByMatchId: _p, rawMatches: _r, ...pub }) => pub
    );
    const engineBatches: MatchCommitmentBatch[] = engine.getCommitmentBatches().map((b) => ({
      batchId: String(b.batchId),
      merkleRoot: b.merkleRoot,
      matchCount: b.matchCount,
      totalVolumeUsd: b.totalVolumeUsd,
      windowStartMs: b.windowStartMs,
      windowEndMs: b.windowEndMs,
      publishedAtMs: b.publishedAtMs ?? b.windowEndMs,
      onChainTxSig: b.onChainTxSig ?? "pending-devnet-anchor",
      rawOrdersPruned: b.rawOrdersPruned,
      retentionPolicy: "Raw order records deleted after 15 days; 2h Merkle root + proofs remain permanently verifiable.",
      sampleMatchIds: b.sampleMatchIds,
    }));
    const seen = new Set(engineBatches.map((b) => b.batchId));
    const mergedBatches = [
      ...engineBatches,
      ...seededBatches.filter((b) => !seen.has(b.batchId)),
    ];
    res.json({
      ok: true,
      intervalHours: 2,
      rawOrderRetentionDays: 15,
      batches: mergedBatches,
    });
  });

  router.get("/commitments/:batchId/proof/:matchId", (req: Request, res: Response) => {
    const batchId = String(req.params.batchId || "").slice(0, 64);
    const matchId = String(req.params.matchId || "").slice(0, 64);

    const numericBatchId = Number(batchId);
    if (Number.isInteger(numericBatchId) && numericBatchId >= 0) {
      const engineProof = engine.getMatchProof(numericBatchId, matchId);
      if (engineProof) {
        const batchMeta = engine.getCommitmentBatches().find((b) => b.batchId === numericBatchId);
        res.json({
          ok: true,
          batchId: String(engineProof.batchId),
          matchId: engineProof.matchId,
          merkleRoot: batchMeta?.merkleRoot ?? "",
          leafHash: engineProof.leafHash,
          proof: engineProof.proof,
          rawOrdersPruned: batchMeta?.rawOrdersPruned ?? false,
          onChainTxSig: batchMeta?.onChainTxSig ?? "pending-devnet-anchor",
        });
        return;
      }
    }

    const batch = commitmentBatches.get(batchId);
    if (!batch) {
      res.status(404).json({ ok: false, error: `Commitment batch '${batchId}' not found` });
      return;
    }
    const leafHash = batch.leafHashesByMatchId.get(matchId);
    const proof = batch.proofsByMatchId.get(matchId);
    if (!leafHash || !proof) {
      res.status(404).json({ ok: false, error: `Match '${matchId}' not found in batch '${batchId}'` });
      return;
    }
    res.json({
      ok: true,
      batchId: batch.batchId,
      matchId,
      merkleRoot: batch.merkleRoot,
      leafHash,
      proof,
      rawOrdersPruned: batch.rawOrdersPruned,
      onChainTxSig: batch.onChainTxSig,
    });
  });

  router.post("/commitments/verify", (req: Request, res: Response) => {
    try {
      const batchId = String(req.body?.batchId || "").trim().slice(0, 64);
      const matchId =
        typeof req.body?.matchId === "string" ? req.body.matchId.trim().slice(0, 64) : undefined;
      const customLeafHash =
        typeof req.body?.leafHash === "string" ? req.body.leafHash.trim() : undefined;
      const customProof = Array.isArray(req.body?.proof)
        ? (req.body.proof as MerkleProofStep[])
        : undefined;

      if (customProof && customProof.length > MAX_PROOF_DEPTH) {
        throw new HttpStatusError(400, `Merkle proof depth exceeds maximum (${MAX_PROOF_DEPTH})`);
      }

      const numericBatchId = Number(batchId);
      if (
        !commitmentBatches.has(batchId) &&
        Number.isInteger(numericBatchId) &&
        numericBatchId >= 0
      ) {
        const engineRes = engine.verifyMatchCommitment({
          batchId: numericBatchId,
          matchId,
          leafHash: customLeafHash,
          proof: customProof,
        });
        res.json({
          ok: true,
          verified: engineRes.verified,
          batchId: String(engineRes.batchId),
          matchId: matchId ?? null,
          merkleRoot: engineRes.merkleRoot,
          leafHash: engineRes.leafHash,
          computedRoot: engineRes.computedRoot,
          proofSteps: customProof?.length ?? 0,
          rawOrdersPruned: engineRes.rawOrdersPruned,
          onChainTxSig: engineRes.onChainTxSig ?? "pending-devnet-anchor",
        });
        return;
      }

      const batch = commitmentBatches.get(batchId);
      if (!batch) {
        throw new HttpStatusError(404, `Commitment batch '${batchId}' not found`);
      }

      let leafHash = customLeafHash;
      let proof = customProof;

      if (matchId && (!leafHash || !proof)) {
        leafHash = leafHash || batch.leafHashesByMatchId.get(matchId);
        proof = proof || batch.proofsByMatchId.get(matchId);
      }

      if (!leafHash || !proof) {
        throw new HttpStatusError(
          400,
          "Provide a valid matchId in this batch, or both leafHash (64-hex) and proof array"
        );
      }

      if (proof.length > MAX_PROOF_DEPTH) {
        throw new HttpStatusError(400, `Merkle proof depth exceeds maximum (${MAX_PROOF_DEPTH})`);
      }

      const { verified, computedRoot } = verifyMerkleProof(leafHash, proof, batch.merkleRoot);
      res.json({
        ok: true,
        verified,
        batchId: batch.batchId,
        matchId: matchId ?? null,
        merkleRoot: batch.merkleRoot,
        leafHash: leafHash.toLowerCase(),
        computedRoot,
        proofSteps: proof.length,
        rawOrdersPruned: batch.rawOrdersPruned,
        onChainTxSig: batch.onChainTxSig,
      });
    } catch (e) {
      handleV2Error(res, e);
    }
  });

  // --------------------------------------------------------------------------
  // 3. Zero-Liquidation Max-Loss Catalyst Positions — Auth Required on POST
  // --------------------------------------------------------------------------
  router.get("/catalyst/positions", (req: Request, res: Response) => {
    const wallet =
      typeof req.query.wallet === "string" ? req.query.wallet.trim().slice(0, 48) : undefined;
    res.json({
      ok: true,
      positions: engine.getCatalystPositions(wallet),
    });
  });

  router.post("/catalyst/open", requireAuth, (req: Request, res: Response) => {
    try {
      if (engine.isPaused()) {
        throw new HttpStatusError(503, "Protocol trading is temporarily paused");
      }
      const marketId = String(req.body?.marketId || "").trim().slice(0, 48);
      const side = req.body?.side === "NO" ? "NO" : req.body?.side === "YES" ? "YES" : null;
      if (!side) {
        throw new HttpStatusError(400, "side must be 'YES' or 'NO'");
      }
      const collateralUsd = assertFinitePositive(req.body?.collateralUsd, "collateralUsd", 1, 50_000);

      const market = getCatalogMarketById(marketId);
      if (!market) {
        throw new HttpStatusError(404, `Catalog market '${marketId}' not found`);
      }
      if (market.status !== "OPEN") {
        throw new HttpStatusError(409, `Market '${market.id}' is not open for new positions`);
      }

      const entryPrice = side === "YES" ? market.yesPrice : market.noPrice;
      const result = engine.openCatalystPosition({
        wallet: req.auth!.wallet,
        marketId: market.id,
        side,
        collateralUsd,
        entryPrice,
        auth: req.auth,
      });
      recordCatalogMarketVolume(market.id, collateralUsd);
      communityManager.touchPredictionActivity(market.id, collateralUsd);
      onMutate?.();
      res.json({
        ok: true,
        position: {
          ...result.position,
          marketTitle: market.title,
          ticker: market.ticker,
          autoSettleCurrency: "USDC",
          autoSettleAtIso: market.resolutionTime,
        },
      });
    } catch (e) {
      handleV2Error(res, e);
    }
  });

  // --------------------------------------------------------------------------
  // 4. 1-Click Voltz Shield (Perp + Opposite Short-Window Prediction Hedge)
  // --------------------------------------------------------------------------
  router.get("/shield/positions", (req: Request, res: Response) => {
    const wallet =
      typeof req.query.wallet === "string" ? req.query.wallet.trim().slice(0, 48) : undefined;
    const items = wallet
      ? shieldRecords.filter((s) => s.wallet === wallet)
      : shieldRecords.slice(-50);
    res.json({ ok: true, shields: items });
  });

  router.post("/shield/open", requireAuth, (req: Request, res: Response) => {
    try {
      if (engine.isPaused()) {
        throw new HttpStatusError(503, "Protocol trading is temporarily paused");
      }
      const perpMarketId = String(req.body?.perpMarketId || "").trim() as
        | "SOL-PERP"
        | "ETH-PERP"
        | "BTC-PERP";
      if (
        perpMarketId !== "SOL-PERP" &&
        perpMarketId !== "ETH-PERP" &&
        perpMarketId !== "BTC-PERP"
      ) {
        throw new HttpStatusError(400, "perpMarketId must be SOL-PERP, ETH-PERP, or BTC-PERP");
      }
      const perpSide =
        req.body?.perpSide === "SHORT" ? "SHORT" : req.body?.perpSide === "LONG" ? "LONG" : null;
      if (!perpSide) {
        throw new HttpStatusError(400, "perpSide must be 'LONG' or 'SHORT'");
      }
      const perpMarginUsd = assertFinitePositive(req.body?.perpMarginUsd, "perpMarginUsd", 5, 50_000);
      const perpLeverage = assertFinitePositive(req.body?.perpLeverage ?? 10, "perpLeverage", 1, 50);
      const shieldMarginUsd = assertFinitePositive(
        req.body?.shieldMarginUsd,
        "shieldMarginUsd",
        1,
        25_000
      );

      const assetPrefix = perpMarketId.split("-")[0]; // SOL | ETH | BTC
      const requestedSeries = String(req.body?.shieldSeriesId || `${assetPrefix}-15M`)
        .trim()
        .toUpperCase()
        .slice(0, 24);
      const validSeries = new Set([
        `${assetPrefix}-5M`,
        `${assetPrefix}-15M`,
        `${assetPrefix}-1H`,
      ]);
      if (!validSeries.has(requestedSeries)) {
        throw new HttpStatusError(
          400,
          `shieldSeriesId must match ${assetPrefix} short-window market (${Array.from(validSeries).join(", ")})`
        );
      }

      // Opposite hedge direction: LONG perp -> NO downside shield; SHORT perp -> YES upside shield
      const shieldSide: "YES" | "NO" = perpSide === "LONG" ? "NO" : "YES";
      const wallet = req.auth!.wallet;

      // Pre-check available balance so both legs execute atomically without partial state
      const account = engine.getOrCreateAuthenticatedWallet(wallet);
      const totalMarginUsd = Number((perpMarginUsd + shieldMarginUsd).toFixed(2));
      const availableUsd =
        account.activeMode === "DEMO" ? account.demoBalanceUsd : account.liveBalanceUsd;
      if (availableUsd + 1e-6 < totalMarginUsd) {
        throw new HttpStatusError(
          400,
          `Insufficient balance for 1-Click Voltz Shield ($${availableUsd.toFixed(2)} available, $${totalMarginUsd.toFixed(2)} required).`
        );
      }

      // Leg 1: Open perpetual position
      const perpRes = engine.openPerpPosition({
        wallet,
        marketId: perpMarketId,
        side: perpSide,
        marginUsd: perpMarginUsd,
        leverage: perpLeverage,
        tpPrice: null,
        slPrice: null,
        auth: req.auth,
      });

      // Leg 2: Open opposite short-window prediction shield (rollback leg 1 if leg 2 fails)
      let hedgeRes: ReturnType<VoltEngine["executeTrade"]>;
      try {
        hedgeRes = engine.executeTrade({
          wallet,
          seriesId: requestedSeries,
          side: shieldSide,
          marginUsd: shieldMarginUsd,
          leverage: 1,
          orderType: "MARKET",
          autoRoll: false,
          auth: req.auth,
        });
      } catch (leg2Err) {
        logSecurityEvent("VOLTZ_SHIELD_LEG2_ROLLBACK", {
          wallet,
          perpPositionId: perpRes.perpPosition.id,
          reason: (leg2Err as Error).message,
        });
        try {
          engine.closePerpPosition(wallet, perpRes.perpPosition.id, req.auth);
        } catch {
          // best-effort rollback
        }
        throw leg2Err;
      }

      const shieldRecord: VoltzShieldRecord = {
        shieldId: `shd_${crypto.randomBytes(6).toString("hex")}`,
        wallet,
        perpMarketId,
        perpSide,
        perpMarginUsd,
        perpLeverage,
        perpNotionalUsd: perpRes.perpPosition.notionalUsd,
        perpEntryPrice: perpRes.perpPosition.entryPrice,
        perpPositionId: perpRes.perpPosition.id,
        shieldSeriesId: requestedSeries,
        shieldSide,
        shieldMarginUsd,
        shieldPositionId: hedgeRes.position?.id ?? null,
        totalMarginUsd,
        protectedDownsideSummary:
          perpSide === "LONG"
            ? `${perpLeverage}x ${perpMarketId} LONG paired with $${shieldMarginUsd.toFixed(2)} ${requestedSeries} NO downside shield`
            : `${perpLeverage}x ${perpMarketId} SHORT paired with $${shieldMarginUsd.toFixed(2)} ${requestedSeries} YES upside shield`,
        openedAtMs: Date.now(),
      };

      if (shieldRecords.length >= MAX_STORED_SHIELDS) {
        shieldRecords.shift();
      }
      shieldRecords.push(shieldRecord);
      onMutate?.();

      res.json({
        ok: true,
        shield: shieldRecord,
        perpPosition: perpRes.perpPosition,
        hedgePosition: hedgeRes.position ?? null,
      });
    } catch (e) {
      handleV2Error(res, e);
    }
  });

  // --------------------------------------------------------------------------
  // 5. Voltz Combo (2-3 Leg Zero-Liquidation Parlay) — Public GET, Auth POST
  // --------------------------------------------------------------------------
  router.get("/combo/positions", (req: Request, res: Response) => {
    const wallet =
      typeof req.query.wallet === "string" ? req.query.wallet.trim().slice(0, 48) : undefined;
    res.json({
      ok: true,
      combos: engine.getComboPositions(wallet),
    });
  });

  router.post("/combo/open", requireAuth, (req: Request, res: Response) => {
    try {
      if (engine.isPaused()) {
        throw new HttpStatusError(503, "Protocol trading is temporarily paused");
      }
      const stakeUsd = assertFinitePositive(req.body?.stakeUsd, "stakeUsd", 1, 25_000);
      const rawLegs = req.body?.legs;
      if (!Array.isArray(rawLegs) || (rawLegs.length !== 2 && rawLegs.length !== 3)) {
        throw new HttpStatusError(400, "legs must be an array of 2 or 3 distinct market legs");
      }

      const legs: ComboLeg[] = rawLegs.map((l: Record<string, unknown>) => ({
        marketId: String(l?.marketId || "").trim().slice(0, 64),
        title: String(l?.title || l?.marketId || "").trim().slice(0, 140),
        assetOrGroup: String(l?.assetOrGroup || "").trim().slice(0, 48),
        side: l?.side === "NO" ? "NO" : "YES",
        prob: Number(l?.prob),
      }));

      const result = engine.openComboPosition({
        wallet: req.auth!.wallet,
        stakeUsd,
        legs,
        auth: req.auth,
      });
      onMutate?.();
      res.json({
        ok: true,
        combo: result.combo,
      });
    } catch (e) {
      handleV2Error(res, e);
    }
  });

  // --------------------------------------------------------------------------
  // 6. LP Vault Analytics & Personal pm-AMM Staker Earnings — Public GET
  // --------------------------------------------------------------------------
  router.get("/vault/analytics", (req: Request, res: Response) => {
    const wallet =
      typeof req.query.wallet === "string" ? req.query.wallet.trim().slice(0, 48) : undefined;
    const rawMode =
      typeof req.query.mode === "string" ? req.query.mode.trim().toUpperCase() : undefined;
    const mode: AccountMode | undefined =
      rawMode === "DEMO" || rawMode === "DEVNET_LIVE" ? rawMode : undefined;

    res.json(engine.getVaultAnalytics({ wallet, mode }));
  });

  // --------------------------------------------------------------------------
  // 7. Smart Liquidity Router (Voltz CLOB vs Voltz pm-AMM vs Spark Devnet pm-AMM)
  // --------------------------------------------------------------------------
  router.get("/router/quote", async (req: Request, res: Response) => {
    try {
      const seriesId =
        typeof req.query.seriesId === "string" ? req.query.seriesId.trim().slice(0, 24) : "SOL-5M";
      const side =
        typeof req.query.side === "string" && req.query.side.trim().toUpperCase() === "NO"
          ? "NO"
          : "YES";
      const marginUsd = assertFinitePositive(
        req.query.marginUsd !== undefined ? Number(req.query.marginUsd) : 100,
        "marginUsd",
        1,
        50_000
      );
      const quote = await quoteSmartRoute(engine, { seriesId, side, marginUsd });
      res.json(quote);
    } catch (e) {
      handleV2Error(res, e);
    }
  });

  // --------------------------------------------------------------------------
  // 8. Live Risk, Oracle Health, OI Skew & Closed-Form LVR vs CPMM Overview
  // --------------------------------------------------------------------------
  router.get("/risk/overview", (_req: Request, res: Response) => {
    const state = engine.getFullState();
    const invLive = engine.verifyAccountingInvariant("DEVNET_LIVE");
    const invDemo = engine.verifyAccountingInvariant("DEMO");
    const vaultAnalytics = engine.getVaultAnalytics({ mode: "DEVNET_LIVE" });

    let predictionYesUsd = 0;
    let predictionNoUsd = 0;
    for (const m of state.markets) {
      predictionYesUsd += m.openInterestContracts * m.yesPrice;
      predictionNoUsd += m.openInterestContracts * m.noPrice;
    }
    let perpLongUsd = 0;
    let perpShortUsd = 0;
    for (const pm of state.perpMarkets) {
      perpLongUsd += pm.openInterestLongUsd;
      perpShortUsd += pm.openInterestShortUsd;
    }

    const totalAssetsUsd = vaultAnalytics.vault.tvlUsd;
    const totalOpenLiabilitiesUsd = Number(
      (predictionYesUsd + predictionNoUsd + (perpLongUsd + perpShortUsd) * 0.15).toFixed(2)
    );
    const solvencyRatioPct =
      totalOpenLiabilitiesUsd > 0
        ? Number(Math.min(9999, (totalAssetsUsd / totalOpenLiabilitiesUsd) * 100).toFixed(1))
        : 1000.0;

    const oracles = (["BTC", "ETH", "SOL"] as const).map((asset) => {
      const tick = state.oracles[asset];
      return {
        asset,
        spotPrice: tick.price,
        twap5Price: tick.twap5Price ?? tick.price,
        spreadBps: tick.confBps,
        stale: Boolean(tick.stale),
        divergent: Boolean(tick.divergent),
        source: tick.source,
        updatedAtMs: tick.updatedAtMs ?? state.serverTimeMs,
      };
    });

    const { lvrComparison, lvrSavedPct } = computeLvrComparisonCurve();

    res.json({
      ok: true,
      paused: engine.isPaused(),
      solvencyRatioPct,
      vaultConservationDriftUsd: Number(Math.max(invLive.driftUsd, invDemo.driftUsd).toFixed(6)),
      totalAssetsUsd,
      totalOpenLiabilitiesUsd,
      insuranceReserveUsd: vaultAnalytics.vault.insuranceReserveUsd,
      programs: {
        voltzProgramId: state.solana.programId || VOLTZ_PROGRAM_ID,
        sparkPmAmmProgramId: SPARK_PM_AMM_PROGRAM_ID,
      },
      oracles,
      oiSkew: {
        predictionYesUsd: Number(predictionYesUsd.toFixed(2)),
        predictionNoUsd: Number(predictionNoUsd.toFixed(2)),
        perpLongUsd: Number(perpLongUsd.toFixed(2)),
        perpShortUsd: Number(perpShortUsd.toFixed(2)),
      },
      lvrComparison,
      lvrSavedPct,
    });
  });

  // --------------------------------------------------------------------------
  // 9. Autonomous Agent SDK & Programmatic Trading API Overview
  // --------------------------------------------------------------------------
  router.get("/agent/overview", (_req: Request, res: Response) => {
    const state = engine.getFullState();
    res.json({
      ok: true,
      authScheme: "Ed25519 signature (voltz-login:<wallet>:<expiryMs>) -> HMAC-SHA256 Bearer token",
      endpoints: [
        { method: "POST", path: "/api/auth/login", description: "Verify Ed25519 wallet signature and issue HMAC bearer token" },
        { method: "GET", path: "/api/v2/router/quote", description: "Compare Voltz CLOB, Voltz Dynamic pm-AMM, and Spark Devnet pm-AMM execution" },
        { method: "GET", path: "/api/v2/risk/overview", description: "Live solvency ratio, conservation drift, Pyth oracle health, OI skew, and LVR curve" },
        { method: "GET", path: "/api/v2/vault/analytics", description: "LP vault TVL, share price, fee breakdown, and personal staker attribution" },
        { method: "POST", path: "/api/trade", description: "Execute 5m/15m/1h prediction market orders (1x-10x Voltz Boost)" },
        { method: "POST", path: "/api/v2/shield/open", description: "Atomically pair a perp position with an opposite short-window prediction shield" },
        { method: "POST", path: "/api/v2/combo/open", description: "Open a 2-3 leg zero-liquidation Voltz Combo parlay" },
        { method: "POST", path: "/api/v2/commitments/verify", description: "Verify SHA-256 Merkle inclusion proofs against 2-hour on-chain batch roots" },
      ],
      botScriptPath: "scripts/voltz-agent-bot.ts",
      rateLimits: {
        windowSec: 60,
        maxRequests: 120,
      },
      activeAgentSessions: state.leaderboard.length,
    });
  });

  // Expose catalog count for diagnostics
  router.get("/status", (_req: Request, res: Response) => {
    res.json({
      ok: true,
      catalogMarketsCount: CATALOG_MARKETS.length,
      commitmentBatchesCount: commitmentBatches.size + engine.getCommitmentBatches().length,
      catalystPositionsCount: engine.getCatalystPositions().length,
      comboPositionsCount: engine.getComboPositions().length,
      activeShieldsCount: shieldRecords.length,
    });
  });

  // Mount V3 Features (Prediction Credit, Yield Boost, Odds Auto-Exit, Stock Earn Vaults, Alerts & Proof)
  registerV3Routes(router, engine, onMutate);

  return router;
}
