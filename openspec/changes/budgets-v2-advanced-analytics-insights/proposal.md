# Proposal

## Why

Budgets v2 Phase 1 (`correct-budget-financial-foundation`) fixed financial aggregation across Expense, Income, and Savings budgets, and Phase 2 (`budgets-v2-liquid-glass-ui-redesign`) shipped the responsive Liquid Glass UI using Phase 1's category summaries. However, the overview analytics grid, insight signals, and category/unbudgeted drill-down affordances intentionally deferred from Phase 2 remain incomplete: users cannot inspect daily or cumulative spending pace against a linear monthly target, view deterministic attention signals with an apples-to-apples previous-month comparison, or drill down into the underlying category and unbudgeted transactions behind a budget figure. Phase 3 completes the approved [`design/budget page/pocketpal-budgets-liquid-glass-v2.html`](../../../design/budget%20page/pocketpal-budgets-liquid-glass-v2.html) experience using authoritative, FX-consistent, ownership-scoped backend APIs.

## What Changes

- **Backend Monthly Budget Analytics Endpoint (`GET /api/v1/budgets/month/:yyyyMm/analytics`)**:
  - Computes per-day (`daily` & `cumulative`) series for `expense`, `income`, and `savings` aligned with `COALESCE(accounting_date, timestamp)` UTC calendar-month boundaries, primary-only savings transfers, unbudgeted expenses, and normalized multi-currency FX conversion so `sum(daily actuals)` reconciles exactly to Phase 1 `sections[type].actual_minor`.
  - Applies explicit UTC reporting-cutoff handling (`past` vs `current` active month vs `future` month) and exposes even-target pace reference values (`planned_minor` distributed across calendar days).
  - Computes deterministic **Budget Insights** (`over_budget`, `near_limit` at `85%–100%`, `unbudgeted_expense`, and calm healthy state) plus focused **Previous-Month Expense Comparison** using same-length elapsed-day comparison windows for active months, full-month windows for completed historical months, and explicit safe `null` handling when prior history or baseline spend is absent/zero.
- **Backend Budget Transaction Drill-Down Endpoints (`GET /api/v1/budgets/month/:yyyyMm/category/:categoryId/transactions` & `GET /api/v1/budgets/month/:yyyyMm/unbudgeted/transactions`)**:
  - Returns server-paginated, ownership-scoped transactions for a budgeted category or for unbudgeted expense categories in `yyyyMm`, reusing the exact Phase 1 eligibility, accounting-date, primary-only savings leg, and memoized FX conversion rules so paginated rows reconcile to the budget category or unbudgeted total.
- **Frontend Phase 3 Analytics, Insights & Drill-Down UI**:
  - Restores the full 2×2 analytics + breakdown/insights composition from `pocketpal-budgets-liquid-glass-v2.html`: `BudgetSpendingPaceCard` (`Spending pace` / `Income progress` / `Savings progress` with `Total | Daily` toggle and unified `Expense | Income | Savings` switcher), `BudgetInsightsCard` (`Things worth a look` + MoM footer + click-through category filtering/sheet opening), `BudgetCategoryDetailSheet` (detail summary hero, Edit/Clone/Delete actions, paginated real category transactions, and `/transactions` deep link), and `UnbudgetedSpendingSheet` (activated from the Overview hero card's unbudgeted annotation and from Insights).
  - Wires table rows (`BudgetCategoryTable`), horizontal bar rows (`BudgetVsActualCard`), allocation slices (`CategoryBreakdownChartCard` / `"Others"` filter action), and iPad inspector (`BudgetCategoryInspector` `"Open category details"`) to real drill-down views.
  - Adds lightweight URL query-parameter initialization on `TransactionsPage` (`category_id`, `type`, `date_from`, `date_to`) so `"View in Transactions"` opens the filtered ledger cleanly.
- **Exclusions Preserved**:
  - No modifications to transaction create/edit/delete balances, transfer mirror accounting, amortization rules, recurring budget templates, rollover budgets, AI/LLM forecasting, multi-year BI views, or background caching/worker infrastructure.

## Capabilities

### New Capabilities

- `budgets-spending-pace-analytics`: Server-computed daily and cumulative budget pace analytics across `expense`, `income`, and `savings` with linear even-target reference curves, UTC active-month cutoff semantics, and exact reconciliation with Phase 1 monthly totals.
- `budgets-insights-and-comparison`: Deterministic priority-ordered budget health and unbudgeted spending insights paired with elapsed-day-aware previous-month expense comparison and interactive category navigation.
- `budgets-transaction-drilldown`: Server-paginated, FX-normalized transaction drill-down for budgeted categories and unbudgeted expenses inside Liquid Glass detail sheets, plus filtered deep links to `TransactionsPage`.

### Modified Capabilities

- None against `openspec/specs/` (Phase 1 `correct-budget-financial-foundation` and Phase 2 `budgets-v2-liquid-glass-ui-redesign` remain unarchived changes cleanly built upon without rewriting their requirements).

## Impact

- **Backend**:
  - `backend/src/services/budget.service.js` — extract/share normalized transaction eligibility, `COALESCE(accounting_date, timestamp)` month bounds, primary savings predicate, and memoized FX conversion helpers to power `getBudgetAnalytics`, `getBudgetCategoryTransactions`, and `getUnbudgetedBudgetTransactions`.
  - `backend/src/validators/budget.validation.js`, `backend/src/controllers/budget.controller.js`, `backend/src/routes/budget.routes.js` — add validated authenticated endpoints under `/api/v1/budgets/month/:yyyyMm/*`.
  - `backend/tests/budgets.test.js` (and/or dedicated `budgetAnalytics.test.js`) — unit and integration-style service/controller tests covering reconciliation, cutoff windows, MoM edge cases, ownership/404 guards, pagination, mirror leg exclusion, and multi-currency conversion.
- **Frontend**:
  - `frontend/src/features/budgets/` (`types.ts`, `utils.ts`, new `hooks/useBudgetAnalyticsQuery.ts` or `api`, new `BudgetSpendingPaceCard.tsx`, `BudgetInsightsCard.tsx`, `BudgetCategoryDetailSheet.tsx`, `UnbudgetedSpendingSheet.tsx`, updates to `BudgetChartsSection.tsx`, `BudgetMetricsGrid.tsx`, `BudgetCategoryTable.tsx`, `BudgetCategoryInspector.tsx`, `BudgetsPage.tsx`, `BudgetVsActualCard.tsx`).
  - `frontend/src/pages/TransactionsPage.tsx` — optional mount-time search-param hydration (`category_id`, `type`, `date_from`, `date_to`) preserving default behavior when absent.
  - `frontend/src/index.css` — additive pace/insight/detail-sheet helper utilities aligned with Midnight Emerald and Frosted Pearl tokens.
  - `frontend/tests/` — vitest coverage for pace formatting/cutoffs, insights mapping, drill-down pagination/FX display, and Transactions URL param initialization.
- **Dependencies & Migrations**: No new npm packages (`recharts` already installed and used in `CashFlowChartCard.tsx`) and no schema migrations needed (existing `idx_transactions_user_accounting_date` and `transactions_user_id` indexes cover user/month scans).
