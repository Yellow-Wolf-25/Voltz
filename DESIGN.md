# Voltz — Production Design System Specification (`DESIGN.md`)

> Single source of truth for the Voltz production UI redesign. Every page and component MUST strictly use the tokens and shared primitives defined here (`web/src/components/ui/*`). No one-off hex colors, no ad-hoc spacing, no template/placeholder copy, and zero third-party competitor names.

---

## 1. Aesthetic Direction & Visual Reference

Editorial institutional trading desk aesthetic: **deep obsidian canvas + architectural 1px hairlines + warm ivory typography & CTAs + atmospheric sage/sand accents + crisp tabular-nums data density**.

- **Brand identity preserved:** Top-left **`VOLTZ.`** wordmark with its circular volt-lime accent dot (`#E8FF00`, `h-2 w-2 rounded-full`), paired with the obsidian & warm-ivory visual system.
- **No harsh neon clutter:** Replace garish dark-mode borders and neon boxes with razor-sharp `1px` hairlines (`rgba(255,255,255,0.08)`), subtle atmospheric gradients, generous editorial whitespace on landing sections, and high-density precision tables/tickets on trading terminals.
- **Signature micro-UI:** Tilted warm-ivory (`#F5F3EC`) **Auto-Settlement Receipt** card (`+83.20 USDC · Settled · Max loss $50.00`), two-tone editorial headlines (bright ivory first clause + muted zinc second clause), and giant full-width gradient footer wordmark.

---

## 2. Color Tokens (`web/src/app/globals.css`)

### Dark Mode (Default — Production Primary)
| Token | Hex / Value | Usage |
|---|---|---|
| `--bg-page` | `#0A0A0B` | Main obsidian canvas |
| `--bg-surface` | `#111113` | Cards, panels, modals, table containers |
| `--bg-elevated` | `#161619` | Inputs, nested pills, hover rows, secondary buttons |
| `--bg-subtle` | `#1C1C20` | Active tabs, pressed states, skeleton base |
| `--border-hairline` | `rgba(255, 255, 255, 0.06)` | Section rails, horizontal dividers, grid frames |
| `--border-color` | `rgba(255, 255, 255, 0.09)` | Default card, input, and button borders |
| `--border-strong` | `rgba(255, 255, 255, 0.18)` | Hover/active borders |
| `--text-primary` | `#F5F3EC` | Warm ivory — headlines, primary numbers, active nav |
| `--text-secondary` | `#8E8E93` | Editorial second-clause headlines, body copy |
| `--text-muted` | `#636369` | Kickers, table headers, timestamps, captions |
| `--cta-bg` | `#F5F3EC` | Primary CTA button fill (warm ivory) |
| `--cta-fg` | `#0A0A0B` | Primary CTA button ink |
| `--cta-hover` | `#FFFFFF` | Primary CTA hover fill |
| `--brand-dot` | `#E8FF00` | `VOLTZ.` circular logo dot & live pulse accent |
| `--volt` | `#E8FF00` | Tasteful neon volt yellow accent (~10% of surface: primary nav/hero CTAs, active underlines, selected leverage, Voltz Boost/Shield badges — always paired with `#0A0A0B` ink) |
| `--volt-soft` | `rgba(232, 255, 0, 0.10)` | Subtle neon volt tint for `Badge variant="volt"` & ambient hero rim-glow |
| `--volt-border` | `rgba(232, 255, 0, 0.28)` | Crisp neon volt hairline border for `volt` badges & active focus accents |
| `--accent-sage` | `#9CAF88` | Atmospheric editorial tint, secondary highlights |
| `--accent-sand` | `#DDD5C0` | Warm editorial rim-light / subtle gradient stop |
| `--yes-color` | `#34D399` | YES / Long / Positive PnL / Verified |
| `--yes-bg` | `rgba(52, 211, 153, 0.10)` | Positive badge & bid depth tint |
| `--no-color` | `#F87171` | NO / Short / Negative PnL / Liquidation / Error |
| `--no-bg` | `rgba(248, 113, 113, 0.10)` | Negative badge & ask depth tint |
| `--warn-color` | `#FBBF24` | Dispute window / warning / pending |
| `--receipt-bg` | `#F5F3EC` | Warm-ivory auto-settlement receipt surface |
| `--receipt-fg` | `#0A0A0B` | Receipt ink |

### Light Mode (Optional Toggle — Warm Editorial Paper)
| Token | Hex / Value | Usage |
|---|---|---|
| `--bg-page` | `#F6F5F0` | Warm editorial paper canvas |
| `--bg-surface` | `#FFFFFF` | Cards & modals |
| `--bg-elevated` | `#EFEDE6` | Inputs & secondary controls |
| `--border-hairline` | `rgba(10, 10, 11, 0.07)` | Section rails |
| `--border-color` | `rgba(10, 10, 11, 0.12)` | Card/input borders |
| `--text-primary` | `#0A0A0B` | Primary ink |
| `--text-secondary` | `#52525B` | Secondary copy |
| `--text-muted` | `#71717A` | Kickers & captions |
| `--cta-bg` | `#0A0A0B` | Primary button fill |
| `--cta-fg` | `#F5F3EC` | Primary button ink |
| `--yes-color` | `#059669` | High-contrast green |
| `--no-color` | `#DC2626` | High-contrast red |

---

## 3. Typography Scale & Fonts

- **Sans (`--font-sans`):** `Inter` (loaded via `next/font/google`, weights `400, 500, 600, 700`).
- **Mono (`--font-mono`):** `JetBrains Mono` (loaded via `next/font/google`, weights `400, 500, 600`). Always pair financial/numeric data with `tabular-nums`.

| Role | Size | Weight | Tracking | Line Height |
|---|---|---|---|---|
| **Hero H1** | `clamp(2.5rem, 5.2vw, 4.25rem)` | `500` | `-0.035em` | `1.05` |
| **Section H2** | `clamp(1.75rem, 3.6vw, 2.85rem)` | `500` | `-0.03em` | `1.12` |
| **Card H3** | `1.25rem` (`20px`) | `500` | `-0.02em` | `1.25` |
| **Editorial Stat** | `clamp(2.25rem, 4vw, 3.25rem)` | `500` | `-0.03em` | `1.05` |
| **Body** | `0.9375rem` (`15px`) | `400` | `-0.005em` | `1.55` |
| **Terminal UI / Table** | `0.8125rem` (`13px`) | `400`–`500` | `0` | `1.4` |
| **Eyebrow / Kicker** | `0.6875rem` (`11px`) | `500` | `0.12em` | `1.2` (UPPERCASE) |
| **Micro Caption / Source** | `0.75rem` (`12px`) | `400` | `0` | `1.4` |

---

## 4. Spacing, Grid, Radius, Shadows & Motion

- **Spacing Scale:** `4, 8, 12, 16, 20, 24, 32, 48, 64, 96px`.
- **Container & Rail Grid:** `max-w-[1240px] mx-auto px-4 sm:px-6 lg:px-8`. On editorial sections, frame with subtle vertical rails (`border-x border-[var(--border-hairline)]`) and horizontal dividers (`border-t border-[var(--border-hairline)]`).
- **Border Radius:**
  - Cards / Bento tiles / Modals: `12px` (`rounded-xl`)
  - Inputs / Buttons / Tabs / Ticket boxes: `8px` (`rounded-lg`)
  - Status badges / Filter pills: `9999px` (`rounded-full`)
- **Shadows:**
  - Cards: `none` (defined strictly by `1px solid var(--border-color)` + subtle top inner highlight `inset 0 1px 0 rgba(255,255,255,0.03)`).
  - Modals & Tilted Receipt: `0 24px 64px rgba(0, 0, 0, 0.55)`.
- **Motion:**
  - Fast micro-interactions (hover, focus, tabs): `150ms cubic-bezier(0.22, 1, 0.36, 1)`.
  - Modals, drawers, accordions: `260ms cubic-bezier(0.22, 1, 0.36, 1)`.
  - Always respect `@media (prefers-reduced-motion: reduce)`.
- **Icon Set:** `lucide-react` exclusively (`strokeWidth={1.6}`, `14px`–`18px` in UI controls, `20px` in headers).

---

## 5. Navigation & Footer Structure

### Header (`Navbar.tsx`)
- Sticky top, `h-16` (`64px`), `bg-[var(--bg-page)]/80 backdrop-blur-md border-b border-[var(--border-hairline)]`.
- **Left:** `VOLTZ.` wordmark (`font-semibold tracking-[-0.03em] text-[17px]`) + `h-2 w-2 rounded-full bg-[var(--brand-dot)]`.
- **Center (Desktop `lg+`):** 5 clean links (`Markets`, `Perps`, `Vault`, `Portfolio`, `Docs`) — `text-[13px] font-medium`, active link uses `text-[var(--text-primary)]` with a crisp `1.5px` bottom `#E8FF00` hairline indicator.
- **Right:** Mode switcher pill (`Devnet` / `Demo`), wallet/balance chip or warm-ivory primary CTA (`Connect Wallet →`), theme toggle, and mobile drawer button (`< lg`).
- Zero wrapping, zero overflow at `390px` mobile width.

### Footer (`Footer.tsx`)
- Rendered globally in `layout.tsx` across all pages.
- Top section (`border-t border-[var(--border-hairline)] py-12`): 3 columns — Brand summary (`Voltz · Zero-liquidation event markets & perps on Solana`), `Product` links (`/markets`, `/perps`, `/portfolio`, `/docs`), `Protocol` links (Devnet Explorer, Security Model, 2h Merkle Verifier).
- Signature bottom band: Giant full-width editorial `VOLTZ.` display wordmark with subtle vertical obsidian-to-sage/ivory fade (`opacity-25`–`45`), plus bottom bar with copyright & `Back to top ↑` button.

---

## 6. Shared UI Primitives (`web/src/components/ui/`)

Workers MUST import from `@/components/ui` instead of writing ad-hoc styles:
1. **`Button`** (`variant`: `primary` warm-ivory | `secondary` surface hairline | `ghost` | `yes` | `no` | `danger`; `size`: `sm` | `md` | `lg`; `loading` spinner state).
2. **`Card`** (`padding`: `none` | `sm` | `md` | `lg`; `interactive` hover border; `CardHeader` with eyebrow kicker + title + action).
3. **`Table`** (`Table`, `TableHead`, `TableBody`, `TableRow`, `TableCell`, `TableEmpty` — crisp 1px hairlines, `tabular-nums`, sticky header option, horizontal scroll wrapper).
4. **`Modal`** (`open`, `onClose`, `title`, `subtitle`, `Escape` + backdrop close, `role="dialog"`, `aria-modal="true"`, refined dark backdrop blur).
5. **`Tabs`** (segmented pill bar or hairline underline bar with `role="tablist"` / `aria-selected`).
6. **`Input`** (label, prefix/suffix slots, inline error message with `aria-invalid`, monospace numeric option).
7. **`Badge`** (`variant`: `default` | `yes` | `no` | `warn` | `sage` | `ivory` — crisp `11px` uppercase or tabular pill).
8. **`ChartWrapper`** (unified card header with title, live price + delta badge, timeframe tabs, responsive SVG/canvas container, and loading/empty overlay).
9. **`Skeleton`** (`Skeleton`, `SkeletonCard`, `SkeletonTable` — smooth reduced-motion-safe shimmer).

---

## 7. Visual QA Scoring Rubric (Step 4)

QA (`@qa`) scores every page (`/`, `/markets`, `/perps`, `/portfolio`, `/docs`) at **1440×900** and **390×844** on a **1–10 scale** across 6 dimensions:
1. **Layout & Grid** (architectural hairlines, visual balance, zero overflow/CLS)
2. **Typography & Hierarchy** (two-tone editorial headlines, `tabular-nums`, crisp kickers)
3. **Spacing & Density** (generous editorial rhythm on landing; crisp institutional density on terminals)
4. **Color & Contrast** (faithful obsidian `#0A0A0B` + warm ivory `#F5F3EC` + sage/emerald/coral palette, WCAG AA contrast)
5. **Component Consistency** (100% shared `@/components/ui` primitives, zero one-off template styling)
6. **Realism & Polish** (live-looking charts/orderbooks/trades/countdowns/resolution metadata, smooth states, zero placeholder copy)

**Gate:** Any page scoring `< 8` on any dimension is returned to its owning worker with exact pixel/component notes until **every page scores ≥ 8 across all 6 dimensions**, with 0 console errors, 0 broken links, and all existing features working.
