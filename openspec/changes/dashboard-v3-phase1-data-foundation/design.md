# Technical Design: Dashboard v3 Phase 1 — Financial Data Foundation

## Context

PocketPal's current [DashboardPage.tsx](file:///e:/prolly%20projects%20abandoned/Web%20Dev/GitHub/pocket-pal/frontend/src/pages/DashboardPage.tsx) displays hardcoded metrics (`$56,200`, `$4,200`, `$2,840`, `$1,360`) and static sample chart arrays (`cashFlowData`, `expenseBreakdownData`). Meanwhile, rich domain engines already exist across Accounts, Credit Card Billing, Transactions, Budgets, and Goals, guided by [pocketpal-dashboard-page-mockup-v3.html](file:///e:/prolly%20projects%20abandoned/Web%20Dev/GitHub/pocket-pal/design/dashboard%20page/pocketpal-dashboard-page-mockup-v3.html). See [proposal.md](./proposal.md) for business motivation and scope boundaries.

Actual codebase rules verified prior to this design:
- `GET /api/v1/accounts` returns all user accounts with `balance_minor`, `include_in_net_worth`, `is_active`, `outstanding_debt_minor`, `available_credit_minor`, `credit_limit_minor`, and `overpayment_credit_minor`.
- `derivePortfolioMetrics` in [portfolio.ts](file:///e:/prolly%20projects%20abandoned/Web%20Dev/GitHub/pocket-pal/frontend/src/features/accounts/utils/portfolio.ts) sums active non-card accounts regardless of `include_in_net_worth` (`netWorthIncludedActiveCount` is only a counter), and `getAccountBalanceHistoryAnalytics` in [accountAnalytics.service.js](file:///e:/prolly%20projects%20abandoned/Web%20Dev/GitHub/pocket-pal/backend/src/services/accountAnalytics.service.js) does not filter `include_in_net_worth`.
- `getPortfolioBillingOverview` in [creditCardBilling.service.js](file:///e:/prolly%20projects%20abandoned/Web%20Dev/GitHub/pocket-pal/backend/src/services/creditCardBilling.service.js) already computes currency-scoped open unpaid statements, `upcoming_due`, `total_unpaid_billed_minor`, `liquid_funding_balance_minor`, `coverage_delta_minor`, and billing `insights`.
- `buildPreviousMonthComparison` in [budget.service.js](file:///e:/prolly%20projects%20abandoned/Web%20Dev/GitHub/pocket-pal/backend/src/services/budget.service.js) computes fair `elapsed_same_days` / `full_month` prior-month comparison **only for expenses** (`EXPENSE_TYPE_INPUTS`), not for income, savings, or surplus (`income - expense`).
- `fetchTransactionSummary` in [transaction.service.js](file:///e:/prolly%20projects%20abandoned/Web%20Dev/GitHub/pocket-pal/backend/src/services/transaction.service.js) buckets `amount_base_minor` by `row.base_currency` without converting across historical base currencies or producing multi-month series (`3M`/`6M`/`12M`).
- `fetchTransactions` returns both primary and mirror legs of transfers/repayments/savings transfers and sorts only by `timestamp` or `amount_minor`.
- `listGoals` in [goal.service.js](file:///e:/prolly%20projects%20abandoned/Web%20Dev/GitHub/pocket-pal/backend/src/services/goal.service.js) and `deriveGoalWorkspaceSummary` in [goalsSummary.ts](file:///e:/prolly%20projects%20abandoned/Web%20Dev/GitHub/pocket-pal/frontend/src/features/goals/utils/goalsSummary.ts) already provide lifetime goal progress grouped strictly by goal currency.

---

## Goals / Non-Goals

**Goals:**
1. Reuse existing domain endpoints wherever they already satisfy financial correctness.
2. Add the smallest possible read-only backend extensions to eliminate multi-request N+1 fetches, missing income/savings/surplus fair comparisons, mirror-leg noise in recent activity, and `include_in_net_worth` drift in position history.
3. Provide a single strongly typed `DashboardOverviewViewModel` (`frontend/src/types/dashboard.ts`) consumed via TanStack Query hooks (`frontend/src/features/dashboard/`), reconciling 100% with Transactions, Accounts, Budgets, and Goals.
4. Wire live data minimally into the existing `DashboardPage.tsx` with section-isolated loading/empty/error handling and privacy masking.

**Non-Goals:**
- Phase 2 visual redesign (`Liquid Glass` cards, SVG radial progress, responsive mockup grid).
- Phase 3 Universal Create `+` launcher and modal standardization.
- Database schema changes / Sequelize migrations (none required; existing schema and indexes suffice).
- Off-platform net-worth assets or automatic multi-currency FX balance-sheet revaluations across mixed account currencies.
- AI/LLM-generated insights or forecasting side-effects.

---

## Decisions

### Decision 1: Endpoint-to-Widget Architecture (Targeted Reuse + One Read-Only Analytics Endpoint)

Instead of inventing a monolithic `/api/v1/dashboard/overview` proxy that wraps Accounts, Billing, Budgets, and Goals, the architecture reuses existing domain endpoints and introduces one narrowly scoped read-only endpoint plus two opt-in query parameters:

| Mockup Widget / Data Area | Classification | Authoritative Source & Delta |
|---|---|---|
| **A. Tracked Financial Position** (`Assets`, `Credit owed`, `Cash available`, Net position) | **1. Derivable safely from existing response** | `GET /api/v1/accounts` -> pure selector `deriveDashboardFinancialPosition` filtering active (`is_active !== false`) & net-worth-included (`include_in_net_worth !== false`) accounts in `scopedCurrencyCode`. |
| **B. Monthly Activity** (`Income`, `Spending`, `Saved`, `Surplus` + fair comparisons) | **3. Small backend aggregation** | `GET /api/v1/transactions/analytics/monthly` -> FX-normalized selected-month totals + `elapsed_same_days` / `full_month` / `none` comparisons for all 4 metrics. |
| **C. Cash-Flow Chart** (`3M` / `6M` / `12M` `Income`, `Expenses`, `Savings`, `Surplus`) | **3. Small backend aggregation** | `GET /api/v1/transactions/analytics/monthly?end_yyyy_mm=...&months=3\|6\|12&currency_code=...` -> one batched query across the window instead of 12–24 separate HTTP requests. |
| **D. Financial Position History** (`Position` mode `3M` / `6M` / `12M`) | **2. Opt-in extension on existing response** | `GET /api/v1/accounts/analytics/balance-history?scope=portfolio&range=3m\|6m\|1y&currency_code=...&as_of=...&net_worth_only=true`. |
| **E. Spending Categories** (`Where money went` + `"Other"`) | **3. Small backend aggregation + 2. Pure transform** | `expense_categories[]` + `net_refund_offset_minor` from `GET /api/v1/transactions/analytics/monthly`, rolled into top N + `"Other"` in `deriveDashboardExpenseBreakdown` reconciling to `expense_minor`. |
| **F. Budget Health** (`Planned`, `Spent`, `Remaining`, `%`, overspent count) | **1. Fully supported by existing response** | `GET /api/v1/budgets/month/:yyyyMm/summary` & `/analytics` (`sections.expense`, `summaries`, `insights`) queried via `useQuery` (`dashboardBudgetSummary`). |
| **G. Credit-Card Obligations** (`Total owed`, `Billed due`, `Unbilled`, `Next due`, `Overdue`) | **2. Derivable safely from existing responses** | Composes `GET /api/v1/accounts/billing-overview` (`upcoming_due`, `open_statements`, `total_unpaid_billed_minor`, `coverage_delta_minor`, `insights`) + per-card active `outstanding_debt_minor` from `GET /api/v1/accounts`. |
| **H. Goals Overview** (Lifetime active/completed counts, saved/target, top goals) | **1. Fully supported by existing response** | `GET /api/v1/goals` + `deriveGoalWorkspaceSummary` (`frontend/src/features/goals/utils/goalsSummary.ts`), month-independent lifetime snapshot. |
| **I. Recent Transactions** (5 non-mirror items) | **2. Opt-in extension on existing response** | `GET /api/v1/transactions?limit=5&page=1&sort_by=effective_date&sort_order=desc&exclude_mirrors=true` (+ month `date_from`/`date_to` when filtering to selected month). |
| **J. Deterministic Signals** (`Things worth a look`, max 3) | **2. Pure deterministic composer** | `buildDashboardAttentionSignals` synthesizing real signals from Billing, Budgets, Goals, and Monthly Surplus. |
| **External Net Worth / Phase 2 Layout / Phase 3 Universal Create** | **4. Deferred / Unsupported** | Excluded from Phase 1 contracts and UI. |

**Alternatives Considered:**
- *Calling `GET /budgets/month/:yyyyMm/summary` 12–24 times from React*: Rejected because it executes 12–24 separate API roundtrips, recomputes budget pace arrays needlessly, and lacks multi-metric (`income`, `savings`, `surplus`) comparison windows.
- *Putting all accounts, budgets, goals, and billing into a monolithic `/api/v1/dashboard/overview`*: Rejected per domain ownership rules — that duplicates existing controllers and breaks independent domain cache invalidation and partial-error isolation.

---

### Decision 2: Backend Endpoint & Query Extensions Specification

1. **New endpoint `GET /api/v1/transactions/analytics/monthly`**
   - Route: [transaction.routes.js](file:///e:/prolly%20projects%20abandoned/Web%20Dev/GitHub/pocket-pal/backend/src/routes/transaction.routes.js) (registered before `/:id` parameterized routes, guarded by `verifyJWT`).
   - Validator ([transaction.validation.js](file:///e:/prolly%20projects%20abandoned/Web%20Dev/GitHub/pocket-pal/backend/src/validators/transaction.validation.js)):
     - `end_yyyy_mm`: optional 6-digit `YYYYMM` integer (`200001..210012`, month `01..12`), defaulting to current UTC `YYYYMM`.
     - `months`: optional integer valid `[3, 6, 12]`, defaulting to `6`.
     - `currency_code`: optional 3-letter uppercase ISO currency code (`Currency.findByPk`), defaulting via `resolveBaseCurrency` (User `base_currency` -> oldest active account `currency_code` -> `"INR"`).
   - Service (`getMonthlyTransactionAnalytics(userId, query, options)` in `backend/src/services/transactionAnalytics.service.js`):
     - Resolves window `[windowStartMonth .. anchorYyyyMm]` plus `prevAnchorYyyyMm` (`anchorYyyyMm - 1 month`) and executes **one** `Transaction.findAll` query where `user_id = userId`, `deleted_at IS NULL`, `type IN BUDGET_LEDGER_TYPES`, and `COALESCE(accounting_date, timestamp) BETWEEN earliestDate AND windowEndDate`.
     - Excludes internal mirror legs using existing `isMirrorTransferLeg(tx)` from [savingsTransaction.js](file:///e:/prolly%20projects%20abandoned/Web%20Dev/GitHub/pocket-pal/backend/src/utils/savingsTransaction.js).
     - Converts each transaction deterministically to `targetCurrency` via existing `amount_base_minor` + [fx.service.js](file:///e:/prolly%20projects%20abandoned/Web%20Dev/GitHub/pocket-pal/backend/src/services/fx.service.js) (`getOrFetchRate(fromCurrency, targetCurrency, min(effectiveDate, todayUtc))`), scaling BigInt integer math via minor-unit exponents (`Currency` map + memoized FX rate cache in-request). No `1:1` fallback on FX errors; `getOrFetchRate` errors propagate cleanly as `ApiError` (`502`).
     - Bucket rules per attributed UTC month `COALESCE(accounting_date, DATE(timestamp))`:
       - `income` / `deposit` -> `income_minor += converted`
       - `expense` / `withdrawal` -> `expense_minor += converted` (+ category bucket `+= converted`)
       - `refund` -> contra-expense: `expense_minor -= converted` (+ category bucket `-= converted`)
       - `savings` where `isPrimarySavingsContribution(tx)` -> `savings_minor += converted` (does NOT touch `income_minor` or `expense_minor`)
       - `transfer` -> excluded from `income_minor`, `expense_minor`, `savings_minor`, and `surplus_minor`
       - `surplus_minor = income_minor - expense_minor`
     - Fair comparisons for `anchor_yyyy_mm` across all four metrics (`income`, `expense`, `savings`, `surplus`):
       - If `anchor_yyyy_mm < currentUtcYyyyMm`: `comparison_mode: "full_month"`, full anchor month vs full `prevAnchorYyyyMm`.
       - If `anchor_yyyy_mm === currentUtcYyyyMm`: `comparison_mode: "elapsed_same_days"`, days `1..cutoffDay` vs days `1..min(cutoffDay, prevDaysInMonth)`.
       - If `anchor_yyyy_mm > currentUtcYyyyMm`: `comparison_mode: "none"`, null comparison baselines/deltas.
       - For every metric comparison: `percent_change = previous_minor > 0 ? Number(((delta_minor / previous_minor) * 100).toFixed(1)) : null`.
       - Explicit `favorable`: `delta_minor === 0 ? null : (metric === "expense" ? delta_minor < 0 : delta_minor > 0)`.
     - Expense categories for `anchor_yyyy_mm`:
       - Sums attributed `expense` minus `refund` by `category_id` (grouping `null` under `"Uncategorized"` metadata).
       - Categories with net `amount_minor > 0` emit sorted descending (`amount_minor DESC, category_id ASC`).
       - Categories with net `amount_minor < 0` (net-refund categories) accumulate into `net_refund_offset_minor` (negative or zero) so `sum(expense_categories.items[].amount_minor) + net_refund_offset_minor === selected_month.expense_minor` holds identically as an integer invariant.

2. **Opt-in filter/sort extension on `GET /api/v1/transactions`**
   - Validator ([transaction.validation.js](file:///e:/prolly%20projects%20abandoned/Web%20Dev/GitHub/pocket-pal/backend/src/validators/transaction.validation.js)):
     - `exclude_mirrors`: optional boolean defaulting to `false`.
     - `sort_by`: add `"effective_date"` alongside existing `"timestamp"` and `"amount_minor"` (default `"timestamp"`).
   - Service (`buildTransactionsWhere` & `fetchTransactions` in [transaction.service.js](file:///e:/prolly%20projects%20abandoned/Web%20Dev/GitHub/pocket-pal/backend/src/services/transaction.service.js)):
     - When `exclude_mirrors === true`: append PostgreSQL/Sequelize safe JSONB predicate excluding `metadata->>'transfer_leg' = 'mirror'` (allowing `NULL` metadata or rows without `'transfer_leg' = 'mirror'`) so primary transfer legs, primary savings transfers, primary card repayments, allocate savings, income, expenses, and refunds all remain visible while mirror legs never take slots in `limit=5`.
     - When `sort_by === "effective_date"`: order by `[fn("COALESCE", col("Transaction.accounting_date"), col("Transaction.timestamp")), sortDirection]`, `["timestamp", sortDirection]`, `["transaction_id", sortDirection]`.
     - Existing callers (`TransactionsPage`, export CSV, etc.) omit these params and retain exact legacy dual-leg behavior.

3. **Opt-in `net_worth_only` extension on `GET /api/v1/accounts/analytics/balance-history`**
   - Validator ([creditCardBilling.validation.js](file:///e:/prolly%20projects%20abandoned/Web%20Dev/GitHub/pocket-pal/backend/src/validators/creditCardBilling.validation.js)): optional boolean `net_worth_only` (default `false`).
   - Service (`getAccountBalanceHistoryAnalytics` in [accountAnalytics.service.js](file:///e:/prolly%20projects%20abandoned/Web%20Dev/GitHub/pocket-pal/backend/src/services/accountAnalytics.service.js)): when `net_worth_only === true` and `scope === "portfolio"`, restrict scoped accounts to `account.is_active !== false && account.include_in_net_worth !== false`, ensuring Dashboard `Position` chart history aligns cleanly with `Tracked financial position`.

---

### Decision 3: Frontend View-Model Contract, Currency/Privacy Semantics & Cache Keys

Create `frontend/src/types/dashboard.ts` and `frontend/src/features/dashboard/`:

- **Currency Scope Resolution (`resolveDashboardCurrencyScope`)**:
  - Reads `displayCurrency` from `usePrefsStore`, optional `user.base_currency` from `useAuthStore`, plus distinct currencies across active accounts.
  - Selects `scopedCurrencyCode`: if active accounts contain `displayCurrency`, use `displayCurrency`; else if `user.base_currency` exists in accounts (or accounts empty), use `user.base_currency`; else first sorted active account currency (falling back to `displayCurrency || "INR"`).
  - Surfaces `availableCurrencies`, `multiCurrencyScopeActive`, and `excludedAccountCurrencies` explicitly so mixed-currency holdings never silently mix minor units.

- **Tracked Financial Position (`deriveDashboardFinancialPosition`)**:
  - Evaluates **active** accounts (`is_active !== false`) matching `scopedCurrencyCode` where `include_in_net_worth !== false`.
  - Computes:
    - `trackedAssetsMinor`: sum of `balance_minor` across non-`credit_card` accounts (negative/overdrawn asset accounts reduce total honestly).
    - `bankAndCashMinor`: sum across `bank` + `cash` accounts.
    - `savingsAccountsMinor`: sum across `savings` accounts (distinct from goal-tagged `Goals` saved amounts!).
    - `cashAvailableMinor`: `bankAndCashMinor + savingsAccountsMinor` (liquid cash & savings vs non-liquid types such as `investment` if present).
    - `creditOwedMinor`: sum of `outstanding_debt_minor` (`Math.max(0, -balance_minor)`) across active `credit_card` accounts.
    - `cardOverpaymentMinor`: sum of `overpayment_credit_minor` (`Math.max(0, balance_minor)`) — NEVER added to `cashAvailableMinor` or `credit_limit_minor`.
    - `trackedNetPositionMinor`: `trackedAssetsMinor - creditOwedMinor + cardOverpaymentMinor`.
    - Explicitly records `excludedFromNetWorthCount`, `inactiveAccountsCount`, `asOfDate`.

- **Credit-Card Obligations (`deriveDashboardCreditCardObligations`)**:
  - Combines `billingOverview` (`/accounts/billing-overview?currency_code=...`) with active scoped cards from `GET /api/v1/accounts`:
    - `billedDueMinor = billingOverview.total_unpaid_billed_minor`
    - `totalCardOutstandingMinor = sum(card.outstanding_debt_minor)` across active scoped cards
    - Per-card open unpaid statement remaining sum `openBilledByAccountMap`; `unbilledOutstandingMinor = sum_over_active_scoped_cards(Math.max(0, card.outstanding_debt_minor - (openBilledByAccountMap.get(card.account_id) ?? 0)))` (prevents credit/over-allocation on Card A from canceling Card B's unbilled balance).
    - Preserves `upcomingDue`, `openStatementsCount`, `hasOverdue`, `liquidFundingBalanceMinor`, `coverageDeltaMinor`, and `hasBillingDiscrepancy` (only `true` when issued statements exist or card debt is zero; clearly distinguishes ledger debt vs statement obligations).

- **Query Key & Cross-Module Invalidation Matrix**:
  - Dashboard queries stay prefixed under their canonical domain roots so ALL existing mutations in `AccountsPage`, `TransactionsPage`, `BudgetsPage`, and `GoalsPage` keep Dashboard fresh automatically without duplicate listeners:
    - `["accounts", "portfolio"]` (`GET /accounts`) — invalidated by `["accounts"]`
    - `["accounts", "billing-overview", scopedCurrency]` (`GET /accounts/billing-overview`) — invalidated by `["accounts"]`
    - `["accounts", "analytics", "balance-history", "portfolio", null, scopedCurrency, balanceRange, balanceAsOf, true]` — invalidated by `["accounts"]`
    - `["transactions", "analytics", "monthly", selectedYyyyMm, cashFlowMonths, scopedCurrency]` — invalidated by `["transactions"]` and `TransactionsPage`'s `invalidateQueries()`
    - `["transactions", "recent", { yyyyMm: selectedYyyyMm, limit: 5, excludeMirrors: true }]` — invalidated by `["transactions"]` and `TransactionsPage`'s `invalidateQueries()`
    - `["budgets", "summary", selectedYyyyMm]` — invalidated by `["budgets"]` (verified via `BudgetsPage`, `AccountsPage`, `GoalsPage`) and `TransactionsPage`'s `invalidateQueries()`
    - `goalsQueryKeys.list()` (`["goals", "list"]`) — invalidated by `["goals"]` and `TransactionsPage`'s `invalidateQueries()`
  - Any mutation initiated directly from Dashboard (if added later) MUST invalidate `[["accounts"], ["transactions"], ["budgets"], ["goals"]]`.

- **Minimal Dashboard Wiring (`frontend/src/pages/DashboardPage.tsx`)**:
  - Replaces hardcoded `$56,200` / `$4,200` / `$2,840` / `$1,360`, fake `cashFlowData`, and fake `expenseBreakdownData` with `useDashboardData({ yyyyMm, cashFlowMonths })` feeding `MetricStatCard`, `CashFlowChartCard`, and `CategoryBreakdownChartCard` cleanly, plus empty/loading/error/privacy states using `formatMinorCurrency` (`presentation.ts`) / `formatAccountAmountOrMask` (`portfolio.ts`) and existing `lucide-react` / Radix primitives.

---

## Risks / Trade-offs

- **[FX upstream outage breaks monthly analytics endpoint]** -> `getOrFetchRate` caches rates in `fx_rates` table and intra-request Map; upstream `502` surfaces explicitly rather than silently fabricating `1:1` totals. Dashboard section error isolation ensures Accounts, Credit Cards, Goals, and Local Ledger lists still load if `/transactions/analytics/monthly` fails FX lookup.
- **[Budgets target currency differs from selected Dashboard `scopedCurrencyCode`]** -> `GET /api/v1/budgets/month/:yyyyMm/summary` converts to the user's configured `BudgetPeriod` / `base_currency`, whereas multi-currency users might view Accounts in `USD`. Design exposes explicit `currencyCode` per section in `DashboardOverviewViewModel` (`budgetHealth.currencyCode` vs `position.scopedCurrencyCode`) so UI/consumers never equate mismatched currencies.
- **[Net-negative refund category in a month creates negative category bar]** -> Rolling negative net category sums out of positive expense bars into explicit `netRefundOffsetMinor` keeps pie/bar weights positive (`>= 0`) while preserving exact additive equality to `expense_minor`.
- **[JSONB filter dialect dependency in `exclude_mirrors`]** -> `Transaction.metadata` is `JSONB` on PostgreSQL; use standard PostgreSQL `Sequelize.literal` / safe `Op.or` (`metadata IS NULL` OR `NOT (metadata->>'transfer_leg' = 'mirror')`) AND unit test JS/Sequelize predicates thoroughly against [transactions-and-transfers.test.js](file:///e:/prolly%20projects%20abandoned/Web%20Dev/GitHub/pocket-pal/backend/tests/transactions-and-transfers.test.js).

---

## Migration & Concurrency Notes

- **Database migrations**: None required in Phase 1. Existing composite indexes on `transactions` (`(user_id, timestamp)`, `(user_id, accounting_date)`, `(user_id, type)`, etc.) and PostgreSQL `COALESCE(accounting_date, timestamp)` scans already power `budget.service.js` within single-user date windows cleanly.
- **Concurrency & Idempotency**: All added/modified endpoints are pure `GET` read operations executing zero mutations or balance side-effects.
