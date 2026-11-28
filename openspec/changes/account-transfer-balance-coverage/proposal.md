# Proposal

## Why

PocketPal models internal account transfers as a paired primary debit leg and mirror credit leg across two accounts, alongside external savings transfers (`-amount`) and allocate-only savings (`0` balance delta). While basic unit tests exist for single happy-path transfer creation and primary-leg deletion, there is no comprehensive automated verification proving that combined account balances remain invariant across multi-step transfers, mirror-leg deletions, failure rollbacks, validation boundaries, and balance reconciliation—especially given an observed defect where `transaction.service.js` passes raw `metadata` instead of `transaction` to `isInternalTransferSavings` during updates.

## What Changes

- Investigate and formally specify existing account transfer and combined-balance preservation invariants across creation, validation, deletion, reconciliation, and summary reporting—without altering any financial business logic.
- Expand isolated automated test coverage in `backend/tests/` (using Node's built-in `node:test` and `node:assert/strict` with zero new dependencies) to verify combined balance preservation across:
  - Sequential multi-account internal transfers, external transfers, and allocate-mode savings
  - Deletion initiated from either the primary leg or the mirror leg
  - Transaction rollback / atomicity on simulated mid-transfer creation or deletion failures
  - Transfer validation boundaries (inactive accounts, currency mismatch, same-account transfer, cross-user destination ownership)
  - Reconciliation parity (`computeBalanceFromTransactions` and `reconcileAllAccountBalances`) and summary non-double-counting (`isPrimarySavingsContribution`)
  - Documented regression tracking for the pre-existing `isInternalTransferSavings(metadata)` call-site bug in `transaction.service.js` (keeping financial business logic untouched)

## Capabilities

### New Capabilities
- `account-transfers`: Codifies existing internal/external/allocate savings transfer semantics, combined account balance preservation invariants, validation boundaries, dual-leg deletion, reconciliation parity, and automated test coverage requirements.

### Modified Capabilities
<!-- None: no existing specs exist in openspec/specs/ and no financial business logic is being changed. -->

## Impact

- **Test files (planned upon approval):** `backend/tests/` (new `transfers-balance-preservation.test.js` or expanded transfer test suite; zero changes to `backend/src/` or `frontend/src/`).
- **Financial business logic:** Unchanged (`backend/src/services/transaction.service.js`, `backend/src/services/account.service.js`, `backend/src/utils/accountBalance.js`, and `backend/src/utils/savingsTransaction.js` are read-only in this change).
- **Dependencies & DB:** Zero new npm packages; all tests run against isolated in-memory mocks and test fixtures, never production data.
