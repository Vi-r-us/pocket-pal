# Technical Design: Dashboard v3 Phase 2 — Complete UI Redesign

## Context

Phase 1 (`dashboard-v3-phase1-data-foundation`) is complete locally (`10/10` tasks done, `88/88` backend tests and `94/94` frontend tests passing, strict build green). All real data feeds, currency safety, fair comparisons, and privacy masking helpers live cleanly inside [dashboard.ts](file:///e:/prolly%20projects%20abandoned/Web%20Dev/GitHub/pocket-pal/frontend/src/types/dashboard.ts), [dashboardApi.ts](file:///e:/prolly%20projects%20abandoned/Web%20Dev/GitHub/pocket-pal/frontend/src/features/dashboard/api/dashboardApi.ts), [dashboardDerivers.ts](file:///e:/prolly%20projects%20abandoned/Web%20Dev/GitHub/pocket-pal/frontend/src/features/dashboard/utils/dashboardDerivers.ts), and [useDashboardData.ts](file:///e:/prolly%20projects%20abandoned/Web%20Dev/GitHub/pocket-pal/frontend/src/features/dashboard/hooks/useDashboardData.ts).

However, [DashboardPage.tsx](file:///e:/prolly%20projects%20abandoned/Web%20Dev/GitHub/pocket-pal/frontend/src/pages/DashboardPage.tsx) currently renders a temporary 4-card + 2-chart grid, and [AppShell.tsx](file:///e:/prolly%20projects%20abandoned/Web%20Dev/GitHub/pocket-pal/frontend/src/components/layout/AppShell.tsx) still renders `Welcome back, <user>` without a `/dashboard` primary action or header toolbar controls. Phase 2 upgrades the UI to match [pocketpal-dashboard-page-mockup-v3.html](file:///e:/prolly%20projects%20abandoned/Web%20Dev/GitHub/pocket-pal/design/dashboard%20page/pocketpal-dashboard-page-mockup-v3.html) (and [pocketpal-goals-page-mockup.html](file:///e:/prolly%20projects%20abandoned/Web%20Dev/GitHub/pocket-pal/design/goal%20page/pocketpal-goals-page-mockup.html) for Goals alignment) using PocketPal's real React/Tailwind/Radix/Recharts architecture.

---

## Confirmed Phase 1 Readiness & Minor Additive Extensions

All 14 data capabilities required by Phase 2 are present in Phase 1:
1. Tracked position (`trackedNetPositionMinor`, `trackedAssetsMinor`, `creditOwedMinor`, `cashAvailableMinor` = `bankAndCashMinor + savingsAccountsMinor`)
2. Active/inactive/excluded/card-overpayment accounting
3. Monthly `income`, `expense`, `savings`, and `surplus` with fair `elapsed_same_days` / `full_month` / `none` comparisons and separated direction/desirability
4. `3M` / `6M` / `12M` monthly cash-flow series (`series[]`)
5. Historical net-worth-filtered balance history (`balanceHistory`)
6. Reconciled expense categories + `"Other"` tail + `netRefundOffsetMinor`
7. Budget health (`plannedMinor`, `actualMinor`, `remainingMinor`, `utilizationPercent`, `overspentCategoriesCount`, `unbudgetedActualMinor`)
8. Credit-card billing obligations (`upcomingDue`, `billedDueMinor`, `unbilledOutstandingMinor`, `hasOverdue`, `hasCoverageGap`)
9. Lifetime month-independent Goals summary (`goalsOverview`)
10. Non-mirror recent transactions (`recentActivity`)
11. Deterministic attention rules (`attentionSignals`)

**Two small additive view-layer additions inside existing Phase 1 files (zero backend/engine changes):**
1. **`watchCategories` on `DashboardBudgetHealthSummary`** ([dashboardDerivers.ts](file:///e:/prolly%20projects%20abandoned/Web%20Dev/GitHub/pocket-pal/frontend/src/features/dashboard/utils/dashboardDerivers.ts)): `useDashboardData` already fetches `GET /budgets/month/:yyyyMm/summary` containing per-category `summaries[]`. Extend `deriveDashboardBudgetHealth` to return `watchCategories` (up to 3 expense categories with highest `utilization_percent` classified via `"over" | "near" | "on"` thresholds matching `Budgets` rules) so `BudgetHealthCard` renders limit bars without duplicating calculation logic inside JSX.
2. **Hero verified-history comparison & client `3M`/`6M`/`12M` slicing** ([dashboardDerivers.ts](file:///e:/prolly%20projects%20abandoned/Web%20Dev/GitHub/pocket-pal/frontend/src/features/dashboard/utils/dashboardDerivers.ts), [useDashboardData.ts](file:///e:/prolly%20projects%20abandoned/Web%20Dev/GitHub/pocket-pal/frontend/src/features/dashboard/hooks/useDashboardData.ts)): Fetch `cashFlowMonths = 12` (`balanceHistory` `range = "1y"`) once per anchor month/currency scope and add pure slicing helpers `sliceCashFlowSeries(series, range)` and `sliceBalanceHistoryForRange(history, range)` alongside `deriveVerifiedPositionHeroTrend(history, previousMonthEndStr)` (returning a trend % and sampled sparkline points **only** when `history.historyStatus === "ok"` and real verified snapshots exist across prior month-end to `asOfDate`; returning `null` otherwise). This ensures switching `Cash flow` <-> `Position` or `3M` <-> `6M` <-> `12M` performs **zero extra API requests**.

---

## Goals / Non-Goals

**Goals:**
- Implement the full Dashboard v3 responsive layout across Frosted Pearl and Midnight Emerald.
- Reuse PocketPal's `AppShell`, `MonthPickerField`, `SegmentedControl`, `Progress`, `Popover`, `Tooltip`, `Sheet`, `ChartContainer`, `CreateTransactionModal`, and `usePrefsStore` (`hideAccountBalances`).
- Wire every interactive action to real navigation (`useNavigate`) or real modals (`CreateTransactionModal`), leaving zero dead buttons.
- Mask every monetary figure cleanly across DOM text, chart axes, tooltips, interactive cursors, and ARIA attributes when Privacy Mode is enabled.

**Non-Goals (Deferred to Phase 3 or Future Releases):**
- Animated Universal Create `+` menu (`CreateTransaction` / `CreateAccount` / `CreateBudget` / `CreateGoal` switcher) and unified 4-entity modal shell (Phase 3).
- Rewriting or changing backend APIs, financial accounting logic, or modifying unrelated feature pages (`/accounts`, `/transactions`, `/budgets`, `/goals`).
- Month-end forecasting engines, AI insight generation, or customizable widget drag-and-drop.

---

## Decisions

### Decision 1: Reuse `AppShell` Chrome & Inject Dashboard Header Controls cleanly

Instead of copying the standalone mockup's custom top header, sidebar, or mobile dock:
- Update [AppShell.tsx](file:///e:/prolly%20projects%20abandoned/Web%20Dev/GitHub/pocket-pal/frontend/src/components/layout/AppShell.tsx):
  - Set `pageHeaderContent["/dashboard"]` to `{ eyebrow: "PocketPal Workspace", title: "Financial Overview", subtitle: "A calm place to understand what matters today." }` and remove the `/dashboard` `Welcome back, ...` title override so the heading matches the approved design.
  - Add `"/dashboard": { label: "Add transaction", shortLabel: "Add", actionKey: "create-transaction" }` to `pageHeaderPrimaryAction`.
- Register `usePageHeaderControls` in [DashboardPage.tsx](file:///e:/prolly%20projects%20abandoned/Web%20Dev/GitHub/pocket-pal/frontend/src/pages/DashboardPage.tsx):
  - Toolbar contains `<MonthPickerField>` (using existing `@/components/MonthPickerField` synced via `yyyyMmToInputValue` / `inputValueToYyyyMm` from `@/lib/month`) AND the Privacy toggle button (`Eye`/`EyeOff`, `aria-pressed={hideAccountBalances}`, calling `toggleHideAccountBalances()` matching [AccountsPage.tsx](file:///e:/prolly%20projects%20abandoned/Web%20Dev/GitHub/pocket-pal/frontend/src/pages/AccountsPage.tsx)).
  - Listen for `APP_HEADER_PRIMARY_ACTION_EVENT` (`detail.actionKey === "create-transaction"`) in `DashboardPage.tsx` and render `<CreateTransactionModal>` backed by cached `["accounts", "options"]` + `["categories", "options"]` queries (matching [GoalsPage.tsx](file:///e:/prolly%20projects%20abandoned/Web%20Dev/GitHub/pocket-pal/frontend/src/pages/GoalsPage.tsx)), calling `invalidateAllDashboardDependencies(queryClient)` on `onCompleted`.

*Alternative Rejected*: Embedding a custom `<header>` inside `DashboardPage.tsx` — rejected because `AppShell.tsx` already owns navigation headers and mobile toolbar responsive wrapping (`PageHeaderControlsInline` vs `PageHeaderControlsMobileToolbar`).

### Decision 2: Component Architecture (Focused Feature Components under `features/dashboard/components/`)

Keep `DashboardPage.tsx` concise (~180–250 lines) as a layout orchestrator assembling focused, strongly typed presentation modules:
- `frontend/src/features/dashboard/components/FinancialPositionHeroCard.tsx`
- `frontend/src/features/dashboard/components/DashboardKpiGrid.tsx` (4 compact cards: `Income`, `Spending`, `Saved`, `Surplus`)
- `frontend/src/features/dashboard/components/CreditCardReminderBanner.tsx`
- `frontend/src/features/dashboard/components/DashboardPrimaryChartCard.tsx` (Recharts `BarChart` for `Cash flow`, `AreaChart` for `Position`, `3M`/`6M`/`12M` `SegmentedControl`, keyboard/click month cursor)
- `frontend/src/features/dashboard/components/AttentionPanelCard.tsx` (`Things worth a look`)
- `frontend/src/features/dashboard/components/SpendingBreakdownCard.tsx` (`Where money went` horizontal ranked bars default + `Bars | Donut` switch via `SegmentedControl` + Recharts `PieChart`)
- `frontend/src/features/dashboard/components/BudgetHealthCard.tsx` (`Monthly budget health`)
- `frontend/src/features/dashboard/components/RecentActivityCard.tsx` (`Recent activity`)
- `frontend/src/features/dashboard/components/GoalsOverviewCard.tsx` (`Your goals` lifetime snapshot reusing `resolveGoalIcon`, `getGoalVisualTone`, `getGoalHealthBadgeLabel`, `getGoalProgressBarWidth`)
- `frontend/src/features/dashboard/components/FutureFeatureStrip.tsx` (restrained informational strip marked `Future` / `Concept`, zero fake metrics or dead actions)

Also note on existing chart components: `CashFlowChartCard.tsx` and `CategoryBreakdownChartCard.tsx` in `frontend/src/components/charts/` remain untouched so no regression occurs anywhere else; Dashboard v3 builds its mockup-specific grouped bar/area and bars/donut components using the exact same `ChartContainer`, `ChartTooltip`, `ChartTooltipContent`, `Progress`, and `SegmentedControl` UI primitives!

### Decision 3: Responsive Grid & Viewport Adaptation Strategy (`320px` – `1920px`)

Compose responsive CSS Grid bands inside `app-page-grid` (or scoped `v3-dash-*` utilities in `frontend/src/index.css` using `col-span-12` sections cleanly so existing `AppShell` grid gutters/padding work seamlessly):
- **Desktop (`>= 1280px` & `1024–1279px`)**:
  - Band 1 (`Overview`): Hero card (`~1.19fr` / 5 cols lg/xl) + 2x2 KPI grid (`~1.81fr` / 7 cols lg/xl), equal vertical stretch.
  - Band 2 (`Due Reminder`): Full-width `CreditCardReminderBanner` (hidden when `activeCardsCount === 0`).
  - Band 3 (`Primary Grid`): `DashboardPrimaryChartCard` (`~1.6fr` / 7–8 cols) + `AttentionPanelCard` (`~0.86fr` / 4–5 cols).
  - Band 4 (`Secondary Grid`): `SpendingBreakdownCard` (6 cols) + `BudgetHealthCard` (6 cols).
  - Band 5 (`Tertiary Grid`): `RecentActivityCard` (7 cols) + `GoalsOverviewCard` (5 cols).
  - Band 6 (`Future Strip`): Full-width restrained banner + subtle ledger note.
- **Tablet (`768px–1023px`, iPad `768x1024`, `820x1180`)**:
  - Hero card + 2x2 KPI grid in balanced `5fr / 7fr` split (`md:`) or stacked Hero + 2x2 KPIs at `768px` narrow width if text threatens truncation (`min-w-0`, clean responsive `clamp()` / `tabular-nums` font scaling matching mockup).
  - Primary/Secondary/Tertiary grids wrap cleanly (`md:col-span-7` + `md:col-span-5` or `12-col` fallback where `768px` needs extra width for `Bars | Donut` and `BudgetHealthCard`). Specifically at `768px`: Primary chart + Attention stacked cleanly OR proportional split without chart SVG clipping (`min-h`), while Secondary & Tertiary can sit side-by-side (`md:grid-cols-2`) or stack cleanly under `lg:`.
- **Mobile (`320px–767px`: `320x568`, `375x812`, `390x844`, `430x932`)**:
  - `AppShell` puts `MonthPickerField` + Privacy button inside `PageHeaderControlsMobileToolbar` beneath header, with circular `+` and profile avatar in header row.
  - Hero spans 100% width with compact padding; 4 KPI cards arrange cleanly in a **2-column grid** (`grid-cols-2 gap-2.5`) using readable `tabular-nums` font sizing (falling cleanly to single column only if text length at `320px` wraps via `break-words`, testing `320x568` explicitly!).
  - **`Things worth a look` prioritization on Mobile**: In `Primary Grid`, use `order-first lg:order-none` (or flex `order`) on `AttentionPanelCard` so urgent signals appear **above** the timeline chart on phones while sitting in the right column on desktop, matching the mockup (`mobile: .dash-attention { order: -1 }`).
  - Category horizontal bars omit inline track bar at very narrow `320px` width or give adequate min-width so category label + right-aligned amount never truncate unreadably.
  - Bottom clearance preserved cleanly via `AppShell`'s existing `pb-[calc(8.5rem+env(safe-area-inset-bottom))]`.

### Decision 4: Navigation & Deep-Linking Contract (Zero Dead Buttons)

| Widget Action | Target Route / Action | Verified Support in Target Page |
|---|---|---|
| Header `+ Add transaction` | Opens `CreateTransactionModal` directly in `DashboardPage` | Reuses existing modal + invalidates `accounts`, `transactions`, `budgets`, `goals` |
| `Hero` Info trigger (`i`) | Opens accessible `Popover` / `Sheet` explaining tracked position scope | Rendered inline cleanly with `Popover` / mobile `Sheet` |
| `CreditCardReminderBanner` click | `navigate("/accounts")` | Existing route |
| `AttentionPanelCard` row click | `navigate(signal.route)` (`/accounts`, `/budgets`, `/goals`, `/transactions`) | Real routes set by Phase 1 signal engine |
| `SpendingBreakdownCard` concrete category bar/slice click | `navigate(\`/transactions?yyyy_mm=\${selectedYyyyMm}&type=expense&category_id=\${item.categoryId}\`)` | Verified supported in [TransactionsPage.tsx](file:///e:/prolly%20projects%20abandoned/Web%20Dev/GitHub/pocket-pal/frontend/src/pages/TransactionsPage.tsx) `parseTransactionsUrlFilters` |
| `SpendingBreakdownCard` `"Other"` or `"Full breakdown"` | `navigate(\`/transactions?yyyy_mm=\${selectedYyyyMm}&type=expense\`)` | Verified supported in `parseTransactionsUrlFilters` |
| `BudgetHealthCard` `"Review budgets"` | `navigate("/budgets")` | Existing route |
| `RecentActivityCard` row click | `navigate(\`/transactions?yyyy_mm=\${selectedYyyyMm}&transaction_id=\${item.transactionId}\`)` | Opens Transactions filtered to month + opens transaction inspector (`pendingUrlTransactionIdRef`) |
| `RecentActivityCard` `"View activity"` | `navigate(\`/transactions?yyyy_mm=\${selectedYyyyMm}\`)` | Verified supported in `parseTransactionsUrlFilters` |
| `GoalsOverviewCard` header / row / `"View all goals"` | `navigate("/goals")` | Existing route |

### Decision 5: Themes, Privacy Mode & Accessibility Rules

- **Semantic Tokens Only**: Use CSS custom properties from [index.css](file:///e:/prolly%20projects%20abandoned/Web%20Dev/GitHub/pocket-pal/frontend/src/index.css) (`--surface`, `--surface-alt`, `--surface-solid`, `--raised`, `--chip`, `--stroke`, `--stroke-strong`, `--v3-accent`, `--glow-a`, `--line-chart`, `--trend-positive`, `--trend-negative`, `--warning`, `--warning-wash`, `--type-income`, `--type-expense`, `--type-savings`, `--chart-1..5`, `.v3-hero-card`, `.v3-panel`, `.v3-stat-card`, `.v4-segmented-track`). Zero hardcoded hex colors or studio preview toggles.
- **Reduced Motion & Transparency**: Honors existing `@media (prefers-reduced-transparency: reduce)` and `@media (prefers-reduced-motion: reduce)` rules in `index.css`; ensure any new CSS helpers added to `index.css` are covered by those blocks cleanly.
- **Strict Privacy Masking**: When `hideAccountBalances === true`:
  - Replace all formatted currency strings across Hero, KPIs (`Income`, `Spending`, `Saved`, `Surplus`), Credit Card reminder, Chart Y-axes (`"••••"`), Chart tooltips (`BALANCE_PRIVACY_MASK`), Chart cursor & footer summary, Expense category amounts & center label (`BALANCE_PRIVACY_MASK`), Budget Health figures, Recent Activity amounts, Goals amounts (`••%` or masked amounts while progress bars set safe `0` display width matching mockup privacy rule without leaking ratio in `aria-valuenow`), Attention `metricText`, and remove/mask numeric values from `aria-label` / `title` attributes!

---

## Risks / Trade-offs

- **[Risk: Client `balanceHistory` `1y` payload latency for `Position` chart]** -> Fetch `range = "1y"` once when active net-worth accounts exist (already <= 366 compact JSON points, cached 2 minutes under `accounts`), slicing cleanly in memory for `3M` / `6M` / `12M` and serving Hero `positionTrend` so range clicks are instantaneous with zero extra requests.
- **[Risk: `Budgets` page `BudgetsSummary` vs Dashboard selected month currency mismatch]** -> Keep displaying `budgetHealth.currencyCode` explicitly on Budget Health values when `currencyMismatchWithDashboardScope` is `true` so users never confuse two currencies.
- **[Risk: Hero sparkline misinterprets sparse or unverified accounts as steady growth]** -> Only render Hero sparkline and trend pill when `balanceHistory.status === "ready"` AND `historyStatus === "ok"` with verified movement points; render calm empty/as-of fallback otherwise.
- **[Risk: Dense 2-column KPIs overflowing at `320px` viewport]** -> Use `tabular-nums`, fluid `text-[clamp(...)]`, `min-w-0`, and tested compact padding on `< sm` breakpoints verified across all 10 required viewport widths (`320x568` through `1920x1080`).

---

## Verification & Handoff Strategy

- **Unit Tests (`frontend/tests/dashboardPhase2.test.ts`)**: Verify `watchCategories` derivation & sorting, `deriveVerifiedPositionHeroTrend` (`ok` vs `partial_drift` / `flat_opening_only` / `empty_accounts`), `sliceCashFlowSeries` & `sliceBalanceHistoryForRange` (`3M`/`6M`/`12M`), deep-link URL builders (`category`, `transaction_id`), and strict privacy masking helpers across chart/KPI/goals/signals.
- **Visual & Responsive Browser Verification**: Inspect rendered desktop (`1024x768`, `1280x800`, `1440x900`, `1920x1080`), tablet (`768x1024`, `820x1180`), and mobile (`320x568`, `375x812`, `390x844`, `430x932`) viewports in both Frosted Pearl and Midnight Emerald themes (zero horizontal scroll, zero clipped chart labels, clean focus rings, reduced motion respected), checking `/accounts`, `/transactions`, `/budgets`, and `/goals` for zero header/shell regressions.
- **Phase 3 Handoff Boundary**: Phase 3 will replace `/dashboard`'s temporary `Add transaction` button action with the animated Universal Create launcher menu (`Transaction`, `Account`, `Budget`, `Goal`) and standardize creation dialogs across features without rewriting Phase 1 data contracts or Phase 2 Dashboard cards.
