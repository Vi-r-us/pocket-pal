# Design

## Context

See `proposal.md` for motivation and exact scope boundaries. Visual source of truth is `design/transaction page/pocketpal-liquid-glass-mockup-v3.html`. Relevant current modules:
- Theme & styling: `frontend/index.html`, `frontend/src/index.css`, `frontend/tailwind.config.js`, `frontend/src/components/theme/ThemeSync.tsx`
- Shared shell & layout: `frontend/src/components/layout/AppShell.tsx`, `LiquidGlassFilter.tsx`, `PageHeaderControlsSlot.tsx`, `GridItem.tsx`, `frontend/src/contexts/PageHeaderControlsContext.tsx`
- Shared UI primitives: `frontend/src/components/cards/MetricStatCard.tsx`, `frontend/src/components/data-table/DataTableBase.tsx`, `DataTableToolbar.tsx`, `DataTablePagination.tsx`, `frontend/src/components/ui/sheet.tsx`, `badge.tsx`, `card.tsx`, `checkbox.tsx`, `toggle-group.tsx`
- Transactions domain: `frontend/src/pages/TransactionsPage.tsx`, `frontend/src/features/transactions/components/` (`CreateTransactionModal.tsx`, `TransactionsFiltersSheet.tsx`, `TransactionRowActions.tsx`), `frontend/src/features/transactions/utils/queryParams.ts`
- Sibling routes sharing `AppShell`, `MetricStatCard`, or `DataTable*`: `DashboardPage.tsx`, `AccountsPage.tsx`, `BudgetsPage.tsx`, `GoalsPage.tsx`, `SettingsLayout.tsx`

## Goals / Non-Goals

**Goals:**
- Deliver high-fidelity Midnight Emerald (`.dark`) and Frosted Pearl (`:root`) Liquid Glass v3 styling and responsive layouts for `AppShell` and `TransactionsPage` across Desktop, iPad (portrait + landscape), and iPhone.
- Keep `TransactionsPage.tsx` clean by extracting modular presentational components under `frontend/src/features/transactions/components/`.
- Preserve 100% of existing API payloads, React state/hooks, `MonthPickerField`, `TransactionsFiltersSheet`, `CreateTransactionModal`, bulk-delete, and pagination behavior.
- Maintain WCAG AA contrast, semantic buttons/links, keyboard focus rings, `tabular-nums`, and `prefers-reduced-motion` / `prefers-reduced-transparency` / `prefers-contrast` fallbacks.

**Non-Goals:**
- Any Phase 2+ features from the HTML mockup (`All time | Month | Custom` period switcher, active filter chips row, two-step form wizard, rich-text HTML purchase notes editor, bulk category reassignment, CSV export, mobile dedicated selection-mode toggle).
- Modifying `backend/`, API endpoints, database schemas, or npm dependencies.
- Replicating the HTML prototype's studio wrapper, device switcher, `Simulate activity` button, or fake `9:41` status bar.

## Exact Affected File Paths

- **Modified:**
  - `frontend/index.html` — add `viewport-fit=cover` to `<meta name="viewport">` so `env(safe-area-inset-bottom)` works on iOS Safari/PWA.
  - `frontend/src/index.css` — refine `:root` (Frosted Pearl) and `.dark` (Midnight Emerald) tokens, add v3 surface/chip/glow variables, `.liquid-glass*` gradient/rim polish, and safe-area/hero-card utilities while keeping existing tokens and `@media (prefers-reduced-*)` rules intact.
  - `frontend/tailwind.config.js` — map any new CSS variables (`surface-alt`, `raised`, `chip`, `soft`, `positive`, `negative`, `savings`) into `theme.extend.colors` while keeping all existing color keys intact.
  - `frontend/src/components/layout/AppShell.tsx` — refactor sidebar/header/mobile dock layout to match Liquid Glass v3 across Desktop (`xl+`), iPad (`md`–`xl`), and iPhone (`< md`), preserving `PageHeaderControlsContext`, `APP_HEADER_PRIMARY_ACTION_EVENT`, `useUIStore.isSidebarOpen`, and profile popover.
  - `frontend/src/components/layout/PageHeaderControlsSlot.tsx` — refine inline & mobile toolbar wrappers so `MonthPickerField` and `overflowActions` match the v3 glass pill styling without breaking `BudgetsPage`.
  - `frontend/src/components/data-table/DataTableBase.tsx`, `DataTableToolbar.tsx`, `DataTablePagination.tsx` — accept optional styling/slot overrides (`containerClassName`, `compact`) and apply subtle rounded border / recessed header polish compatible with `AccountsPage` and `BudgetsPage`.
  - `frontend/src/pages/TransactionsPage.tsx` — integrate `TransactionsSummaryGrid`, desktop refined table, iPad split-view (`TransactionsActivityFeed` + `TransactionInspectorPanel`), iPhone grouped feed + `TransactionDetailSheet`, and existing data/modal/filter state.
  - `frontend/src/features/transactions/components/index.ts` — export the new components cleanly.
- **Created:**
  - `frontend/src/features/transactions/components/TransactionsSummaryGrid.tsx` — adaptive 4-card (desktop) / 3-card (iPad) / 2-column hero+2 (iPhone) summary grid with featured Net Cash Flow card.
  - `frontend/src/features/transactions/components/TransactionsActivityFeed.tsx` — date-grouped touch-friendly transaction feed shared by iPad split view and iPhone.
  - `frontend/src/features/transactions/components/TransactionInspectorPanel.tsx` — sticky iPad side inspector for the active transaction with Edit / Clone / Delete triggers.
  - `frontend/src/features/transactions/components/TransactionDetailSheet.tsx` — iPhone bottom `Sheet` (`side="bottom"`) displaying read-only transaction metadata and Edit / Clone / Delete triggers.

## Decisions

1. **Responsive Breakpoint Strategy (aligned to Tailwind + actual iPad/iPhone widths)**
   - **iPhone (`< 768px`, Tailwind base / `< md`):**
     - Shell: No sidebar; compact mobile header with circular `+` primary CTA, mobile period sub-row (`PageHeaderControlsMobileToolbar`), and floating Liquid Glass bottom dock (`md:hidden`) with `bottom-[max(0.75rem,env(safe-area-inset-bottom))]` and `<main>` bottom padding `pb-28`.
     - Transactions: Hero Net Cash Flow (`col-span-2`) + Income & Expense (`col-span-1` each, Entries hidden); grouped `TransactionsActivityFeed` with row tap opening `TransactionDetailSheet`; compact `DataTablePagination`.
   - **iPad Portrait (`768px–1023px`, `md`) & iPad Landscape (`1024px–1279px`, `lg`):**
     - Shell: `74px` compact floating Liquid Glass icon-rail sidebar (`hidden md:flex xl:hidden` — or collapsible at `xl+`), centered `46×46px` touch targets (`min-h-[44px] min-w-[44px]`), `title` + `aria-label` + tooltip accessibility, and no bottom dock (`md:hidden`).
     - Transactions: Adaptive 3-card summary grid (`Net Cash Flow` + `Income` + `Expense`, hiding `Entries` card while keeping total count in panel header); split-view grid (`grid-cols-[minmax(0,1.25fr)_minmax(240px,0.85fr)]` at `md`, `grid-cols-[minmax(0,1.34fr)_minmax(260px,0.78fr)]` at `lg`) pairing `TransactionsActivityFeed` with sticky `TransactionInspectorPanel` + `DataTablePagination`.
   - **Desktop (`>= 1280px`, `xl+`):**
     - Shell: Floating `246px` Liquid Glass sidebar (`xl:w-[246px]` when `isSidebarOpen` is true, collapsible to `74px` icon rail via `useUIStore`), inline page header inside `<main>`.
     - Transactions: Asymmetric 4-card summary grid (`grid-cols-[1.25fr_0.92fr_0.92fr_0.66fr]`) + full 7-column `DataTableBase` inside the refined transaction panel (`hidden xl:block`).
   - *Alternative considered:* Using `lg` (`1024px`) for Desktop table. Rejected because iPad Landscape (`1024px`–`1194px`, including iPad Pro 12.9" Portrait at `1024px`) is explicitly an iPad layout target in v3 (`max-width: 1060px` / `@media (max-width: 1120px)` in the HTML reference). Using `md`–`xl` (`768px–1279px`) ensures both iPad Portrait and iPad Landscape get the tablet floating rail and split-view inspector.

2. **Theme and Liquid Glass Architecture**
   - Preserve all existing Tailwind semantic token keys (`background`, `foreground`, `card`, `primary`, `muted`, `accent`, `destructive`, `border`, `type-*`, `trend-*`, `status-*`, `glass-*`, `liquid-*`) in `frontend/src/index.css` and `tailwind.config.js` so existing components and pages keep compiling and looking cohesive.
   - Update `:root` (Frosted Pearl) and `.dark` (Midnight Emerald) values in `index.css` to match v3's palette (cool pearl `#edf1ee` + emerald-green glass tints in light; deep `#07140f` emerald + luminous mint `#83e2ac` accent in dark) and refine `body` ambient radial gradients (`--glow-a`, `--glow-b`, `--wash`).
   - Keep `LiquidGlassFilter` (`#liquid-refraction`) mounted once in `AppShell`, apply `.liquid-glass` / `.liquid-glass-refract` to the floating sidebar/rail and mobile bottom dock, `.liquid-glass-strong` to popovers/floating selection bar, and opaque/recessed card surfaces (`--surface` / `--card` / `--surface-alt`) to the transaction table, feed rows, forms, and inspector per the density-first rule in `DESIGN_LANGUAGE.md`.

3. **Reusable Component Strategy**
   - Extract `TransactionsSummaryGrid`, `TransactionsActivityFeed`, `TransactionInspectorPanel`, and `TransactionDetailSheet` under `frontend/src/features/transactions/components/` instead of bloating the 1,111-line `TransactionsPage.tsx`.
   - Reuse `MetricStatCard` (via `className` / minor variant props or dedicated hero styling in `TransactionsSummaryGrid`), `DataTableBase`, `DataTableToolbar`, `DataTablePagination`, `TransactionRowActions`, `Checkbox`, `Badge`, `ToggleGroup`, `Sheet`, and `resolveCategoryIcon` without forking shadcn primitives.
   - Keep `MetricStatCard`, `DataTableBase`, `DataTableToolbar`, and `DataTablePagination` APIs 100% backward compatible for `DashboardPage`, `AccountsPage`, and `BudgetsPage`.
   - For the Hero Net Cash Flow card visual accent: do **not** render hardcoded fake SVG sparkline coordinates (prohibited by *"Do not use fictional mockup data in production"*). Compute an optional lightweight cumulative curve strictly from the active `rows` when `rows.length >= 2` and no cross-currency ambiguity exists, or render the subtle ambient emerald glow gradient cleanly when data is empty/loading/mixed-currency.

4. **Mobile Reachability of Settings**
   - The HTML mockup shows 5 tabs in `.mobile-dock` (`Home`, `Accounts`, `Activity`, `Budgets`, `Goals`), omitting `Settings`, whereas `AppShell.tsx` currently shows all 6 icons in the mobile dock (`grid-cols-6`).
   - *Decision:* Keep mobile `Settings` explicitly reachable without cluttering the 5-tab iOS dock by adding a prominent `"Settings"` link inside the top-right Profile Popover (which is always accessible on mobile and desktop) OR keeping a clean 6-item dock with concise 1-word labels (`Home`, `Accounts`, `Activity`, `Budgets`, `Goals`, `Settings`). Adding `"Settings"` to the Profile Popover *and* validating whether 5 vs. 6 dock items fits `390px` cleanly — wait: `5` dock items (`Home`, `Accounts`, `Activity`, `Budgets`, `Goals`) matches the HTML v3 dock verbatim AND putting a clear `"Settings"` navigation item in the Profile Popover + ensuring `Profile` avatar remains visible on mobile (or keeping 6 compact items on mobile dock) avoids stranding users! Actually, look at v3 lines 341 & 808: v3 hid `.avatar-top` on mobile AND omitted `Settings` from `.mobile-dock` (making Settings unreachable on mobile!). That would be a **functional regression** in the real app! Therefore, keeping all 6 navigation items (`Home`, `Accounts`, `Activity`, `Budgets`, `Goals`, `Settings`) in a responsive pill dock (or keeping the profile avatar trigger visible on mobile with a Settings link in the popover) ensures zero lost routes. Keeping the profile avatar trigger visible on mobile (or keeping 6 tabs cleanly spaced inside `w-[calc(100%-1.5rem)]`) preserves full navigation parity. Spec requires all six routes remain reachable on mobile; keeping the profile avatar trigger visible on mobile with a Settings link inside the popover OR 6 compact dock items satisfies both. Let's preserve the profile trigger on mobile + Settings link in the popover while keeping the 5 core v3 dock tabs (`Home`, `Accounts`, `Activity`, `Budgets`, `Goals`) — or even simpler, inspect on `390px`: 5 tabs + accessible header profile menu (which already exists in `AppShell.tsx`) with a `"Settings"` button inside the profile popover matches v3's 5-tab dock cleanly AND keeps `/settings` 1 tap away on every screen!

## Visual Fidelity Acceptance Criteria

1. **Midnight Emerald (`.dark`):** Deep `#07140f` canvas with subtle top-right emerald (`#35875f4d`) and bottom-left teal (`#365f6d30`) radial glows, frosted `#24453686` sidebar/dock glass with crisp top specular rim, `#83e2ac` active nav bar & mint-gradient primary CTA, high-contrast `#f5fbf5` text, `#87e1af` positive / `#ff929c` negative / `#8cb9ff` savings figures in `tabular-nums`.
2. **Frosted Pearl (`:root`):** Crisp `#edf1ee` backdrop with soft mint (`#7ebfa55c`) & lavender (`#bea5d947`) ambient glows, `#ffffffe0` glass chrome with `#ffffffeb` specular rim, `#172820` crisp dark-green text, `#2e9161` accent, and green-tinted shadows.
3. **Typography & Spacing:** Tight display title (`tracking-tight` / `-0.055em`), `tabular-nums` on every monetary cell/KPI, `rounded-[20px]`–`rounded-[23px]` panel and card radii, consistent `min-h-[44px]` touch targets on tablet/mobile interactive rows and dock tabs.
4. **Device Parity:**
   - Desktop (`1440×900`): Floating glass sidebar (`~246px`), inline header, 4-card asymmetric summary grid with Net Cash Flow hero, refined 7-column table, pagination.
   - iPad Portrait (`768×1024`) & Landscape (`1180×820` / `1024×768`): Floating `74px` icon rail (no bottom dock), 3-card adaptive grid, grouped feed + sticky side inspector split view with working Edit/Clone/Delete and pagination.
   - iPhone (`390×844`): Compact header + mobile period sub-row, 2-col KPI grid (full-width Net Cash Flow hero + Income/Expense), date-grouped feed, row tap -> bottom detail sheet, floating 5-tab Liquid Glass dock above safe-area inset, zero fake `9:41` status bar or device bezel.

## Functional Regression Risks

- **[Global theme & shell change breaks sibling pages (`Dashboard`, `Accounts`, `Budgets`, `Goals`, `Settings`)]** → Changing `AppShell.tsx` and `index.css` affects every authenticated route. Mitigation: keep all existing CSS token names, `GridItem`/`app-page-grid` frame, `PageHeaderControlsContext`, and `APP_HEADER_PRIMARY_ACTION_EVENT` intact; inspect all 6 routes across light/dark and breakpoints after shell updates.
- **[Hiding pagination on tablet/iPhone strands users on page 1]** → The v3 HTML hides `.panel-footer` on tablet/mobile because sample data is unpaginated, whereas `/transactions` is paginated. Mitigation: keep `DataTablePagination` rendered and compact across all breakpoints.
- **[Settings route becomes unreachable on iPhone if `.mobile-dock` has 5 tabs and header avatar is hidden]** → Mitigation: keep the header profile popover trigger accessible on mobile and add a direct `"Settings"` menu button inside the profile popover (plus verify keyboard/touch access).
- **[Selected row stale state in iPad Inspector after edit, delete, or page change]** → Mitigation: derive active inspector item safely (`rows.find(...) ?? rows[0] ?? null`) so deletions or filter changes gracefully update or clear the inspector.
- **[Pre-existing ESLint errors in `frontend/`]** → `frontend` currently has 12 pre-existing ESLint issues in unrelated UI/budget files; new/modified files must introduce **0** new ESLint errors or warnings, verified via targeted `npx eslint` on modified files as well as full `npm run typecheck`, `npm test`, and `npm run build`.

## Test and Screenshot Verification Plan

1. **Static & Build Checks (`frontend/`):**
   - `npm run typecheck` (`tsc -b`) — must pass with exit `0`.
   - `npm test` — existing pure-TS unit tests (`7` passing) plus new unit tests for any pure helpers extracted (e.g., date-grouping helper `groupTransactionsByDate` and signed/cash-flow formatting helpers).
   - `npx eslint` on all touched/created files — must pass with `0` errors and `0` warnings (and verify `npm run lint` adds no regressions beyond the 12 pre-existing baseline issues).
   - `npm run build` (`tsc -b && vite build`) — must pass with exit `0`.
2. **Browser & Screenshot Verification (using browser subagent against running dev servers on non-prod test/local data):**
   - Verify `/transactions` in both **Midnight Emerald (`.dark`)** and **Frosted Pearl (light)** at:
     - Desktop: `1440×900`
     - iPad Portrait: `768×1024`
     - iPad Landscape: `1180×820` (and `1024×768`)
     - iPhone: `390×844`
   - Capture screenshots for each viewport + appearance pair and visually check against `design/transaction page/pocketpal-liquid-glass-mockup-v3.html`.
   - Smoke-check `/dashboard`, `/accounts`, `/budgets`, `/goals`, and `/settings` at desktop, tablet, and mobile viewports for zero layout breakage or clipped controls.
   - Verify interactive behaviors: type tab switching, Enter search, `MonthPickerField`, `TransactionsFiltersSheet`, `CreateTransactionModal` (create/edit/clone), delete confirmation, bulk selection bar, iPad inspector sync, iPhone bottom detail sheet, keyboard tab focus (`focus-visible`), `prefers-reduced-motion`, and `prefers-reduced-transparency` emulation.
