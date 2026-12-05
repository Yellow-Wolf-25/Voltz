# Voltz Matching Engine & Verifiable Commitment Design

## 1. Decision: Hybrid Off-Chain Matching with 2-Hour On-Chain Merkle Commitments

Voltz executes order matching (FIFO CLOB + dynamic Gaussian `pm-AMM`) **off-chain** in the hardened Node/TypeScript engine and anchors cryptographic **Merkle batch commitments on Solana every 2 hours** via `publish_batch_commitment`.

### Tradeoff Matrix: Pure On-Chain vs. Off-Chain + 2h Verifiable Commitments

| Dimension | Pure On-Chain CLOB / AMM | Off-Chain Matching + 2h On-Chain Merkle Commitment (Chosen) |
| --- | --- | --- |
| **Compute Units / Gas** | High: ~45k–120k CU per match + rent per resting order PDA; multi-fill sweeps risk exceeding 200k–1.4M CU limits. | **O(1) on-chain per 2h batch** (~15k CU, 1 fixed-size `MatchBatchCommitment` PDA = 109 bytes). Zero per-order rent overhead. |
| **Latency & UX** | 400ms–1.2s slot confirmation + wallet signing friction on every cancel/replace. | **Sub-50ms** matching and WebSocket broadcast; seamless 1-click session trading. |
| **MEV / Front-Running** | Exposed to validator reordering, sandwiching, and latency-sniping on public mempool/slots. | Private FIFO price-time priority matching + pre-expiry cutoffs (10s–30s) + anti-snipe cubic fee surge eliminates public mempool sandwiching. |
| **Trust & Auditability** | Fully trustless per-tx state transitions. | **Cryptographically verifiable post-hoc**: every match leaf is hashed into an immutable on-chain `merkle_root` every 2 hours. Any trader or auditor can prove inclusion of their fill against the on-chain root. |
| **Storage Cost & Pruning** | Unbounded ledger bloat if every historical order is stored in PDAs. | Raw order/fill payloads are **automatically pruned after 15 days**, while immutable batch roots and compact proof records remain indefinitely for verification. |

---

## 2. Canonical Match Leaf & Merkle Tree Specification

### 2.1 Canonical Match Record
Every executed fill (CLOB match, `pm-AMM` taker fill, early exit, catalyst fill, or Voltz Shield leg) produces a canonical deterministic JSON preimage:

```json
{
  "matchId": "<uuid>",
  "batchId": 12345,
  "seriesId": "BTC-15M",
  "roundNumber": 2100,
  "wallet": "<base58-pubkey>",
  "side": "YES",
  "orderType": "CLOB_MATCH",
  "contractsE6": 150000000,
  "execPriceE6": 520000,
  "notionalE6": 78000000,
  "feeE6": 780000,
  "tsMs": 1735000000000
}
```

### 2.2 Domain-Separated SHA-256 Hashing
To prevent second-preimage attacks between leaves and internal nodes:
- **Leaf Hash**: `H_leaf = SHA256(0x00 || canonicalJsonBytes)`
- **Internal Node Hash**: `H_node = SHA256(0x01 || leftHash32 || rightHash32)`
- **Odd-Node Rule**: If a tree level has an odd number of nodes, the trailing node is duplicated (`H_node(last, last)`) before hashing to the parent level.
- **Empty Batch**: A 2-hour window with zero matches produces `merkle_root = [0u8; 32]` (all zeros) and `match_count = 0` (optionally skipped on-chain unless explicitly finalized).
- **Max Proof Depth**: Verification strictly enforces `proof.length <= 32` (supports up to $2^{32}$ matches per 2-hour window) to prevent unbounded loop DoS.

---

## 3. On-Chain `MatchBatchCommitment` PDA Specification

Each 2-hour window is indexed by `batch_id: u64 = floor(window_start_sec / 7200)`.

- **PDA Seeds**: `[b"match_batch", &batch_id.to_le_bytes()]`
- **Instruction**: `publish_batch_commitment(batch_id, merkle_root, match_count, total_volume_e6, window_start, window_end)`
- **Security Invariants**:
  1. **Authority-gated**: Only `global_config.authority` (Keeper) can publish.
  2. **Immutable once written**: Uses Anchor `init` (not `init_if_needed`), so an existing `batch_id` PDA can never be overwritten or rewritten retroactively.
  3. **Window validation**: `window_end > window_start`, `window_end - window_start <= 7_200` (2 hours), and if `match_count > 0` then `merkle_root != [0u8; 32]`.
  4. **O(1) Space & Compute**: Fixed 101-byte struct (+ 8-byte Anchor discriminator = 109 bytes total), zero dynamic vectors or loops.

```rust
#[account]
#[derive(InitSpace)]
pub struct MatchBatchCommitment {
    pub batch_id: u64,
    pub merkle_root: [u8; 32],
    pub match_count: u32,
    pub total_volume_e6: u64,
    pub window_start: i64,
    pub window_end: i64,
    pub published_at: i64,
    pub authority: Pubkey,
    pub bump: u8,
}
```

---

## 4. 15-Day Raw Order Pruning & Post-Pruning Verifiability

### Retention Lifecycle
1. **Active Window (`T = 0..2h`)**: Raw order/match records accumulate in memory/DB for the current 2-hour window (`7_200_000 ms`).
2. **Batch Seal (`T = 2h`)**:
   - The engine seals the batch, builds the binary SHA-256 Merkle tree, and computes `merkleRoot`.
   - For every match in the batch, the engine stores a compact `CompactMatchProof`: `{ matchId, batchId, leafHash, proof: Array<{ hash, position: "left" | "right" }> }`.
   - The keeper publishes `(batchId, merkleRoot, matchCount, totalVolumeE6, windowStart, windowEnd)` to Solana via `publish_batch_commitment` (recording `onChainTxSig`).
3. **Raw Order Pruning (`T > 15 days = 1_296_000_000 ms`)**:
   - A periodic pruning sweep (`pruneExpiredRawOrders(nowMs)`) deletes all raw order payloads (`rawMatches`) for sealed batches where `nowMs - batch.windowEndMs > 15 days`, marking `batch.rawOrdersPruned = true`.
   - **What is kept**:
     - `BatchCommitmentRecord` (`batchId`, `merkleRoot`, `matchCount`, `totalVolumeUsd`, `windowStartMs`, `windowEndMs`, `publishedAtMs`, `onChainTxSig`, `rawOrdersPruned: true`).
     - Compact `CompactMatchProof` index (`matchId -> { leafHash, proof }`) or user-exported proof receipts.
4. **Verification After Deletion**:
   - Anyone possessing either `(batchId, matchId)` (using retained compact proof metadata) OR `(batchId, leafHash, proof)` (self-custodied receipt) can recompute the Merkle root in $O(\log N)$ SHA-256 steps and compare it against both the backend's sealed `merkleRoot` and the immutable on-chain `MatchBatchCommitment` PDA.
   - Deleting raw order PII/payloads after 15 days keeps memory and database storage bounded while preserving 100% cryptographic verifiability of every historical match forever.
