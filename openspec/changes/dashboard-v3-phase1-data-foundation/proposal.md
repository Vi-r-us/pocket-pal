# Proposal: Dashboard v3 Phase 1 — Financial Data Foundation

## Why

PocketPal's current [DashboardPage.tsx](file:///e:/prolly%20projects%20abandoned/Web%20Dev/GitHub/pocket-pal/frontend/src/pages/DashboardPage.tsx) renders hardcoded placeholder balances (`$56,200`), fake income/expense/savings summary cards (`$4,200` / `$2,840` / `$1,360`), and static sample chart arrays (`cashFlowData`, `expenseBreakdownData`). Before rebuilding the visual workspace in Phase 2 (guided by [pocketpal-dashboard-page-mockup-v3.html](file:///e:/prolly%20projects%20abandoned/Web%20Dev/GitHub/pocket-pal/design/dashboard%20page/pocketpal-dashboard-page-mockup-v3.html)) and standardizing Universal Create flows in Phase 3, PocketPal needs a financially accurate, currency-safe, reusable Dashboard data layer grounded in real persisted user records and existing domain rules.

## What Changes

- **Inspect and reuse existing financial endpoints** across Accounts (`/accounts`, `/accounts/billing-overview`, `/accounts/analytics/balance-history`), Budgets (`/budgets/month/:yyyyMm/summary`, `/budgets/month/:yyyyMm/analytics`), Goals (`/goals`), and Transactions (`/transactions`), surfacing an explicit endpoint-to-widget mapping without duplicating financial engines.
- **Add one narrowly scoped, read-only transaction analytics endpoint (`GET /api/v1/transactions/analytics/monthly`)** to supply multi-month (`3M` / `6M` / `12M`) attributed `income`, `expense`, `savings`, and `surplus` series, fair `elapsed_same_days` / `full_month` comparisons for all four monthly activity KPIs, and a reconciled expense-category breakdown in a single batched server query instead of 12–24 repeated requests.
- **Add backward-compatible query extensions** to two existing endpoints: optional `exclude_mirrors` and `sort_by=effective_date` query parameters on `GET /api/v1/transactions` (so recent activity feeds never double-list internal transfer legs) and optional `net_worth_only` filtering on `GET /api/v1/accounts/analytics/balance-history` (so historical position series can align with `include_in_net_worth !== false` accounts).
- **Establish a strongly typed Dashboard view-model and pure derivation utilities** (`frontend/src/types/dashboard.ts`, `frontend/src/features/dashboard/`) covering tracked financial position, monthly activity and comparisons, multi-month cash flow and historical net position, spending categories (`Other` tail rollup), budget health, credit-card billed vs unbilled obligations, lifetime goals overview, recent non-mirror transactions, deterministic attention signals (`Things worth a look`), currency/privacy scoping, and TanStack Query cache/invalidation rules.
- **Wire the live data layer minimally into the existing `DashboardPage.tsx`** using existing card and chart components, replacing all hardcoded fake figures while leaving the Phase 2 visual redesign and Phase 3 Universal Create launcher out of scope.

## Capabilities

### New Capabilities

- `dashboard-financial-overview`: Typed Dashboard data contract, endpoint composition, currency scoping, tracked net position derivation, credit-card obligation rollup, lifetime goals integration, deterministic attention prioritization, section-isolated error/loading/empty states, TanStack Query key/invalidation lifecycle, and minimal Phase 1 dashboard wiring.
- `monthly-cashflow-reporting`: Read-only FX-normalized monthly cash-flow analytics endpoint (`GET /api/v1/transactions/analytics/monthly`) plus backward-compatible mirror-exclusion/effective-date sorting (`GET /api/v1/transactions`) and net-worth position history filtering (`GET /api/v1/accounts/analytics/balance-history`), guaranteeing consistent attributed-date accounting, fair period comparisons, and category-to-expense reconciliation.

### Modified Capabilities

- None (`openspec/specs/` does not yet contain dashboard specs; existing `accounts`, `transactions`, `budgets`, and `goals` APIs remain backward compatible with default behavior preserved).

## Impact

- **Backend**:
  - New controller/service/validator/route extension under `backend/src/routes/transaction.routes.js` -> `GET /api/v1/transactions/analytics/monthly` (backed by a read-only `transactionAnalytics.service.js` helper reusing `fx.service.js`, `savingsTransaction.js`, and `creditCardTransaction.js`).
  - Minor additive query support in `backend/src/validators/transaction.validation.js`, `backend/src/services/transaction.service.js` (`exclude_mirrors`, `sort_by=effective_date`), `backend/src/validators/creditCardBilling.validation.js`, and `backend/src/services/accountAnalytics.service.js` (`net_worth_only`).
  - New Node test suite covering multi-month attribution, mirror-leg exclusion, historical FX conversion, fair elapsed-day comparisons, category reconciliation, and user isolation.
- **Frontend**:
  - New types and feature module under `frontend/src/types/dashboard.ts` and `frontend/src/features/dashboard/{api,hooks,utils}/`.
  - Minimal replacement of hardcoded placeholder state in `frontend/src/pages/DashboardPage.tsx` (preserving existing routes, AppShell, theme tokens, and privacy toggle).
  - Unit tests in `frontend/tests/` covering pure derivation logic, multi-currency safety, fair comparisons, credit-card obligations, attention signals, and empty/loading/error handling.
- **Explicit Exclusions**:
  - No Phase 2 Liquid Glass card/grid/SVG visual redesign, no Phase 3 Universal Create `+` modal standardization, no external/manual asset tracking, no database schema migrations, and no production data modifications.
