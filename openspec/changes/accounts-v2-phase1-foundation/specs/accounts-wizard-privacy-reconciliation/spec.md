# accounts-wizard-privacy-reconciliation Specification

## Purpose

Defines the three-step Create and Edit Account wizard across desktop, iPad, and mobile, currency-aware financial input handling and semantic transparency around opening balance and credit-card debt, the Balance Privacy display toggle, and accurate confirmation-guarded ledger reconciliation UX.

## ADDED Requirements

### Requirement: Cross-device three-step Create and Edit Account wizard preserves true stepped navigation and dirty guards
Creating or editing an account SHALL present a genuine three-step wizard (`Details`, `Financial setup`, `Review`) on desktop, iPad, and mobile bottom-sheet viewports, validating per step before advancing, locking account type during edits, and prompting before discarding unsaved edits.

#### Scenario: Mobile viewport steps cleanly through all three wizard stages
- **WHEN** a user opens Create Account or Edit Account on an iPhone viewport (`< 768px`)
- **THEN** the modal renders only the active step (`Details`, `Financial setup`, or `Review`) with step indicators, step-validated Next/Back navigation, currency selection constrained to supported currencies, and an unsaved-changes confirmation dialog whenever closing a modified form

### Requirement: Financial inputs honor currency minor exponents, negative opening balances, and transparent edit semantics
Monetary wizard inputs SHALL convert between major decimals and integer minor units using the selected currency's exact minor-unit exponent, permit valid negative opening balances consistent with backend rules, and clearly explain edit-mode opening balance shifts and credit-card debt conventions.

#### Scenario: Zero-decimal currency and negative opening balance handling
- **WHEN** the user configures an account in a zero-decimal currency (e.g. JPY) or enters a negative opening balance within valid bounds
- **THEN** minor-unit conversion scales by `10^minor_unit` without rounding corruption and preserves negative integer `opening_balance_minor` values on submission

#### Scenario: Editing an account opening balance displays ledger impact clearly
- **WHEN** the user edits an existing account and inspects or modifies its opening balance on Financial setup and Review
- **THEN** the wizard clearly informs the user that changing the opening balance adjusts the recorded current balance by the net opening-balance delta (`newOpening - oldOpening`) without rewriting existing transactions, and credit-card debt sign conventions remain transparent

### Requirement: Balance privacy toggle masks displayed monetary figures across Phase 1 surfaces
Users SHALL be able to toggle Balance Privacy from the Accounts header so displayed monetary amounts mask consistently across Overview KPIs, Asset Distribution, account cards, table rows, Inspector details, and wizard review totals without mutating underlying account records.

#### Scenario: Enabling balance privacy updates all visible amounts cleanly
- **WHEN** the user activates the Hide balances control in the Accounts header
- **THEN** numeric balance values across all visible Accounts surfaces display consistent masked placeholders with updated toggle state (`aria-pressed="true"`), while numeric sorting, filters, and API payloads remain unaffected

### Requirement: Ledger reconciliation uses accurate non-bank terminology and requires explicit confirmation
Reconciling one account or all active accounts SHALL use accurate "Reconcile balance" / "Reconcile balances" terminology, clearly state that PocketPal recalculates stored balances from opening balance plus recorded transactions without connecting to any bank, and require explicit confirmation before executing write requests.

#### Scenario: Confirming bulk or single-account ledger reconciliation
- **WHEN** the user selects Reconcile balances in the header or Reconcile balance inside Account Details
- **THEN** a confirmation dialog explains the ledger recalculation scope and lack of external bank connectivity, disables duplicate submission while the write request runs, refreshes Accounts and dependent views upon completion, and reports how many accounts were adjusted
