# Spec: dashboard-interactive-charts

## Purpose

Defines interactive Dashboard data visualizations, including the dual-mode primary timeline (`Cash flow` grouped bars vs `Position` historical balance series with `3M`/`6M`/`12M` range controls) and the `Where money went` category breakdown (`Bars | Donut` toggle with deep-linked Transactions drill-down).

## ADDED Requirements

### Requirement: Primary chart switches cleanly between Cash Flow grouped bars and Historical Position trend

The primary Dashboard timeline chart SHALL render grouped monthly bars (`Income` and `Spending`) in `Cash flow` mode and verified ledger balance progression in `Position` mode using Phase 1 datasets without fabricating missing historical balances.

#### Scenario: User switches chart mode from Cash flow to Position
- **WHEN** the user activates the `Position` tab while valid balance history exists
- **THEN** the visualization transitions to a cumulative tracked-position curve labeled honestly as net tracked position across net-worth accounts; when balance history is unavailable (`empty_accounts` or error), an explicit empty or retryable unavailable state replaces the curve

### Requirement: Timeline range controls support 3M, 6M, and 12M independently of Dashboard reporting month

The primary chart SHALL provide segmented range buttons (`3M`, `6M`, and `12M`) that slice or update only the timeline visualization range while leaving monthly KPI cards, budget health, and expense categories anchored to the header reporting month and avoiding duplicate network requests across cached slices.

#### Scenario: User switches chart range between 3M, 6M, and 12M
- **WHEN** the user activates `3M`, `6M`, or `12M` in the primary chart controls
- **THEN** the X-axis and summary footer update chronologically for the chosen range without changing the selected reporting month in the header or triggering redundant per-month queries

### Requirement: Primary chart supports accessible month inspection and strict privacy masking

Users SHALL inspect individual months in both `Cash flow` and `Position` modes via pointer hover, click/tap selection, or keyboard focus on data points/bars, updating a live status readout while masking values strictly whenever privacy mode is active.

#### Scenario: Keyboard or pointer selection inspects a month in Cash flow mode
- **WHEN** a user focuses, clicks, or hovers a month in the chart
- **THEN** interactive tooltip and cursor summary display formatted income, spending, and surplus (or net tracked position) using the scoped currency, or display masked placeholders when `hideAccountBalances` is enabled

### Requirement: Category spending breakdown defaults to horizontal ranked bars with a Bars/Donut switch

The `Where money went` card SHALL display attributed category spending using horizontal ranked bars by default sorted descending by minor amount, with an accessible segmented switch toggling between `Bars` and a `Donut` chart over identical reconciled totals.

#### Scenario: User toggles Where money went between Bars and Donut
- **WHEN** the user activates the `Donut` option in `Where money went`
- **THEN** the card renders a Recharts donut ring displaying category slices, centered total spending matching monthly Spending (`expense_minor`), and interactive category legend rows while preserving the `"Other"` tail bucket and any net refund offset notice

### Requirement: Category spending items navigate cleanly to filtered Transactions history

Clicking a concrete category bar, donut slice, or footer drill-down trigger SHALL navigate to `/transactions` filtered to that category and reporting month using the existing Transactions URL query contract.

#### Scenario: User clicks a category row vs an aggregated Other or Full breakdown action
- **WHEN** the user selects a specific category (e.g., Dining) in `Where money went`
- **THEN** navigation routes to `/transactions` pre-filtered to that `category_id`, `type=expense`, and the selected reporting month, whereas `"Other"` or `Full breakdown` routes to `/transactions` scoped to `type=expense` for that reporting month
