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

/// Fixed Max-Loss / Zero-Liquidation Catalyst position terms.
/// Returns `(shares_e6, max_payout_e6, max_loss_e6, protocol_fee_e6)`.
/// Guarantees:
/// - `max_loss_e6 == collateral_e6` (strictly capped at posted collateral; zero gap bad-debt)
/// - `entry_price_e6` clamped to `[50_000, 950_000]` (5c..95c -> max 20x payout multiple)
/// - `shares_e6` rounded DOWN so vault is never over-committed
pub fn compute_catalyst_terms(
    collateral_e6: u64,
    entry_price_e6: u64,
) -> Option<(u64, u64, u64, u64)> {
    if collateral_e6 == 0 || entry_price_e6 < 50_000 || entry_price_e6 > 950_000 {
        return None;
    }
    let shares_u128 = (collateral_e6 as u128)
        .checked_mul(FP_SCALE as u128)?
        / (entry_price_e6 as u128);
    let shares_e6 = u64::try_from(shares_u128).ok()?;
    if shares_e6 == 0 {
        return None;
    }
    // 50 bps (0.50%) bounded protocol fee on collateral
    let fee_e6 = ((collateral_e6 as u128 * 50) / (BPS_SCALE as u128)) as u64;
    Some((shares_e6, shares_e6, collateral_e6, fee_e6))
}

/// Computes catalyst settlement `(payout_e6, vault_delta_i128)`.
/// `outcome_code`: `0` = NO, `1` = YES, `2` = INVALID (100% net collateral refund).
/// Invariant: `payout_e6 + vault_delta_i128 == collateral_e6` (exact conservation of value).
pub fn compute_catalyst_settlement(
    collateral_e6: u64,
    max_payout_e6: u64,
    side_yes: bool,
    outcome_code: u8,
) -> Option<(u64, i128)> {
    match outcome_code {
        2 => Some((collateral_e6, 0)),
        0 | 1 => {
            let won = (outcome_code == 1 && side_yes) || (outcome_code == 0 && !side_yes);
            let payout_e6 = if won { max_payout_e6 } else { 0 };
            let vault_delta = (collateral_e6 as i128) - (payout_e6 as i128);
            Some((payout_e6, vault_delta))
        }
        _ => None,
    }
}

/// Minimal FIPS 180-4 SHA-256 implementation (zero external crate dependencies,
/// matches Node.js `crypto.createHash("sha256")` and Solana `sol_sha256` byte-for-byte).
pub fn sha256_bytes(data: &[u8]) -> [u8; 32] {
    const K: [u32; 64] = [
        0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
        0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
        0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
        0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
        0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
        0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
        0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
        0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
    ];
    let mut h: [u32; 8] = [
        0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
        0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
    ];
    let bit_len = (data.len() as u64).wrapping_mul(8);
    let mut msg = data.to_vec();
    msg.push(0x80);
    while (msg.len() % 64) != 56 {
        msg.push(0x00);
    }
    msg.extend_from_slice(&bit_len.to_be_bytes());

    for chunk in msg.chunks_exact(64) {
        let mut w = [0u32; 64];
        for i in 0..16 {
            w[i] = u32::from_be_bytes([
                chunk[i * 4],
                chunk[i * 4 + 1],
                chunk[i * 4 + 2],
                chunk[i * 4 + 3],
            ]);
        }
        for i in 16..64 {
            let s0 = w[i - 15].rotate_right(7) ^ w[i - 15].rotate_right(18) ^ (w[i - 15] >> 3);
            let s1 = w[i - 2].rotate_right(17) ^ w[i - 2].rotate_right(19) ^ (w[i - 2] >> 10);
            w[i] = w[i - 16].wrapping_add(s0).wrapping_add(w[i - 7]).wrapping_add(s1);
        }
        let [mut a, mut b, mut c, mut d, mut e, mut f, mut g, mut hh] = h;
        for i in 0..64 {
            let s1 = e.rotate_right(6) ^ e.rotate_right(11) ^ e.rotate_right(25);
            let ch = (e & f) ^ ((!e) & g);
            let temp1 = hh.wrapping_add(s1).wrapping_add(ch).wrapping_add(K[i]).wrapping_add(w[i]);
            let s0 = a.rotate_right(2) ^ a.rotate_right(13) ^ a.rotate_right(22);
            let maj = (a & b) ^ (a & c) ^ (b & c);
            let temp2 = s0.wrapping_add(maj);

            hh = g;
            g = f;
            f = e;
            e = d.wrapping_add(temp1);
            d = c;
            c = b;
            b = a;
            a = temp1.wrapping_add(temp2);
        }
        h[0] = h[0].wrapping_add(a);
        h[1] = h[1].wrapping_add(b);
        h[2] = h[2].wrapping_add(c);
        h[3] = h[3].wrapping_add(d);
        h[4] = h[4].wrapping_add(e);
        h[5] = h[5].wrapping_add(f);
        h[6] = h[6].wrapping_add(g);
        h[7] = h[7].wrapping_add(hh);
    }

    let mut out = [0u8; 32];
    for (i, word) in h.iter().enumerate() {
        out[i * 4..(i + 1) * 4].copy_from_slice(&word.to_be_bytes());
    }
    out
}

/// Domain-separated SHA-256 Merkle inclusion verifier (max depth 32).
/// `sibling_is_left == true` means `hash(0x01 || sibling || current)`.
pub fn verify_merkle_proof_sha256(
    leaf_hash: [u8; 32],
    proof: &[([u8; 32], bool)],
    expected_root: [u8; 32],
) -> bool {
    if proof.len() > 32 {
        return false;
    }
    let mut current = leaf_hash;
    for &(sibling, sibling_is_left) in proof {
        let mut buf = [0u8; 65];
        buf[0] = 0x01;
        if sibling_is_left {
            buf[1..33].copy_from_slice(&sibling);
            buf[33..65].copy_from_slice(&current);
        } else {
            buf[1..33].copy_from_slice(&current);
            buf[33..65].copy_from_slice(&sibling);
        }
        current = sha256_bytes(&buf);
    }
    current == expected_root
}

/// Domain-separated SHA-256 leaf hash (`0x00 || preimage`).
pub fn hash_match_leaf_sha256(preimage: &[u8]) -> [u8; 32] {
    let mut buf = Vec::with_capacity(1 + preimage.len());
    buf.push(0x00);
    buf.extend_from_slice(preimage);
    sha256_bytes(&buf)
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

    #[test]
    fn test_catalyst_fixed_max_loss_and_conservation() {
        // Out-of-bounds entry prices rejected
        assert!(compute_catalyst_terms(100_000_000, 10_000).is_none());
        assert!(compute_catalyst_terms(100_000_000, 990_000).is_none());
        assert!(compute_catalyst_terms(0, 500_000).is_none());

        let collateral = 100_000_000u64; // $100
        let entry_p = 400_000u64; // 40c
        let (shares, max_payout, max_loss, fee) =
            compute_catalyst_terms(collateral, entry_p).unwrap();
        assert_eq!(shares, 250_000_000); // 250 shares -> $250 max payout
        assert_eq!(max_payout, 250_000_000);
        assert_eq!(max_loss, collateral); // Max loss strictly == posted collateral
        assert_eq!(fee, 500_000); // 50 bps = $0.50

        // Win: payout == max_payout, vault pays net profit (150)
        let (win_payout, win_vault_delta) =
            compute_catalyst_settlement(collateral, max_payout, true, 1).unwrap();
        assert_eq!(win_payout, max_payout);
        assert_eq!(win_vault_delta, -150_000_000);
        assert_eq!((win_payout as i128) + win_vault_delta, collateral as i128);

        // Loss: payout == 0 (max loss strictly capped at collateral), vault gains collateral
        let (loss_payout, loss_vault_delta) =
            compute_catalyst_settlement(collateral, max_payout, true, 0).unwrap();
        assert_eq!(loss_payout, 0);
        assert_eq!(loss_vault_delta, collateral as i128);
        assert_eq!((loss_payout as i128) + loss_vault_delta, collateral as i128);

        // Invalid: 100% net collateral refund, vault delta == 0
        let (inv_payout, inv_vault_delta) =
            compute_catalyst_settlement(collateral, max_payout, true, 2).unwrap();
        assert_eq!(inv_payout, collateral);
        assert_eq!(inv_vault_delta, 0);
        assert_eq!((inv_payout as i128) + inv_vault_delta, collateral as i128);

        // Unknown outcome rejected
        assert!(compute_catalyst_settlement(collateral, max_payout, true, 3).is_none());
    }

    #[test]
    fn test_merkle_proof_sha256_domain_separation_and_bounds() {
        let l0 = hash_match_leaf_sha256(b"match-0");
        let l1 = hash_match_leaf_sha256(b"match-1");
        let l2 = hash_match_leaf_sha256(b"match-2");

        let hash_node = |a: [u8; 32], b: [u8; 32]| -> [u8; 32] {
            let mut buf = [0u8; 65];
            buf[0] = 0x01;
            buf[1..33].copy_from_slice(&a);
            buf[33..65].copy_from_slice(&b);
            sha256_bytes(&buf)
        };

        // Sanity-check NIST empty SHA-256 vector
        let empty = sha256_bytes(b"");
        assert_eq!(empty[0], 0xe3);
        assert_eq!(empty[1], 0xb0);
        assert_eq!(empty[31], 0x55);

        let n01 = hash_node(l0, l1);
        let n22 = hash_node(l2, l2); // odd leaf duplicated
        let root = hash_node(n01, n22);

        // Valid proof for l1: sibling l0 on left, then sibling n22 on right
        let proof_l1 = [(l0, true), (n22, false)];
        assert!(verify_merkle_proof_sha256(l1, &proof_l1, root));

        // Tampered leaf fails
        let fake_leaf = hash_match_leaf_sha256(b"match-1-tampered");
        assert!(!verify_merkle_proof_sha256(fake_leaf, &proof_l1, root));

        // Wrong position fails
        let bad_pos = [(l0, false), (n22, false)];
        assert!(!verify_merkle_proof_sha256(l1, &bad_pos, root));

        // Proof depth > 32 rejected
        let oversized = vec![([0u8; 32], false); 33];
        assert!(!verify_merkle_proof_sha256(l1, &oversized, root));
    }
}
