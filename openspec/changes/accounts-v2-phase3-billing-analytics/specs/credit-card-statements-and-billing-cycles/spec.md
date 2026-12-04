# Spec Delta: Credit Card Statements and Billing Cycles

## Purpose

Lets users manually record and manage credit-card issuer statements, separate billed dues from unbilled card activity, and detect ledger discrepancies without modifying account balances or transactions.

## ADDED Requirements

### Requirement: Manual Statement Recording for Credit Card Accounts
The system SHALL allow authenticated users to create manual statements exclusively for user-owned `credit_card` accounts with positive-or-zero integer minor amounts (`billed_amount_minor`, optional `minimum_due_minor`), optional `notes`, and valid cycle dates (`period_start <= period_end <= statement_date <= due_date`).

#### Scenario: Creating a statement on a credit card account
- **WHEN** an authenticated user submits valid cycle dates, `billed_amount_minor`, and optional `minimum_due_minor` for an owned `credit_card` account
- **THEN** the system persists the statement record in minor units using the account currency and returns HTTP 201 with derived billing and reconciliation fields

#### Scenario: Rejecting statement creation on non-credit-card accounts or invalid dates
- **WHEN** a user submits a statement for a `bank`, `savings`, or `cash` account, an unowned account, `minimum_due_minor > billed_amount_minor`, or `due_date < statement_date`
- **THEN** the system rejects the request with HTTP 400 (or 404 for unowned/missing accounts) and creates no statement record

### Requirement: Balance-Neutral Statement Lifecycle
Recording, editing, or deleting a credit-card statement SHALL NOT mutate `accounts.balance_minor`, create ledger `transactions`, or alter transaction category totals or monthly budget calculations.

#### Scenario: Account ledger balance unchanged after recording statement
- **WHEN** a user records, updates, or deletes a statement on a credit-card account with an existing ledger balance
- **THEN** `accounts.balance_minor` and all `transactions` rows remain bit-for-bit identical before and after the operation

#### Scenario: Deleting a statement preserves linked repayment transactions
- **WHEN** a user deletes a statement that already had partial repayment allocations
- **THEN** the system removes the statement and its allocation links inside an atomic transaction while leaving the linked repayment transactions and account balances intact

### Requirement: Non-Overlapping Billing Periods
The system SHALL prevent overlapping `[period_start, period_end]` date ranges across non-deleted statements belonging to the same `credit_card` account.

#### Scenario: Rejecting an overlapping statement period
- **WHEN** a user creates or edits a statement whose `[period_start, period_end]` overlaps any existing active statement on the same card
- **THEN** the system rejects the mutation with HTTP 409 and identifies the conflicting statement period

### Requirement: Transparent Ledger Discrepancy Check
When saving or viewing a statement, the system SHALL compute `ledger_cycle_net_minor` from card purchases minus refunds within `[period_start, period_end]` using `COALESCE(accounting_date, DATE(timestamp))`, persist/expose `discrepancy_minor`, and allow saving mismatched issuer amounts with an explicit `mismatch` status.

#### Scenario: Saving a statement with fees or timing differences
- **WHEN** PocketPal ledger net activity for the cycle is ₹10,000.00 and the user enters an issuer `billed_amount_minor` of ₹10,450.00
- **THEN** the system saves the statement successfully, reports `ledger_cycle_net_minor` = 1000000 and `discrepancy_minor` = 45000, and marks `reconciliation_status` as `mismatch`

#### Scenario: Re-checking discrepancy after historical transaction edits
- **WHEN** a user adds, edits, or deletes a purchase or refund inside an existing statement's `[period_start, period_end]`
- **THEN** subsequent statement queries reflect updated `ledger_cycle_net_minor`, `discrepancy_minor`, and `reconciliation_status` without mutating the issuer `billed_amount_minor`

### Requirement: Distinct Outstanding, Billed, and Unbilled Debt Metrics
The system SHALL expose separate values for Current Outstanding Debt (account ledger debt), Total Unpaid Billed Debt (sum of remaining balances across open statements), Latest Statement Remaining Due, and Unbilled Activity (post-latest-statement net ledger charges minus refunds, clamped to `>= 0`).

#### Scenario: November purchase billed in December while December spending remains unbilled
- **WHEN** a card has ₹12,000.00 of November 1–30 purchases billed on a closed November statement and ₹4,500.00 of December 1–10 purchases after that cycle
- **THEN** Current Outstanding Debt reports ₹16,500.00, Total Unpaid Billed Debt reports ₹12,000.00, and Unbilled Activity reports ₹4,500.00

#### Scenario: Overpayment credit or no recorded statements
- **WHEN** a card has no recorded statements or has overpayment credit (`balance_minor >= 0`)
- **THEN** Billed Debt reports 0, Unbilled Activity equals net card charges or 0 respectively, and `overpayment_credit_minor` reflects any positive card credit balance
