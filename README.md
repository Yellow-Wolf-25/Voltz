# VOLTZ. — 5m / 15m / 1h Prediction Markets + Perps on Solana (Devnet)

Unified, share-accounted vault backing BTC/ETH/SOL prediction markets (1x–10x Boost, arb-safe early cash-out) and SOL/BTC/ETH perpetuals (up to 50x).

- **Program (Solana Devnet):** `DaTxZgGFGKNhURZTBmYoWbDuqmiFcohWNRAZ4c3GiFf` — source in `contracts/programs/zerowick_pm/` (crate name kept so the deployed ID stays valid)
- **Backend:** `backend/` (Express + WebSocket + optional Neon PostgreSQL snapshot store, deploys to Render Free via `render.yaml`)
- **Frontend:** `web/` (Next.js, deploys to Vercel Free)
- **Database:** Neon.tech Free PostgreSQL (auto-creates `voltz_state` table on boot when `DATABASE_URL` is set; falls back to `.data/voltz-state.json` locally)
- **Architecture & Matching Spec:** see [`ARCHITECTURE.md`](./ARCHITECTURE.md) and [`MATCHING_DESIGN.md`](./MATCHING_DESIGN.md)
- **Audit & fixes:** see [`SECURITY_AUDIT.md`](./SECURITY_AUDIT.md)

## v2 Protocol Features

### 1. IPO, Hackathon & Zero-Liquidation Max-Loss Catalyst Markets
- **IPO Markets:** Listing-day close above/below offer price, debut valuation brackets, and listing-date milestones (e.g., Stripe, SpaceX/Starlink, Databricks, Anduril).
- **Hackathon Markets:** Solana Perps & Prediction Markets Hackathon tracks, total submissions over/under, prize pool brackets, and top-judged mechanism types.
- **Zero-Liquidation Max-Loss Catalyst Markets:** Earnings & protocol catalyst windows (e.g., NVDA, TSLA, SOL) where **max loss is strictly capped at posted USDC collateral** (`zeroLiquidation: true`, zero gap-liquidation bad debt, automatic USDC settlement).
- **Explicit Resolution, Dispute & Refund Rules:** Every market publishes a deterministic `resolutionSource`, ISO 8601 UTC `resolutionTime`, **24-hour dispute window** (`RoundResolutionState` PDA), and **100% net collateral refund in USDC** on invalid/cancelled/ambiguous outcomes with strict double-claim prevention (`claim_invalid_refund`).

### 2. 1-Click Voltz Shield & Zero-Liquidation Voltz Combo
- **1-Click Voltz Shield (`POST /api/v2/shield/open`):** Atomically pairs any leveraged perpetual (`SOL-PERP`, `ETH-PERP`, `BTC-PERP`, 1x–50x) with an opposite short-window prediction shield (`5m`, `15m`, or `1h`) in a single order (`LONG` perp + `NO` shield, or `SHORT` perp + `YES` shield), with pre-flight margin validation + **atomic rollback** if the second leg fails.
- **2–3 Leg Voltz Combo (`POST /api/v2/combo/open`):** Zero-liquidation multi-leg parlay builder across distinct underlying assets/groups (`maxLossUsd == stakeUsd`, unified `BaseRate * min(p, 1-p)` fee, max payout capped `<= 5%` of LP vault equity).
- **Unified `/vault` Analytics & Personal LP `pm-AMM` Attribution (`GET /api/v2/vault/analytics`):** Full institutional transparency across cumulative vault volume, gross fee inflows, `4.5%` collateral yield, counterparty MM PnL vs trader payouts, live cashflow ledger, personal LP share earnings/ROI, and downloadable PnL Flex cards.

### 3. Offchain Matching + 2-Hour Onchain Merkle Commitments (15-Day Pruning)
- Offchain FIFO CLOB + Dynamic Gaussian pm-AMM matching delivers sub-50ms fills with zero per-order gas overhead.
- Every **2 hours**, a domain-separated SHA-256 Merkle root (`0x00` leaf / `0x01` internal node) of all matched trades is anchored immutably on Solana via `publish_batch_commitment` (`MatchBatchCommitment` PDA).
- **Automatic 15-Day Raw Order Pruning:** Raw orderbook rows are pruned after 15 days to keep storage bounded, while on-chain Merkle roots and compact inclusion proofs (depth `<= 32`) are retained permanently so any historical match remains cryptographically verifiable in-app (`/docs` Match Verifier & `POST /api/v2/commitments/verify`). See [`MATCHING_DESIGN.md`](./MATCHING_DESIGN.md) for full tradeoffs and proof format.

### 4. Smart Liquidity Router, Risk/LVR Dashboard, Autonomous Agent Bot & Mobile PWA
- **3-Venue Smart Liquidity Router (`GET /api/v2/router/quote`):** Compares execution across **Voltz 0%-Maker CLOB**, **Voltz Dynamic `pm-AMM`**, and **Spark Devnet `pm-AMM` (`EvWE8LGzzyZRDASKLnLBy9qZRuL8iaJYiPf2mRZh75yV`)**, surfacing live bps savings vs. naive CPMM directly in the `/markets` Order Ticket.
- **Risk, Oracles & LVR Dashboard (`/vault` Risk tab & `GET /api/v2/risk/overview`):** Live solvency ratio, `$0.000000` double-entry vault conservation drift verification, multi-venue BTC/ETH/SOL oracle health, YES/NO & LONG/SHORT open interest skew, and a closed-form Dynamic `pm-AMM` vs. CPMM LVR comparison chart.
- **Autonomous Trading & Delta-Hedge Agent Bot (`scripts/voltz-agent-bot.ts` + `GET /api/v2/agent/overview`):** Runnable Ed25519-authenticated bot that polls `/api/v2/router/quote` and `/api/v2/risk/overview` (defaults safely to `DRY_RUN=true`):
  ```bash
  DRY_RUN=true npx tsx scripts/voltz-agent-bot.ts
  ```
- **Installable Mobile PWA:** Configured via `web/public/manifest.json` with a thumb-friendly obsidian bottom navigation bar (`Markets`, `Perps`, `Vault`, `Portfolio`) on mobile viewports.

## Two modes
| Mode | Funds | How |
|---|---|---|
| **Real Devnet** (default) | Starts at $0. Real Devnet SOL deposits credited at live SOL/USD; withdrawals pay real SOL back. | Navbar → Deposit |
| **Demo** (counterpart funds) | $2,500 isolated demo balance (+$1k / 24h faucet) | One-time **2.5 SOL on Devnet**, verified on-chain |

The pools are accounted separately and can never mix.

## Run locally
```bash
cp .env.example .env      # put DEPLOYER_PRIVATE_KEY (Devnet only!)
npm --prefix backend install && npm --prefix web install
# Windows: start.bat      # backend :4000 + web :3000
npm --prefix backend dev  # terminal 1
npm --prefix web dev      # terminal 2
npm --prefix backend test # security acceptance tests
```

---

## Deploy (Neon + Render + Vercel — 100% Free Tier)

### 1. Database on Neon.tech (Free Tier)
1. Go to [neon.tech](https://neon.tech) and sign in (GitHub works).
2. Click **Create project** → name it `voltz` → choose **PostgreSQL 16** (or latest) and a region close to your Render region (e.g. `US East`).
3. On the project dashboard, copy the **Connection string** (it looks like `postgresql://neondb_owner:...@ep-...aws.neon.tech/neondb?sslmode=require`).
4. Keep this URL ready — you do **not** need to run any SQL migrations; the backend automatically creates the `voltz_state` table on first boot.

### 2. Backend on Render (Free Tier)
1. Push this repo to GitHub (`.env` and `.data/` are git-ignored).
2. Go to [dashboard.render.com](https://dashboard.render.com) → **New +** → **Blueprint** (or **Web Service**).
3. Connect your GitHub repo (`Voltz`). Render will detect `render.yaml` (`rootDir: backend`, `buildCommand: npm install && npm run build`, `startCommand: npm run start`, `healthCheckPath: /health`).
4. Set the required environment variables in Render:
   - `DATABASE_URL` = your Neon.tech PostgreSQL connection string from Step 1
   - `DEPLOYER_PRIVATE_KEY` = your Devnet keeper/deployer private key (Base58 or JSON byte array)
   - `CORS_ORIGIN` = your Vercel frontend URL (e.g. `https://voltz.vercel.app` — you can add this right after Step 3 and redeploy)
   - (`AUTH_SECRET` and `ADMIN_TOKEN` are auto-generated by `render.yaml`)
5. Deploy and copy your Render service URL (e.g. `https://voltz-engine.onrender.com`). Verify `https://voltz-engine.onrender.com/health` returns `{"ok":true,...}`.

### 3. Frontend on Vercel (Free Tier)
1. Go to [vercel.com/new](https://vercel.com/new) and import your GitHub repo (`Voltz`).
2. Set **Root Directory** to `web`.
3. Add **Environment Variables**:
   - `NEXT_PUBLIC_BACKEND_URL` = `https://voltz-engine.onrender.com` (your Render URL from Step 2, no trailing slash)
   - `NEXT_PUBLIC_WS_URL` = `wss://voltz-engine.onrender.com/ws`
   - `NEXT_PUBLIC_VOLT_PROGRAM_ID` = `DaTxZgGFGKNhURZTBmYoWbDuqmiFcohWNRAZ4c3GiFf`
   - `NEXT_PUBLIC_SOLANA_CLUSTER` = `devnet`
   - `NEXT_PUBLIC_SOLANA_RPC_URL` = `https://api.devnet.solana.com`
   - `NEXT_PUBLIC_PRIVY_APP_ID` = *(optional)* your Privy App ID if using Privy OAuth
4. Click **Deploy**.
5. Once Vercel gives you the live URL (e.g. `https://voltz.vercel.app`), go back to **Render → Environment → `CORS_ORIGIN`**, set it to `https://voltz.vercel.app` (no trailing slash), and trigger a manual deploy/restart on Render so CORS allows your Vercel domain.

---

## Known limits (hackathon scope)
- Render Free spins down after 15 minutes of inactivity (first request after sleep takes ~30s); state is preserved in Neon PostgreSQL so balances/positions survive restarts.
- Oracle is keeper-attested (Kraken + Coinbase cross-check, 5-tick TWAP) with on-chain `OracleFeedState`; not a pull-based Pyth account.
- Gmail/Email embedded wallets are device-local keys; add a Privy app id for cross-device recovery.
- Custody is a keeper-controlled treasury on Devnet; production would need audited PDA custody.
