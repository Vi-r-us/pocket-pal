# Design

## Context

See `proposal.md` for motivation. PocketPal's transfer implementation lives in:
- `backend/src/validators/transaction.validation.js` (Joi rules for `savings_mode`, `destination_account_id`, and `amortization_months` exclusions)
- `backend/src/utils/savingsTransaction.js` (metadata builders and leg/mode predicates)
- `backend/src/utils/accountBalance.js` (`getBalanceDelta`, `getBalanceDeltaFromTransaction`, `computeBalanceFromTransactions`)
- `backend/src/services/transaction.service.js` (`createSavingsAllocateTransaction`, `createSavingsExternalTransfer`, `createSavingsTransferPair`, `findLinkedTransferTransactions`, `updateTransaction`, `deleteTransaction`, `fetchTransactionSummary`)
- `backend/src/services/account.service.js` (`reconcileAccountBalance`, `reconcileAllAccountBalances`)

Current unit tests in `backend/tests/transactions-and-transfers.test.js` mock single method calls in isolation, which does not exercise multi-step stateful balance invariants, mirror-initiated deletes, or transaction rollback behavior. Additionally, this environment has no running local PostgreSQL instance on port 5432, and production data must never be used.

## Goals / Non-Goals

**Goals:**
- Provide deterministic, isolated automated tests in `backend/tests/` verifying combined account balance preservation across multi-step internal transfers, external transfers, allocate savings, mirror-leg deletions, rollback atomicity, validation rejections, summary totals, and reconciliation.
- Run under existing `npm test` (`node --test tests/*.test.js`) with zero new dependencies and zero real database dependencies.

**Non-Goals:**
- Modifying any financial business logic in `backend/src/` or `frontend/src/`.
- Requiring a live PostgreSQL instance for unit/invariant checks (live DB integration tests remain a separate future step when disposable Postgres is running).
- Fixing the observed `isInternalTransferSavings(metadata)` bug in `backend/src/services/transaction.service.js` lines 814 and 955 within this change (tracked explicitly as a documented regression finding/todo until business-logic changes are approved).

## Decisions

1. **Stateful in-memory ledger harness in `backend/tests/`**
   - *Decision:* Build a small in-memory account + transaction store inside `backend/tests/transfers-balance-preservation.test.js` (or a dedicated helper under `backend/tests/helpers/`) that mocks Sequelize `Account`, `Transaction`, `Category`, `Currency`, `FXRate`, `User`, `Log`, and `sequelize.transaction` with real transactional snapshot/rollback semantics.
   - *Rationale:* Stateless per-test mocks (`mock.method` returning fixed objects) cannot catch multi-step combined-balance drift, rollback leaks on mid-transfer errors, or parity between incremental `account.increment("balance_minor")` updates and full-ledger `reconcileAllAccountBalances` replay.
   - *Alternatives considered:*
     - Requiring live PostgreSQL (`TEST_DATABASE_URL`): rejected for this suite because no local Postgres server is running in this environment and unit invariants should run everywhere in CI and local sandboxes.
     - Adding `pg-mem` or `sqlite3`: rejected to preserve zero new npm dependencies.

2. **Keep existing business logic untouched and surface the primary-edit bug explicitly**
   - *Decision:* Do not edit `backend/src/services/transaction.service.js` or `backend/src/utils/savingsTransaction.js`. Document the `isInternalTransferSavings(metadata)` mismatch (`metadata` passed instead of `transaction` at lines 814 and 955) in `proposal.md`/`tasks.md` and keep the primary-leg edit guard test as an explicit `it.todo` until a follow-up fix is approved.
   - *Rationale:* Respects the explicit constraint *"Do not change financial business logic"* while preventing false confidence in primary-transfer edit protection.

3. **Keep `frontend/` UI untouched**
   - *Decision:* `frontend/src/features/transactions/components/CreateTransactionModal.tsx` already locks `destinationAccountId` (`isTransferLocked`) during edits; no frontend changes are required for combined-balance verification.

## Risks / Trade-offs

- [Mocked Sequelize queries vs. real PostgreSQL SQL execution] → Mocked `Op.contains` and `COALESCE(accounting_date, timestamp)` filters in the in-memory harness simulate Postgres semantics rather than executing Postgres SQL directly. Mitigation: keep live DB integration verification documented in `pocketpal-regression-qa` for environments with disposable Postgres (`docker-compose.yml` / CI Postgres service).
- [Pre-existing `isInternalTransferSavings(metadata)` bug in `transaction.service.js`] → Direct API `PATCH /transactions/:id` calls on primary internal transfers currently bypass `assertTransferEditableFields` and mirror timestamp sync. Mitigation: explicitly recorded in test `todo` and completion summary so the product owner can schedule a separate fix change.
