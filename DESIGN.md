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
- **Friendly Rounded Scale:** `8px` (`rounded-lg`) controls/badges, `12px` (`rounded-xl`) buttons/inputs/tabs, `16px` (`rounded-2xl`) product cards & modals — avoiding excessive `rounded-full` pill fatigue.

---

## 4. Module Composition
1. **POS / Cashier (`POSView`):** Bright Warm Cream catalog stage with Pure White `rounded-2xl` product cards, Coffee Brown titles, Fresh Green prices & `Bayar` CTA, quick `/` search, friendly `rounded-xl` category tabs, and a clearly separated Order Summary panel preserving `Takaran` modifiers, `Online Delivery`, cash change calculator, and thermal receipts (`58mm`/`80mm`).
2. **App Shell (`Navbar`, `Sidebar`, `MobileNav`) & Login (`/login`):** Pure White topbar & 240px/72px collapsible sidebar with Coffee Brown emblem and Fresh Green active state; bright Warm Cream & Coffee Brown split-screen Login (zero black background).
3. **Dashboard (`DashboardView`):** Bright KPI cards, Coffee Brown & Fresh Green accents, preserving 100% of DS/AE metrics and charts.
4. **Inventory (`InventoryView`), Recipes (`RecipesView`), AI Assistant (`ChatView`):** Clean white tables/sheets on Warm Cream canvas, Coffee Brown HPP vs Fresh Green Margin bars, and approachable café assistant UI.
