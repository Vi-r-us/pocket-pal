# Proposal

## Why

Phase 1 (`accounts-v2-phase1-foundation`) established PocketPal's Liquid Glass Accounts workspace and separated tracked assets from credit-card liabilities, yet credit cards remain passive metadata containers: users cannot pay off a credit card from a bank or savings account without misclassifying repayments as expenses or savings allocations, cannot record merchant refunds as true contra-expenses linked to card purchases without creating fake income or breaking reporting, cannot track live credit utilization and card activity inside a dedicated Credit Card Center, and non-savings transaction creates and edits still mutate `transactions` and `accounts.balance_minor` without an atomic database transaction or account-row locks.

Phase 2 (**Credit Card Transactions & Repayment Engine**) completes the core credit-card accounting engine, atomic ledger guarantees, linked internal-transfer repayment primitives, refund classification, and Liquid Glass Pay Card / Credit Card Center workflows required for accurate personal finance tracking—while deferring statement billing cycles, statement allocations, minimum dues, and historical balance-trend charts to Phase 3.

## What Changes

- **Atomic Multi-Record Ledger & Concurrency Foundations (`atomic-ledger-and-balance-integrity`)**:
  - Wrap single-row `createTransaction` and `updateTransaction` mutations inside `sequelize.transaction(...)` with deterministic ascending `account_id` `LOCK.UPDATE` row locks matching transfers and account reconciliation, eliminating lost updates under concurrent writes.
  - Introduce a durable database-backed `idempotency_keys` table keyed by `(user_id, operation, idempotency_key)` with canonical request-hash verification so duplicate or concurrent network retries on repayments/refunds either return the committed result idempotently or fail cleanly with `409 Conflict` without creating duplicate financial legs.
- **Explicit Credit-Card Balance, Purchase & Refund Accounting (`credit-card-purchases-and-refunds`)**:
  - Codify one authoritative ledger convention in `accounts.balance_minor`: `0` = no debt, negative balance = outstanding liability (`Math.max(0, -balance_minor)`), positive balance = credit overpayment. Purchases (`expense`) subtract from `balance_minor`; repayments and refunds add to `balance_minor`.
  - Preserve standard category/date/budget/FX rules for credit-card `expense` purchases without debiting any bank account.
  - Introduce `refund` (`type = "refund"`) with explicit `POST /api/v1/accounts/:id/refunds` support (and `accountBalance.js` `delta = +amount_minor`), allowing full or cumulative-capped partial refunds optionally linked to an original `expense` transaction on the same card, acting as a **contra-expense** in transaction summaries and monthly budgets rather than fake `income` or ambiguous negative amounts, with safe credit-overpayment handling when a refund follows a repayment.
- **Linked Credit-Card Repayment Engine & Schema/Reporting Parity (`credit-card-repayment-engine`)**:
  - Adopt **Option A (generalized internal-transfer pair in `transactions`) + dedicated server endpoint (`POST /api/v1/accounts/:id/repayments`)** rather than a parallel repayment ledger table or fake categories:
    - Additive, rollback-safe migration making `transactions.category_id` nullable with a `CHECK ((type = 'transfer') OR (category_id IS NOT NULL))` constraint, optional `transfer_group_id UUID`, and the `idempotency_keys` table.
    - Every repayment atomically writes two linked `transactions` rows (`type = "transfer"`, `source = "transfer"`, `category_id = null`, server-stamped `metadata.transfer_kind = "credit_card_repayment"`): an outflow leg on the owned active same-currency bank/savings account (`-amount_minor`) and a debt-reduction inflow leg on the owned active `credit_card` account (`+amount_minor`).
    - Enforce active ownership, same-currency constraint, sufficient source funds, default overpayment protection (with explicit opt-in override path), linked-group deletion/bulk-deletion atomicity, independent financial-edit locks, bulk category rejection, accurate CSV export descriptions, and strict exclusion of repayments from income, expense, savings, and budget totals.
- **Credit Card Center, Pay Card, Refund & Activity UI (`credit-card-center-and-pay-card-ui`)**:
  - Match the Phase 2 sections of [`design/account page/pocketpal-accounts-liquid-glass-v2.html`](../../../design/account%20page/pocketpal-accounts-liquid-glass-v2.html) across Desktop, iPad, and iPhone in Midnight Emerald and Frosted Pearl: Credit Card Center (`Credit card selector`, live `Outstanding debt`, `Credit limit`, `Utilization %`, `Estimated available credit`, `Pay card`, `Add purchase`, `Refund`), extended Credit Card Inspector Overview & Activity views (`Purchases`, `Refunds`, `Repayments`), responsive two-stage `Pay Card` drawer/sheet (Custom & Full Current Outstanding presets only—explicitly excluding Phase 3 statement due/minimum due; live before/after account & net-position review preview), and Balance Privacy masking parity.
- **Explicit Exclusions (Deferred to Phase 3 or Out of Scope)**:
  - **Deferred to Phase 3**: Issued statements, statement generation, billed vs unbilled breakdown, minimum due, due-date commitments ribbon, statement-to-repayment allocation, `Monthly flow` spending-vs-repayment chart, and `Balance history` / `Things worth a look` analytics.
  - **Excluded from Release**: AI/LLM features, bank connectivity, statement OCR/matching, third-party card feeds, interest/credit-score/rewards prediction, and studio demo controls.

## Capabilities

### New Capabilities
- `atomic-ledger-and-balance-integrity`: Atomic transactional writes with deterministic ascending `LOCK.UPDATE` account locking, server-enforced positive amount constraints, and persistent idempotency key deduplication across financial mutations.
- `credit-card-purchases-and-refunds`: Authoritative signed card balance convention, purchase accounting on credit-card accounts, and explicit linked merchant `refund` contra-expense processing with cumulative caps and overpayment handling.
- `credit-card-repayment-engine`: Paired `type = "transfer"` credit-card repayment primitive backed by additive nullable `category_id` schema constraints, linked-group lifecycle locks/reversals, CSV/bulk safeguards, and zero double-counting across reporting and budgets.
- `credit-card-center-and-pay-card-ui`: Responsive Liquid Glass Credit Card Center, Credit Card Activity & Refund flows, and two-stage Pay Card workflow with live balance-impact previews and Balance Privacy support.

### Modified Capabilities
- None against `openspec/specs/*` (`transactions-inspector-and-forms` and `transactions-bulk-actions` remain intact and backward-compatible; transfer/repayment protections extend existing linked-transfer group conventions cleanly).

## Impact

- **Database Migration (pending explicit approval)**:
  - Additive CommonJS Sequelize migration adding `idempotency_keys`, nullable `category_id` (`CHECK (type = 'transfer' OR category_id IS NOT NULL)`), and indexed nullable `transfer_group_id UUID` on `transactions`. Zero existing-row mutation or silent balance reinterpretation.
- **Backend**:
  - `backend/src/constants/constants.js` (`transfer`, `refund` transaction types)
  - `backend/src/models/` (`transaction.model.js`, new `idempotencyKey.model.js`, `index.js`)
  - `backend/src/utils/accountBalance.js`, `backend/src/utils/savingsTransaction.js`, `backend/src/utils/transactionCsv.js`
  - `backend/src/services/account.service.js`, `transaction.service.js`, `budget.service.js`
  - `backend/src/validators/`, `backend/src/controllers/`, `backend/src/routes/` (`account.*`, `transaction.*`)
  - `backend/tests/` (service, controller, concurrency/idempotency, reporting, and Nov–Dec ₹20k/₹5k/₹3k acceptance regression tests)
- **Frontend**:
  - `frontend/src/types/account.ts`, `frontend/src/types/transaction.ts`
  - `frontend/src/features/accounts/` (`utils/`, `components/CreditCardCenter.tsx`, `PayCardSheet.tsx`, `CardRefundModal.tsx`, `AccountInspectorSheet.tsx` activity/summary extensions)
  - `frontend/src/features/transactions/` (`presentation.ts`, `transactionForm.ts`, `bulkSelection.ts`, `CreateTransactionModal.tsx`, `TransactionsFiltersSheet.tsx`, `TransactionInspectorDetails.tsx`)
  - `frontend/src/pages/AccountsPage.tsx`, `frontend/src/pages/TransactionsPage.tsx`
  - `frontend/tests/` (unit tests for credit math, Pay Card validation, refund sign/contra-expense display, privacy masking, and grouped transfer handling)
- **Visual Design Reference**: [`design/account page/pocketpal-accounts-liquid-glass-v2.html`](../../../design/account%20page/pocketpal-accounts-liquid-glass-v2.html) (verified local workspace substitute for prompt's `design/pocketpal-accounts-v2.html`).
