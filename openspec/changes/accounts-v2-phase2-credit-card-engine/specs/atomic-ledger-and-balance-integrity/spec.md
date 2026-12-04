# atomic-ledger-and-balance-integrity Specification

## Purpose

Defines database transaction atomicity, deterministic account row locking, server-enforced positive amount constraints, ledger reconciliation parity, and durable idempotency guarantees across all Phase 2 financial write operations.

## ADDED Requirements

### Requirement: Financial writes and balance mutations execute atomically with deterministic account locking
Every transaction create, update, credit-card purchase, refund, repayment, and linked-group reversal SHALL update transaction records and affected account balances within one atomic database transaction while acquiring exclusive locks on affected accounts in ascending account identifier order.

#### Scenario: Concurrent paired account mutations serialize without lost balance updates
- **WHEN** two concurrent operations modify the same source or credit-card account balance
- **THEN** exclusive row locks acquired in ascending account identifier order serialize the updates, preserving the exact sum of all committed deltas with zero deadlocks or lost balance updates

#### Scenario: Partial failure inside a multi-record ledger operation rolls back completely
- **WHEN** creating or reversing a repayment pair fails after modifying the source account balance and before committing the destination leg
- **THEN** the database transaction rolls back completely, leaving zero orphaned transaction rows and zero balance mutation on either account

### Requirement: Persistent idempotency keys deduplicate retries and reject conflicting payloads
Repayment and refund mutation endpoints SHALL enforce a user-scoped, operation-scoped idempotency key alongside a canonical request digest stored in persistent database state rather than relying on client button state alone.

#### Scenario: Duplicate repayment submission with identical key and payload replays safely
- **WHEN** a client retries an already committed repayment request using the same idempotency key and identical request parameters
- **THEN** the server returns the original committed repayment result without creating duplicate ledger rows or adjusting either account balance a second time

#### Scenario: Idempotency key reused with mismatched payload or concurrent in-flight collision fails cleanly
- **WHEN** a client submits a different amount or target account under a previously used idempotency key, or two requests collide simultaneously on the same new key
- **THEN** the server rejects the conflicting request (`409 Conflict`) without altering balances or transaction history

### Requirement: Balance reconciliation reproduces stored account balances identically
Running account balance reconciliation across bank, savings, cash, or credit-card accounts SHALL recalculate the exact stored `balance_minor` from `opening_balance_minor` plus all committed transaction balance deltas without altering historical transactions or doubling transfers.

#### Scenario: Credit-card and funding-bank reconciliation preserves exact ledger state
- **WHEN** account reconciliation runs after recorded purchases, refunds, and linked repayments
- **THEN** recalculated balances match the stored signed balances on both the funding bank/savings account and the credit-card account with zero unexplained drift
