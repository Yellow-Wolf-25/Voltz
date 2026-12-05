# Voltz Architecture Overview

Voltz is a full-stack Solana prediction markets and perpetual futures platform combining a Solana Anchor Rust program (`zerowick_pm`), a hardened Node.js/TypeScript matching and risk engine (`backend/`), and a Next.js App Router frontend (`web/`).

---

## 1. System Topology

```text
+-------------------------------------------------------------------+
|  Next.js Frontend (web/)                                          |
|  - Pages: /, /markets, /perps, /portfolio, /docs                  |
|  - State: VoltContext (REST + WebSocket /ws + fallback prices)    |
|  - Auth: Ed25519 wallet signature (Phantom/Solflare or embedded)  |
+------------------------------+------------------------------------+
                               | HTTPS + Bearer HMAC / WS
                               v
+-------------------------------------------------------------------+
|  Node.js / TypeScript Engine (backend/)                           |
|  - Express API + WebSocket server (src/index.ts)                  |
|  - Auth & rate limiting (src/auth.ts)                             |
|  - Pyth Hermes oracle streamer + TWAP + staleness (src/pyth.ts)   |
|  - Hybrid FIFO CLOB + Dynamic pm-AMM + Perps (src/engine.ts)      |
|  - Fixed-point / Gaussian math mirror (src/math.ts)               |
|  - 2h Verifiable Batch Commitments (src/matchingCommitment.ts)    |
|  - Persistence: Neon PostgreSQL (src/db.ts) or local JSON         |
+------------------------------+------------------------------------+
                               | Solana JSON-RPC (Devnet)
                               v
+-------------------------------------------------------------------+
|  Solana Anchor Program (contracts/programs/zerowick_pm/)          |
|  - Program ID: DaTxZgGFGKNhURZTBmYoWbDuqmiFcohWNRAZ4c3GiFf        |
|  - Fixed-point Gaussian pm-AMM & boundary-safe fees (src/math.rs) |
|  - Custody, OracleFeedState, Rounds, Perps, Commitments (lib.rs)  |
+-------------------------------------------------------------------+
```

---

## 2. On-Chain Anchor Program (`contracts/programs/zerowick_pm/`)

### Preserved Existing PDA Layouts
Existing deployed PDAs MUST preserve their exact byte layouts and seed derivations so live Devnet state remains backward-compatible:

| Account Struct | Seeds | Size (excl. 8B disc) | Layout Notes |
| --- | --- | --- | --- |
| `GlobalConfig` | `["global_config"]` | 79 B | **IMMUTABLE LAYOUT**: `authority`, `base_taker_fee_bps`, `maker_rebate_bps`, `yield_apy_bps`, `total_rounds_opened`, `total_volume_e6`, `total_perp_volume_e6`, `total_taker_fees_e6`, `total_maker_rebates_e6`, `bump` |
| `LpVault` | `["lp_vault"]` | 41 B | **IMMUTABLE LAYOUT**: `total_assets_e6`, `total_shares_e6`, `cumulative_lp_fees_e6`, `cumulative_lvr_saved_e6`, `last_yield_ts`, `bump` |
| `OracleFeedState` | `["oracle_feed"]` | 65 B | Keeper-attested `sol_price_e6`, `btc_price_e6`, `eth_price_e6`, `updated_ts` |
| `VaultEscrow` | `["vault_escrow"]` | 17 B | Native SOL custody for collateral & 2.5 SOL demo access fees |
| `DemoAccessPass` | `["demo_pass", user]` | 50 B | Verifiable on-chain unlock pass |
| `UserCollateral` | `["collateral", owner]` | 57 B | Per-user deposited/withdrawn lamport ledger |
| `LpPosition` | `["lp_pos", owner]` | 57 B | Share-based LP accounting + points |
| `SessionAuthority` | `["session", owner, delegate]` | 90 B | Scoped 1-click delegate key with spend cap & expiry |
| `MarketRound` | `["round", series_id, round_number]` | 124 B | Dynamic `pm-AMM` reserves (`x_yes_e6`, `y_no_e6`, `l0_e6`), strike/settlement |
| `UserPosition` | `["position", market_round, owner]` | 123 B | Binary/boosted prediction shares, margin, leverage, settled flag |
| `PerpPosition` | `["perp_pos", owner, asset_index, nonce]` | 112 B | 1x-50x perp position with TP/SL and liquidation price |

### Existing Instructions
- Protocol & Oracle: `initialize_protocol`, `post_oracle_prices`
- Custody & LP: `unlock_demo_mode`, `deposit_collateral`, `withdraw_collateral`, `deposit_lp`, `withdraw_lp`
- Session Keys: `create_session`, `revoke_session`
- Prediction Markets: `open_round`, `place_order`, `close_prediction_early`, `resolve_round`, `settle_position`
- Perpetuals: `open_perp_position`, `close_perp_position`

### Math Module (`src/math.rs`)
- Integer Newton square root (`isqrt_u128`), Pade [3/3] `exp_neg_fp`, Abramowitz-Stegun `normal_pdf_fp` & `normal_cdf_fp` in `1e6` fixed-point.
- Dynamic time-decaying liquidity `L_eff(t) = L_0 * sqrt((T - t) / (T - t_0))` clamped to `[0.15, 1.0]`.
- Symmetric `quote_pm_amm_buy` (rounds cost UP) and `quote_pm_amm_sell` (rounds proceeds DOWN) so round-trips are strictly non-profitable.
- Boundary-safe linear taker fee `BaseRate * min(p, 1 - p) * Contracts` with anti-snipe surcharge and 0% maker fee.

---

## 3. Backend Engine (`backend/src/`)

- **`engine.ts` (`VoltEngine`)**:
  - Manages 9 rolling short-window prediction markets (`BTC`/`ETH`/`SOL` x `5m`/`15m`/`1h`) and 3 perpetual markets (`SOL-PERP`, `BTC-PERP`, `ETH-PERP`).
  - Dual-mode isolation: `DEVNET_LIVE` (real Devnet SOL deposits/withdrawals) vs `DEMO` (2.5 Devnet SOL gate unlocking $2,500 counterpart funds).
  - Strict value conservation invariant checked every tick: `sum(walletBalances) + sum(openMargins) + sum(lockedLimitMargins) + vault.totalAssetsUsd === vault.totalExternalInflowUsd`.
  - Hardened early exit (5s min hold, 15s pre-expiry freeze, symmetric reverse `pm-AMM` sell, oracle fair-value cap, 3% per-round vault exposure cap).
  - Perpetual risk guards: 2.5% maintenance margin, tiered leverage caps by notional, 70/30 OI skew cap, index-price liquidations, bad-debt vault absorption.
- **`auth.ts`**: Ed25519 wallet login verification, HMAC-SHA256 bearer session tokens, IP and per-wallet sliding-window rate limiters.
- **`pyth.ts`**: Live Pyth Hermes price streamer with 5-tick TWAP, staleness detection, and cross-source divergence guards.
- **`solanaBridge.ts`**: Devnet RPC telemetry, on-chain SOL deposit/unlock verification, `withdraw_collateral` / keeper payout execution, oracle sync, and round proof submission.
- **`db.ts`**: Optional Neon PostgreSQL snapshot persistence with local JSON fallback.

---

## 4. Frontend (`web/src/`) & Tests

- **Pages**: Landing (`/`), Prediction Markets (`/markets`), Perpetuals (`/perps`), Portfolio & LP Vault (`/portfolio`), Documentation (`/docs`).
- **State**: `VoltContext.tsx` manages wallet connection, Ed25519 login, WebSocket `/ws` state streaming, and client fallback rendering.
- **Tests**:
  - Rust (`cargo test` in `contracts/`): 4 unit tests covering Gaussian PDF/CDF, `pm-AMM` closed-form invariant, round-trip arb-proofing, and dynamic liquidity/fees.
  - Backend (`npm.cmd --prefix backend test`): 9 acceptance & security tests covering early-exit anti-arb, 100-loop snipe resistance, auth/401 guards, demo/faucet rate limits, perp TP/SL bounds, referral validation, 1,000-trade conservation invariant, zero competitor strings, and dual-mode isolation.

---

## 5. Feature Gaps Addressed in V2 Architecture

Compared to a full-featured event-catalyst and fixed-max-loss trading platform, the baseline codebase has four architectural gaps that Track 2A closes:

1. **Verifiable Off-Chain Matching Auditability**: Off-chain CLOB + `pm-AMM` fills currently have no cryptographic batch commitment on-chain and no bounded retention/pruning policy. -> Add **2-hour Merkle batch commitments** (`MatchBatchCommitment` PDA + `publish_batch_commitment` + backend Merkle engine with 15-day raw-order pruning).
2. **Dispute Window & Invalid-Market Safe Refund**: `MarketRound` resolves immediately with no challenge window and no invalid-market refund path for ambiguous/postponed/broken-oracle events. -> Add **separate `RoundResolutionState` PDA** (preserving `MarketRound` layout) with `dispute_window_secs`, `mark_round_invalid`, and `claim_invalid_refund` (100% net collateral refund, strict double-claim guard), plus backend equivalents.
3. **Fixed Max-Loss / Zero-Liquidation Catalyst Positions**: Existing perpetuals liquidate on gap moves and leveraged predictions liquidate on share drops. Event/earnings/catalyst traders need gap-protected exposure where max loss is strictly capped at posted collateral with zero mid-window liquidation. -> Add **`CatalystPosition` PDA** (`open_catalyst_position` / `settle_catalyst_position`) and backend catalyst engine.
4. **1-Click Perp Hedge ("Voltz Shield")**: Traders holding directional perps cannot atomically pair a short-window prediction shield in one step. -> Add atomic backend `openPerpWithShield` primitive pairing a perp position with an opposite short-window prediction shield under strict margin conservation.
