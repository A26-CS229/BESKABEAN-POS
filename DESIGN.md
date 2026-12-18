# DESIGN.md — BeskaBean Fresh Contemporary Coffee Shop POS

## 1. Visual Identity & Core Direction
- **Product:** BeskaBean Coffee Roastery (Outlet UPN Veteran Jakarta)
- **Direction:** **Fresh Contemporary Coffee Shop POS** — bright, friendly, welcoming, and operationally crisp, inspired by the approachable warmth of Kopi Kenangan with BeskaBean's own roastery character.
- **No Dark/Black Surfaces:** Predominantly Pure White (`#FFFFFF`) and Warm Cream (`#F5F1E8`), anchored by Coffee Brown (`#6B422F`) brand emphasis and Fresh Green (`#347653`) interactive actions. Zero purple, blue, neon, or heavy dark backgrounds.

---

## 2. Strict 5-Color Token System (`src/app/globals.css`)
All pairings verified with `contrast-check.py` (WCAG AA PASS):

| Token | Hex | Role | WCAG AA Contrast |
| :--- | :--- | :--- | :--- |
| `--coffee-brown` (`bg-coffee`) | `#6B422F` | Primary brand mark, headings, HPP cost bar, emphasis | 8.59:1 w/ white, 7.62:1 on cream |
| `--fresh-green` (`bg-brand` / `text-accent`) | `#347653` | Primary CTAs (`Bayar`, `Masuk`), active states, positive margin | 5.44:1 w/ white, 4.82:1 on cream |
| `--soft-green` (`bg-highlight` / `border-accent-border`) | `#A7C99B` | Secondary highlights, active borders, supporting indicators | Soft tint `#EBF3E8` w/ `#26593E` = 7.17:1 |
| `--warm-cream` (`bg-canvas`) | `#F5F1E8` | Bright warm app canvas & subtle section separation | Base |
| `--pure-white` (`bg-surface`) | `#FFFFFF` | Product cards, tables, modals, topbar, sidebar | Base |
| `--text-primary` (`text-ink`) | `#3D2418` | High-contrast roasted espresso body & title ink | 12.73:1 on cream |
| `--status-warning` / `--status-danger` | `#6B422F` / `#4A2516` | Menipis (`#F3EAE4` bg) & Kritis/Batal (`#EADAD1` bg) — strictly brown & green only | 7.24:1 / 9.86:1 |

---

## 3. Typography & Shape System
- **Display (`Outfit`, 500–700):** Friendly modern headings, brand wordmark, KPI numbers, and order grand total.
- **UI & Body (`Plus Jakarta Sans`, 400–700):** Approachable, crisp legibility across menus, modifiers, tables, and forms.
- **Numeric (`JetBrains Mono` + `tabular-nums`):** Aligned `Rp` prices, gram/ml BOM quantities, and percentages.
<<<<<<< Updated upstream
=======
- **Operational Shift KPI Micro-Labels (`text-xs font-semibold uppercase tracking-wider`):** Intentionally used for compact shift KPI category headers (such as cashier shift order counts, ready-to-sell menu counts, and active transaction totals) to visually separate category labels from primary `tabular-nums` currency and count values at a glance. Keep wide-tracked uppercase scoped to short KPI metadata labels rather than body sentences or primary action buttons.
>>>>>>> Stashed changes
- **Friendly Rounded Scale:** `8px` (`rounded-lg`) controls/badges, `12px` (`rounded-xl`) buttons/inputs/tabs, `16px` (`rounded-2xl`) product cards & modals — avoiding excessive `rounded-full` pill fatigue.

---

## 4. Module Composition
1. **POS / Cashier (`POSView`):** Bright Warm Cream catalog stage with Pure White `rounded-2xl` product cards, Coffee Brown titles, Fresh Green prices & `Bayar` CTA, quick `/` search, friendly `rounded-xl` category tabs, and a clearly separated Order Summary panel preserving `Takaran` modifiers, `Online Delivery`, cash change calculator, and thermal receipts (`58mm`/`80mm`).
2. **App Shell (`Navbar`, `Sidebar`, `MobileNav`) & Login (`/login`):** Pure White topbar & 240px/72px collapsible sidebar with Coffee Brown emblem and Fresh Green active state; bright Warm Cream & Coffee Brown split-screen Login (zero black background).
3. **Dashboard (`DashboardView`):** Bright KPI cards, Coffee Brown & Fresh Green accents, preserving 100% of DS/AE metrics and charts.
4. **Inventory (`InventoryView`), Recipes (`RecipesView`), AI Assistant (`ChatView`):** Clean white tables/sheets on Warm Cream canvas, Coffee Brown HPP vs Fresh Green Margin bars, and approachable café assistant UI.
<<<<<<< Updated upstream
=======

---

## 5. Iconography (`lucide-react`)
- **Icon-Set Rationale:** `lucide-react` is the single intentional icon set across page headers, status badges, and dense POS action rows. Its consistent geometric stroke weight and open proportions preserve crisp legibility at `14px`-`18px` inside compact toolbars, status indicators, and table row actions without competing against numeric figures.
- **Functional-Only Rules:**
  - Use icons strictly for functional recognition (navigation landmarks, status states, and direct actions such as print, copy, search, filter, or cancel), never as decorative filler on static copy.
  - Pair icons with visible text labels on primary actions and status badges; when layout density requires an icon-only control, attach an explicit `aria-label` and mark the icon glyph `aria-hidden="true"`.
  - Inherit semantic color tokens from the parent state (`text-coffee`, `text-accent`, `text-ink-muted`, or status tokens) and avoid mixing third-party icon packs with mismatched stroke weights.
>>>>>>> Stashed changes
