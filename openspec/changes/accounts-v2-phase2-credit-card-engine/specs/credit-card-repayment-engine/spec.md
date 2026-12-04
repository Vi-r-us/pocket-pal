# credit-card-repayment-engine Specification

## Purpose

Defines the paired internal-transfer credit-card repayment primitive backed by additive schema constraints, ownership and active-account guards, same-currency and overpayment rules, atomic linked-group lifecycle locks, and strict reporting and bulk-operation exclusions.

## ADDED Requirements

### Requirement: Linked credit-card repayments execute as atomic paired internal transfers without fake categories
Every credit-card repayment SHALL be recorded through the dedicated repayment endpoint as a paired group of two linked internal-transfer ledger records (`type = "transfer"`, `category_id = null`, distinct source outflow and card inflow roles sharing a server-generated `transfer_group_id`) rather than ordinary expenses, income, or savings allocations.

#### Scenario: Valid same-currency repayment from active bank or savings account updates both accounts
- **WHEN** an authenticated user repays a strictly positive same-currency amount from an owned active bank or savings account with sufficient balance toward an owned active credit-card account
- **THEN** both accounts adjust equally and opposite in one atomic transaction, net financial position remains unchanged, and monthly income, expense, budget spend, and savings contribution totals remain untouched

#### Scenario: Cross-user, inactive, cross-currency, insufficient-funds, or spoofed payloads are rejected
- **WHEN** a repayment targets another user's account, an inactive or incompatible account type, differing currencies, zero/negative amounts, or when generic `/transactions` payloads attempt to spoof internal repayment metadata
- **THEN** the server rejects the request (`400`/`403`/`404`) with clear validation errors and zero balance side effects

### Requirement: Accidental repayment overpayment is prevented unless explicitly permitted
Default credit-card repayments SHALL reject payment amounts exceeding current outstanding card liability (`Math.max(0, -balance_minor)`), while preserving an explicit opt-in flag when an intentional credit-balance payment is approved.

#### Scenario: Submitting payment above current outstanding card debt without override
- **WHEN** the user attempts a standard Pay Card submission exceeding current card debt (`allow_overpayment` false or omitted)
- **THEN** the backend rejects the request with an explicit validation message showing maximum current outstanding debt

### Requirement: Linked repayment groups enforce unified reversal, edit protection, bulk safeguards, and accurate exports
Deleting or bulk-deleting either leg of a credit-card repayment SHALL reverse both affected accounts atomically, while direct financial edits and bulk category reassignments targeting repayment legs MUST be rejected cleanly.

#### Scenario: Deleting, editing, bulk-updating categories, or exporting repayment transactions
- **WHEN** a user deletes one repayment transaction, selects repayment rows in Bulk Delete or Bulk Category Change, or exports Transactions CSV
- **THEN** single or bulk deletion automatically removes both linked legs and reverses bank and card balances equally once, financial-field edits and bulk category updates are rejected while non-financial memo edits remain safe, and CSV export labels repayment transfer context accurately without treating outflow as expense spend
