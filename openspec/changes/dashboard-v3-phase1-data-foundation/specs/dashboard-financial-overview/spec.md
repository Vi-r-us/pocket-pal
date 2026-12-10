# Spec: dashboard-financial-overview

## Purpose

Defines the financially accurate, currency-safe data contract, client-side derivation rules, deterministic attention signals, section-level error isolation, and minimal live wiring required for the PocketPal Dashboard without introducing Phase 2 layout changes or Phase 3 creation flows.

## ADDED Requirements

### Requirement: Dashboard currency scope resolution prevents cross-currency minor-unit mixing

The Dashboard SHALL resolve a single authoritative display currency scope (`INR`, `USD`, or another active user currency) from the user's display preference, base currency, and active portfolio currencies, and MUST expose multi-currency scope metadata rather than summing un-converted amounts across different currencies.

#### Scenario: User holds accounts in multiple currencies
- **WHEN** a user has active accounts in both `INR` and `USD` and the resolved dashboard currency scope is `INR`
- **THEN** account position totals and credit-card obligation totals include only active `INR` accounts, report `multi_currency_scope_active: true`, and surface the excluded currency codes cleanly instead of summing raw minor units across currencies

#### Scenario: User holds no accounts or selects an unavailable currency
- **WHEN** a user has zero accounts or their saved display preference does not match any active account currency
- **THEN** the Dashboard falls back deterministically to the user's base currency or first available account currency (or user preference if empty) without throwing runtime errors

### Requirement: Tracked financial position separates net worth coverage, liquid cash, savings balances, and card debt

The Dashboard SHALL derive `tracked_net_position_minor`, `tracked_assets_minor`, `credit_owed_minor`, and `cash_available_minor` exclusively from active accounts marked for net-worth inclusion within the scoped currency.

#### Scenario: Accounts excluded from net worth or marked inactive are omitted
- **WHEN** a user marks an active savings account with `include_in_net_worth: false` or deactivates a bank account
- **THEN** neither account contributes to `tracked_assets_minor`, `cash_available_minor`, or `tracked_net_position_minor`, while non-excluded overdrawn negative bank balances continue to reduce tracked assets honestly

#### Scenario: Credit-card overpayments and credit limits never inflate liquid cash
- **WHEN** a credit card has a credit limit of `200000` minor units or an overpayment positive balance of `5000` minor units
- **THEN** unused credit limit is excluded from `tracked_assets_minor` and `cash_available_minor`, and any positive card overpayment is tracked separately from bank/cash liquidity while offsetting net card debt only within tracked position

### Requirement: Monthly activity distinguishes savings from surplus and avoids misleading partial-month trends

The Dashboard SHALL expose attributed monthly `income_minor`, `expense_minor`, `savings_minor` (primary savings contributions), and `surplus_minor` (`income_minor - expense_minor`) along with semantically labeled period comparisons that account for incomplete current months and zero or negative baselines.

#### Scenario: Viewing an in-progress current month
- **WHEN** the selected dashboard month equals the current UTC month on day `10`
- **THEN** comparison deltas use the `elapsed_same_days` policy (`1..10` vs previous month `1..min(10, prevDays)`), surface explicit window bounds, and mark expense decreases as favorable while keeping savings and surplus strictly distinct

#### Scenario: Prior baseline is zero or negative surplus
- **WHEN** the comparable prior-period baseline is `0` or negative (such as negative surplus)
- **THEN** `percent_change` is returned as `null` rather than dividing by zero or inverting signs, while absolute minor-unit `delta_minor` remains available

### Requirement: Credit-card obligations distinguish issued statement dues from unbilled card debt

The Dashboard SHALL reuse recorded credit-card statement obligations and active card balances to report `total_card_outstanding_minor`, `billed_due_minor`, and card-reconciled `unbilled_outstanding_minor` without inferring statement dues from raw ledger totals or double-counting repayments.

#### Scenario: Card has both unpaid statement dues and newer unbilled purchases
- **WHEN** an active scoped credit card owes `12000` minor units on open unpaid statements and `18500` minor units in total ledger debt
- **THEN** `billed_due_minor` equals `12000` and per-card `unbilled_outstanding_minor` equals `6500`, preventing an overpayment on another card from hiding unpaid statement obligations

#### Scenario: Statement is overdue or unpaid dues exceed liquid cash coverage
- **WHEN** the credit-card billing overview reports an overdue statement or liquid funding cash below total unpaid billed dues
- **THEN** the Dashboard surfaces the next due date, remaining payable amount, overdue state, and funding coverage gap accurately using recorded statements

### Requirement: Goals overview reflects lifetime goal progress independent of selected dashboard month

The Dashboard SHALL compose active and completed goals into a lifetime savings summary organized by goal currency, keeping goal progress separate from liquid bank balances and independent of the Dashboard's selected reporting month.

#### Scenario: User switches the dashboard reporting month
- **WHEN** the user changes the selected Dashboard month from the current month to a prior month
- **THEN** monthly activity, budget health, and position as-of history reflect the selected month, while the Goals overview continues displaying lifetime goal progress, remaining targets, and needs-attention counts without double-counting goal progress into tracked assets

#### Scenario: Goals span multiple target currencies
- **WHEN** active goals exist in both `INR` and `USD`
- **THEN** summary totals remain grouped by currency rather than adding unlike goal target or saved minor units together

### Requirement: Expense category breakdown reconciles to monthly spending and groups small tail items

The Dashboard SHALL transform attributed monthly category expenses into descending amounts with percentage shares and aggregate excess tail categories into `"Other"` while reconciling exactly with the month's total attributed expense.

#### Scenario: More than five expense categories exist in the selected month
- **WHEN** eight expense categories have positive net spending in the selected month
- **THEN** the top categories are ordered descending by amount, categories beyond the configured display limit roll into a single `"Other"` entry preserving sum conservation, and any net-negative refund adjustment is surfaced explicitly if category sums exceed net spending

### Requirement: Deterministic attention signals prioritize actionable real events without fabricated urgency

The Dashboard SHALL compute up to three prioritized attention items strictly from verified billing, budget, goal, and cash-flow conditions using explainable rules and internal route targets.

#### Scenario: Overdue card statement, over-budget category, and idle healthy goal coexist
- **WHEN** a user has an overdue credit-card statement, one over-budget expense category, and healthy savings goals
- **THEN** deterministic rules rank the overdue card alert ahead of the over-budget category alert, cap visible noise to three items, link directly to `/accounts` and `/budgets`, and avoid inventing warnings when all metrics are healthy or empty

### Requirement: Dashboard queries isolate failures, preserve privacy masking, and synchronize caches cleanly

The Dashboard data layer SHALL track loading, empty, and error states per independent domain slice, respect the persisted balance privacy mask and currency display preference, and invalidate cleanly across domain mutations under Phase 1 scope boundaries.

#### Scenario: One auxiliary domain feed fails while core financial data succeeds
- **WHEN** the Goals API returns a server error while Accounts, Transactions, and Budgets succeed
- **THEN** financial position, monthly activity, cash flow, budget health, and recent activity still render accurately while the Goals section surfaces a retryable error state

#### Scenario: User creates or edits a transaction on another page and returns to Dashboard
- **WHEN** a transaction, account payment, budget edit, or goal contribution mutation completes and invalidates domain query keys
- **THEN** all composed Dashboard queries use matching domain-prefixed query keys and refresh automatically without reloading the browser

#### Scenario: Current Dashboard page replaces hardcoded placeholder metrics within Phase 1 boundaries
- **WHEN** an authenticated user visits `/dashboard` after Phase 1 implementation
- **THEN** the existing Dashboard layout displays live persisted metrics, live cash-flow series, and live category spending breakdown with loading/error/empty/privacy support without implementing Phase 2 visual redesigns or Phase 3 Universal Create flows
