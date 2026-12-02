# Proposal

## Why

PocketPal's existing budget aggregation mixes Expense, Income, and Savings budgets into single `budget_minor`, `spent_minor`, and `remaining_minor` totals, omits unbudgeted expenses, double-counts internal savings transfer mirror legs at the category level, returns empty metrics whenever no `BudgetPeriod` exists for a month, and performs non-transactional budget writes without duplicate-category or inactive-category guards. Fixing these backend calculation, persistence, and API contract foundations is required now so the upcoming Budgets v2 Liquid Glass redesign (Phases 2 and 3) displays financially accurate, independent Expense, Income, and Savings figures without re-architecting the data layer mid-UI build.

## What Changes

- **Independent section-level aggregation (`GET /api/v1/budgets/month/:yyyyMm/summary`)**:
  - Separate `expense`, `income`, and `savings` totals so Income targets and Savings targets never inflate or offset Expense budgets or remaining spending room.
  - Include all normalized expenses in `sections.expense.actual_minor`, split into `budgeted_actual_minor` and `unbudgeted_actual_minor`, and compute `sections.expense.remaining_minor` as `planned_minor - actual_minor`.
  - Compute `sections.income` (`planned_minor`, `actual_minor`, `remaining_minor`) and `sections.savings` (`planned_minor`, `actual_minor`, `remaining_minor`) independently using normalized transaction types (`deposit` -> `income`, `withdrawal` -> `expense`, `savings`) and excluding internal transfer mirror legs (`isPrimarySavingsContribution(tx)`) in both section totals and category rows.
  - Aggregate actual transactions for the requested `yyyy_mm` even when no `BudgetPeriod` row exists for that month (resolving base currency cleanly from user profile / accounts), returning accurate unbudgeted Expenses, Income, and Savings instead of empty zeros.
- **Backward-compatible structured summary API**:
  - Add top-level `sections` (`expense`, `income`, `savings`) and `unbudgeted` expense category breakdown metadata alongside additive category row fields (`category_type`, `actual_minor`, `utilization_percent`).
  - Update legacy `totals` (`budget_minor`, `spent_minor`, `remaining_minor`, `savings_minor`, `currency_code`) to reflect financially valid Expense-only budget/spend/remaining plus primary Savings actuals, while keeping `summaries` populated with all budgeted categories across all three types so existing v1 UI and clone flows continue functioning until Phase 2.
- **FX conversion memoization & currency handling**:
  - Normalize `getOrFetchRate` calls per unique `(base_currency, period.currency_code, asOfDate)` pair within a single summary request, reusing existing `BUDGET_FX_AS_OF` (`period_end` vs `transaction_date`) policy and `Currency.minor_unit` scaling.
- **Transactional budget write & validation integrity (`PUT /api/v1/budgets/month/:yyyyMm`, `DELETE /api/v1/budgets/month/:yyyyMm/category/:categoryId`)**:
  - Wrap `putBudgetMonth` and `deleteBudgetCategory` in Sequelize managed transactions (`sequelize.transaction`).
  - Reject duplicate `category_id` entries in `categoryBudgets` validation (`400`), enforce integer/finite minor amounts (`>= 0`), verify category ownership (`user_id IS NULL OR user_id = userId`), and reject disabled/inactive categories (`is_active = false`, with PO confirmation noted for any inactive-budget-replacement edge case).
  - Replace N+1 per-category category queries and sequential upserts inside `putBudgetMonth` with batched lookups and transactional writes, while making non-critical read audit logging (`createLog` in `getBudgetSummary` / `getBudgetMonth`) non-blocking so log failures never break budget reads.
- **Regression test expansion**:
  - Update `backend/tests/budgets.test.js` and add comprehensive unit/service coverage for empty periods with transactions, unbudgeted expenses, savings mirror exclusion, type separation (`expense`/`income`/`savings`), type aliases, FX memoization/multi-currency scaling, atomic rollback on partial write failure, ownership/duplicate validation, and non-blocking read audit logging.

## Capabilities

### New Capabilities
- `budget-financial-aggregation`: Independent per-type (`expense`, `income`, `savings`) budget aggregation, unbudgeted expense tracking, primary-only savings contribution filtering, empty-period transaction aggregation, memoized FX normalization, and backward-compatible structured summary contract.
- `budget-write-integrity`: Transactional monthly budget upserts and category deletions, duplicate-category and inactive/unauthorized-category validation, and fault-tolerant audit logging without altering historical transactions or account balances.

### Modified Capabilities
- None. (No existing `openspec/specs/` capability defines budget aggregation or budget write semantics.)

## Impact

- **Backend**:
  - `backend/src/services/budget.service.js`
  - `backend/src/validators/budget.validation.js`
  - `backend/src/controllers/budget.controller.js` (contract alignment / response documentation if needed; endpoints stay `/api/v1/budgets/month/:yyyyMm*`)
  - `backend/src/services/import.service.js` (compatibility verification for `commitBudgets` calling `putBudgetMonth`)
  - `backend/tests/budgets.test.js`
- **Frontend (compatibility verified, UI redesign deferred to Phases 2–3)**:
  - `frontend/src/features/budgets/types.ts` and `frontend/src/features/budgets/hooks/useBudgetDerivedData.ts` (optional non-breaking TypeScript type extension or verified unchanged consumption during Phase 1)
  - Existing consumers inspected and preserved: `BudgetsPage.tsx`, `BudgetMetricsGrid.tsx`, `BudgetChartsSection.tsx`, `BudgetCategoryTable.tsx`, `budgetClone.ts`, `CreateBudgetModal.tsx`
- **Database**: No destructive schema migrations required for Phase 1; existing `budget_periods`, `budgets`, `transactions`, `fx_rates`, `currencies`, and `categories` tables and constraints (`uq_budget_periods_user_yyyy_mm`, `uq_budgets_period_category`) support all Phase 1 behaviors.
- **Explicit Exclusions (Deferred to Phases 2 & 3)**:
  - Liquid Glass v2 UI components, tabs, hero cards, daily/cumulative Spending Pace chart (`dailySeries`), Month-over-Month (`MoM`) historical comparison, category insights engine (`Things worth a look`), and category/unbudgeted transaction drill-down endpoints.
