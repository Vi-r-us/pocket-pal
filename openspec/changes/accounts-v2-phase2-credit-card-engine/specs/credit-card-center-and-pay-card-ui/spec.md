# credit-card-center-and-pay-card-ui Specification

## Purpose

Defines the responsive Liquid Glass Phase 2 Credit Card Center, two-stage Pay Card flow, Credit-card Refund workflow, and Card Activity & Inspector updates across desktop, iPad, and iPhone in Midnight Emerald and Frosted Pearl without leaking deferred Phase 3 statement features.

## ADDED Requirements

### Requirement: Credit Card Center displays ledger-derived card debt, utilization, and available credit without fabricated bills
The Accounts page SHALL render a responsive Credit Card Center when credit-card accounts exist (and a calm prompt otherwise), presenting ledger-derived outstanding debt, credit limit, utilization bar (`0%` minimum when overpaid), estimated available credit, and Phase 2 actions without inventing statement due dates or bills.

#### Scenario: Inspecting card metrics across single, multiple, unlimited, and overpaid cards
- **WHEN** a user switches between credit cards, holds an overpaid card, or owns a card with no configured credit limit
- **THEN** outstanding debt, available credit, and utilization reflect authoritative backend ledger values accurately (`Not configured` when limit is unset, `0%` used with credit-balance badge when positive), balance privacy masks all monetary and utilization figures consistently, and no Phase 3 statement due/minimum due controls appear

### Requirement: Two-stage Pay Card workflow previews exact balance effects and submits idempotently
Activating `Pay card` from the Credit Card Center or Credit Card Inspector SHALL open a responsive two-stage payment modal or full-height mobile sheet allowing active same-currency bank/savings source selection, Custom or Full Outstanding presets, live before/after balance & net-worth preview (`Expense added: 0`), idempotency-key submission, and accessible error recovery.

#### Scenario: Reviewing and confirming a partial or full credit-card repayment across devices
- **WHEN** the user enters a valid partial or full outstanding payment on Desktop, iPad, or iPhone and advances to the review confirmation
- **THEN** the preview renders exact before-and-after bank balance, card debt reduction, and unchanged net position, excludes any `Pay minimum due` or `Pay statement balance` presets, prevents double-submission while pending, and invalidates Accounts, Transactions, and Budgets queries upon success

### Requirement: Card Refund and Credit Card Activity views distinguish purchases, refunds, and repayments clearly
Credit-card inspection and card activity views SHALL let users record purchases via the standard Expense flow, record merchant refunds via a dedicated Refund composer linked optionally to a prior purchase, filter real card movements cleanly, and preserve Midnight Emerald / Frosted Pearl visual fidelity.

#### Scenario: Filtering and inspecting grouped card activity without Phase 3 mock controls
- **WHEN** a user views Activity inside a credit-card inspector or filters Transactions by a credit card
- **THEN** purchases, merchant refunds (contra-expense), and linked repayments display clear distinct badges and signed effects, and no Phase 3 billing statements table, monthly cash-flow comparison chart, or prototype demo controls appear
