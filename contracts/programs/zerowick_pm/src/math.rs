/// Voltz Fixed-Point Quantitative Engine (`SCALE = 1_000_000`, 6 decimals = USDC micro-units)
///
/// Implements:
/// 1. Dynamic `pm-AMM` Gaussian Invariant:
///    `(y - x) * Phi((y - x) / L_eff) + L_eff * phi((y - x) / L_eff) - y = 0`
///    with time-decaying liquidity `L_eff(t) = L_0 * sqrt((T - t) / (T - t_0))`
///    to keep Loss-Versus-Rebalancing (LVR) uniform and prevent LP bleed near expiry.
/// 2. Symmetric Buy & Sell (`quote_pm_amm_buy` / `quote_pm_amm_sell`) so early exits
///    incur exact symmetric Gaussian price impact and cannot round-trip drain the LP vault.
/// 3. Boundary-Safe Taker Fee Microstructure:
///    - Linear boundary-safe taker curve: `BaseRate * min(p, 1 - p) * C`
///    - Maker 0% fee + maker rebate accrual + 10% invite discount + volatility/expiry anti-snipe surge.

pub const FP_SCALE: i128 = 1_000_000;
pub const BPS_SCALE: i128 = 10_000;
/// 1 / sqrt(2 * pi) = 0.3989422804 -> 398_942 in 1e6 fixed point
pub const INV_SQRT_2PI_FP: i128 = 398_942;
pub const MAX_Z_FP: i128 = 6_000_000;

/// Integer square root via Newton's method for u128
#[inline]
pub fn isqrt_u128(n: u128) -> u128 {
    if n < 2 {
        return n;
    }
    let mut x0 = n >> 1;
    let mut x1 = (x0 + n / x0) >> 1;
    while x1 < x0 {
        x0 = x1;
        x1 = (x0 + n / x0) >> 1;
    }
    x0
}

/// Computes `exp(-u)` in 1e6 fixed-point for `u_fp >= 0` using
/// range reduction `u / 16` + [3/3] Pade approximant + 4 squarings.
#[inline]
pub fn exp_neg_fp(u_fp: i128) -> i128 {
    if u_fp <= 0 {
        return FP_SCALE;
    }
    if u_fp >= 18_000_000 {
        return 0;
    }
    let x = u_fp / 16;
    let x2 = (x * x) / FP_SCALE;
    let x3 = (x2 * x) / FP_SCALE;

    let c0 = 120 * FP_SCALE;
    let c1 = 60 * x;
    let c2 = 12 * x2;

    let num = c0 - c1 + c2 - x3;
    let den = c0 + c1 + c2 + x3;
    if num <= 0 || den <= 0 {
        return 0;
    }

    let mut r = (num * FP_SCALE) / den;
    for _ in 0..4 {
        r = (r * r) / FP_SCALE;
    }
    r
}

/// Standard Normal PDF `phi(z) = (1 / sqrt(2*pi)) * exp(-z^2 / 2)` in 1e6 fixed-point
#[inline]
pub fn normal_pdf_fp(z_fp: i128) -> i128 {
    let az = z_fp.abs();
    if az >= MAX_Z_FP {
        return 0;
    }
    let u_fp = (az * az) / (2 * FP_SCALE);
    let exp_term = exp_neg_fp(u_fp);
    (INV_SQRT_2PI_FP * exp_term) / FP_SCALE
}

/// Standard Normal CDF `Phi(z)` in 1e6 fixed-point (returns value in `[1, 999_999]`)
#[inline]
pub fn normal_cdf_fp(z_fp: i128) -> i128 {
    if z_fp == 0 {
        return 500_000;
    }
    let az = z_fp.abs();
    if az >= MAX_Z_FP {
        return if z_fp > 0 { 999_999 } else { 1 };
    }

    let p_fp: i128 = 231_642;
    let denom = FP_SCALE + (p_fp * az) / FP_SCALE;
    let t = (FP_SCALE * FP_SCALE) / denom;

    let b1: i128 = 319_382;
    let b2: i128 = -356_564;
    let b3: i128 = 1_781_478;
    let b4: i128 = -1_821_256;
    let b5: i128 = 1_330_274;

    let mut poly = (b5 * t) / FP_SCALE + b4;
    poly = (poly * t) / FP_SCALE + b3;
    poly = (poly * t) / FP_SCALE + b2;
    poly = (poly * t) / FP_SCALE + b1;
    poly = (poly * t) / FP_SCALE;

    let pdf = normal_pdf_fp(az);
    let tail = (pdf * poly) / FP_SCALE;
    let cdf_pos = (FP_SCALE - tail).clamp(1, 999_999);

    if z_fp > 0 {
        cdf_pos
    } else {
        (FP_SCALE - cdf_pos).clamp(1, 999_999)
    }
}

/// Dynamic Time-Decay Liquidity `L_eff(t) = L_0 * sqrt(max(T - t, min_window) / (T - t_0))`
pub fn compute_dynamic_liquidity(
    l0_e6: u64,
    now_ts: i64,
    start_ts: i64,
    expiry_ts: i64,
) -> u64 {
    let total_dur = (expiry_ts - start_ts).max(1) as u128;
    let rem_dur = (expiry_ts - now_ts).max(0) as u128;

    let ratio_e12 = (rem_dur * 1_000_000_000_000u128) / total_dur;
    let sqrt_ratio_e6 = isqrt_u128(ratio_e12).clamp(150_000, 1_000_000);
    let l_eff = ((l0_e6 as u128) * sqrt_ratio_e6) / 1_000_000u128;
    l_eff.max(1_000_000) as u64
}

/// Equilibrium initial reserves `(x_0, y_0)` at `P = 0.50`
pub fn initial_equilibrium_reserve(l0_e6: u64) -> u64 {
    (((l0_e6 as i128) * INV_SQRT_2PI_FP) / FP_SCALE) as u64
}

/// Implied YES probability in 1e6 scale (`500_000` = 50.00%, i.e. 50c)
pub fn implied_yes_price_e6(x_yes_e6: u64, y_no_e6: u64, l_eff_e6: u64) -> u64 {
    let l = (l_eff_e6.max(1)) as i128;
    let diff = (y_no_e6 as i128) - (x_yes_e6 as i128);
    let z_fp = ((diff * FP_SCALE) / l).clamp(-MAX_Z_FP, MAX_Z_FP);
    normal_cdf_fp(z_fp).clamp(10_000, 990_000) as u64
}

/// Closed-form reserves `(x, y)` from skew `u = y - x` and effective liquidity `L_eff`.
pub fn reserves_from_skew(u_skew_e6: i128, l_eff_e6: u64) -> (u64, u64) {
    let l = (l_eff_e6.max(1)) as i128;
    let z_fp = ((u_skew_e6 * FP_SCALE) / l).clamp(-MAX_Z_FP, MAX_Z_FP);
    let cdf = normal_cdf_fp(z_fp);
    let pdf = normal_pdf_fp(z_fp);

    let y = ((u_skew_e6 * cdf) / FP_SCALE) + ((l * pdf) / FP_SCALE);
    let x = y - u_skew_e6;
    (x.max(1_000) as u64, y.max(1_000) as u64)
}

/// Quotes and updates `pm-AMM` reserves when a trader BUYS `contracts_e6` of YES or NO.
pub fn quote_pm_amm_buy(
    x_yes_e6: u64,
    y_no_e6: u64,
    l_eff_e6: u64,
    side_yes: bool,
    contracts_e6: u64,
) -> (u64, u64, u64, u64) {
    let u0 = (y_no_e6 as i128) - (x_yes_e6 as i128);
    let delta = contracts_e6 as i128;
    let u1 = if side_yes { u0 + delta } else { u0 - delta };

    let p_before = implied_yes_price_e6(x_yes_e6, y_no_e6, l_eff_e6) as i128;
    let (new_x, new_y) = reserves_from_skew(u1, l_eff_e6);
    let p_after = implied_yes_price_e6(new_x, new_y, l_eff_e6) as i128;

    let (mid_x, mid_y) = reserves_from_skew((u0 + u1) / 2, l_eff_e6);
    let p_mid = implied_yes_price_e6(mid_x, mid_y, l_eff_e6) as i128;

    let avg_yes_price = (p_before + 4 * p_mid + p_after) / 6;
    let exec_share_price = if side_yes {
        avg_yes_price
    } else {
        FP_SCALE - avg_yes_price
    }
    .clamp(10_000, 990_000);

    // Round cost UP by +1 micro-unit so split-trade rounding never leaks from vault
    let raw_cost_e6 = (((delta * exec_share_price) + (FP_SCALE - 1)) / FP_SCALE).max(1) as u64;
    (raw_cost_e6, exec_share_price as u64, new_x, new_y)
}

/// Symmetric reverse swap: quotes proceeds and updates `pm-AMM` reserves when a trader SELLS
/// `contracts_e6` of YES or NO back into the pool during an early exit.
pub fn quote_pm_amm_sell(
    x_yes_e6: u64,
    y_no_e6: u64,
    l_eff_e6: u64,
    side_yes: bool,
    contracts_e6: u64,
) -> (u64, u64, u64, u64) {
    let u0 = (y_no_e6 as i128) - (x_yes_e6 as i128);
    let delta = contracts_e6 as i128;
    // Selling YES reduces skew u; selling NO increases skew u
    let u1 = if side_yes { u0 - delta } else { u0 + delta };

    let p_before = implied_yes_price_e6(x_yes_e6, y_no_e6, l_eff_e6) as i128;
    let (new_x, new_y) = reserves_from_skew(u1, l_eff_e6);
    let p_after = implied_yes_price_e6(new_x, new_y, l_eff_e6) as i128;

    let (mid_x, mid_y) = reserves_from_skew((u0 + u1) / 2, l_eff_e6);
    let p_mid = implied_yes_price_e6(mid_x, mid_y, l_eff_e6) as i128;

    let avg_yes_price = (p_before + 4 * p_mid + p_after) / 6;
    let exec_share_price = if side_yes {
        avg_yes_price
    } else {
        FP_SCALE - avg_yes_price
    }
    .clamp(10_000, 990_000);

    // Round proceeds DOWN so round-trip buy+sell is strictly non-profitable even before fees
    let raw_proceeds_e6 = ((delta * exec_share_price) / FP_SCALE).max(0) as u64;
    (raw_proceeds_e6, exec_share_price as u64, new_x, new_y)
}

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum FeeCurveMode {
    /// Voltz boundary-safe linear curve: `BaseRate * min(p, 1 - p) * Contracts`
    VoltzLinearMin = 0,
}

pub struct FeeBreakdown {
    pub total_fee_e6: u64,
    pub lp_fee_e6: u64,
    pub maker_rebate_e6: u64,
    pub anti_snipe_surcharge_e6: u64,
}

/// Computes Maker/Taker fees using Voltz's boundary-safe linear curve + anti-snipe surge.
pub fn compute_trade_fee(
    contracts_e6: u64,
    exec_price_e6: u64,
    base_taker_fee_bps: u16,
    maker_rebate_share_bps: u16,
    is_maker_limit: bool,
    has_referral: bool,
    pyth_conf_bps: u16,
    secs_to_expiry: i64,
    _mode: FeeCurveMode,
) -> FeeBreakdown {
    if is_maker_limit {
        return FeeBreakdown {
            total_fee_e6: 0,
            lp_fee_e6: 0,
            maker_rebate_e6: 0,
            anti_snipe_surcharge_e6: 0,
        };
    }

    let c = contracts_e6 as i128;
    let p = (exec_price_e6 as i128).clamp(10_000, 990_000);
    let one_minus_p = FP_SCALE - p;
    let min_p = p.min(one_minus_p);
    let rate_bps = base_taker_fee_bps as i128;

    let mut raw_fee = (c * rate_bps * min_p) / (BPS_SCALE * FP_SCALE);

    if has_referral {
        raw_fee = (raw_fee * 9_000) / BPS_SCALE;
    }

    let mut surcharge_bps: i128 = 0;
    if secs_to_expiry <= 25 {
        surcharge_bps += (26 - secs_to_expiry.max(1)) as i128 * 6;
    }
    if pyth_conf_bps > 25 {
        surcharge_bps += (pyth_conf_bps as i128 - 25).min(150);
    }
    let anti_snipe = (c * surcharge_bps * min_p) / (BPS_SCALE * FP_SCALE);

    let total_fee = (raw_fee + anti_snipe).max(1) as u64;
    let maker_rebate = ((raw_fee * (maker_rebate_share_bps as i128)) / BPS_SCALE).max(0) as u64;
    let lp_fee = total_fee.saturating_sub(maker_rebate);

    FeeBreakdown {
        total_fee_e6: total_fee,
        lp_fee_e6: lp_fee,
        maker_rebate_e6: maker_rebate,
        anti_snipe_surcharge_e6: anti_snipe.max(0) as u64,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_gaussian_pdf_and_cdf_accuracy() {
        assert_eq!(normal_pdf_fp(0), 398_942);
        assert_eq!(normal_cdf_fp(0), 500_000);

        let cdf_196 = normal_cdf_fp(1_960_000);
        assert!((cdf_196 - 975_002).abs() <= 500, "cdf_196={}", cdf_196);

        for z in [250_000, 1_000_000, 2_500_000] {
            assert_eq!(normal_cdf_fp(z) + normal_cdf_fp(-z), FP_SCALE);
        }
    }

    #[test]
    fn test_pm_amm_closed_form_invariant_holds() {
        let l_eff = 10_000_000_000u64;
        let r0 = initial_equilibrium_reserve(l_eff);
        let p0 = implied_yes_price_e6(r0, r0, l_eff);
        assert_eq!(p0, 500_000);

        let (cost, exec_p, nx, ny) = quote_pm_amm_buy(r0, r0, l_eff, true, 500_000_000);
        assert!(cost > 250_000_000 && exec_p > 500_000);

        let u = (ny as i128) - (nx as i128);
        let z = (u * FP_SCALE) / (l_eff as i128);
        let lhs = (u * normal_cdf_fp(z)) / FP_SCALE + ((l_eff as i128) * normal_pdf_fp(z)) / FP_SCALE;
        assert!((lhs - (ny as i128)).abs() <= 2);
    }

    #[test]
    fn test_round_trip_buy_then_sell_cannot_profit() {
        let l_eff = 25_000_000_000u64;
        let r0 = initial_equilibrium_reserve(l_eff);
        let contracts = 800_000_000u64; // 800 shares

        let (buy_cost, buy_p, x1, y1) = quote_pm_amm_buy(r0, r0, l_eff, true, contracts);
        let entry_fee = compute_trade_fee(contracts, buy_p, 200, 2500, false, false, 5, 120, FeeCurveMode::VoltzLinearMin);

        let (sell_proceeds, sell_p, x2, y2) = quote_pm_amm_sell(x1, y1, l_eff, true, contracts);
        let exit_fee = compute_trade_fee(contracts, sell_p, 200, 2500, false, false, 5, 120, FeeCurveMode::VoltzLinearMin);

        // Reserves return cleanly to equilibrium
        assert_eq!(x2, r0);
        assert_eq!(y2, r0);
        // Gross proceeds <= gross cost, and net proceeds strictly < net cost (arb-proof!)
        assert!(sell_proceeds <= buy_cost);
        assert!(sell_proceeds.saturating_sub(exit_fee.total_fee_e6) < buy_cost + entry_fee.total_fee_e6);
    }

    #[test]
    fn test_dynamic_liquidity_decay_and_fees() {
        let l0 = 5_000_000_000u64;
        let l_start = compute_dynamic_liquidity(l0, 1000, 1000, 1060);
        let l_quarter = compute_dynamic_liquidity(l0, 1045, 1000, 1060);
        assert_eq!(l_start, l0);
        assert_eq!(l_quarter, l0 / 2);

        let maker_fee = compute_trade_fee(100_000_000, 500_000, 200, 2500, true, false, 5, 45, FeeCurveMode::VoltzLinearMin);
        assert_eq!(maker_fee.total_fee_e6, 0);

        let f_20 = compute_trade_fee(100_000_000, 200_000, 200, 2500, false, false, 5, 45, FeeCurveMode::VoltzLinearMin);
        let f_80 = compute_trade_fee(100_000_000, 800_000, 200, 2500, false, false, 5, 45, FeeCurveMode::VoltzLinearMin);
        let f_50 = compute_trade_fee(100_000_000, 500_000, 200, 2500, false, false, 5, 45, FeeCurveMode::VoltzLinearMin);
        assert_eq!(f_20.total_fee_e6, f_80.total_fee_e6);
        assert!(f_20.total_fee_e6 < f_50.total_fee_e6);
    }
}
