# DESIGN.md — BeskaBean Coffee Roastery POS

## 1. Visual Identity & Aesthetic Direction
- **Product:** BeskaBean Coffee Roastery (Outlet UPN Veteran Jakarta)
- **Direction:** **Modern Specialty Coffee POS** — combining the editorial restraint of *Blue Bottle*, *Stumptown*, and *WatchHouse* with the operational speed and clarity of *Square POS*, *Toast POS*, and *Lightspeed*.
- **Anti-Slop Dials:** `ENERGY 1` (calm, focused operational clarity) | `RHYTHM 2` (purposeful structural variation per workspace) | `MOTION 1` (crisp tactile feedback, zero gratuitous animation).
- **Anti-AI-Template Principles:**
  - **No repetitive card grids:** Each view has a distinct layout tailored to its workflow (split terminal for POS, data-dense workbench for Inventory, cost spec-sheet for Recipes, editorial split-screen for Login).
  - **Architectural hairlines over floating shadows:** Use `1px solid` warm borders (`--border-default`) and tonal surface shifts (`--bg-canvas` vs `--bg-surface` vs `--bg-surface-muted`) instead of stacked `rounded-2xl` shadows or glassmorphism.
  - **Zero em-dash (`—`) in UI copy** and zero generic placeholder text.

---

## 2. Color Tokens (Single Unified Warm System)
All components must use semantic tokens from `src/app/globals.css` (no stray `slate-*` or hardcoded hex values).

| Token | Value | Usage | WCAG AA Contrast |
| :--- | :--- | :--- | :--- |
| `--bg-canvas` | `#F7F3EA` | Warm ivory ledger canvas | Base |
| `--bg-surface` | `#FFFFFF` | Crisp white workspace panels & tickets | Base |
| `--bg-surface-muted` | `#EFE9DC` | Subtle table headers, recessed wells, secondary pills | Base |
| `--bg-surface-hover` | `#E8E0CF` | Interactive row/button hover | Base |
| `--text-primary` | `#1E1714` | Deep roasted espresso ink | 15.96:1 on canvas |
| `--text-secondary` | `#4A413A` | Warm umber labels & secondary copy | 9.96:1 on white |
| `--text-muted` | `#6B625A` | Captions, metadata, timestamps | 5.39:1 on canvas |
| `--border-default` | `#E2D9C8` | Hairline structural dividers | - |
| `--border-strong` | `#C9BCA5` | Inputs, active borders | - |
| `--brand-primary` | `#1E1714` | Primary CTAs, active POS category, order pay bar | 15.96:1 with ivory |
| `--brand-primary-hover` | `#3A2E27` | Primary CTA hover | - |
| `--brand-accent` | `#A14B22` | Roasted copper accent (active tab bar, focus, highlights) | 5.92:1 on white |
| `--brand-accent-soft` | `#F6E7DC` | Soft copper highlight | 4.90:1 with `#A14B22` |
| `--olive` / `--olive-soft` | `#4D5B3A` / `#EEF0E6` | Healthy stock, completed orders, cash change | 7.31:1 / 6.35:1 |
| `--status-warning-bg` / `-text` | `#FEF3C7` / `#92400E` | Low stock alert, processing | 6.37:1 |
| `--status-danger-bg` / `-text` | `#FFF1F2` / `#9F1239` | Critical stock, error, out-of-stock | 7.30:1 |

---

## 3. Typography
- **Display / Editorial Headings:** `Fraunces` (serif, `600`/`700`, `tracking-tight`) for brand titles, login hero, and page headers to establish authentic specialty-café character.
- **UI & Operational Body:** `Plus Jakarta Sans` (`400`/`500`/`600`/`700`) for crisp labels, navigation, tables, and forms.
- **Numeric Precision:** `JetBrains Mono` / `tabular-nums` for all `Rp` currency figures, cash change, gram/ml quantities, and HPP margins so columns align cleanly.

---

## 4. Layout & Page-Specific Architecture
1. **App Shell (`Navbar`, `Sidebar`, `MobileNav`):**
   - Slim `56px` utility top bar + `220px` architectural sidebar with a crisp `2px` left active indicator (no stacked dark pills).
   - Full-bleed edge-to-edge workspace mode for POS (`activeTab === 'pos'`).
   - Mobile (`< 768px`): Slide-out drawer + fixed bottom navigation bar (`min-h-[44px]` tap targets, `.pb-safe`).
2. **Login (`/login`):**
   - Desktop: 50/50 asymmetric split-screen — left editorial roastery photography & outlet identity, right clean architectural sign-in form + compact demo role chips.
3. **POS Kasir (`POSView`):**
   - Square/Toast-inspired split terminal (`lg:grid-cols-[1fr_380px]`):
     - Left: Sticky search, slim underline/segment category tabs, photo-forward product tiles (`4:3` real café photography), clear stock/habis badge, `Rp` price.
     - Right: Full-height Order Ticket with `Dine In / Take Away` segmented toggle, `36px+` +/- steppers, collapsible BOM auto-cut preview, and **Cash Tender & Change Calculator** (`Uang Pas`, `20rb`, `50rb`, `100rb`, custom input, `Kembalian`).
4. **Inventory (`InventoryView`):**
   - Lightspeed-style Inventory Workbench: 4-metric hairline summary strip (clickable status filters), visual stock-level progress bar relative to `minStock`, and quick action triggers (`+Masuk`, `Opname`, `Edit`, `Hapus`). Mobile renders clean stacked cards.
5. **Recipes & HPP (`RecipesView`):**
   - Barista Spec & Cost Sheet: compact left drink index + right editorial spec sheet with hero beverage photo, visual HPP-vs-Margin ratio bar, and itemized BOM cost breakdown table.
6. **Dashboard & Forecast (`DashboardView`, `ForecastView`):**
   - Preserve 100% of DS/AE metrics, charts, and API integrations; unify `ForecastView` into warm espresso/parchment tokens and apply hairline borders.
7. **Ops Copilot (`ChatView`):**
   - Purpose-built F&B assistant with quick operational prompt chips, clean structured message blocks, and live status pill.

---

## 5. Accessibility & Interaction Standards
- Global `:focus-visible` outline (`2px solid var(--brand-accent)`).
- Every modal/drawer supports `Escape` to close and `role="dialog"` + `aria-modal="true"`.
- Async mutations use non-blocking `StatusToast` (`Diproses`, `Berhasil`, `Gagal`) — never `window.alert()` or `window.confirm()`.
- Minimum `44x44px` touch targets on mobile interactive controls; `@media (prefers-reduced-motion: reduce)` respected.
