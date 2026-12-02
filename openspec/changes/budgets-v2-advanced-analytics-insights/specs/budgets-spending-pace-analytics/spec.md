# Spec Delta

## Purpose

Provides daily and cumulative monthly pace analytics across Expense, Income, and Savings budgets against an even linear target curve while reconciling with Phase 1 monthly accounting, currency normalization, and reporting cutoffs.

## ADDED Requirements

### Requirement: Daily and cumulative pace analytics compute independently per budget type
The monthly analytics endpoint SHALL compute daily and cumulative actual series plus linear target pace curves independently for `expense`, `income`, and `savings` using the user's normalized summary currency for the requested `YYYYMM` period.

#### Scenario: Expense, income, and savings pace series stay isolated
- **WHEN** a user has expense spending, income receipts, and primary savings contributions in the same month
- **THEN** the `expense` pace series sums only normalized expense transactions (budgeted and unbudgeted), the `income` series sums only income transactions, and the `savings` series sums only primary savings contributions

#### Scenario: Internal savings mirror legs are excluded from savings pace
- **WHEN** a user performs an internal savings transfer creating a primary leg and a mirror leg (`metadata.transfer_leg = "mirror"`)
- **THEN** the `savings` pace series counts the primary contribution once on its effective accounting day and excludes the mirror leg

### Requirement: Spending pace reconciles with Phase 1 monthly actuals and FX rules
Every pace series SHALL bucket transactions by `COALESCE(accounting_date, timestamp)` in UTC and convert amounts to the month summary currency so the sum of daily actuals equals the corresponding Phase 1 monthly `sections[type].actual_minor`.

#### Scenario: Daily series sums identically to monthly section actual
- **WHEN** a month includes transactions across multiple days, unbudgeted categories, backdated or amortized `accounting_date` entries, and cross-currency accounts
- **THEN** summing all daily expense, income, or savings values in the pace response equals `sections[type].actual_minor` from `GET /api/v1/budgets/month/:yyyyMm/summary`

### Requirement: Even target reference curve distributes planned budget linearly
The pace series for each type SHALL include daily cumulative reference points distributing `sections[type].planned_minor` evenly across all calendar days in the requested month alongside a daily reference target.

#### Scenario: Reference curve reaches exact planned total on the final day
- **WHEN** a 30-day month has an expense plan of `300000` minor units
- **THEN** the cumulative reference series increases linearly from day 1 through day 30 and ends at `300000` on day 30, while the daily reference value equals `10000`

### Requirement: Active, historical, and future months apply explicit UTC cutoff behavior
The pace payload SHALL report whether the requested month is `past`, `current`, or `future` relative to the current UTC date and distinguish non-elapsed future days from elapsed days with zero activity.

#### Scenario: Active current month omits misleading plotted actuals after cutoff day when unattributed
- **WHEN** a user requests pace analytics mid-month on UTC day `D` with no future-dated transactions inside `YYYYMM`
- **THEN** days `1..D` include numeric daily and cumulative actuals (including `0` on quiet elapsed days), while days after `D` are flagged `is_elapsed = false` with `null` actual plotting values so the actual line stops cleanly at day `D`

#### Scenario: Empty or zero-plan future month renders a clear empty analytics state
- **WHEN** a requested month has `planned_minor = 0` and `actual_minor = 0` for the selected budget type
- **THEN** the analytics payload reports empty activity metadata and the UI renders an explicit empty state instead of a fabricated chart

### Requirement: Spending pace UI integrates with unified analytics type and Total/Daily mode controls
The `BudgetSpendingPaceCard` SHALL follow the unified `Expense / Income / Savings` switcher in `BudgetChartsSection` and provide an independent `Total` (cumulative) vs `Daily` segmented toggle with type-appropriate labels and empty/loading/error handling.

#### Scenario: Switching between Total and Daily and across Expense, Income, and Savings updates pace chart cleanly
- **WHEN** a user switches the unified analytics control from `Expense` to `Savings` and toggles `Daily`
- **THEN** the pace card updates its heading (`Savings progress`), legend label (`Saved`), y/x axis ticks, actual curve, even-target reference line, and footer summary without affecting the category table filters below
