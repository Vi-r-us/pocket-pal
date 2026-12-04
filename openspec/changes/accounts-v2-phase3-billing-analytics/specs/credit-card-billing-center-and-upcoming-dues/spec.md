# Spec Delta: Credit Card Billing Center and Upcoming Dues

## Purpose

Delivers the Phase 3 Liquid Glass billing interface on the Accounts page, surfacing upcoming credit-card dues, statement management drawers, inspector billing history, and statement-aware Pay Card presets.

## ADDED Requirements

### Requirement: Upcoming Dues Ribbon
When any active user `credit_card` account has an unpaid or overdue statement (`remaining_amount_minor > 0`), the Accounts page SHALL render an Upcoming Dues Ribbon highlighting the most urgent statement due date, remaining amount, card label, and direct `View bill` and `Pay card` actions.

#### Scenario: Viewing urgent upcoming statement due on portfolio load
- **WHEN** an active card has an unpaid statement due in 5 days (or overdue)
- **THEN** the Upcoming Dues Ribbon displays the card name, remaining due (masked when Privacy Mode is enabled), countdown or overdue status, and working `View bill` and `Pay card` buttons

#### Scenario: Hiding ribbon when no unpaid statements exist
- **WHEN** the user has no unpaid or overdue credit-card statements
- **THEN** the Upcoming Dues Ribbon is omitted without leaving empty layout chrome

### Requirement: Credit Card Center Billing and Planned Commitment Panels
The Credit Card Center SHALL display the selected card's billing panel (`remaining_amount_minor`, `billed_amount_minor`, cycle dates, allocated payments, minimum due status, `due_date`, status pill, `Statement history` and `Record statement` actions) alongside a Planned Payment Commitments strip comparing bank/savings funds against open statement dues without reserving or altering real bank balances.

#### Scenario: Empty statement state on a new credit card
- **WHEN** a `credit_card` account has transactions or zero statements recorded yet
- **THEN** the billing panel distinguishes unbilled ledger activity from statements, displays zero billed due, and offers a `Record statement` CTA

#### Scenario: Planned commitment check remains non-mutating
- **WHEN** a user has ₹80,000.00 in eligible bank/savings accounts and ₹18,000.00 in unpaid credit-card statement commitments
- **THEN** the Planned Commitments summary shows cash coverage and projected remaining liquid balance without altering any `bank` or `savings` account `balance_minor`

### Requirement: Account Inspector Bills Tab and Statement Sheets
For `credit_card` accounts, `AccountInspectorSheet` SHALL include a `Bills` tab listing recorded statements, status badges, and reconciliation indicators, plus Statement Detail and Manual Record/Edit Statement drawers that display PocketPal cycle net activity alongside issuer billed amounts.

#### Scenario: Saving a statement with a visible ledger discrepancy indicator
- **WHEN** the user opens the Record Statement drawer, selects cycle dates, and enters a `Billed Amount` differing from PocketPal's computed cycle net activity
- **THEN** the drawer displays the live comparison (`PocketPal ledger cycle` vs `Issuer billed` + difference note) and permits saving the statement normally

#### Scenario: Non-card account inspector omits Bills tab
- **WHEN** the user opens `AccountInspectorSheet` for a `bank`, `cash`, or `savings` account
- **THEN** the `Bills` tab is not shown and the existing `Overview`, `Activity`, and `Settings` tabs operate cleanly

### Requirement: Statement-Aware Pay Card Presets and Allocation Preview
`PayCardSheet` SHALL offer `Statement due`, `Minimum due`, `Total debt`, and `Custom` presets when opened for a card, disable unavailable presets cleanly, and preview which statement(s) and unbilled debt the repayment will reduce before confirmation.

#### Scenario: Selecting Statement due preset and previewing allocation
- **WHEN** a card has ₹12,000.00 remaining on its open statement (₹1,500.00 minimum due) and ₹15,500.00 total outstanding debt, and the user opens `PayCardSheet`
- **THEN** `Statement due` fills ₹12,000.00, `Minimum due` fills ₹1,500.00, `Total debt` fills ₹15,500.00, and the preview shows post-payment bank balance, post-payment card balance, statement reduction, and net-worth neutrality
