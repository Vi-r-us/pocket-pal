# Spec Delta: Statement Repayment Allocation

## Purpose

Defines deterministic allocation of linked Phase 2 credit-card repayments to manually recorded statements, tracking partial, minimum, and multi-statement carry-forward dues with atomic reversal on repayment deletion.

## ADDED Requirements

### Requirement: Deterministic Repayment Allocation Policy
When recording a Phase 2 credit-card repayment, the system SHALL persist explicit allocation rows (`credit_card_statement_allocations`) defaulting to `auto_oldest` (`due_date ASC, statement_date ASC, statement_id ASC`) across open statements, while supporting explicit single-statement targeting via `statement_id`.

#### Scenario: Multi-statement carry-forward oldest-due-first allocation
- **WHEN** Statement A (due Nov 25, remaining ₹5,000.00) and Statement B (due Dec 25, remaining ₹7,000.00) are unpaid and the user makes an ₹8,000.00 repayment with default `auto_oldest`
- **THEN** the system allocates ₹5,000.00 to Statement A (marking it `paid`) and ₹3,000.00 to Statement B (leaving ₹4,000.00 remaining, marked `partial` or `overdue`)

#### Scenario: Explicit single-statement allocation target
- **WHEN** the user passes `allocation_mode: "statement"` with a valid owned unpaid `statement_id` on the same card
- **THEN** the system allocates up to that statement's remaining due first and cascades any excess per `auto_oldest` (or unallocated unbilled reduction if no other unpaid statements exist)

### Requirement: Minimum Due and Remaining Balance Tracking
The system SHALL compute each statement's `paid_amount_minor`, `remaining_amount_minor = GREATEST(0, billed_amount_minor - paid_amount_minor)`, `minimum_due_remaining_minor = GREATEST(0, COALESCE(minimum_due_minor, 0) - paid_amount_minor)`, and derived lifecycle status (`unpaid`, `partial`, `paid`, `overdue`).

#### Scenario: Partial repayment satisfies minimum due while keeping statement open
- **WHEN** a statement has `billed_amount_minor` = ₹20,000.00, `minimum_due_minor` = ₹2,000.00, and the user pays ₹2,500.00 before the due date
- **THEN** `paid_amount_minor` equals ₹2,500.00, `remaining_amount_minor` equals ₹17,500.00, `minimum_due_remaining_minor` equals 0, and status becomes `partial` (not `overdue` while unpaid balance <= due date)

#### Scenario: Past-due unpaid or partial statement transitions to overdue
- **WHEN** a statement has `remaining_amount_minor > 0` and the reference date is strictly after `due_date`
- **THEN** the system derives its status as `overdue` and includes it in urgent upcoming/overdue due summaries

### Requirement: Unbilled Excess and Overpayment Handling
Repayment amounts exceeding all unpaid statement balances SHALL reduce unbilled card debt or increase `overpayment_credit_minor` (when `allow_overpayment` is true) without allocating more than any statement's `billed_amount_minor`.

#### Scenario: Repayment covering statement plus unbilled spending
- **WHEN** unpaid Statement A has ₹10,000.00 remaining, unbilled December purchases total ₹3,000.00, and the user repays ₹12,000.00
- **THEN** ₹10,000.00 allocates to Statement A (`paid`), Statement A's total allocated remains capped at ₹10,000.00, and the extra ₹2,000.00 reduces card ledger debt to ₹1,000.00

### Requirement: Atomic Reversal on Linked Repayment Deletion
When a Phase 2 linked credit-card repayment transfer pair is deleted (single or bulk delete), the system SHALL delete its `credit_card_statement_allocations` inside the same database transaction and recompute affected statement remaining balances and statuses.

#### Scenario: Reversing a repayment restores statement due amount
- **WHEN** a user deletes a ₹5,000.00 repayment transaction that had fully paid Statement A
- **THEN** the repayment pair's allocation row is removed atomically, both source and card account balances reverse cleanly, and Statement A returns to `unpaid` / `overdue` with ₹5,000.00 remaining

### Requirement: Concurrency and Over-Allocation Prevention
The system SHALL lock affected account and statement rows with row-level update locks during repayment creation and statement updates, rejecting statement edits that reduce `billed_amount_minor` below already allocated repayment totals with HTTP 409.

#### Scenario: Preventing statement edit below allocated payments
- **WHEN** Statement A has ₹6,000.00 allocated from repayments and the user attempts to edit `billed_amount_minor` to ₹4,000.00
- **THEN** the system rejects the update with HTTP 409 and explains that allocated payments exceed the new billed amount
