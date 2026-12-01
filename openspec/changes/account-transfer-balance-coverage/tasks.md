# Tasks

## 1. Isolated In-Memory Transfer Ledger Harness

- [ ] 1.1 Create `backend/tests/helpers/transferLedgerHarness.js` providing an isolated in-memory store for users, currencies, categories, accounts, FX rates, and transactions with transactional snapshot/rollback support and `Op.contains` / `paranoid` soft-delete simulation, verifying the helper loads cleanly in `node --test`.

## 2. Combined Account Balance Preservation Tests

- [ ] 2.1 Create `backend/tests/transfers-balance-preservation.test.js` covering multi-step sequential internal transfers (A→B, B→C, C→A), `allocate`-mode savings (`0` delta), and external transfers (`-amount`), verifying combined balance invariance after every operation via `npm test` in `backend/`.
- [ ] 2.2 Add tests in `backend/tests/transfers-balance-preservation.test.js` verifying internal transfer rejection cases (self-transfer, inactive source/destination account, cross-currency accounts, cross-user destination ownership, and invalid `amortization_months` / `allocate` combinations) leave all account balances untouched via `npm test` in `backend/`.
- [ ] 2.3 Add tests in `backend/tests/transfers-balance-preservation.test.js` verifying dual-leg soft-deletion initiated from both the primary leg and the mirror leg restores pre-transfer individual and combined balances, and verifying mid-transfer failures during creation or deletion roll back all partial balance changes via `npm test` in `backend/`.
- [ ] 2.4 Add tests in `backend/tests/transfers-balance-preservation.test.js` verifying direct mirror-leg edit rejection (`400`), `reconcileAllAccountBalances` parity after mixed transfers/allocations, and `fetchTransactionSummary` exclusion of mirror legs from `savings_minor` via `npm test` in `backend/`.

## 3. Regression Verification and Quality Checks

- [ ] 3.1 Confirm `backend/src/` and `frontend/src/` remain untouched (`git diff --name-only`) and verify `npm run lint` and `npm test` pass in `backend/` with zero warnings and zero test failures (preserving only the documented `it.todo` for the pre-existing `isInternalTransferSavings(metadata)` bug in `transaction.service.js`).

## Workflow follow-up

- Archive the `account-transfer-balance-coverage` change after implementation and acceptance are complete.
