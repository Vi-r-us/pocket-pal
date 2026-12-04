# Spec Delta: Accounts Financial Analytics

## Purpose

Provides accurate, ledger-derived monthly card spending-versus-repayment analytics, historical balance curves, and deterministic billing insights in single-currency safe scopes without fabricated chart data or AI predictions.

## ADDED Requirements

### Requirement: Monthly Card Spending Versus Repayment Comparison
The system SHALL compute and display a monthly `Spending ≠ repayment` comparison across selectable windows (`3M`, `6M`, `12M`) comparing net credit-card spending (`expense` purchases minus `refund` contra-expenses by effective accounting date) against linked card repayments by repayment date.

#### Scenario: November purchase paid in December renders in distinct months
- **WHEN** a user records a ₹15,000.00 credit-card purchase dated November 24 and repays ₹15,000.00 from a bank account on December 5
- **THEN** November shows ₹15,000.00 net card spending and ₹0.00 repayments, while December shows ₹0.00 new card spending and ₹15,000.00 repayments

#### Scenario: Inspecting a month and jumping to Transactions
- **WHEN** the user selects a specific month in the monthly flow comparison panel
- **THEN** the detail card displays that month's card purchases, refunds, net spending, repayments, and an action link to inspect matching transactions

### Requirement: Ledger-Reconstructed Account Balance History
The system SHALL reconstruct chronological balance history series (`1M`, `3M`, `6M`, `1Y`, `All`) directly from each scoped account's `opening_balance_minor` and non-deleted transaction deltas (`income`, `expense`, `refund`, `savings`, `transfer`), supporting individual-account and portfolio views with interactive point inspection.

#### Scenario: Reconstructing portfolio and single-account balance curves
- **WHEN** a user switches Balance History between `Portfolio`, a specific bank account, and a credit card across `3M`, `6M`, and `1Y`
- **THEN** plotted balances match the cumulative opening balance plus exact ledger deltas at each date and clicking a point displays its date and net balance delta

#### Scenario: Multi-currency portfolio balance history transparency
- **WHEN** the user views Balance History for a portfolio span containing multiple currencies without selecting a single currency scope
- **THEN** the system defaults to an active single-currency scope (with switcher) or displays an honest unavailability state instead of summing distinct currencies

### Requirement: Single-Currency Scope and Zero Cross-Currency Mixing
All Phase 3 billing summaries, planned commitment calculations, monthly flow series, and balance history series SHALL filter strictly by a single ISO currency code and reject or disallow unweighted aggregation across different currencies.

#### Scenario: User holds USD and INR credit cards
- **WHEN** a user owns active `USD` and `INR` credit cards and queries monthly spending-vs-repayment or planned commitments
- **THEN** the backend returns currency-scoped figures per selected `currency_code` (or per selected card) without adding USD minor units to INR minor units

### Requirement: Deterministic Billing and Cashflow Insights
The system SHALL surface deterministic factual insights derived from statement and ledger state (overdue/upcoming minimum due alerts, unreconciled statement mismatches, and purchase-vs-repayment timing differences) without predictive interest or AI forecasting.

#### Scenario: Surfacing a statement mismatch and upcoming due insight
- **WHEN** an active card has an unreconciled statement discrepancy or an unpaid statement due within 7 days
- **THEN** deterministic insight items appear with exact currency figures and deep-links to inspect the statement or make a repayment

### Requirement: Theme, Privacy Mode, and Responsive Fidelity
All Phase 3 billing ribbons, analytics charts, statement panels, and sheets SHALL support Light (`Frosted Pearl`) and Dark (`Midnight Emerald`) tokens, mask monetary figures in Privacy Mode (`hideAccountBalances`), and adapt cleanly across desktop, iPad, and iPhone viewports.

#### Scenario: Toggling Privacy Mode across Phase 3 surfaces
- **WHEN** Privacy Mode is enabled on the Accounts page
- **THEN** monetary amounts in the Upcoming Dues Ribbon, Credit Card Center Bills panel, Planned Commitments, Statement drawers, Monthly Flow numbers, and Balance History readouts/tooltips are masked consistently
