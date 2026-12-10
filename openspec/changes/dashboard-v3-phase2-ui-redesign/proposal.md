# Proposal: Dashboard v3 Phase 2 — Complete UI Redesign

## Why

Phase 1 (`dashboard-v3-phase1-data-foundation`) replaced hardcoded placeholder metrics in [DashboardPage.tsx](file:///e:/prolly%20projects%20abandoned/Web%20Dev/GitHub/pocket-pal/frontend/src/pages/DashboardPage.tsx) with a verified live data foundation (`DashboardOverviewViewModel`, `useDashboardData`, and `GET /api/v1/transactions/analytics/monthly`), but the UI still uses the temporary 4-card + 2-chart Phase 1 placeholder layout. Phase 2 implements the complete responsive Dashboard v3 layout and interaction model from [pocketpal-dashboard-page-mockup-v3.html](file:///e:/prolly%20projects%20abandoned/Web%20Dev/GitHub/pocket-pal/design/dashboard%20page/pocketpal-dashboard-page-mockup-v3.html) while preserving PocketPal's verified Phase 1 calculations, themes, and navigation shell.

## What Changes

- **Upgrade Dashboard Page Header & Controls**: Update [AppShell.tsx](file:///e:/prolly%20projects%20abandoned/Web%20Dev/GitHub/pocket-pal/frontend/src/components/layout/AppShell.tsx) `/dashboard` copy to `PocketPal Workspace` / `Financial Overview` / `A calm place to understand what matters today.`, wire a functional primary `Add transaction` button using the existing `CreateTransactionModal`, and register `usePageHeaderControls` with the themed `MonthPickerField` and `hideAccountBalances` toggle.
- **Implement the Core Financial Overview Band**:
  - Replace the top balance card with a visually dominant `FinancialPositionHeroCard` displaying tracked net financial position, verified-history trend/sparkline (only when verified ledger history exists), explanation popover, and 3-column breakdown (`Tracked assets`, `Credit owed`, `Cash available`).
  - Render four compact monthly KPI cards (`Income`, `Spending`, `Saved`, `Surplus`) paired 2x2 next to the hero card with distinct direction vs financial desirability semantics.
  - Add a compact `CreditCardReminderBanner` beneath the summary when cards exist (upcoming, due soon, overdue, settled, unavailable).
- **Implement the Primary & Secondary Analytics Workspace**:
  - Build `DashboardPrimaryChartCard` supporting `Cash flow` (grouped Recharts bars for `Income` and `Spending`) vs `Position` (historical Recharts area/line over verified balance snapshots) with independent `3M` / `6M` / `12M` range controls and interactive month inspection.
  - Implement `AttentionPanelCard` (`Things Worth a Look`) consuming Phase 1 deterministic signals (up to 3 actionable items, calm neutral empty state).
  - Build `SpendingBreakdownCard` (`Where Money Went`) defaulting to horizontal ranked category bars with a `Bars | Donut` segmented toggle, reconciled `"Other"` / refund-offset footer, and deep-linked `/transactions` drill-down.
  - Build `BudgetHealthCard` (`Monthly Budget Health`) reusing Phase 1 budget summaries plus a small additive `watchCategories` view derivation in `dashboardDerivers.ts` (`top 3` expense categories approaching/exceeding limits).
- **Implement Activity, Goals, and Restrained Future Strip**:
  - Build `RecentActivityCard` displaying up to 5 non-mirror transactions with `/transactions?transaction_id=...` inspector deep-linking.
  - Build `GoalsOverviewCard` aligning with [pocketpal-goals-page-mockup.html](file:///e:/prolly%20projects%20abandoned/Web%20Dev/GitHub/pocket-pal/design/goal%20page/pocketpal-goals-page-mockup.html) lifetime progress bars and status tones without resetting when switching dashboard months.
  - Add a subdued `FutureFeatureStrip` banner noting deferred Phase 3 / future capabilities without fake predictions or dead buttons.
- **Ensure Theme Fidelity, Strict Privacy Masking, and Responsive Polish**: Support Frosted Pearl and Midnight Emerald themes, full `hideAccountBalances` masking (including chart tooltips, axes, center labels, aria strings, and signal badges), loading/empty/partial-error states, and viewports from `320px` to `1920px`.
- **Explicit Exclusions**: No Universal Create launcher animations or unified 4-entity modal (Phase 3), no new financial calculation engines or backend endpoints beyond Phase 1, and no forecasting/AI engines.

## Capabilities

### New Capabilities

- `dashboard-v3-workspace`: Responsive Dashboard v3 financial workspace covering header controls, Financial Position hero card with verified history rules, four monthly KPI cards, credit-card payment reminder ribbon, deterministic attention panel, monthly budget health card, recent activity preview, lifetime goals overview card, restrained future-concepts strip, strict privacy masking, section error/empty/loading states, Midnight Emerald & Frosted Pearl theming, and multi-viewport accessibility.
- `dashboard-interactive-charts`: Dual-mode primary chart (`Cash flow` grouped bars vs `Position` historical balance curve with independent `3M` / `6M` / `12M` slicing and keyboard/pointer month inspection) and dual-view spending category card (`Where money went` horizontal ranked bars default vs Recharts Donut view, reconciled refund offsets, privacy masking, and deep-linked category drill-down).

### Modified Capabilities

- None (`openspec/specs/` synced shell/transactions specs remain intact; `liquid-glass-shell-theme` header structure and navigation patterns are reused without changing shell requirements).

## Impact

- **Frontend Shell & Page**: [AppShell.tsx](file:///e:/prolly%20projects%20abandoned/Web%20Dev/GitHub/pocket-pal/frontend/src/components/layout/AppShell.tsx) (`/dashboard` header copy & functional `Add transaction` trigger), [DashboardPage.tsx](file:///e:/prolly%20projects%20abandoned/Web%20Dev/GitHub/pocket-pal/frontend/src/pages/DashboardPage.tsx), [index.css](file:///e:/prolly%20projects%20abandoned/Web%20Dev/GitHub/pocket-pal/frontend/src/index.css) (scoped Dashboard v3 grid/hero/panel helpers if not already covered).
- **Dashboard Feature Module**: Additive view-model helpers in [dashboard.ts](file:///e:/prolly%20projects%20abandoned/Web%20Dev/GitHub/pocket-pal/frontend/src/types/dashboard.ts), [dashboardDerivers.ts](file:///e:/prolly%20projects%20abandoned/Web%20Dev/GitHub/pocket-pal/frontend/src/features/dashboard/utils/dashboardDerivers.ts), and [useDashboardData.ts](file:///e:/prolly%20projects%20abandoned/Web%20Dev/GitHub/pocket-pal/frontend/src/features/dashboard/hooks/useDashboardData.ts) (`watchCategories`, verified `positionTrend` / local `3M`/`6M`/`12M` slicing from `12M` / `1y` fetches), plus focused presentation components under `frontend/src/features/dashboard/components/`.
- **Verification**: Component/presentation tests added to `frontend/tests/` (Node test runner + TypeScript compilation + Vite production build + responsive desktop/tablet/mobile and dark/light visual inspection).
