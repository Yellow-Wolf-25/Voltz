# Voltz Security Audit & Fix List

Scope: `backend/src/engine.ts`, `backend/src/index.ts`, `contracts/programs/zerowick_pm/src/lib.rs`.
Each task is self-contained. Work top to bottom (P0 first). After each group run `npm.cmd --prefix backend run build`.
Rules: never print `.env`; never show third-party platform names (OmenX / Predict.fun / Polymarket) in UI or API strings.

---

## P0 - Critical (money / trust can be stolen)

### P0-1 No authentication: anyone can act as any wallet
`index.ts`: every POST (`/api/trade`, `/api/prediction/close`, `/api/perp/close`, `/api/lp/deposit`, `/api/session/authorize`) trusts the `wallet` string in the body. An attacker can close or drain anyone's positions.
**Fix:** add `backend/src/auth.ts`. The client signs `"voltz-login:<wallet>:<expiryMs>"` with its wallet (ed25519, `tweetnacl` + `bs58`). The server verifies it and returns a short-lived HMAC session token (secret `AUTH_SECRET` env, auto-generated at boot if unset). Add an Express middleware that requires `Authorization: Bearer <token>` on all POST routes. It must overwrite `req.body.wallet` with the token's wallet. The frontend (`web/src/context/VoltContext.tsx`) signs once on connect. For the Gmail embedded-keypair path, sign with the embedded key.

### P0-2 Unlimited faucet = infinite money, and the leaderboard is farmable
`engine.faucetTopUp` has no cooldown or cap. `ensureWallet` also gives $2,500 to any new string, so a script can create unlimited wallets and farm points and referral bonuses.
**Fix:**
- Faucet: 1 claim per wallet per 24h, max $1,000 lifetime of $5,000, and an IP rate limit (`express-rate-limit`).
- Add `FAUCET_ENABLED` (default true on devnet, false on mainnet).
- A new wallet only gets the starter balance after the P0-1 signature check.
- Leaderboard and points count only wallets that have a valid signature.

### P0-3 Session delegate is unauthenticated and bypassable
`/api/session/authorize` sets any delegate for any wallet (no owner signature). In `executeTrade`, `sessionDelegate` is optional, so session caps are never enforced.
**Fix:** require the P0-1 token for authorize. Make a session-limit check mandatory whenever the caller is not the wallet owner (`req.auth.kind === "delegate"`). Cap `maxSpendUsd` at the wallet balance and `durationHours <= 24`.

### P0-4 Early exit is exploitable (arb bots / LP drain)
`closePredictionPositionEarly` (`engine.ts` ~L1265) pays `shares * round.yesPrice` with these problems:
1. **Zero price impact.** The exit does not move the AMM. A bot can buy on the AMM (which has slippage) and exit at the unmoved mark, round-tripping for free. A bot can also buy then exit repeatedly to mine points, maker rebates and volume.
2. **Stale AMM vs fresh oracle.** `yesPrice` is only the AMM price. When spot jumps, the bot buys the winning side cheaply and exits at the same price. `fairYesProb` is never used on exit.
3. **Fee is about 0.** `0.002 * min(p, 1-p)` is far below the entry fee, so the round trip is cheap.
4. **No freeze near expiry.** Anyone can exit in the final seconds with gamma risk.
5. **Min hold is 0s.** Exit is allowed on the same tick as entry.
6. **Leveraged exit** can pay out more than was ever deposited, because the exit payout does not subtract the borrowed amount correctly (`marginUsd + rawPnl` vs notional).
7. **LP vault is not debited.** Exit profit is paid to the user but `lpVaultAssetsUsd` and the AMM reserves are untouched, so winners are paid from nowhere.
8. **Liquidated positions can still close.** `pos.settled` is only set in the oracle loop, so there is a race with close.

**Fix (all in `closePredictionPositionEarly`):**
- Reject if `now - pos.openedAtMs < 5000` (min hold 5s).
- Reject if `secsRemaining <= 15` (exit freeze).
- Price it as a real reverse swap. Add `quotePmAmmSell` in `math.ts` (mirror of `quotePmAmmBuy`, which returns proceeds and new reserves) and apply the new `xYes` / `yNo` to the round, so the price impact is symmetric.
- Cap the exit price at `Math.min(ammSellPrice, fairSideProb - 0.01)` where `fairSideProb = side === "YES" ? fairYesProb : 1 - fairYesProb`. Never pay above the oracle fair value minus spread.
- Charge the exit fee as the entry formula (`computeTradeFee`, `min(p, 1-p)`, taker, no discount).
- Per-wallet rate limit: max 1 early exit per position and 10 per minute.
- Pay `payout = max(0, shares * exitPrice - borrowedUsd - fee)` where `borrowedUsd = notionalUsd - marginUsd`. Credit the vault (`lpVaultAssetsUsd`) for the fee. Debit the vault for the amount paid above the margin, and fail if the vault is too small.
- Per-round exposure cap: reject if the vault's net loss in this round would exceed `3%` of `lpVaultAssetsUsd`.

### P0-5 Contract: trusting caller-supplied prices
In `lib.rs`:
- `open_perp_position(oracle_entry_price_e6)` and `close_perp_position(oracle_mark_price_e6)` take the price from the user. A user can open at any price and close at any price (infinite money).
- `resolve_round(oracle_settlement_price_e6, oracle_publish_ts)` takes the price and timestamp as arguments, and `crank: Signer` is not checked against `GlobalConfig.keeper` or authority.
- `open_round` / `strike_price_e6` have the same issue.

**Fix:** read prices from an on-chain Pyth `PriceUpdateV2` account (`pyth-solana-receiver-sdk`), checking `get_price_no_older_than(&clock, 30, &feed_id)`, confidence `< 1%`, and a feed id stored in config. If Pyth integration is too slow for the hackathon, do this minimum: add `keeper: Pubkey` to `GlobalConfig`, set at `initialize_protocol`. Require `crank.key() == cfg.keeper` for `open_round`, `resolve_round`, `open_perp_position` price and `close_perp_position` price (backend submits prices), AND add a deviation check that the perp price is within `1%` of the last keeper-posted price stored in the account. Document this as "keeper-attested oracle (Pyth)" honestly in `/docs`.

### P0-6 Contract: real token custody missing / double-spend of margin
`place_order`, `deposit_lp`, `settle_position` update numbers, but verify that USDC is actually moved with `anchor_spl::token::transfer` into a vault PDA (`vault_ata`) and that payouts transfer out of the vault PDA with `invoke_signed`. If there are no real SPL transfers, either add them or label the program "accounting layer; devnet demo" in docs. Also add checks: `payout <= vault balance`, `token_account.mint == cfg.usdc_mint`, `token_account.owner == trader`.

---

## P1 - High

### P1-1 Perp: mark price manipulation and funding abuse
`onOracleUpdate` computes `markPrice = index * (1 + basis)` where basis comes from OI imbalance. A whale opens a huge one-sided position to shift the mark, then triggers liquidations or TP/SL on others.
**Fix:**
- Liquidate on `indexPrice` (oracle), not `markPrice`.
- Clamp `basis` to `+-0.5%`.
- Cap per-market OI (for example `min(vault * 5, 5,000,000)`) and a per-wallet max notional (5% of the vault).
- Reject opens that push the OI skew above 70/30.

### P1-2 Perp: liquidation is too lenient and has no bad-debt handling
`liquidationPrice` uses `1/lev - 1.5%`. At 50x this is `0.5%` away, and the min clamp `0.005` equals the funding-plus-fee noise. When price gaps past the liquidation price, loss > margin is not charged to anyone (bad debt, vault ignores it).
**Fix:**
- Maintenance margin 2.5%, plus a liquidation fee of 0.5% of notional to the vault.
- On liquidation compute `loss = max(0, -pnl - margin)`. Subtract it from `lpVaultAssetsUsd` (insurance).
- Cap max leverage by notional: `<= 50x` under $5k, `<= 20x` under $50k, `<= 10x` above.
- Skew-aware entry slippage must not be capped at `0.15%`; use `notional / depth` with no `min(0.0015)`.

### P1-3 Perp: free option via TP/SL + stale prices
`openPerpPosition` accepts `tpPrice` and `slPrice` on the wrong side of entry (for example a long with TP below entry). It instantly "wins" and cashes out at fee-only cost.
**Fix:** validate: long needs `sl < entry < tp`, short needs `tp < entry < sl`. Also require `sl` is beyond the liquidation price on the safe side. Reject NaN / negative / Infinity.

### P1-4 Oracle staleness and divergence not enforced
`resolveAndRollRound` uses `this.oracles[symbol].price` with no freshness check. If Kraken or Coinbase hangs or glitches, the round settles on a stale or bad price.
**Fix:** in `pyth.ts` store `tick.ts`. If `now - tick.ts > 5000` -> `pauseTrading(symbol)`: `executeTrade`, `openPerpPosition` and early exit throw `"Oracle stale"`. Settlement waits (max 60s, then void the round and refund margin). Cross-check Kraken vs Coinbase and pause if they differ by `> 0.5%`. Settle using a TWAP of the last 5 ticks before expiry (reduces last-second wick manipulation).

### P1-5 Rounds: strike set at spot with no trading cutoff -> last-second sniping
`executeTrade` blocks only the final 500ms. A bot with a faster oracle feed buys the correct side at AMM price 0.5 seconds before expiry.
**Fix:** block new orders when `secsLeft <= 10` (5m) / `20` (15m) / `30` (1h). Fee should scale up near expiry: `fee *= 1 + 2*(1 - secsLeft/windowSec)^3`.

### P1-6 CLOB and AMM accounting errors (value created from nothing)
- `executeTrade` step 2 credits the maker position at `execPrice = maker.limitPrice` but the taker pays `1 - limitPrice`. This is fine, but `maker.lockedMarginUsd` is never checked against what was already locked for a partial fill. Margin is deducted at order time (`balance -= marginUsd`), and `createOrMergePredictionPosition` sets `marginUsd = notional/leverage` which can exceed the locked margin for leveraged makers. A free-leverage bug.
- `matchRestingLimitOrdersAgainstOracle` fills resting orders when `fairSide <= limitPrice`, with **no counterparty**. The maker gets a free position at `limitPrice` from the oracle, plus a free rebate of `notional * 0.25%` credited with nobody paying it. The vault should be the counterparty and fees should be charged.
- Maker rebate: `acc.balanceUsd += rebate` without taking it from the taker fee. Net money printed. Rebate must be `<= taker fee * makerRebateShare`.
- `ammContracts = estAmmContracts` is an estimate, not the exact fill; the user can receive more shares than `quote` priced. Use the shares from the quote and solve for the shares that cost `<= remainingNotional`.
- `if (remainingNotional <= 0.05) break;` dust: ignores up to $0.05 per trade. Minor, but a bot can loop. Refund dust.
- `avgExecPrice` for the position's `entrySharePrice` can be 0 or NaN when `totalContracts == 0`. Guard it.
**Fix:** rewrite the order flow as: (1) validate; (2) lock margin; (3) match CLOB; (4) quote the AMM exactly; (5) compute the fee on the real totals; (6) apply all balance changes in a single place with `assert(Number.isFinite(x))` guards.

### P1-7 Self-matching and wash trading farm points
`o.wallet !== acc.wallet` blocks only the same wallet string. Sybil wallets are free (see P0-2). Points are `contracts*0.25` and rebates are paid on volume.
**Fix:** after P0-2, require a min account age (10 min) and real fees paid before points count. Award points on **fees paid** not on volume. Self-trade detection by IP / session token. Cap daily points per wallet.

### P1-8 LP vault: first-depositor / share inflation and no withdrawal logic
`depositLp` only increases `lpVaultAssetsUsd`, and `lpDepositsByWallet` is not share-based, so there is no way to withdraw and profits and losses are not allocated. There is also a dead 2nd-depositor attack. In the contract `deposit_lp` rounds shares down with `saturating_add` and a starting `total_shares = 250_000_000_000`, which is fine, but confirm no donation attack: reject if `shares_minted == 0`.
**Fix:**
- Share-based accounting: `shares = amount * totalShares / totalAssets`.
- `withdrawLp` with a 24h cooldown and a lock during open rounds (or only withdraw `<= free liquidity`, free = `vault - maxPossibleRoundLoss`).
- Charge a 0.1% withdraw fee to the vault when withdrawing within 1h of deposit (stops deposit-just-before-fees / withdraw-after sniping).
- Add `/api/lp/withdraw`.
- Make `lpVaultAssetsUsd` the true source of truth: every user win debits it, every loss credits it. Today payouts are credited to users but never debited from the vault, so the vault looks solvent while paying out of thin air.

### P1-9 Auto-roll compounds money
`resolveAndRollRound` auto-roll: `Math.min(payoutUsd, pos.marginUsd * 1.5)` runs after balance was credited with the **full** payout, then `executeTrade` deducts it again. That is fine, but if `executeTrade` throws after partial state change (fees, OI), state is inconsistent. Also the leverage is kept. Compounding losses can wipe out a user, which is expected, but it runs without a session or consent re-check.
**Fix:** wrap in a try/catch with a snapshot rollback; limit to 3 consecutive auto-rolls; require an active session.

### P1-10 Referral abuse
`applyReferral` accepts **any string** as a valid code (and `+200` points each call, repeatable!). It also gives a 10% discount permanently.
**Fix:** only accept codes that exist in `wallets` (`ownReferralCode`) or a whitelist; one use per wallet (`if (acc.referralCodeUsed) throw`); no self-referral (including the wallet's own code); no points until the referee has $50 of volume.

---

## P2 - Medium

- **P2-1 Input validation.** `Number(req.body.x)` yields NaN/Infinity/negative. Add `zod` schemas for every route. Reject `leverage` non-integer, `marginUsd > 100000`, `limitPrice` outside `(0.02, 0.98)`, `wallet` not a valid base58 pubkey of 32 bytes (also length-limit `emailOrSocial` and `seriesId`).
- **P2-2 Rate limiting and DoS.** No limits. `express-rate-limit`: 60 req/min per IP, 20 trades/min per wallet. `express.json({limit: "20kb"})`. WebSocket: max 200 connections, max 5 per IP, ignore messages over 1kb, ping/pong timeout. `broadcastSnapshot` currently serialises state for every client every second (CPU DoS); throttle to 1 Hz and send a shared public snapshot plus a per-wallet delta.
- **P2-3 CORS `*` default.** Set `CORS_ORIGIN` to the Vercel URL in `render.yaml`. Fail closed in production.
- **P2-4 In-memory state lost on Render restart/sleep.** All balances, positions, orders vanish. A user who held a winning position loses it. Persist to a JSON/SQLite file (or Render disk / Upstash Redis free) on every mutation plus a graceful `SIGTERM` flush. On boot, reload and resolve expired rounds.
- **P2-5 Concurrency.** Mutations are synchronous JS, so they are mostly safe. `resolveAndRollRound` awaits a Solana tx in the middle of the loop (`await submitOnChainRoundProof`) and during that time trades can hit an expired round. Settle first (sync), then submit the on-chain proof in the background.
- **P2-6 Leaderboard / demo data.** The seeded demo wallet name `OmenX8vL2...` violates the brand rule: rename. Seeded fake TVL, benchmarks (`pmAmmCumulativePnlUsd`, "LVR saved") are hard-coded and shown as real stats. Label as "simulated" or compute from real fills. Do not claim `estimatedAprPct: 26.4` as fact; compute it from real fees / TVL.
- **P2-7 Fee-mode override.** `feeMode` from the request body is accepted by `index.ts` (`feeModeOverride`). The engine ignores it, but remove it from the API. Also remove the legacy `FeeCurveMode` options in `math.ts` and the error string `"Predict.fun taker fee"` at engine.ts L1199 (third-party name).
- **P2-8 Yield accrual.** `ensureWallet` accrues yield on `balance + margin` every call (including every `getFullState` poll). This compounds and is farmable by polling. Accrue only on idle balance, only in a timer, capped, funded from the vault (debit `lpVaultAssetsUsd`) or clearly labelled as simulated. `pos.accruedYieldUsd` is recomputed each tick from `marginUsd` and paid again at settlement as well as through `ensureWallet` -> **double-paid**.
- **P2-9 Float precision.** Money is `number`. Round to 6 decimals on every credit/debit, or switch to integer micro-USD. Add an invariant checker run each second: `sum(balances) + sum(open margin) + vault ~= constant + faucet minted`; log and halt trading if it is off by `> $1`.
- **P2-10 `getFullState(wallet)` leaks.** `ensureWallet(wallet)` in a read path creates accounts for any string (memory growth, state bloat, free $2,500). Make read-only: return null for unknown wallets. Cap `wallets.size` at 50k.

## P3 - Low / Hardening
- Add `helmet`, disable `x-powered-by`.
- Log security events (failed auth, rate-limit hits, oracle pauses) to stdout.
- Admin kill switch: `POST /api/admin/pause` with an `ADMIN_TOKEN` env.
- Unit tests: `backend/src/engine.test.ts` for the round-trip exploit (open + immediate exit must have `pnl < 0`), the faucet cap, the TP/SL validation and the vault invariant.
- Contract: add `#[account(constraint = ...)]` checks for every `Signer`, check arithmetic with `checked_*` instead of `saturating_*` where overflow means wrong money, and close accounts (`close = owner`) after settle.

---

## Acceptance tests (the cheap model must make these pass)
1. Open a $100 1x position and exit it within 5s -> rejected. After 6s, exit -> `payout < 100` (fee plus slippage) in a flat market.
2. Buy, spot jumps +0.3%, exit -> payout `<= fair-value cap`; the bot's net PnL over 100 loops is negative.
3. A request without a valid token to any POST -> 401.
4. A second faucet claim within 24h -> 429.
5. A perp long with TP below entry -> rejected.
6. A referral code that is not an existing wallet's code -> rejected; the same wallet applying twice -> rejected.
7. The sum of all wallet balances + open margins + vault stays within `$1` of expected after 1,000 random trades (property test).
8. `grep -ri "omenx\|predict.fun\|polymarket" backend web/src` returns nothing.
