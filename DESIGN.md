# BeskaBean POS & Stock Opname Design System

## Design Direction
- **Product:** BeskaBean Coffee Roastery (Outlet UPN Veteran Jakarta) — Integrated POS (Auto-BOM), Stock Opname, HPP Evaluation, and AI Restock Assistant.
- **Audience:** PIC Cabang / Owner, Kasir / Barista (fast counter & mobile use), and Developer / Admin.
- **Visual Language:** Warm Roastery Craftsmanship — grounded, tactile, legible under bright cafe lighting, with zero decorative noise.
- **Dial:** ENERGY 1 / RHYTHM 2 / MOTION 1

## Color Tokens (WCAG AA Verified)
No hardcoded component hex colors; all surfaces, text, borders, and statuses reference CSS custom properties in `src/app/globals.css`:

| Token | Hex | Role | Contrast Notes |
|---|---|---|---|
| `--bg-canvas` | `#faf8f5` | Warm oat-milk page canvas | Base ground plane |
| `--bg-surface` | `#ffffff` | Primary cards, modals, header, sidebar | Crisp operational surface |
| `--bg-surface-muted` | `#f4f1ec` | Nested table headers, input fills, secondary panels | Subtle warm separation |
| `--text-primary` | `#1c1917` | Espresso ink for headings, prices, primary values | 16.50:1 on canvas (PASS) |
| `--text-secondary` | `#44403c` | Body copy, table cells, form labels | > 10:1 on surface (PASS) |
| `--text-muted` | `#57534e` | Helper text, timestamps, secondary metadata | 7.63:1 on white, 6.77:1 on muted (PASS) |
| `--border-default` | `#e7e5e4` | Card, input, and divider hairlines | Calm structural framing |
| `--border-strong` | `#d6d3d1` | Hover and active input borders | Clear interactive boundary |
| `--brand-primary` | `#291d16` | Deep espresso primary CTA, active nav, selected state | 16.39:1 with white text (PASS) |
| `--brand-accent` | `#92400e` | Crema amber accent for key highlights & active indicators | 7.09:1 on white (PASS) |
| `--brand-accent-soft` | `#fef3c7` | Soft crema tint for active badges & callouts | 6.37:1 with `--brand-accent` (PASS) |
| `--status-success-*` | `#065f46` / `#ecfdf5` | Safe stock, completed BOM deduction, success feedback | 7.29:1 (PASS) |
| `--status-warning-*` | `#92400e` / `#fffbeb` | Processing state, 3-5 day stock warning | 6.37:1+ (PASS) |
| `--status-danger-*` | `#9f1239` / `#fff1f2` | Low stock alert, validation error, destructive actions | 7.30:1 (PASS) |

## Typography & Scale
- **Font Family:** `Plus Jakarta Sans` (humanist geometric sans-serif: crisp tabular readability for prices, stock quantities, and HPP figures while staying warm and approachable for cafe staff).
- **Monospace:** System monospace for order IDs, stock quantities, and currency totals (`tabular-nums`).
- **Hierarchy:** Clear contrast between page title (`text-xl font-bold`), section headers (`text-sm font-semibold`), and helper captions (`text-xs text-ink-muted`).

## Layout, Rhythm & Responsiveness
- **Desktop (`>= md`):** Sticky top `Navbar` (64px) + sticky left `Sidebar` (272px) + fluid `main` content (`max-w-7xl`).
- **Mobile (`< md`):** Sidebar collapses into a slide-over drawer triggered from Navbar + fixed 44px+ tap-target `MobileNav` bottom bar for primary operational tabs.
- **Tables on Mobile:** Data-dense tables (`InventoryView`, `Orders`) switch to structured mobile cards below `md` so there is zero horizontal page overflow.
- **Radius Discipline:** `rounded-2xl` (16px) for outer cards/modals, `rounded-xl` (12px) for buttons/inputs, `rounded-lg` (8px) for inner badges/chips.

## Interaction & Accessibility Rules
1. **Every control works:** No placebo buttons; every action (`Opname`, `Restock`, `Edit`, `Hapus`, `Charge`, `Reset`, `Panduan`) executes real state/API updates.
2. **Three UI States:** Every async flow exposes **Diproses** (loading), **Berhasil** (success), and **Gagal** (error) feedback via inline banners and `StatusToast`.
3. **Keyboard & Focus:** All interactive elements use native `<button>`, `<a>`, `<input>`, `<select>`, visible `:focus-visible` outlines (`2px` `--brand-accent`), `cursor: pointer`, and `Escape` key closing on all modals/dialogs.
4. **No Native `alert()`/`confirm()`:** Replaced with accessible `ConfirmModal` and inline validation messages.
5. **Motion:** Respects `prefers-reduced-motion: reduce`; subtle transitions only (MOTION 1).
