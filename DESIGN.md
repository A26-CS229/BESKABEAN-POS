# DESIGN.md — BeskaBean POS Design System

## 1. UX Audit & Cashier Workflow First
Every layout and component decision is anchored to the 8-step daily cashier loop:
1. **Find product** -> Single-row POS toolbar combining category tabs, instant search, and cashier selector (`56px` total, saving `>60px` of vertical catalog space).
2. **Select product** -> Compact, scannable product tiles (`108px` restrained photo height, 4–5 columns on desktop) with full-tile tap-to-add and zero redundant `+` buttons.
3. **Adjust quantity** -> Flat hairline order rows with inline `-` / `+` steppers and one-click remove (no cards nested inside cards).
4. **Review order** -> Integrated flush right-side Order Dock with clear line totals and quiet collapsible BOM stock preview.
5. **Dine In / Take Away** -> Crisp 2-segment toggle in the Order Dock header.
6. **Customer / Table** -> Minimalist inline input directly below the order header.
7. **Payment method** -> Clean 3-option payment selector (`QRIS`, `Tunai`, `Transfer`) with icons and integrated compact cash tender/change calculator for `Tunai`.
8. **Complete payment** -> Full-width solid `48px` primary CTA (`Bayar · Rp ...`) anchored at the bottom with explicit disabled/loading/receipt states.

---

## 2. Visual Identity & Color Tokens (`src/app/globals.css`)
Rooted in BeskaBean's physical roastery identity (matte charcoal signage, architectural sage plaster, crisp stone counter) combined with Square/Shopify POS clarity:

| Role | CSS Variable | Hex | Usage | WCAG AA |
| :--- | :--- | :--- | :--- | :--- |
| Canvas | `--bg-canvas` | `#F5F5F3` | Quiet neutral workspace canvas | Base |
| Surface | `--bg-surface` | `#FFFFFF` | Product tiles, Order Dock, panels | Base |
| Muted Surface | `--bg-surface-muted` | `#EFEFED` | Input fills, segmented tracks, hover | Base |
| Ink Primary | `--text-primary` | `#181817` | Product names, totals, headings | 16.28:1 |
| Ink Secondary | `--text-secondary` | `#454542` | Form labels, secondary controls | 9.62:1 |
| Ink Muted | `--text-muted` | `#5E5E5A` | Metadata, unit prices, helper copy | 6.51:1 / 5.66:1 |
| Hairline Border | `--border-default` | `#E4E4E0` | Subtle structural dividers | - |
| Strong Border | `--border-strong` | `#CECEC8` | Inputs, interactive outlines | - |
| Brand Primary | `--brand-primary` | `#181817` | Primary checkout CTA, active dark controls | 17.8:1 w/ white |
| Brand Accent | `--brand-accent` | `#2B5948` | BeskaBean Sage: active nav, selected ring, focus | 8.00:1 |
| Accent Soft | `--brand-accent-soft` | `#EBF3F0` | Active nav surface, subtle selection tint | 7.09:1 |
| Success | `--olive` / `--olive-soft` | `#2B5948` / `#EBF3F0` | Safe stock, change due, completed | 7.09:1 |
| Warning | `--status-warning-text` / `-bg` | `#9A5809` / `#FEF7E6` | Low stock indicators, processing | 5.21:1 |
| Danger | `--status-danger-text` / `-bg` | `#B42318` / `#FEF3F2` | Out of stock, critical alerts, errors | 6.05:1 |

---

## 3. Typography Hierarchy
- **Display (`Outfit`, 600–700):** Brand wordmark, page titles (`22–28px`), and order grand total (`22px`).
- **UI & Body (`Inter`, 400–600):** Navigation (`11–13px`), product titles (`13.5px` semibold), order lines (`13.5px` medium), metadata (`12px` regular).
- **Numeric Precision (`JetBrains Mono` / `tabular-nums`):** Prices (`Rp`), quantities, percentages, and transaction IDs so columns never jitter.

---

## 4. Spacing, Radius, Shadow & Component Variants
- **Radius Scale:** `--radius-sm: 6px` (badges, steppers), `--radius-md: 8px` (inputs, buttons, tiles), `--radius-lg: 12px` (modals, popovers). Avoid excessive pill shapes (`rounded-full`) except for small numeric counters and status dots.
- **Shadow Scale:** Flat `1px` hairlines for operational surfaces; `--shadow-sm` / `--shadow-lg` reserved strictly for floating popovers, toasts, and modal dialogs.
- **Component Primitives:**
  - **Primary Button:** Solid `--brand-primary`, height `44–48px`, `8px` radius, crisp disabled opacity.
  - **Secondary Button:** Transparent or `--bg-surface`, `1px solid --border-strong`, `8px` radius.
  - **Product Tile:** Flush top photo (`h-24 sm:h-28`), compact 2-line body (`name` + `price`), top-right quantity counter when in cart, zero decorative sub-buttons.
  - **Navigation Rail:** Fixed `76px` desktop vertical rail (icon + short label always visible, zero hover width shift).
