# Spec Delta

## Purpose

Delivers deterministic, rules-based budget attention signals (`Things worth a look`) and apples-to-apples previous-month expense comparisons, with interactive drill-down into filtered budget categories or unbudgeted expense activity.

## ADDED Requirements

### Requirement: Budget insights classify deterministic expense health and unbudgeted signals
The backend analytics engine SHALL compute priority-ordered insights from the requested month's aggregated expense categories and unbudgeted spending using deterministic Phase 1 and Phase 2 health rules without speculative AI or predictive claims.

#### Scenario: Over-budget, near-limit, and unbudgeted signals emit in priority order
- **WHEN** a month has 1 over-budget expense category (`> 100%` or `> 0` spent on a `0` plan), 2 near-limit expense categories (`85%–100%`), and unbudgeted expense spending `> 0`
- **THEN** the `insights` array contains in order: an `over_budget` signal referencing the top overrun category, a `near_limit` signal summarizing the 2 near-limit categories, and an `unbudgeted_expense` signal reporting the unbudgeted amount and category count

#### Scenario: Healthy calm signal renders when no expense category breaches warning or over thresholds
- **WHEN** a month has zero `over` and zero `near` expense categories
- **THEN** the backend emits a neutral `healthy` insight item (plus an `unbudgeted_expense` item if unbudgeted expenses are nonzero), cleanly distinguishing budgeted months from months with no expense budgets yet

### Requirement: Previous-month comparison uses elapsed-day-aligned windows for active months
The analytics response SHALL compute prior-month expense change (`current_actual_minor`, `previous_actual_minor`, `delta_minor`, `percent_change`, `comparison_mode`, and window dates) using `full_month` bounds for completed historical months and `elapsed_same_days` bounds (`1..min(D, daysInPriorMonth)`) for the active current month.

#### Scenario: Active mid-month compares elapsed days against matching prior-month elapsed days
- **WHEN** the active UTC date is day `12` of the current month and the prior month had `30` days
- **THEN** `comparison.comparison_mode` equals `"elapsed_same_days"` and compares days `1..12` of the current month against days `1..12` of the prior month normalized to the requested month's summary currency

#### Scenario: Zero prior spend, missing prior activity, or future month omits misleading percentage
- **WHEN** the comparison window for the prior month has `0` actual expense (or the requested month is in the future)
- **THEN** `comparison.percent_change` is returned as `null` and the `Things worth a look` card footer displays a neutral descriptive fallback instead of `NaN%`, `Infinity%`, or fake growth rates

### Requirement: Clicking insights navigates cleanly to filtered category budgets or unbudgeted sheet
The `BudgetInsightsCard` SHALL render each insight row as an accessible interactive button whose click behavior filters the Category Budgets section (`over`, `near`, `all`) and scrolls smoothly to it, or opens `UnbudgetedSpendingSheet`.

#### Scenario: Clicking an over-budget or near-limit insight filters and scrolls to Category Budgets
- **WHEN** a user clicks an `over_budget` or `near_limit` insight card
- **THEN** `BudgetsPage` sets the Category Budgets type tab to `expense` and health filter to `"over"` (or `"near"`), resets pagination/search as needed, and scrolls the Category Budgets section into view

#### Scenario: Clicking the unbudgeted spending insight opens the unbudgeted transaction drawer
- **WHEN** a user clicks the `unbudgeted_expense` insight card (or the Overview hero card's unbudgeted annotation)
- **THEN** the `UnbudgetedSpendingSheet` opens displaying real server-fetched unbudgeted expense categories and paginated transactions for that month
