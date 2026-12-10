# Spec: monthly-cashflow-reporting

## Purpose

Defines the read-only, FX-normalized monthly cash-flow analytics endpoint and backward-compatible transaction and balance-history query extensions required for multi-month reporting, fair period comparisons, mirror-free recent activity previews, and net-worth-consistent position history.

## ADDED Requirements

### Requirement: Monthly cash-flow analytics returns multi-month income, expense, savings, and surplus series in one batched pass

The backend SHALL provide an authenticated read-only `GET /api/v1/transactions/analytics/monthly` endpoint accepting `end_yyyy_mm`, `months` (`3`, `6`, or `12`), and optional `currency_code`, returning chronological monthly totals computed from a single bounded query range and user-isolated records.

#### Scenario: Authenticated user requests a 6-month or 12-month cash-flow window
- **WHEN** an authenticated user calls `GET /api/v1/transactions/analytics/monthly?end_yyyy_mm=202612&months=12`
- **THEN** the service returns exactly 12 consecutive chronological month entries ending at `202612`, flags any incomplete current UTC month with `is_incomplete: true`, fills zero-activity months deterministically with `0` minor units, and never includes another user's transactions

#### Scenario: Caller supplies invalid months or unknown currency code
- **WHEN** a request specifies `months=5` or an unsupported `currency_code`
- **THEN** request validation or currency lookup fails explicitly with an HTTP `400` validation `ApiError` before executing aggregation logic

### Requirement: Monthly attribution enforces accounting dates, contra-expense refunds, primary savings rules, and internal transfer exclusion

Monthly cash-flow aggregation SHALL bucket transactions by `COALESCE(accounting_date, DATE(timestamp))`, subtract refunds from expenses, include only primary savings contributions in `savings_minor`, and exclude internal `transfer` legs and mirror savings legs from `income_minor`, `expense_minor`, and `surplus_minor`.

#### Scenario: Amortized purchase and internal credit-card repayment occur in the same month
- **WHEN** a user logs an internal bank-to-card repayment pair (`type: "transfer"`) and an amortized expense slice attributed to next month via `accounting_date`
- **THEN** the repayment pair adds zero to income, expense, savings, or surplus, and the amortized slice appears strictly in its `accounting_date` month

#### Scenario: Savings transfer between user bank and savings accounts
- **WHEN** a user creates a `type: "savings"` transfer with both primary and mirror legs
- **THEN** only the primary leg increments `savings_minor`, the mirror leg is excluded cleanly, and `income_minor`, `expense_minor`, and `surplus_minor` remain unchanged

### Requirement: Historical FX conversion normalizes transactions to the reporting currency without silent rate fallback

Every eligible transaction in a requested reporting month SHALL be converted to the target reporting currency using recorded `amount_base_minor` and historical `fx_service` rates bounded at or below today's UTC date, returning explicit upstream FX errors if conversion fails.

#### Scenario: User holds multi-currency transactions across historical months
- **WHEN** transactions in a reporting month have `base_currency` differing from the requested `currency_code`
- **THEN** each transaction converts using its historical FX date (clamped to current UTC date for future-attributed entries) and target currency minor-unit rounding with memoized rate lookups across the batch

#### Scenario: Historical FX provider fails during aggregation
- **WHEN** an uncached required currency conversion fails upstream
- **THEN** the endpoint fails explicitly with `ApiError` rather than substituting a `1:1` fallback rate or stale arbitrary constant

### Requirement: Comparable prior-period metrics cover income, expense, savings, and surplus with fair partial-month cutoffs

`GET /api/v1/transactions/analytics/monthly` SHALL return previous-month comparison objects for `income`, `expense`, `savings`, and `surplus` using `elapsed_same_days` when the anchor month is the current UTC month, `full_month` for completed past months, and `none` for future months.

#### Scenario: Comparing an in-progress month mid-cycle
- **WHEN** `end_yyyy_mm` matches the current UTC month on day `10`
- **THEN** all four metric comparisons compare days `1..10` of the anchor month against days `1..min(10, prevDays)` of the previous month and return `percent_change: null` whenever `previous_minor <= 0`

### Requirement: Selected-month expense categories reconcile with attributed monthly expenses

`GET /api/v1/transactions/analytics/monthly` SHALL return attributed expense categories for the anchor month sorted descending by positive minor amount plus an explicit `net_refund_offset_minor` when net-negative category refunds occur.

#### Scenario: Reconciling category breakdown with headline spending
- **WHEN** category expense totals for the anchor month are summed alongside `net_refund_offset_minor`
- **THEN** the combined total equals `selected_month.expense_minor` exactly with zero discrepancy between the KPI spending figure and the category breakdown

### Requirement: Existing transaction list supports opt-in mirror exclusion and effective-date sorting without breaking ledger views

`GET /api/v1/transactions` SHALL accept optional `exclude_mirrors` boolean filtering and `sort_by=effective_date` sorting while preserving full dual-leg ledger visibility and `timestamp` ordering by default when those parameters are omitted.

#### Scenario: Dashboard fetches five recent transactions with mirror exclusion enabled
- **WHEN** a client requests `GET /api/v1/transactions?limit=5&exclude_mirrors=true&sort_by=effective_date&sort_order=desc`
- **THEN** mirror legs from internal transfers and repayments are omitted so up to five distinct non-mirror items return in `COALESCE(accounting_date, timestamp)` descending order, while default calls without `exclude_mirrors` preserve legacy ledger output

### Requirement: Balance-history analytics supports opt-in net-worth filtering aligned with tracked financial position

`GET /api/v1/accounts/analytics/balance-history` SHALL accept an optional `net_worth_only` boolean parameter defaulting to `false`, restricting reconstructed historical series to active net-worth-included accounts when set to `true`.

#### Scenario: Dashboard requests 6-month tracked position history
- **WHEN** a client queries `GET /api/v1/accounts/analytics/balance-history?scope=portfolio&range=6m&currency_code=INR&net_worth_only=true`
- **THEN** active accounts with `include_in_net_worth: false` and inactive accounts are omitted from historical position totals, while default `AccountsPage` calls omitting `net_worth_only` remain unchanged
