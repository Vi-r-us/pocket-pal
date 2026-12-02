# Spec Delta

## Purpose

Defines financially independent monthly aggregation rules for Expense, Income, and Savings budgets, including unbudgeted expense tracking, primary-only savings contribution filtering, empty-period activity reporting, FX normalization, and backward-compatible API response contracts.

## ADDED Requirements

### Requirement: Expense, income, and savings budgets aggregate independently
Monthly budget summaries SHALL compute separate planned, actual, remaining, and utilization totals for `expense`, `income`, and `savings` sections without combining or offsetting figures across category types.

#### Scenario: Income and savings budgets do not alter expense remaining room
- **WHEN** a user has `50000` expense budget, `20000` expense spend, `100000` income target, and `30000` savings target in a month
- **THEN** the `expense` section reports `planned_minor = 50000`, `actual_minor = 20000`, and `remaining_minor = 30000`, while `income` and `savings` sections report their planned and actual figures independently

#### Scenario: Legacy transaction type aliases normalize before aggregation
- **WHEN** transactions in the requested month use legacy type aliases (`deposit` or `withdrawal`)
- **THEN** the aggregation normalizes `deposit` to `income` and `withdrawal` to `expense` before grouping into sections and matching category actuals

### Requirement: Expense totals include unbudgeted spending without polluting category rows
The `expense` summary section SHALL include expenses from categories without a monthly budget in `actual_minor` and `unbudgeted_actual_minor`, while deducting total expenses from `remaining_minor` without attributing unbudgeted spend to other budgeted rows.

#### Scenario: Unbudgeted expenses count toward total and remaining expense figures
- **WHEN** a month has `50000` planned in Groceries (`30000` spent) and `12000` spent in an unbudgeted Dining category
- **THEN** `sections.expense.budgeted_actual_minor` equals `30000`, `sections.expense.unbudgeted_actual_minor` equals `12000`, `sections.expense.actual_minor` equals `42000`, `sections.expense.remaining_minor` equals `8000`, and Groceries row actual stays `30000`

#### Scenario: Unbudgeted category breakdown exposes unbudgeted expense totals
- **WHEN** expenses occur across two unbudgeted categories in the requested month
- **THEN** the summary includes per-category unbudgeted expense totals and category metadata without adding unbudgeted rows as planned budgets in `summaries`

### Requirement: Savings aggregation excludes internal transfer mirror legs
Both category-level actuals and `sections.savings` totals SHALL include only primary savings contributions (`metadata.transfer_leg !== "mirror"`) and SHALL exclude paired internal destination mirror legs.

#### Scenario: Internal transfer leg is counted once at both category and section levels
- **WHEN** a savings category has an internal transfer pair (`15000` primary leg and `15000` mirror leg) for the same month
- **THEN** both the category's `actual_minor` / `spent_minor` and `sections.savings.actual_minor` count `15000` instead of `30000`

#### Scenario: Allocate and external transfer savings remain fully counted
- **WHEN** a user logs allocate or external-transfer savings transactions in a month
- **THEN** all non-mirror savings transactions count toward their savings category row and `sections.savings.actual_minor`

### Requirement: Summary aggregates actual activity even when no budget period exists
The monthly summary endpoint SHALL query and aggregate normalized transactions for any valid `YYYYMM` period even if no `BudgetPeriod` record exists for that month.

#### Scenario: Month with transactions but no budget period reports actuals and currency
- **WHEN** a user has no `BudgetPeriod` row for `202607` but has `18000` in expense transactions and `50000` in income transactions in user base currency `INR`
- **THEN** `GET /api/v1/budgets/month/202607/summary` returns `sections.expense.planned_minor = 0`, `sections.expense.actual_minor = 18000`, `sections.expense.unbudgeted_actual_minor = 18000`, `sections.expense.remaining_minor = -18000`, `sections.income.actual_minor = 50000`, and `totals.currency_code = "INR"`

#### Scenario: User without configured base currency or accounts returns null currency safely
- **WHEN** a user has no `BudgetPeriod`, no `User.base_currency`, and no accounts or transactions
- **THEN** `GET /api/v1/budgets/month/:yyyyMm/summary` succeeds with empty sections and `totals.currency_code = null`

### Requirement: Monthly summary normalizes multi-currency transactions to period base currency
Transactions whose `base_currency` differs from the target summary currency SHALL convert to target currency minor units using cached FX rates and currency `minor_unit` scaling, deduplicating identical currency/date rate lookups per request.

#### Scenario: Cross-currency expense converts with minor-unit precision and lookup memoization
- **WHEN** a `USD` budget month includes multiple `EUR` transactions converted using the same `BUDGET_FX_AS_OF` policy date
- **THEN** each transaction converts accurately using currency `minor_unit` scales, and identical `(fromCurrency, toCurrency, asOfDate)` FX lookups execute at most once per summary request

### Requirement: Reporting period filters transactions by effective accounting date and UTC month
Monthly budget aggregation SHALL assign transactions to `yyyy_mm` using `COALESCE(accounting_date, timestamp)` within UTC calendar month boundaries.

#### Scenario: Transaction with accounting_date overrides timestamp month placement
- **WHEN** an amortized or backdated transaction has `timestamp = 2026-06-30T23:00:00Z` and `accounting_date = 2026-07-01`
- **THEN** the transaction is excluded from `202606` budget summary and included in `202607` budget summary

### Requirement: Summary API preserves backward-compatible contract alongside structured sections
`GET /api/v1/budgets/month/:yyyyMm/summary` SHALL expose `sections` (`expense`, `income`, `savings`) while keeping `summaries`, `totals`, and `yyyy_mm` populated for existing consumers.

#### Scenario: Legacy totals reflect accurate expense and savings semantics
- **WHEN** existing consumers read `totals` from the monthly summary response
- **THEN** `totals.budget_minor` equals `sections.expense.planned_minor`, `totals.spent_minor` equals `sections.expense.actual_minor`, `totals.remaining_minor` equals `sections.expense.remaining_minor`, and `totals.savings_minor` equals `sections.savings.actual_minor`

#### Scenario: Legacy summaries rows include category metadata and unified actuals across all types
- **WHEN** existing consumers render charts or clone lists from `summaries`
- **THEN** every budgeted `expense`, `income`, and `savings` row includes `budget_id`, `category_id`, `category`, `category_type`, `amount_minor`, `actual_minor`, `spent_minor`, `remaining_minor`, and `utilization_percent`
