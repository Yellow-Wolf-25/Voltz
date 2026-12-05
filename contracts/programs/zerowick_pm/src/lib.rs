use anchor_lang::prelude::*;
use anchor_lang::system_program;

pub mod math;
use math::*;

declare_id!("DaTxZgGFGKNhURZTBmYoWbDuqmiFcohWNRAZ4c3GiFf");

/// Exact 2.5 Devnet SOL (`2_500_000_000` lamports) required to unlock Counterpart Demo Mode
pub const DEMO_ACCESS_FEE_LAMPORTS: u64 = 2_500_000_000;

#[program]
pub mod zerowick_pm {
    use super::*;

    /// Initializes the global Voltz configuration and unified cross-product LP vault.
    pub fn initialize_protocol(
        ctx: Context<InitializeProtocol>,
        base_taker_fee_bps: u16,
        maker_rebate_bps: u16,
        yield_apy_bps: u16,
    ) -> Result<()> {
        require!(base_taker_fee_bps <= 1_000, VoltError::InvalidFeeConfig);
        require!(maker_rebate_bps <= 5_000, VoltError::InvalidFeeConfig);

        let now = Clock::get()?.unix_timestamp;
        let cfg = &mut ctx.accounts.global_config;
        cfg.authority = ctx.accounts.authority.key();
        cfg.base_taker_fee_bps = base_taker_fee_bps;
        cfg.maker_rebate_bps = maker_rebate_bps;
        cfg.yield_apy_bps = yield_apy_bps;
        cfg.total_rounds_opened = 0;
        cfg.total_volume_e6 = 0;
        cfg.total_perp_volume_e6 = 0;
        cfg.total_taker_fees_e6 = 0;
        cfg.total_maker_rebates_e6 = 0;
        cfg.bump = ctx.bumps.global_config;

        let vault = &mut ctx.accounts.lp_vault;
        vault.total_assets_e6 = 250_000_000_000;
        vault.total_shares_e6 = 250_000_000_000;
        vault.cumulative_lp_fees_e6 = 0;
        vault.cumulative_lvr_saved_e6 = 0;
        vault.last_yield_ts = now;
        vault.bump = ctx.bumps.lp_vault;

        Ok(())
    }

    /// Keeper-attested live oracle feed update (SOL, BTC, ETH in 1e6 USD scale).
    /// Enforces `keeper == global_config.authority` so callers cannot spoof prices.
    pub fn post_oracle_prices(
        ctx: Context<PostOraclePrices>,
        sol_price_e6: u64,
        btc_price_e6: u64,
        eth_price_e6: u64,
    ) -> Result<()> {
        require!(
            ctx.accounts.keeper.key() == ctx.accounts.global_config.authority,
            VoltError::UnauthorizedKeeper
        );
        require!(
            sol_price_e6 > 0 && btc_price_e6 > 0 && eth_price_e6 > 0,
            VoltError::InvalidOraclePrice
        );

        let now = Clock::get()?.unix_timestamp;
        let feed = &mut ctx.accounts.oracle_feed;
        feed.authority = ctx.accounts.keeper.key();
        feed.sol_price_e6 = sol_price_e6;
        feed.btc_price_e6 = btc_price_e6;
        feed.eth_price_e6 = eth_price_e6;
        feed.updated_ts = now;
        feed.bump = ctx.bumps.oracle_feed;
        Ok(())
    }

    /// Unlocks Voltz Demo Mode on-chain by transferring 2.5 Devnet SOL (`2_500_000_000` lamports)
    /// into the program-owned `VaultEscrow` PDA and minting a verifiable `DemoAccessPass` PDA.
    pub fn unlock_demo_mode(ctx: Context<UnlockDemoMode>) -> Result<()> {
        let pass = &mut ctx.accounts.demo_pass;
        require!(!pass.unlocked, VoltError::DemoAlreadyUnlocked);

        system_program::transfer(
            CpiContext::new(
                ctx.accounts.system_program.to_account_info(),
                system_program::Transfer {
                    from: ctx.accounts.user.to_account_info(),
                    to: ctx.accounts.vault_escrow.to_account_info(),
                },
            ),
            DEMO_ACCESS_FEE_LAMPORTS,
        )?;

        let escrow = &mut ctx.accounts.vault_escrow;
        if escrow.bump == 0 {
            escrow.bump = ctx.bumps.vault_escrow;
        }
        escrow.total_demo_fees_lamports = escrow
            .total_demo_fees_lamports
            .checked_add(DEMO_ACCESS_FEE_LAMPORTS)
            .ok_or(VoltError::MathOverflow)?;

        pass.owner = ctx.accounts.user.key();
        pass.unlocked = true;
        pass.lamports_paid = DEMO_ACCESS_FEE_LAMPORTS;
        pass.unlocked_ts = Clock::get()?.unix_timestamp;
        pass.bump = ctx.bumps.demo_pass;

        Ok(())
    }

    /// Real Devnet Mode custody: deposits native Devnet SOL into the program-owned `VaultEscrow` PDA.
    pub fn deposit_collateral(ctx: Context<DepositCollateral>, lamports: u64) -> Result<()> {
        require!(lamports >= 10_000_000, VoltError::ZeroAmount); // >= 0.01 SOL

        system_program::transfer(
            CpiContext::new(
                ctx.accounts.system_program.to_account_info(),
                system_program::Transfer {
                    from: ctx.accounts.owner.to_account_info(),
                    to: ctx.accounts.vault_escrow.to_account_info(),
                },
            ),
            lamports,
        )?;

        let escrow = &mut ctx.accounts.vault_escrow;
        if escrow.bump == 0 {
            escrow.bump = ctx.bumps.vault_escrow;
        }
        escrow.total_collateral_lamports = escrow
            .total_collateral_lamports
            .checked_add(lamports)
            .ok_or(VoltError::MathOverflow)?;

        let col = &mut ctx.accounts.user_collateral;
        col.owner = ctx.accounts.owner.key();
        col.deposited_lamports = col
            .deposited_lamports
            .checked_add(lamports)
            .ok_or(VoltError::MathOverflow)?;
        col.last_deposit_ts = Clock::get()?.unix_timestamp;
        col.bump = ctx.bumps.user_collateral;

        Ok(())
    }

    /// Real Devnet Mode withdrawal: transfers SOL from `VaultEscrow` PDA strictly back to `owner_dest`
    /// (`owner_dest.key() == user_collateral.owner`), authorized by keeper after margin settlement check.
    pub fn withdraw_collateral(ctx: Context<WithdrawCollateral>, lamports: u64) -> Result<()> {
        require!(lamports > 0, VoltError::ZeroAmount);
        require!(
            ctx.accounts.keeper.key() == ctx.accounts.global_config.authority,
            VoltError::UnauthorizedKeeper
        );

        let escrow_info = ctx.accounts.vault_escrow.to_account_info();
        let dest_info = ctx.accounts.owner_dest.to_account_info();

        let rent_min = Rent::get()?.minimum_balance(escrow_info.data_len());
        let current_lamports = escrow_info.lamports();
        let available = current_lamports.saturating_sub(rent_min);
        require!(lamports <= available, VoltError::InsufficientVaultAssets);

        **escrow_info.try_borrow_mut_lamports()? = current_lamports
            .checked_sub(lamports)
            .ok_or(VoltError::InsufficientVaultAssets)?;
        **dest_info.try_borrow_mut_lamports()? = dest_info
            .lamports()
            .checked_add(lamports)
            .ok_or(VoltError::MathOverflow)?;

        let escrow = &mut ctx.accounts.vault_escrow;
        escrow.total_collateral_lamports = escrow.total_collateral_lamports.saturating_sub(lamports);

        let col = &mut ctx.accounts.user_collateral;
        col.withdrawn_lamports = col
            .withdrawn_lamports
            .checked_add(lamports)
            .ok_or(VoltError::MathOverflow)?;

        Ok(())
    }

    /// Share-based LP deposit with zero-share rounding protection.
    pub fn deposit_lp(ctx: Context<ModifyLp>, amount_e6: u64) -> Result<()> {
        require!(amount_e6 >= 10_000_000, VoltError::ZeroAmount); // >= $10
        let vault = &mut ctx.accounts.lp_vault;
        let lp_pos = &mut ctx.accounts.lp_position;

        let shares_minted = if vault.total_shares_e6 == 0 || vault.total_assets_e6 == 0 {
            amount_e6
        } else {
            ((amount_e6 as u128)
                .checked_mul(vault.total_shares_e6 as u128)
                .ok_or(VoltError::MathOverflow)?
                / (vault.total_assets_e6 as u128)) as u64
        };
        require!(shares_minted > 0, VoltError::ZeroSharesMinted);

        vault.total_assets_e6 = vault
            .total_assets_e6
            .checked_add(amount_e6)
            .ok_or(VoltError::MathOverflow)?;
        vault.total_shares_e6 = vault
            .total_shares_e6
            .checked_add(shares_minted)
            .ok_or(VoltError::MathOverflow)?;
        vault.last_yield_ts = Clock::get()?.unix_timestamp;

        lp_pos.owner = ctx.accounts.owner.key();
        lp_pos.shares_e6 = lp_pos
            .shares_e6
            .checked_add(shares_minted)
            .ok_or(VoltError::MathOverflow)?;
        lp_pos.deposited_e6 = lp_pos
            .deposited_e6
            .checked_add(amount_e6)
            .ok_or(VoltError::MathOverflow)?;
        lp_pos.predict_points = lp_pos.predict_points.saturating_add(amount_e6 / 200_000);
        lp_pos.bump = ctx.bumps.lp_position;
        Ok(())
    }

    /// Share-based LP withdrawal with 10 bps anti-jit fee retained in `LpVault`.
    pub fn withdraw_lp(ctx: Context<WithdrawLp>, shares_to_burn_e6: u64) -> Result<()> {
        require!(shares_to_burn_e6 > 0, VoltError::ZeroAmount);
        let vault = &mut ctx.accounts.lp_vault;
        let lp_pos = &mut ctx.accounts.lp_position;

        require!(
            shares_to_burn_e6 <= lp_pos.shares_e6 && vault.total_shares_e6 > 0,
            VoltError::InsufficientLpShares
        );

        let gross_assets_e6 = (((shares_to_burn_e6 as u128)
            .checked_mul(vault.total_assets_e6 as u128)
            .ok_or(VoltError::MathOverflow)?)
            / (vault.total_shares_e6 as u128)) as u64;

        // 10 bps (0.10%) exit fee stays in vault to prevent fee-sniping JIT deposits
        let exit_fee_e6 = ((gross_assets_e6 as u128 * 10) / 10_000u128) as u64;
        let net_assets_e6 = gross_assets_e6.saturating_sub(exit_fee_e6);
        require!(
            net_assets_e6 <= vault.total_assets_e6,
            VoltError::InsufficientVaultAssets
        );

        lp_pos.shares_e6 = lp_pos
            .shares_e6
            .checked_sub(shares_to_burn_e6)
            .ok_or(VoltError::InsufficientLpShares)?;
        vault.total_shares_e6 = vault
            .total_shares_e6
            .checked_sub(shares_to_burn_e6)
            .ok_or(VoltError::InsufficientLpShares)?;
        vault.total_assets_e6 = vault
            .total_assets_e6
            .checked_sub(net_assets_e6)
            .ok_or(VoltError::InsufficientVaultAssets)?;
        vault.cumulative_lp_fees_e6 = vault.cumulative_lp_fees_e6.saturating_add(exit_fee_e6);

        Ok(())
    }

    pub fn create_session(
        ctx: Context<CreateSession>,
        delegate: Pubkey,
        max_spend_e6: u64,
        valid_until_ts: i64,
    ) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        require!(
            valid_until_ts > now && valid_until_ts <= now + 86_400,
            VoltError::SessionExpired
        );
        require!(
            max_spend_e6 > 0 && max_spend_e6 <= 100_000_000_000,
            VoltError::ZeroAmount
        );

        let session = &mut ctx.accounts.session_authority;
        session.owner = ctx.accounts.owner.key();
        session.delegate = delegate;
        session.max_spend_e6 = max_spend_e6;
        session.spent_e6 = 0;
        session.valid_until_ts = valid_until_ts;
        session.active = true;
        session.bump = ctx.bumps.session_authority;
        Ok(())
    }

    pub fn revoke_session(ctx: Context<RevokeSession>) -> Result<()> {
        ctx.accounts.session_authority.active = false;
        Ok(())
    }

    /// Opens a 5m (300s), 15m (900s), or 1h (3600s) BTC/ETH/SOL prediction market round.
    /// Restricted strictly to `global_config.authority` (Keeper).
    pub fn open_round(
        ctx: Context<OpenRound>,
        series_id: [u8; 16],
        round_number: u64,
        strike_price_e6: u64,
        duration_secs: u32,
        initial_liquidity_l0_e6: u64,
        fee_mode: u8,
    ) -> Result<()> {
        require!(
            ctx.accounts.payer.key() == ctx.accounts.global_config.authority,
            VoltError::UnauthorizedKeeper
        );
        require!(
            duration_secs >= 60 && duration_secs <= 86_400,
            VoltError::InvalidDuration
        );
        require!(strike_price_e6 > 0, VoltError::InvalidOraclePrice);
        require!(
            initial_liquidity_l0_e6 >= 10_000_000,
            VoltError::InsufficientLiquidity
        );

        let now = Clock::get()?.unix_timestamp;
        let eq_reserve = initial_equilibrium_reserve(initial_liquidity_l0_e6);

        let round = &mut ctx.accounts.market_round;
        round.series_id = series_id;
        round.round_number = round_number;
        round.strike_price_e6 = strike_price_e6;
        round.settlement_price_e6 = 0;
        round.start_ts = now;
        round.expiry_ts = now + (duration_secs as i64);
        round.l0_e6 = initial_liquidity_l0_e6;
        round.x_yes_e6 = eq_reserve;
        round.y_no_e6 = eq_reserve;
        round.yes_price_e6 = 500_000;
        round.volume_e6 = 0;
        round.open_interest_e6 = 0;
        round.fee_mode = fee_mode;
        round.resolved = false;
        round.outcome_yes = false;
        round.bump = ctx.bumps.market_round;

        ctx.accounts.global_config.total_rounds_opened = ctx
            .accounts
            .global_config
            .total_rounds_opened
            .saturating_add(1);
        Ok(())
    }

    /// Places a standard (1x) or Voltz Boosted (2x-10x leveraged) Prediction Market order.
    #[allow(clippy::too_many_arguments)]
    pub fn place_order(
        ctx: Context<PlaceOrder>,
        side_yes: bool,
        margin_e6: u64,
        leverage_x: u8,
        max_cost_e6: u64,
        is_maker_limit: bool,
        limit_price_e6: u64,
        pyth_conf_bps: u16,
        has_referral: bool,
    ) -> Result<()> {
        require!(margin_e6 >= 1_000_000, VoltError::ZeroAmount);
        require!(leverage_x >= 1 && leverage_x <= 10, VoltError::InvalidLeverage);

        let now = Clock::get()?.unix_timestamp;
        let round = &mut ctx.accounts.market_round;
        let secs_to_expiry = round.expiry_ts.saturating_sub(now);
        // Block last-10s latency sniping on-chain
        require!(!round.resolved && secs_to_expiry > 10, VoltError::RoundClosed);

        let l_eff = compute_dynamic_liquidity(round.l0_e6, now, round.start_ts, round.expiry_ts);
        let notional_e6 = margin_e6
            .checked_mul(leverage_x as u64)
            .ok_or(VoltError::MathOverflow)?;

        let side_spot = if side_yes {
            round.yes_price_e6
        } else {
            1_000_000u64.saturating_sub(round.yes_price_e6)
        }
        .max(20_000);

        let est_contracts_e6 =
            ((notional_e6 as u128 * 1_000_000u128) / side_spot as u128).max(1) as u64;

        let (raw_notional_e6, exec_price_e6, new_x, new_y) = if is_maker_limit {
            let clamped = limit_price_e6.clamp(20_000, 980_000);
            let contracts = ((notional_e6 as u128 * 1_000_000u128) / clamped as u128) as u64;
            let cost = ((contracts as u128 * clamped as u128) / 1_000_000u128) as u64;
            (cost.max(1), clamped, round.x_yes_e6, round.y_no_e6)
        } else {
            quote_pm_amm_buy(
                round.x_yes_e6,
                round.y_no_e6,
                l_eff,
                side_yes,
                est_contracts_e6,
            )
        };

        let cfg = &mut ctx.accounts.global_config;
        let fees = compute_trade_fee(
            est_contracts_e6,
            exec_price_e6,
            cfg.base_taker_fee_bps,
            cfg.maker_rebate_bps,
            is_maker_limit,
            has_referral,
            pyth_conf_bps,
            secs_to_expiry,
            FeeCurveMode::VoltzLinearMin,
        );

        let required_upfront_e6 = margin_e6
            .checked_add(fees.total_fee_e6)
            .ok_or(VoltError::MathOverflow)?;
        require!(
            required_upfront_e6 <= max_cost_e6,
            VoltError::SlippageExceeded
        );

        let trader_key = ctx.accounts.trader_owner.key();
        if ctx.accounts.signer.key() != trader_key {
            let session = ctx
                .accounts
                .session_authority
                .as_mut()
                .ok_or(VoltError::UnauthorizedSession)?;
            require!(
                session.active && session.owner == trader_key,
                VoltError::UnauthorizedSession
            );
            require!(
                session.delegate == ctx.accounts.signer.key(),
                VoltError::UnauthorizedSession
            );
            require!(now <= session.valid_until_ts, VoltError::SessionExpired);
            let next_spent = session
                .spent_e6
                .checked_add(required_upfront_e6)
                .ok_or(VoltError::MathOverflow)?;
            require!(
                next_spent <= session.max_spend_e6,
                VoltError::SessionLimitExceeded
            );
            session.spent_e6 = next_spent;
        }

        if !is_maker_limit {
            round.x_yes_e6 = new_x;
            round.y_no_e6 = new_y;
            round.yes_price_e6 = implied_yes_price_e6(new_x, new_y, l_eff);
        }
        round.volume_e6 = round.volume_e6.saturating_add(raw_notional_e6);
        round.open_interest_e6 = round.open_interest_e6.saturating_add(est_contracts_e6);

        cfg.total_volume_e6 = cfg.total_volume_e6.saturating_add(raw_notional_e6);
        cfg.total_taker_fees_e6 = cfg.total_taker_fees_e6.saturating_add(fees.total_fee_e6);
        cfg.total_maker_rebates_e6 = cfg
            .total_maker_rebates_e6
            .saturating_add(fees.maker_rebate_e6);

        let vault = &mut ctx.accounts.lp_vault;
        vault.total_assets_e6 = vault
            .total_assets_e6
            .checked_add(fees.lp_fee_e6)
            .ok_or(VoltError::MathOverflow)?;
        vault.cumulative_lp_fees_e6 = vault.cumulative_lp_fees_e6.saturating_add(fees.lp_fee_e6);

        let liq_share_price_e6 = if leverage_x <= 1 {
            0
        } else {
            let drop_e6 = (exec_price_e6 * 88) / (100 * (leverage_x as u64));
            exec_price_e6.saturating_sub(drop_e6)
        };

        let pos = &mut ctx.accounts.user_position;
        pos.owner = trader_key;
        pos.round = round.key();
        if side_yes {
            pos.yes_shares_e6 = pos
                .yes_shares_e6
                .checked_add(est_contracts_e6)
                .ok_or(VoltError::MathOverflow)?;
        } else {
            pos.no_shares_e6 = pos
                .no_shares_e6
                .checked_add(est_contracts_e6)
                .ok_or(VoltError::MathOverflow)?;
        }
        pos.entry_price_e6 = exec_price_e6;
        pos.margin_e6 = pos
            .margin_e6
            .checked_add(margin_e6)
            .ok_or(VoltError::MathOverflow)?;
        pos.leverage_x = leverage_x;
        pos.liq_share_price_e6 = liq_share_price_e6;
        if pos.opened_ts == 0 {
            pos.opened_ts = now;
        }
        pos.bump = ctx.bumps.user_position;

        Ok(())
    }

    /// Hardened Early Exit: enforces 5s minimum hold, 15s pre-expiry freeze, symmetric reverse
    /// `pm-AMM` price impact (`quote_pm_amm_sell`), full taker exit fee, and exact vault accounting.
    pub fn close_prediction_early(ctx: Context<ClosePredictionEarly>) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let round = &mut ctx.accounts.market_round;
        let secs_to_expiry = round.expiry_ts.saturating_sub(now);
        require!(!round.resolved && secs_to_expiry > 15, VoltError::ExitFrozenNearExpiry);

        let pos = &mut ctx.accounts.user_position;
        require!(!pos.settled, VoltError::AlreadySettled);
        require!(
            now.saturating_sub(pos.opened_ts) >= 5,
            VoltError::MinHoldNotMet
        );

        let side_yes = pos.yes_shares_e6 > 0;
        let shares = pos.yes_shares_e6.max(pos.no_shares_e6);
        require!(shares > 0, VoltError::ZeroAmount);

        let l_eff = compute_dynamic_liquidity(round.l0_e6, now, round.start_ts, round.expiry_ts);
        let (raw_proceeds_e6, sell_price_e6, new_x, new_y) =
            quote_pm_amm_sell(round.x_yes_e6, round.y_no_e6, l_eff, side_yes, shares);

        // Apply symmetric reserve impact to the pool
        round.x_yes_e6 = new_x;
        round.y_no_e6 = new_y;
        round.yes_price_e6 = implied_yes_price_e6(new_x, new_y, l_eff);
        round.open_interest_e6 = round.open_interest_e6.saturating_sub(shares);

        let fees = compute_trade_fee(
            shares,
            sell_price_e6,
            ctx.accounts.global_config.base_taker_fee_bps,
            ctx.accounts.global_config.maker_rebate_bps,
            false,
            false,
            10,
            secs_to_expiry,
            FeeCurveMode::VoltzLinearMin,
        );

        let borrowed_e6 = pos
            .margin_e6
            .saturating_mul((pos.leverage_x.saturating_sub(1)) as u64);

        let net_after_debt = raw_proceeds_e6.saturating_sub(borrowed_e6);
        let payout = net_after_debt.saturating_sub(fees.total_fee_e6);

        let vault = &mut ctx.accounts.lp_vault;
        vault.total_assets_e6 = vault
            .total_assets_e6
            .checked_add(fees.lp_fee_e6)
            .ok_or(VoltError::MathOverflow)?;
        vault.cumulative_lp_fees_e6 = vault.cumulative_lp_fees_e6.saturating_add(fees.lp_fee_e6);

        // Debit net trader profit from vault, or credit trader loss to vault
        if payout > pos.margin_e6 {
            let profit_e6 = payout - pos.margin_e6;
            require!(
                profit_e6 <= vault.total_assets_e6 / 33, // Max 3% single-exit vault cap
                VoltError::InsufficientVaultAssets
            );
            vault.total_assets_e6 = vault
                .total_assets_e6
                .checked_sub(profit_e6)
                .ok_or(VoltError::InsufficientVaultAssets)?;
        } else {
            let loss_e6 = pos.margin_e6 - payout;
            vault.total_assets_e6 = vault
                .total_assets_e6
                .checked_add(loss_e6)
                .ok_or(VoltError::MathOverflow)?;
        }

        pos.settled = true;
        pos.payout_e6 = payout;
        Ok(())
    }

    /// Opens a SOL-PERP (0), ETH-PERP (1), or BTC-PERP (2) Perpetual Futures position (1x-50x).
    /// Validates price against keeper-attested `OracleFeedState` and enforces TP/SL side bounds.
    #[allow(clippy::too_many_arguments)]
    pub fn open_perp_position(
        ctx: Context<OpenPerpPosition>,
        asset_index: u8,
        position_nonce: u64,
        is_long: bool,
        margin_e6: u64,
        leverage_x: u8,
        oracle_entry_price_e6: u64,
        tp_price_e6: u64,
        sl_price_e6: u64,
    ) -> Result<()> {
        require!(asset_index <= 2, VoltError::InvalidAsset);
        require!(margin_e6 >= 5_000_000, VoltError::ZeroAmount);
        require!(leverage_x >= 1 && leverage_x <= 50, VoltError::InvalidLeverage);
        require!(oracle_entry_price_e6 > 0, VoltError::InvalidOraclePrice);

        let now = Clock::get()?.unix_timestamp;
        let feed = &ctx.accounts.oracle_feed;
        require!(
            now.saturating_sub(feed.updated_ts) <= 60,
            VoltError::StaleOraclePrice
        );
        let attested_price = match asset_index {
            0 => feed.sol_price_e6,
            1 => feed.eth_price_e6,
            _ => feed.btc_price_e6,
        };
        let diff_abs = oracle_entry_price_e6.abs_diff(attested_price);
        // Must be within 1% (100 bps) of keeper-attested oracle price
        require!(
            diff_abs <= attested_price / 100,
            VoltError::OracleDeviationExceeded
        );

        let notional_e6 = margin_e6
            .checked_mul(leverage_x as u64)
            .ok_or(VoltError::MathOverflow)?;

        // Tiered max leverage by notional
        if notional_e6 > 50_000_000_000 {
            require!(leverage_x <= 10, VoltError::InvalidLeverage);
        } else if notional_e6 > 5_000_000_000 {
            require!(leverage_x <= 20, VoltError::InvalidLeverage);
        }

        // Maintenance margin = 2.50% (250 bps) -> liquidation distance = max(0.5%, 1/lev - 2.5%)
        let move_bps = (10_000u64 / (leverage_x as u64)).saturating_sub(250).max(50);
        let delta_price =
            ((oracle_entry_price_e6 as u128 * move_bps as u128) / 10_000u128) as u64;
        let liq_price_e6 = if is_long {
            oracle_entry_price_e6.saturating_sub(delta_price)
        } else {
            oracle_entry_price_e6.saturating_add(delta_price)
        };

        // Strict TP/SL side validation so callers cannot claim instant free options
        if is_long {
            if tp_price_e6 > 0 {
                require!(tp_price_e6 > oracle_entry_price_e6, VoltError::InvalidTpSl);
            }
            if sl_price_e6 > 0 {
                require!(
                    sl_price_e6 < oracle_entry_price_e6 && sl_price_e6 > liq_price_e6,
                    VoltError::InvalidTpSl
                );
            }
        } else {
            if tp_price_e6 > 0 {
                require!(tp_price_e6 < oracle_entry_price_e6, VoltError::InvalidTpSl);
            }
            if sl_price_e6 > 0 {
                require!(
                    sl_price_e6 > oracle_entry_price_e6 && sl_price_e6 < liq_price_e6,
                    VoltError::InvalidTpSl
                );
            }
        }

        let perp_fee_e6 = ((notional_e6 as u128 * 2) / 10_000u128) as u64;
        ctx.accounts.global_config.total_perp_volume_e6 = ctx
            .accounts
            .global_config
            .total_perp_volume_e6
            .saturating_add(notional_e6);
        ctx.accounts.lp_vault.total_assets_e6 = ctx
            .accounts
            .lp_vault
            .total_assets_e6
            .checked_add(perp_fee_e6)
            .ok_or(VoltError::MathOverflow)?;

        let p = &mut ctx.accounts.perp_position;
        p.owner = ctx.accounts.owner.key();
        p.asset_index = asset_index;
        p.position_nonce = position_nonce;
        p.is_long = is_long;
        p.margin_e6 = margin_e6;
        p.leverage_x = leverage_x;
        p.notional_e6 = notional_e6;
        p.entry_price_e6 = oracle_entry_price_e6;
        p.liq_price_e6 = liq_price_e6;
        p.tp_price_e6 = tp_price_e6;
        p.sl_price_e6 = sl_price_e6;
        p.opened_ts = now;
        p.closed = false;
        p.realized_payout_e6 = 0;
        p.bump = ctx.bumps.perp_position;

        Ok(())
    }

    /// Closes an open Perp position against keeper-attested `OracleFeedState` and settles vault PnL.
    pub fn close_perp_position(
        ctx: Context<ClosePerpPosition>,
        oracle_mark_price_e6: u64,
    ) -> Result<()> {
        require!(oracle_mark_price_e6 > 0, VoltError::InvalidOraclePrice);
        let now = Clock::get()?.unix_timestamp;
        let feed = &ctx.accounts.oracle_feed;
        require!(
            now.saturating_sub(feed.updated_ts) <= 60,
            VoltError::StaleOraclePrice
        );

        let p = &mut ctx.accounts.perp_position;
        require!(!p.closed, VoltError::AlreadySettled);

        let attested_price = match p.asset_index {
            0 => feed.sol_price_e6,
            1 => feed.eth_price_e6,
            _ => feed.btc_price_e6,
        };
        require!(
            oracle_mark_price_e6.abs_diff(attested_price) <= attested_price / 100,
            VoltError::OracleDeviationExceeded
        );

        let diff = if p.is_long {
            (oracle_mark_price_e6 as i128) - (p.entry_price_e6 as i128)
        } else {
            (p.entry_price_e6 as i128) - (oracle_mark_price_e6 as i128)
        };

        let close_fee_e6 = ((p.notional_e6 as u128 * 2) / 10_000u128) as i128;
        let pnl_e6 = (diff * (p.notional_e6 as i128)) / (p.entry_price_e6.max(1) as i128) - close_fee_e6;
        let raw_equity = (p.margin_e6 as i128) + pnl_e6;
        let payout_e6 = raw_equity.max(0) as u64;

        let vault = &mut ctx.accounts.lp_vault;
        vault.total_assets_e6 = vault.total_assets_e6.saturating_add(close_fee_e6 as u64);

        if payout_e6 > p.margin_e6 {
            let profit = payout_e6 - p.margin_e6;
            vault.total_assets_e6 = vault
                .total_assets_e6
                .checked_sub(profit)
                .ok_or(VoltError::InsufficientVaultAssets)?;
        } else {
            let trader_loss = p.margin_e6 - payout_e6;
            vault.total_assets_e6 = vault.total_assets_e6.saturating_add(trader_loss);
            if raw_equity < 0 {
                let bad_debt = (-raw_equity) as u64;
                vault.total_assets_e6 = vault.total_assets_e6.saturating_sub(bad_debt);
            }
        }

        p.closed = true;
        p.realized_payout_e6 = payout_e6;
        Ok(())
    }

    /// Resolves an expired round — strictly restricted to `global_config.authority` (Keeper).
    pub fn resolve_round(
        ctx: Context<ResolveRound>,
        oracle_settlement_price_e6: u64,
        oracle_publish_ts: i64,
    ) -> Result<()> {
        require!(
            ctx.accounts.crank.key() == ctx.accounts.global_config.authority,
            VoltError::UnauthorizedKeeper
        );
        let now = Clock::get()?.unix_timestamp;
        let round = &mut ctx.accounts.market_round;
        require!(!round.resolved, VoltError::AlreadyResolved);
        require!(now >= round.expiry_ts, VoltError::RoundNotExpired);
        require!(oracle_settlement_price_e6 > 0, VoltError::InvalidOraclePrice);
        require!(
            oracle_publish_ts >= round.expiry_ts.saturating_sub(5),
            VoltError::StaleOraclePrice
        );

        round.settlement_price_e6 = oracle_settlement_price_e6;
        round.outcome_yes = oracle_settlement_price_e6 >= round.strike_price_e6;
        round.resolved = true;
        round.yes_price_e6 = if round.outcome_yes { 1_000_000 } else { 0 };
        Ok(())
    }

    pub fn settle_position(ctx: Context<SettlePosition>) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let round = &ctx.accounts.market_round;
        // Strictly reject INVALID rounds (`yes_price_e6 == 500_000`) so NO holders cannot drain
        // `lp_vault` via `settle_position` instead of `claim_invalid_refund`.
        require!(
            is_valid_finalized_round(round.resolved, round.yes_price_e6, round.outcome_yes),
            VoltError::RoundNotResolved
        );

        let pos = &mut ctx.accounts.user_position;
        require!(!pos.settled, VoltError::AlreadySettled);

        let winning_shares = if round.outcome_yes {
            pos.yes_shares_e6
        } else {
            pos.no_shares_e6
        };

        let held_secs = now.saturating_sub(pos.opened_ts).max(1) as u128;
        let apy_bps = ctx.accounts.global_config.yield_apy_bps as u128;
        let yield_earned_e6 = ((pos.margin_e6 as u128 * apy_bps * held_secs)
            / (10_000u128 * 31_536_000u128)) as u64;

        let borrowed_e6 = pos
            .margin_e6
            .saturating_mul((pos.leverage_x.saturating_sub(1)) as u64);
        let net_win = winning_shares.saturating_sub(borrowed_e6);
        let payout_e6 = if winning_shares > 0 {
            net_win.saturating_add(yield_earned_e6)
        } else {
            yield_earned_e6
        };

        let vault = &mut ctx.accounts.lp_vault;
        if payout_e6 > pos.margin_e6 {
            let net_drain = payout_e6 - pos.margin_e6;
            vault.total_assets_e6 = vault
                .total_assets_e6
                .checked_sub(net_drain)
                .ok_or(VoltError::InsufficientVaultAssets)?;
        } else {
            let net_gain = pos.margin_e6 - payout_e6;
            vault.total_assets_e6 = vault.total_assets_e6.saturating_add(net_gain);
        }

        pos.settled = true;
        pos.payout_e6 = payout_e6;
        pos.yield_earned_e6 = yield_earned_e6;
        Ok(())
    }

    /// Publishes an immutable 2-hour off-chain matching Merkle commitment on-chain.
    /// Authority-gated, O(1) space/compute, and `init`-only so published roots can never be rewritten.
    #[allow(clippy::too_many_arguments)]
    pub fn publish_batch_commitment(
        ctx: Context<PublishBatchCommitment>,
        batch_id: u64,
        merkle_root: [u8; 32],
        match_count: u32,
        total_volume_e6: u64,
        window_start: i64,
        window_end: i64,
    ) -> Result<()> {
        require!(
            ctx.accounts.authority.key() == ctx.accounts.global_config.authority,
            VoltError::UnauthorizedKeeper
        );
        require!(window_end > window_start, VoltError::InvalidBatchWindow);
        require!(
            window_end.saturating_sub(window_start) <= 7_200,
            VoltError::InvalidBatchWindow
        );
        if match_count > 0 {
            require!(merkle_root != [0u8; 32], VoltError::InvalidMerkleRoot);
        }

        let now = Clock::get()?.unix_timestamp;
        let batch = &mut ctx.accounts.match_batch_commitment;
        batch.batch_id = batch_id;
        batch.merkle_root = merkle_root;
        batch.match_count = match_count;
        batch.total_volume_e6 = total_volume_e6;
        batch.window_start = window_start;
        batch.window_end = window_end;
        batch.published_at = now;
        batch.authority = ctx.accounts.authority.key();
        batch.bump = ctx.bumps.match_batch_commitment;
        Ok(())
    }

    /// Proposes a round resolution with an explicit dispute window (`dispute_window_secs`).
    /// Does not finalize `market_round` until the dispute window elapses, allowing safe invalidation.
    pub fn propose_round_resolution(
        ctx: Context<ProposeRoundResolution>,
        dispute_window_secs: u32,
        proposed_outcome_yes: bool,
    ) -> Result<()> {
        require!(
            ctx.accounts.authority.key() == ctx.accounts.global_config.authority,
            VoltError::UnauthorizedKeeper
        );
        require!(
            (60..=604_800).contains(&dispute_window_secs),
            VoltError::InvalidDisputeWindow
        );
        let now = Clock::get()?.unix_timestamp;
        let round = &ctx.accounts.market_round;
        require!(!round.resolved, VoltError::AlreadyResolved);
        require!(now >= round.expiry_ts, VoltError::RoundNotExpired);

        let res = &mut ctx.accounts.resolution_state;
        require!(res.status == 0, VoltError::InvalidResolutionState);
        res.round = round.key();
        res.dispute_window_secs = dispute_window_secs;
        res.proposed_ts = now;
        res.dispute_deadline_ts = now
            .checked_add(dispute_window_secs as i64)
            .ok_or(VoltError::MathOverflow)?;
        res.proposed_outcome_yes = proposed_outcome_yes;
        res.status = 1; // Proposed
        res.invalid_reason_code = 0;
        res.bump = ctx.bumps.resolution_state;
        Ok(())
    }

    /// Finalizes a proposed round resolution strictly after `dispute_deadline_ts`.
    pub fn finalize_round_resolution(ctx: Context<FinalizeRoundResolution>) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let res = &mut ctx.accounts.resolution_state;
        require!(res.status == 1, VoltError::InvalidResolutionState);
        require!(
            now >= res.dispute_deadline_ts,
            VoltError::DisputeWindowActive
        );

        let round = &mut ctx.accounts.market_round;
        require!(!round.resolved, VoltError::AlreadyResolved);
        round.outcome_yes = res.proposed_outcome_yes;
        round.resolved = true;
        round.yes_price_e6 = if round.outcome_yes { 1_000_000 } else { 0 };
        res.status = 2; // Finalized
        Ok(())
    }

    /// Marks an unresolved or disputed round as INVALID (`status = 3`), enabling 100% collateral refunds.
    pub fn mark_round_invalid(
        ctx: Context<MarkRoundInvalid>,
        invalid_reason_code: u8,
    ) -> Result<()> {
        require!(
            ctx.accounts.authority.key() == ctx.accounts.global_config.authority,
            VoltError::UnauthorizedKeeper
        );
        require!(
            (1..=3).contains(&invalid_reason_code),
            VoltError::InvalidResolutionState
        );
        let round = &mut ctx.accounts.market_round;
        require!(!round.resolved, VoltError::AlreadyResolved);

        let res = &mut ctx.accounts.resolution_state;
        require!(
            res.status == 0 || res.status == 1,
            VoltError::InvalidResolutionState
        );
        res.round = round.key();
        res.status = 3; // Invalid
        res.invalid_reason_code = invalid_reason_code;
        res.bump = ctx.bumps.resolution_state;

        round.resolved = true;
        round.yes_price_e6 = 500_000;
        Ok(())
    }

    /// Claims a 100% net collateral refund on a round marked INVALID.
    /// Strict double-claim guard (`!pos.settled`); returns exact posted `margin_e6` with zero vault drain.
    pub fn claim_invalid_refund(ctx: Context<ClaimInvalidRefund>) -> Result<()> {
        let res = &ctx.accounts.resolution_state;
        require!(res.status == 3, VoltError::RoundNotInvalid);

        let pos = &mut ctx.accounts.user_position;
        require!(!pos.settled, VoltError::AlreadySettled);
        require!(pos.margin_e6 > 0, VoltError::ZeroAmount);

        pos.settled = true;
        pos.payout_e6 = pos.margin_e6;
        pos.yield_earned_e6 = 0;
        Ok(())
    }

    /// Opens a Fixed Max-Loss / Zero-Liquidation Catalyst position (gap-protected: max loss == posted collateral).
    #[allow(clippy::too_many_arguments)]
    pub fn open_catalyst_position(
        ctx: Context<OpenCatalystPosition>,
        catalyst_id: [u8; 16],
        position_nonce: u64,
        side_yes: bool,
        collateral_e6: u64,
        entry_price_e6: u64,
        expiry_ts: i64,
    ) -> Result<()> {
        require!(
            (1_000_000..=50_000_000_000).contains(&collateral_e6),
            VoltError::ZeroAmount
        );
        let now = Clock::get()?.unix_timestamp;
        require!(expiry_ts > now, VoltError::InvalidDuration);

        let (shares_e6, max_payout_e6, max_loss_e6, fee_e6) =
            compute_catalyst_terms(collateral_e6, entry_price_e6)
                .ok_or(VoltError::InvalidCatalystTerms)?;

        let vault = &mut ctx.accounts.lp_vault;
        let max_vault_liability = max_payout_e6.saturating_sub(collateral_e6);
        require!(
            max_vault_liability <= vault.total_assets_e6 / 20,
            VoltError::InsufficientVaultAssets
        );

        vault.total_assets_e6 = vault
            .total_assets_e6
            .checked_add(fee_e6)
            .ok_or(VoltError::MathOverflow)?;
        vault.cumulative_lp_fees_e6 = vault.cumulative_lp_fees_e6.saturating_add(fee_e6);

        ctx.accounts.global_config.total_volume_e6 = ctx
            .accounts
            .global_config
            .total_volume_e6
            .saturating_add(collateral_e6);
        ctx.accounts.global_config.total_taker_fees_e6 = ctx
            .accounts
            .global_config
            .total_taker_fees_e6
            .saturating_add(fee_e6);

        let pos = &mut ctx.accounts.catalyst_position;
        pos.owner = ctx.accounts.owner.key();
        pos.catalyst_id = catalyst_id;
        pos.position_nonce = position_nonce;
        pos.side_yes = side_yes;
        pos.collateral_e6 = collateral_e6;
        pos.max_loss_e6 = max_loss_e6;
        pos.entry_price_e6 = entry_price_e6;
        pos.shares_e6 = shares_e6;
        pos.max_payout_e6 = max_payout_e6;
        pos.expiry_ts = expiry_ts;
        pos.opened_ts = now;
        pos.settled = false;
        pos.payout_e6 = 0;
        pos.bump = ctx.bumps.catalyst_position;
        Ok(())
    }

    /// Settles a Fixed Max-Loss Catalyst position (`outcome_code`: 0 = NO, 1 = YES, 2 = INVALID refund).
    /// Authority-gated, single-settlement guard, zero gap bad-debt.
    pub fn settle_catalyst_position(
        ctx: Context<SettleCatalystPosition>,
        outcome_code: u8,
    ) -> Result<()> {
        require!(
            ctx.accounts.authority.key() == ctx.accounts.global_config.authority,
            VoltError::UnauthorizedKeeper
        );
        let pos = &mut ctx.accounts.catalyst_position;
        require!(!pos.settled, VoltError::AlreadySettled);

        let (payout_e6, vault_delta) = compute_catalyst_settlement(
            pos.collateral_e6,
            pos.max_payout_e6,
            pos.side_yes,
            outcome_code,
        )
        .ok_or(VoltError::InvalidResolutionState)?;

        let vault = &mut ctx.accounts.lp_vault;
        if vault_delta < 0 {
            let drain = (-vault_delta) as u64;
            vault.total_assets_e6 = vault
                .total_assets_e6
                .checked_sub(drain)
                .ok_or(VoltError::InsufficientVaultAssets)?;
        } else if vault_delta > 0 {
            vault.total_assets_e6 = vault
                .total_assets_e6
                .checked_add(vault_delta as u64)
                .ok_or(VoltError::MathOverflow)?;
        }

        pos.settled = true;
        pos.payout_e6 = payout_e6;
        Ok(())
    }
}

#[derive(Accounts)]
pub struct InitializeProtocol<'info> {
    #[account(mut)]
    pub authority: Signer<'info>,
    #[account(init, payer = authority, space = 8 + GlobalConfig::INIT_SPACE, seeds = [b"global_config"], bump)]
    pub global_config: Account<'info, GlobalConfig>,
    #[account(init, payer = authority, space = 8 + LpVault::INIT_SPACE, seeds = [b"lp_vault"], bump)]
    pub lp_vault: Account<'info, LpVault>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct PostOraclePrices<'info> {
    #[account(mut)]
    pub keeper: Signer<'info>,
    #[account(seeds = [b"global_config"], bump = global_config.bump)]
    pub global_config: Account<'info, GlobalConfig>,
    #[account(
        init_if_needed,
        payer = keeper,
        space = 8 + OracleFeedState::INIT_SPACE,
        seeds = [b"oracle_feed"],
        bump
    )]
    pub oracle_feed: Account<'info, OracleFeedState>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct UnlockDemoMode<'info> {
    #[account(mut)]
    pub user: Signer<'info>,
    #[account(
        init_if_needed,
        payer = user,
        space = 8 + VaultEscrow::INIT_SPACE,
        seeds = [b"vault_escrow"],
        bump
    )]
    pub vault_escrow: Account<'info, VaultEscrow>,
    #[account(
        init_if_needed,
        payer = user,
        space = 8 + DemoAccessPass::INIT_SPACE,
        seeds = [b"demo_pass", user.key().as_ref()],
        bump
    )]
    pub demo_pass: Account<'info, DemoAccessPass>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct DepositCollateral<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,
    #[account(
        init_if_needed,
        payer = owner,
        space = 8 + VaultEscrow::INIT_SPACE,
        seeds = [b"vault_escrow"],
        bump
    )]
    pub vault_escrow: Account<'info, VaultEscrow>,
    #[account(
        init_if_needed,
        payer = owner,
        space = 8 + UserCollateral::INIT_SPACE,
        seeds = [b"collateral", owner.key().as_ref()],
        bump
    )]
    pub user_collateral: Account<'info, UserCollateral>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct WithdrawCollateral<'info> {
    #[account(mut)]
    pub keeper: Signer<'info>,
    #[account(seeds = [b"global_config"], bump = global_config.bump)]
    pub global_config: Account<'info, GlobalConfig>,
    #[account(mut, seeds = [b"vault_escrow"], bump = vault_escrow.bump)]
    pub vault_escrow: Account<'info, VaultEscrow>,
    #[account(
        mut,
        seeds = [b"collateral", user_collateral.owner.as_ref()],
        bump = user_collateral.bump
    )]
    pub user_collateral: Account<'info, UserCollateral>,
    /// CHECK: Verified strictly against `user_collateral.owner`
    #[account(mut, constraint = owner_dest.key() == user_collateral.owner @ VoltError::UnauthorizedSession)]
    pub owner_dest: UncheckedAccount<'info>,
}

#[derive(Accounts)]
pub struct ModifyLp<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,
    #[account(mut, seeds = [b"lp_vault"], bump = lp_vault.bump)]
    pub lp_vault: Account<'info, LpVault>,
    #[account(init_if_needed, payer = owner, space = 8 + LpPosition::INIT_SPACE, seeds = [b"lp_pos", owner.key().as_ref()], bump)]
    pub lp_position: Account<'info, LpPosition>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct WithdrawLp<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,
    #[account(mut, seeds = [b"lp_vault"], bump = lp_vault.bump)]
    pub lp_vault: Account<'info, LpVault>,
    #[account(mut, has_one = owner, seeds = [b"lp_pos", owner.key().as_ref()], bump = lp_position.bump)]
    pub lp_position: Account<'info, LpPosition>,
}

#[derive(Accounts)]
#[instruction(delegate: Pubkey)]
pub struct CreateSession<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,
    #[account(init_if_needed, payer = owner, space = 8 + SessionAuthority::INIT_SPACE, seeds = [b"session", owner.key().as_ref(), delegate.as_ref()], bump)]
    pub session_authority: Account<'info, SessionAuthority>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct RevokeSession<'info> {
    pub owner: Signer<'info>,
    #[account(mut, has_one = owner, seeds = [b"session", owner.key().as_ref(), session_authority.delegate.as_ref()], bump = session_authority.bump)]
    pub session_authority: Account<'info, SessionAuthority>,
}

#[derive(Accounts)]
#[instruction(series_id: [u8; 16], round_number: u64)]
pub struct OpenRound<'info> {
    #[account(mut)]
    pub payer: Signer<'info>,
    #[account(mut, seeds = [b"global_config"], bump = global_config.bump)]
    pub global_config: Account<'info, GlobalConfig>,
    #[account(init, payer = payer, space = 8 + MarketRound::INIT_SPACE, seeds = [b"round", series_id.as_ref(), &round_number.to_le_bytes()], bump)]
    pub market_round: Account<'info, MarketRound>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct PlaceOrder<'info> {
    #[account(mut)]
    pub signer: Signer<'info>,
    /// CHECK: Verified directly or via SessionAuthority PDA
    pub trader_owner: UncheckedAccount<'info>,
    #[account(mut)]
    pub session_authority: Option<Account<'info, SessionAuthority>>,
    #[account(mut, seeds = [b"global_config"], bump = global_config.bump)]
    pub global_config: Account<'info, GlobalConfig>,
    #[account(mut, seeds = [b"lp_vault"], bump = lp_vault.bump)]
    pub lp_vault: Account<'info, LpVault>,
    #[account(mut)]
    pub market_round: Account<'info, MarketRound>,
    #[account(init_if_needed, payer = signer, space = 8 + UserPosition::INIT_SPACE, seeds = [b"position", market_round.key().as_ref(), trader_owner.key().as_ref()], bump)]
    pub user_position: Account<'info, UserPosition>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct ClosePredictionEarly<'info> {
    pub owner: Signer<'info>,
    #[account(seeds = [b"global_config"], bump = global_config.bump)]
    pub global_config: Account<'info, GlobalConfig>,
    #[account(mut, seeds = [b"lp_vault"], bump = lp_vault.bump)]
    pub lp_vault: Account<'info, LpVault>,
    #[account(mut)]
    pub market_round: Account<'info, MarketRound>,
    #[account(mut, has_one = owner, constraint = user_position.round == market_round.key())]
    pub user_position: Account<'info, UserPosition>,
}

#[derive(Accounts)]
#[instruction(asset_index: u8, position_nonce: u64)]
pub struct OpenPerpPosition<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,
    #[account(mut, seeds = [b"global_config"], bump = global_config.bump)]
    pub global_config: Account<'info, GlobalConfig>,
    #[account(mut, seeds = [b"lp_vault"], bump = lp_vault.bump)]
    pub lp_vault: Account<'info, LpVault>,
    #[account(seeds = [b"oracle_feed"], bump = oracle_feed.bump)]
    pub oracle_feed: Account<'info, OracleFeedState>,
    #[account(
        init,
        payer = owner,
        space = 8 + PerpPosition::INIT_SPACE,
        seeds = [b"perp_pos", owner.key().as_ref(), &[asset_index], &position_nonce.to_le_bytes()],
        bump
    )]
    pub perp_position: Account<'info, PerpPosition>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct ClosePerpPosition<'info> {
    pub owner: Signer<'info>,
    #[account(mut, seeds = [b"lp_vault"], bump = lp_vault.bump)]
    pub lp_vault: Account<'info, LpVault>,
    #[account(seeds = [b"oracle_feed"], bump = oracle_feed.bump)]
    pub oracle_feed: Account<'info, OracleFeedState>,
    #[account(mut, has_one = owner)]
    pub perp_position: Account<'info, PerpPosition>,
}

#[derive(Accounts)]
pub struct ResolveRound<'info> {
    pub crank: Signer<'info>,
    #[account(seeds = [b"global_config"], bump = global_config.bump)]
    pub global_config: Account<'info, GlobalConfig>,
    #[account(mut)]
    pub market_round: Account<'info, MarketRound>,
}

#[derive(Accounts)]
pub struct SettlePosition<'info> {
    pub crank: Signer<'info>,
    #[account(seeds = [b"global_config"], bump = global_config.bump)]
    pub global_config: Account<'info, GlobalConfig>,
    #[account(mut, seeds = [b"lp_vault"], bump = lp_vault.bump)]
    pub lp_vault: Account<'info, LpVault>,
    pub market_round: Account<'info, MarketRound>,
    #[account(mut, constraint = user_position.round == market_round.key())]
    pub user_position: Account<'info, UserPosition>,
}

#[derive(Accounts)]
#[instruction(batch_id: u64)]
pub struct PublishBatchCommitment<'info> {
    #[account(mut)]
    pub authority: Signer<'info>,
    #[account(seeds = [b"global_config"], bump = global_config.bump)]
    pub global_config: Account<'info, GlobalConfig>,
    #[account(
        init,
        payer = authority,
        space = 8 + MatchBatchCommitment::INIT_SPACE,
        seeds = [b"match_batch".as_ref(), &batch_id.to_le_bytes()],
        bump
    )]
    pub match_batch_commitment: Account<'info, MatchBatchCommitment>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct ProposeRoundResolution<'info> {
    #[account(mut)]
    pub authority: Signer<'info>,
    #[account(seeds = [b"global_config"], bump = global_config.bump)]
    pub global_config: Account<'info, GlobalConfig>,
    pub market_round: Account<'info, MarketRound>,
    #[account(
        init,
        payer = authority,
        space = 8 + RoundResolutionState::INIT_SPACE,
        seeds = [b"resolution", market_round.key().as_ref()],
        bump
    )]
    pub resolution_state: Account<'info, RoundResolutionState>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct FinalizeRoundResolution<'info> {
    #[account(mut)]
    pub market_round: Account<'info, MarketRound>,
    #[account(
        mut,
        seeds = [b"resolution", market_round.key().as_ref()],
        bump = resolution_state.bump,
        constraint = resolution_state.round == market_round.key()
    )]
    pub resolution_state: Account<'info, RoundResolutionState>,
}

#[derive(Accounts)]
pub struct MarkRoundInvalid<'info> {
    #[account(mut)]
    pub authority: Signer<'info>,
    #[account(seeds = [b"global_config"], bump = global_config.bump)]
    pub global_config: Account<'info, GlobalConfig>,
    #[account(mut)]
    pub market_round: Account<'info, MarketRound>,
    #[account(
        init_if_needed,
        payer = authority,
        space = 8 + RoundResolutionState::INIT_SPACE,
        seeds = [b"resolution", market_round.key().as_ref()],
        bump
    )]
    pub resolution_state: Account<'info, RoundResolutionState>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct ClaimInvalidRefund<'info> {
    pub owner: Signer<'info>,
    pub market_round: Account<'info, MarketRound>,
    #[account(
        seeds = [b"resolution", market_round.key().as_ref()],
        bump = resolution_state.bump,
        constraint = resolution_state.round == market_round.key()
    )]
    pub resolution_state: Account<'info, RoundResolutionState>,
    #[account(
        mut,
        has_one = owner,
        constraint = user_position.round == market_round.key()
    )]
    pub user_position: Account<'info, UserPosition>,
}

#[derive(Accounts)]
#[instruction(catalyst_id: [u8; 16], position_nonce: u64)]
pub struct OpenCatalystPosition<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,
    #[account(mut, seeds = [b"global_config"], bump = global_config.bump)]
    pub global_config: Account<'info, GlobalConfig>,
    #[account(mut, seeds = [b"lp_vault"], bump = lp_vault.bump)]
    pub lp_vault: Account<'info, LpVault>,
    #[account(
        init,
        payer = owner,
        space = 8 + CatalystPosition::INIT_SPACE,
        seeds = [b"catalyst_pos", owner.key().as_ref(), catalyst_id.as_ref(), &position_nonce.to_le_bytes()],
        bump
    )]
    pub catalyst_position: Account<'info, CatalystPosition>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct SettleCatalystPosition<'info> {
    pub authority: Signer<'info>,
    #[account(seeds = [b"global_config"], bump = global_config.bump)]
    pub global_config: Account<'info, GlobalConfig>,
    #[account(mut, seeds = [b"lp_vault"], bump = lp_vault.bump)]
    pub lp_vault: Account<'info, LpVault>,
    #[account(mut)]
    pub catalyst_position: Account<'info, CatalystPosition>,
}

#[account]
#[derive(InitSpace)]
pub struct GlobalConfig {
    pub authority: Pubkey,
    pub base_taker_fee_bps: u16,
    pub maker_rebate_bps: u16,
    pub yield_apy_bps: u16,
    pub total_rounds_opened: u64,
    pub total_volume_e6: u64,
    pub total_perp_volume_e6: u64,
    pub total_taker_fees_e6: u64,
    pub total_maker_rebates_e6: u64,
    pub bump: u8,
}

#[account]
#[derive(InitSpace)]
pub struct OracleFeedState {
    pub authority: Pubkey,
    pub sol_price_e6: u64,
    pub btc_price_e6: u64,
    pub eth_price_e6: u64,
    pub updated_ts: i64,
    pub bump: u8,
}

#[account]
#[derive(InitSpace)]
pub struct VaultEscrow {
    pub total_collateral_lamports: u64,
    pub total_demo_fees_lamports: u64,
    pub bump: u8,
}

#[account]
#[derive(InitSpace)]
pub struct DemoAccessPass {
    pub owner: Pubkey,
    pub unlocked: bool,
    pub lamports_paid: u64,
    pub unlocked_ts: i64,
    pub bump: u8,
}

#[account]
#[derive(InitSpace)]
pub struct UserCollateral {
    pub owner: Pubkey,
    pub deposited_lamports: u64,
    pub withdrawn_lamports: u64,
    pub last_deposit_ts: i64,
    pub bump: u8,
}

#[account]
#[derive(InitSpace)]
pub struct LpVault {
    pub total_assets_e6: u64,
    pub total_shares_e6: u64,
    pub cumulative_lp_fees_e6: u64,
    pub cumulative_lvr_saved_e6: u64,
    pub last_yield_ts: i64,
    pub bump: u8,
}

#[account]
#[derive(InitSpace)]
pub struct LpPosition {
    pub owner: Pubkey,
    pub shares_e6: u64,
    pub deposited_e6: u64,
    pub predict_points: u64,
    pub bump: u8,
}

#[account]
#[derive(InitSpace)]
pub struct SessionAuthority {
    pub owner: Pubkey,
    pub delegate: Pubkey,
    pub max_spend_e6: u64,
    pub spent_e6: u64,
    pub valid_until_ts: i64,
    pub active: bool,
    pub bump: u8,
}

#[account]
#[derive(InitSpace)]
pub struct MarketRound {
    pub series_id: [u8; 16],
    pub round_number: u64,
    pub strike_price_e6: u64,
    pub settlement_price_e6: u64,
    pub start_ts: i64,
    pub expiry_ts: i64,
    pub l0_e6: u64,
    pub x_yes_e6: u64,
    pub y_no_e6: u64,
    pub yes_price_e6: u64,
    pub volume_e6: u64,
    pub open_interest_e6: u64,
    pub fee_mode: u8,
    pub resolved: bool,
    pub outcome_yes: bool,
    pub bump: u8,
}

#[account]
#[derive(InitSpace)]
pub struct UserPosition {
    pub owner: Pubkey,
    pub round: Pubkey,
    pub yes_shares_e6: u64,
    pub no_shares_e6: u64,
    pub entry_price_e6: u64,
    pub margin_e6: u64,
    pub leverage_x: u8,
    pub liq_share_price_e6: u64,
    pub payout_e6: u64,
    pub yield_earned_e6: u64,
    pub opened_ts: i64,
    pub settled: bool,
    pub bump: u8,
}

#[account]
#[derive(InitSpace)]
pub struct PerpPosition {
    pub owner: Pubkey,
    pub asset_index: u8,
    pub position_nonce: u64,
    pub is_long: bool,
    pub margin_e6: u64,
    pub leverage_x: u8,
    pub notional_e6: u64,
    pub entry_price_e6: u64,
    pub liq_price_e6: u64,
    pub tp_price_e6: u64,
    pub sl_price_e6: u64,
    pub opened_ts: i64,
    pub closed: bool,
    pub realized_payout_e6: u64,
    pub bump: u8,
}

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

#[account]
#[derive(InitSpace)]
pub struct RoundResolutionState {
    pub round: Pubkey,
    pub dispute_window_secs: u32,
    pub proposed_ts: i64,
    pub dispute_deadline_ts: i64,
    pub proposed_outcome_yes: bool,
    /// 0 = Open, 1 = Proposed, 2 = Finalized, 3 = Invalid
    pub status: u8,
    /// 0 = None, 1 = OracleUnavailable, 2 = Postponed, 3 = AmbiguousOutcome
    pub invalid_reason_code: u8,
    pub bump: u8,
}

#[account]
#[derive(InitSpace)]
pub struct CatalystPosition {
    pub owner: Pubkey,
    pub catalyst_id: [u8; 16],
    pub position_nonce: u64,
    pub side_yes: bool,
    pub collateral_e6: u64,
    pub max_loss_e6: u64,
    pub entry_price_e6: u64,
    pub shares_e6: u64,
    pub max_payout_e6: u64,
    pub expiry_ts: i64,
    pub opened_ts: i64,
    pub settled: bool,
    pub payout_e6: u64,
    pub bump: u8,
}

#[error_code]
pub enum VoltError {
    #[msg("Invalid fee configuration")]
    InvalidFeeConfig,
    #[msg("Amount must be greater than zero")]
    ZeroAmount,
    #[msg("Invalid leverage multiplier")]
    InvalidLeverage,
    #[msg("Invalid asset index")]
    InvalidAsset,
    #[msg("Session delegation has expired")]
    SessionExpired,
    #[msg("Unauthorized session authority")]
    UnauthorizedSession,
    #[msg("Unauthorized keeper signer")]
    UnauthorizedKeeper,
    #[msg("Session spend cap exceeded")]
    SessionLimitExceeded,
    #[msg("Invalid market round duration")]
    InvalidDuration,
    #[msg("Invalid oracle price")]
    InvalidOraclePrice,
    #[msg("Oracle price deviates from keeper feed")]
    OracleDeviationExceeded,
    #[msg("Stale oracle timestamp")]
    StaleOraclePrice,
    #[msg("Insufficient initial pm-AMM liquidity")]
    InsufficientLiquidity,
    #[msg("Insufficient vault assets")]
    InsufficientVaultAssets,
    #[msg("Insufficient LP shares")]
    InsufficientLpShares,
    #[msg("Deposit too small to mint LP shares")]
    ZeroSharesMinted,
    #[msg("Market round is closed or within expiry freeze")]
    RoundClosed,
    #[msg("Minimum 5s hold required before early exit")]
    MinHoldNotMet,
    #[msg("Early exits frozen in final 15s before expiry")]
    ExitFrozenNearExpiry,
    #[msg("Invalid Take-Profit or Stop-Loss bounds")]
    InvalidTpSl,
    #[msg("Demo Mode already unlocked for this wallet")]
    DemoAlreadyUnlocked,
    #[msg("Arithmetic overflow")]
    MathOverflow,
    #[msg("Slippage limit exceeded")]
    SlippageExceeded,
    #[msg("Market round already resolved")]
    AlreadyResolved,
    #[msg("Market round has not expired")]
    RoundNotExpired,
    #[msg("Market round must be resolved first")]
    RoundNotResolved,
    #[msg("Position already settled")]
    AlreadySettled,
    #[msg("Invalid batch commitment window (must be 1..=7200s)")]
    InvalidBatchWindow,
    #[msg("Non-empty batch requires non-zero Merkle root")]
    InvalidMerkleRoot,
    #[msg("Invalid dispute window duration")]
    InvalidDisputeWindow,
    #[msg("Dispute window is still active")]
    DisputeWindowActive,
    #[msg("Invalid resolution state transition")]
    InvalidResolutionState,
    #[msg("Market round is not marked invalid")]
    RoundNotInvalid,
    #[msg("Invalid catalyst position terms")]
    InvalidCatalystTerms,
}

/// Returns `true` iff a `MarketRound` is genuinely finalized with a valid binary outcome
/// (`YES => 1_000_000`, `NO => 0`). Strictly returns `false` for unresolved or `INVALID` rounds
/// (`yes_price_e6 == 500_000`), preventing NO holders from draining `LpVault` via `settle_position`.
#[inline]
pub fn is_valid_finalized_round(resolved: bool, yes_price_e6: u64, outcome_yes: bool) -> bool {
    if !resolved {
        return false;
    }
    if outcome_yes {
        yes_price_e6 == 1_000_000
    } else {
        yes_price_e6 == 0
    }
}

#[cfg(test)]
mod layout_tests {
    use super::*;

    #[test]
    fn test_preserved_pda_layouts_unchanged() {
        // Strictly verify GlobalConfig and LpVault byte layouts never drift
        assert_eq!(GlobalConfig::INIT_SPACE, 32 + 2 + 2 + 2 + 8 + 8 + 8 + 8 + 8 + 1);
        assert_eq!(LpVault::INIT_SPACE, 8 + 8 + 8 + 8 + 8 + 1);
        assert_eq!(MatchBatchCommitment::INIT_SPACE, 8 + 32 + 4 + 8 + 8 + 8 + 8 + 32 + 1);
        assert_eq!(RoundResolutionState::INIT_SPACE, 32 + 4 + 8 + 8 + 1 + 1 + 1 + 1);
        assert_eq!(CatalystPosition::INIT_SPACE, 32 + 16 + 8 + 1 + 8 + 8 + 8 + 8 + 8 + 8 + 8 + 1 + 8 + 1);
    }

    #[test]
    fn test_invalid_round_cannot_settle_as_no_win() {
        // Valid finalized outcomes
        assert!(is_valid_finalized_round(true, 1_000_000, true));
        assert!(is_valid_finalized_round(true, 0, false));

        // Unresolved round
        assert!(!is_valid_finalized_round(false, 500_000, false));

        // INVALID round marked by `mark_round_invalid` (resolved=true, yes_price_e6=500_000, outcome_yes=false)
        assert!(!is_valid_finalized_round(true, 500_000, false));
        assert!(!is_valid_finalized_round(true, 500_000, true));

        // Inconsistent states rejected
        assert!(!is_valid_finalized_round(true, 0, true));
        assert!(!is_valid_finalized_round(true, 1_000_000, false));
    }
}
