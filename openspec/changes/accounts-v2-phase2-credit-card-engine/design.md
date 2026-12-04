## Context

PocketPal's Accounts Liquid Glass v2 Phase 1 (`accounts-v2-phase1-foundation`) establishes the visual shell, account metadata (including `credit_limit_minor`, `statement_day`, `due_day`, `credit_card` account type, and active/inactive account filtering), and Overview / Management surfaces, while intentionally deferring credit-card purchase recording, refund/reversal flows, linked bank/savings-to-card repayments, atomic ledger concurrency hardening, and Credit Card Center UI wiring to Phase 2 (`accounts-v2-phase2-credit-card-engine`). Phase 3 will later add statement cycles, billing periods, due reminders, and installment/analytics extensions on top of Phase 2's ledger foundation.

### Current Codebase Findings

Inspection of the current `backend/` and `frontend/` sources establishes the exact baseline constraints Phase 2 must address:

1. **Account & Balance Convention**:
   - `backend/src/constants/constants.js:9-19` defines `VALID_ACCOUNT_TYPES = ["bank", "cash", "savings", "credit_card"]`, `VALID_TRANSACTION_TYPES = ["income", "expense", "savings"]`, `VALID_TRANSACTION_TYPE_INPUTS = [...VALID_TRANSACTION_TYPES, "deposit", "withdrawal"]`, and `VALID_TRANSACTION_SOURCES = ["manual", "recurring", "transfer", "external"]`.
   - `backend/src/utils/accountBalance.js:9-42` computes signed deltas (`expense -> -amount`, `income -> +amount`, `savings allocate -> 0`, `savings transfer -> mirror ? +amount : -amount`) and derives `computeBalanceFromTransactions`.
   - Phase 1 uses signed `balance_minor` on `accounts` (`0` = paid in full, `< 0` = outstanding debt, `> 0` = credit balance/overpayment).

2. **Non-Atomic Single Mutations & Missing Row Locks**:
   - `backend/src/services/transaction.service.js:330-432` (`createSavingsTransferPair`) wraps paired savings transfers in `sequelize.transaction`, yet increments account balances without `LOCK.UPDATE`.
   - `backend/src/services/transaction.service.js:577-596` (`createTransaction`) creates the `Transaction` row and updates `Account.balance_minor` **outside a database transaction** and without locking the account row.
   - `backend/src/services/transaction.service.js:877-1019` (`updateTransaction`) applies balance deltas **outside a database transaction** and without row locks.
   - `backend/src/services/transaction.service.js:1024-1060` (`deleteTransaction`) and `backend/src/services/transaction.service.js:1333-1395` (`bulkDeleteTransactions`) use `sequelize.transaction` and resolve paired rows via `findLinkedTransactions` (`lines 210-231`), though `applyBalanceDelta` does not take explicit `LOCK.UPDATE` locks on affected accounts before recalculating/updating.

3. **Schema Constraints for Paired Transfers**:
   - `backend/src/migrations/20250314120000-initial-schema.cjs:112-123` creates `transactions.type` as `VARCHAR(20) NOT NULL` (not a strict PostgreSQL ENUM, so `type: "transfer"` and `type: "refund"` require no Postgres ENUM alternation), `transactions.source` as `transaction_source_enum` (already includes `'transfer'`), and `transactions.category_id` as `INTEGER NOT NULL REFERENCES categories(category_id)`.
   - `backend/src/models/transaction.model.js:14-63` likewise marks `category_id` `allowNull: false` and restricts `type` to `VALID_TRANSACTION_TYPE_INPUTS`.

4. **Budget, Goal, Summary, CSV & DTO Consumers**:
   - `backend/src/services/budget.service.js:34-40` (`normalizeBudgetType`) currently returns `"income"` for `"income"`, `"savings"` for `"savings"`, and falls back to `"expense"` for anything else! Without explicit `refund` and `transfer` handling in `normalizeBudgetTransactions` (`lines 484-506`), card repayments (`type: "transfer"`) would be misclassified as expenses and refunds (`type: "refund"`) would **add** to expenses instead of acting as contra-expense reductions.
   - `backend/src/services/transaction.service.js:755-813` (`fetchTransactionSummary`) aggregates `income_minor`, `expense_minor`, `savings_minor`, and `net_cash_flow_minor`.
   - `backend/src/services/transaction.service.js:606` (`accountInclude`) currently loads `["account_id", "name", "currency_code"]` without `"type"`, forcing UI surfaces to infer or extra-fetch whether a transaction occurred on a credit card.
   - `backend/src/utils/transactionCsv.js` formats signed amounts (`-` only for `"expense"`) and transfer labels only for `savings_mode === "transfer"`.
   - `backend/src/validators/transaction.validation.js` validates `amount_minor` as an integer without strictly requiring `.positive()` across all endpoints.

5. **Visual Reference Discrepancy Note**:
   - `design/pocketpal-accounts-v2.html` is not present in the workspace; `design/account page/pocketpal-accounts-liquid-glass-v2.html` is the verified Phase 1/2/3 Accounts v2 HTML reference containing the Credit Card Center layout (`.credit-grid`, `.credit-card-main`, `.credit-metrics`, `.credit-creditline`, `.credit-actions`), Pay Card sheet (`.cc-sheet`, `.payment-figures`, `.payment-preview`), Card Purchase / Refund modal (`.cc-kind-tabs`), and Credit Card Activity inspector filters (`.cc-activity-filters`, `.activity-item`). Phase 2 implements the Credit Card Center, Pay Card sheet, Card Purchase/Refund modal, and Credit Card Activity inspector filter without pulling in Phase 3 statement-cycle billing or installment features.

## Goals / Non-Goals

**Goals:**
- Enforce atomic PostgreSQL transaction boundaries and deterministic ascending `LOCK.UPDATE` row locking across all account-mutating transaction workflows (standard create/edit/delete/bulk-delete, card purchases, card refunds, and card repayments).
- Preserve signed card `balance_minor` semantics (`0` paid in full, `< 0` debt, `> 0` overpayment/credit balance) and expose consistent derived credit-card metrics (`outstanding_debt_minor`, `overpayment_credit_minor`, `credit_limit_minor`, `available_credit_minor`, `utilization_pct`).
- Support explicit credit-card `expense` purchases, explicit contra-expense `refund` transactions, and paired atomic `transfer` repayments from owned active `bank` or `savings` accounts.
- Enforce PostgreSQL-backed idempotency (`idempotency_keys` table) on repayment and refund endpoints with request-hash conflict detection (`409 Conflict`).
- Keep budgets, monthly summaries, goals, bulk category/delete actions, CSV exports, and account/transaction UI views financially reconciled and consistent.
- Deliver the responsive Midnight Emerald & Frosted Pearl Phase 2 Credit Card Center UI (desktop, iPad, iPhone) matching the verified mockup.

**Non-Goals:**
- Billing statement generation, minimum due computation, statement closing cutoffs, grace-period interest, EMI/installments, or Phase 3 analytics.
- Cross-currency credit-card repayments (`source.currency_code !== card.currency_code` is rejected in Phase 2 rather than introducing unapproved FX settlement spreads on debt).
- Allowing generic `POST /api/v1/transactions` or CSV/JSON imports to forge raw `type: "transfer"` rows or reserved server repayment/refund metadata keys.
- Retroactively removing or editing Phase 1's existing account schemas or unrelated UI pages (`/dashboard` remains untouched by live telemetry).

## Decisions

### 1. Signed Card Balance & Derived Credit Metrics

- **Ledger Representation**: Credit-card `accounts.balance_minor` remains a signed minor-unit integer so `computeBalanceFromTransactions(account, transactions)` works uniformly across all account types:
  - Expense (`type: "expense"`) on `credit_card`: `delta = -amount_minor` (increases debt; `0 -> -2000000`).
  - Refund (`type: "refund"`) on `credit_card`: `delta = +amount_minor` (decreases debt, or pushes `balance_minor > 0` for post-repayment credit balance).
  - Repayment inflow leg (`type: "transfer"`, `transfer_leg: "mirror"` / `transfer_role: "repayment_inflow"`): `delta = +amount_minor` (decreases debt on card while paired source leg applies `-amount_minor` on `bank`/`savings`).
  - Generic `income` on `credit_card`: rejected cleanly (cashback/reversals use dedicated `refund` on the card or income on a bank account). Generic `savings` on `credit_card` or selecting a `credit_card` as a savings transfer destination is rejected cleanly.
- **Canonical Derived Card Metrics Helper** (shared backend domain helper + mirrored typed formatter on frontend):
  - `outstanding_debt_minor = Math.max(0, -balance_minor)`
  - `overpayment_credit_minor = Math.max(0, balance_minor)`
  - `utilization_pct = credit_limit_minor > 0 ? Number(Math.min(Math.max((outstanding_debt_minor / credit_limit_minor) * 100, 0), 9999.99).toFixed(2)) : null` (always `0` when `balance_minor >= 0`; can exceed `100%` if over-limit charges occur; `null` when no limit is configured).
  - `available_credit_minor = credit_limit_minor !== null && credit_limit_minor > 0 ? Math.max(0, credit_limit_minor + balance_minor) : null` (so overpayment `> 0` increases available headroom above limit or reduces debt cleanly while clamping at `0` when over-limit).
- **Rationale**: Keeping a single signed balance sign convention prevents dual-sign bugs between net-worth rollups (`sum(accounts.balance_minor)`), debt summaries (`sum(outstanding_debt_minor)`), and transaction-replay reconciliation tests.

### 2. Repayment Architecture: Option A (Generalized Paired Internal Transfer in `transactions`)

- **Decision**: Adopt **Option A** — model credit-card repayments as a linked two-row pair in `transactions` via dedicated endpoint `POST /api/v1/accounts/:id/repayments`, rather than **Option B** (a separate `credit_card_repayments` table excluded from `transactions`).
- **Option Comparison**:
  - *Option A (Selected)*: Preserves `transactions` as the single source of truth for `computeBalanceFromTransactions`, unified account activity feeds, atomic cascade delete/reversal (`findLinkedTransactions`), CSV export, and audit trails. Only requires allowing nullable `category_id` when `type === "transfer"` (enforced by a DB `CHECK` constraint).
  - *Option B (Rejected)*: Would split ledger mutations across two tables, breaking `computeBalanceFromTransactions`, complicating activity timelines and CSV exports, and risking drift between `accounts.balance_minor` and transaction sums.
- **Paired Transfer Structure**:
  1. **Source Outflow Leg** (`source_account_id` in `{bank, savings}`): `type = "transfer"`, `source = "transfer"`, `category_id = null`, `amount_minor = amount`, balance delta `-amount_minor`, `transfer_group_id = <uuid>`, `metadata`:
     ```json
     {
       "transfer_kind": "credit_card_repayment",
       "transfer_leg": "primary",
       "transfer_role": "repayment_outflow",
       "transfer_group_id": "<uuid>",
       "source_account_id": 10,
       "destination_account_id": 25,
       "idempotency_key": "<optional-client-key>"
     }
     ```
  2. **Card Inflow Leg** (`destination_account_id` in `{credit_card}`): `type = "transfer"`, `source = "transfer"`, `category_id = null`, `amount_minor = amount`, balance delta `+amount_minor`, `transfer_group_id = <uuid>`, `metadata`:
     ```json
     {
       "transfer_kind": "credit_card_repayment",
       "transfer_leg": "mirror",
       "transfer_role": "repayment_inflow",
       "transfer_group_id": "<uuid>",
       "primary_transaction_id": 901,
       "source_account_id": 10,
       "destination_account_id": 25
     }
     ```
- **Ten Invariants Enforced on Every Repayment**:
  1. Target card exists, belongs to `req.user.user_id`, has `type === "credit_card"`, and is active (`is_archived === false`, `status !== "closed"`).
  2. Source account exists, belongs to `req.user.user_id`, has `type` in `["bank", "savings"]`, and is active (never `credit_card` or `cash` unless explicitly bank/savings per Phase 2 scope).
  3. `source_account_id !== card_account_id`.
  4. Strict same currency (`source.currency_code === card.currency_code`).
  5. Positive integer `amount_minor > 0`.
  6. Sufficient funds on source account (`source.balance_minor >= amount_minor`), evaluated under `LOCK.UPDATE`.
  7. Accidental overpayment guard: `amount_minor <= outstanding_debt_minor` (which also rejects repayment when `outstanding_debt_minor === 0`) unless `allow_overpayment === true` is explicitly passed by client confirmation.
  8. Both legs created atomically inside one `sequelize.transaction` with accounts locked in ascending `account_id` order.
  9. `category_id = null` and `type = "transfer"` do **not** increment `expense`, `income`, or `savings` totals in budgets, goals, or `fetchTransactionSummary`.
  10. Deleting either leg cleanly deletes both legs atomically, checks neither resulting account balance becomes invalid on reversal if applicable (repayment reversal restores source `balance_minor` `+amount` and card `balance_minor` `-amount`, guarded by `LOCK.UPDATE`), and blocks standalone partial edits on `account_id`, `amount_minor`, `currency`, `type`, or `category_id`. Note-only/description edits on the primary outflow leg sync cleanly or remain restricted to safe descriptive fields.

### 3. Explicit Credit-Card Refund Accounting (`type: "refund"`)

- **Decision**: Support refunds via dedicated `POST /api/v1/accounts/:id/refunds` (and allow controlled editing/deletion via atomic transaction service paths), storing `type = "refund"` with `amount_minor > 0`, valid `expense` `category_id` (inherited automatically when `original_transaction_id` is supplied, or validated against user/shared `expense` category), and `currency_code === card.currency_code`.
- **Contra-Expense Semantics**:
  - Account ledger delta: `getBalanceDelta("refund", amount_minor) = +amount_minor` (reduces debt; if debt was already repaid in full or partially, pushes `balance_minor > 0` cleanly as a card credit balance).
  - `fetchTransactionSummary`: subtracts converted refund `amount_base_minor` from `expense_minor`, leaves `income_minor` and `savings_minor` untouched, and updates `net_cash_flow_minor = income_minor - expense_minor`.
  - `budget.service.js`: `normalizeBudgetType` explicitly maps `"refund"` -> `"refund"` and `"transfer"` -> `"transfer"` (removing the implicit `else -> "expense"` catch-all). `loadAndAggregateBudgetMonth` ignores `"transfer"` rows completely and subtracts `"refund"` `convertedMinor` from both the category actual spend and total month expenses (allowing negative net category spend only if refunds exceed spend in that month, or handled consistently with UI presentation rules).
- **Linked Purchase Reversal & Double-Refund Guard**:
  - When `original_transaction_id` (alias `refund_of_transaction_id`) is provided:
    1. Lock card account and query original transaction (`type === "expense"`, `account_id === card.account_id`, `user_id === req.user.user_id`, `deleted_at IS NULL`).
    2. Reject refunds linked to amortized purchases (`metadata.amortization` present) in Phase 2 with `400 Bad Request` and an explicit message directing the user to delete/adjust the amortized schedule cleanly rather than corrupting derived monthly slices.
    3. Compute `already_refunded_minor = SUM(amount_minor)` across active `type === "refund"` rows referencing `original_transaction_id` inside the DB transaction.
    4. Enforce `already_refunded_minor + amount_minor <= original_tx.amount_minor`; reject excess with `422 Unprocessable Entity`.
    5. Verify currency consistency and stamp `metadata.refund_of_transaction_id = original_tx.transaction_id`.
- **Unlinked Card Refund**: Permitted when merchant refund is posted without a tracked original transaction, requiring a user-owned/default `expense` `category_id` and recording `metadata.refund_mode = "standalone"`.

### 4. Minimal Additive Migration & Explicit Approval Boundary

- **Migration File**: Add one additive CommonJS Sequelize migration under `backend/src/migrations/` (with tested `up` and `down` methods) — **execution in DB remains gated by explicit Product Owner approval per `AGENTS.md`**:
  1. `transactions.category_id`: `ALTER TABLE transactions ALTER COLUMN category_id DROP NOT NULL;` plus table check constraint `chk_transactions_category_required_unless_transfer`: `CHECK (type = 'transfer' OR category_id IS NOT NULL)`. (`down` verifies no `NULL category_id` rows exist or cleans test fixture before restoring `NOT NULL`.)
  2. `transactions.transfer_group_id`: add nullable `UUID` column `transfer_group_id` + partial index `idx_transactions_user_transfer_group (user_id, transfer_group_id) WHERE transfer_group_id IS NOT NULL AND deleted_at IS NULL` so linked leg lookup and pair reconciliation do not depend solely on unindexed JSONB scans (backfill any existing savings `metadata->>'transfer_group_id'` rows safely).
  3. `idempotency_keys` table:
     - `id SERIAL PRIMARY KEY`
     - `user_id INTEGER NOT NULL REFERENCES users(user_id) ON DELETE CASCADE`
     - `operation VARCHAR(64) NOT NULL` (e.g. `"credit_card_repayment"`, `"credit_card_refund"`)
     - `idempotency_key VARCHAR(128) NOT NULL`
     - `request_hash CHAR(64) NOT NULL` (SHA-256 of canonicalized request payload + target route params)
     - `transfer_group_id UUID NULL`
     - `response_status INTEGER NOT NULL`
     - `response_payload JSONB NOT NULL`
     - `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`
     - `UNIQUE CONSTRAINT uq_idempotency_user_op_key (user_id, operation, idempotency_key)`

### 5. Atomicity, Concurrency & PostgreSQL Idempotency Design

- **Ascending Lock Ordering (`LOCK.UPDATE`)**:
  - Add `lockAccountsForUpdate(userId, accountIds, transaction)` utility in `backend/src/services/transaction.service.js`: deduplicates and numerically sorts `accountIds` (`[...new Set(accountIds)].sort((a, b) => a - b)`), executes `Account.findAll({ where: { user_id, account_id }, order: [['account_id', 'ASC']], transaction, lock: transaction.LOCK.UPDATE })`, and verifies every requested account exists and is owned.
  - Because every write workflow acquires account locks in identical ascending `account_id` order, concurrent overlapping transfers/repayments/purchases (`A -> B` and `B -> A`, or concurrent payment + purchase on the same card) serialize deterministically without deadlocks.
- **Standardizing `createTransaction` & `updateTransaction`**:
  - Pre-resolve any external FX lookup (`getExchangeRate` / `convertToBaseMinor`) **before** starting `sequelize.transaction` so slow or retrying HTTP FX lookups never hold PostgreSQL row locks! Only re-verify non-FX invariant checks (`LOCK.UPDATE` account balance / ownership) inside the transaction.
  - Refactor `createTransaction`, `updateTransaction`, `deleteTransaction`, `bulkDeleteTransactions`, and `createSavingsTransferPair` to lock affected `Account` rows via `lockAccountsForUpdate` inside `sequelize.transaction`.
  - On single-row `updateTransaction` where `account_id` changes from `oldAccountId` to `newAccountId`, lock both accounts in ascending order (`[oldAccountId, newAccountId]`), apply `-oldDelta` to `oldAccount` and `+newDelta` to `newAccount`, and validate currency & balance invariants.
- **Race-Safe Idempotency Protocol**:
  - Client passes `Idempotency-Key` header (also accepted via body fallback `idempotency_key` if normalized cleanly; header takes precedence, validated `1..128` printable ASCII chars).
  - **Key Absence**: Proceeds normally as non-idempotent request (or frontend auto-generates a per-submission UUID key cleanly so double-clicks / network retries in the UI are always protected!).
  - **Key Present**: Inside `sequelize.transaction`, execute an idempotent reserve/check flow using `uq_idempotency_user_op_key`:
    - If `INSERT INTO idempotency_keys (...) ON CONFLICT DO NOTHING` succeeds after mutation finishes (or acquire `INSERT` placeholder row *before* balance mutation cleanly, or check after `LOCK.UPDATE` + handle `23505` cleanly via nested savepoint?): wait — inserting placeholder with `response_status = 0` inside the same uncommitted DB transaction automatically blocks a concurrent duplicate request *at the database unique index* until the first transaction commits or rolls back!
    - Once the first transaction commits, it updates that same row's `response_status = 201` and `response_payload` before `COMMIT` (still atomic within the same transaction!). If the first transaction fails (`422` insufficient funds, etc.), `ROLLBACK` deletes the uncommitted placeholder automatically — no stale `"in_progress"` lock is ever left behind!
    - If a retry arrives *after* commit, `findOne({ where: { user_id, operation, idempotency_key } })` finds the committed row: if `request_hash !== existing.request_hash`, throw `409 Conflict` (`IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_PAYLOAD`); otherwise replay `existing.response_status` and `existing.response_payload` immediately with `Idempotent-Replay: true` header without mutating balances.

### 6. Exact Backend API Contracts

| Endpoint | Method | Purpose | Validation / Security | Response |
| :--- | :--- | :--- | :--- | :--- |
| `/api/v1/accounts` | `GET` | List user accounts including derived card metrics | `verifyJWT`, active filter support | Adds `outstanding_debt_minor`, `overpayment_credit_minor`, `available_credit_minor`, `utilization_pct` cleanly on `credit_card` accounts |
| `/api/v1/accounts/:id/credit-summary` | `GET` | Fetch dedicated card metrics + eligible bank/savings funding accounts + recent activity slice | `verifyJWT`, card ownership (`type === 'credit_card'`) | `{ card, derived_metrics, funding_accounts, summary }` |
| `/api/v1/accounts/:id/repayments` | `POST` | Record atomic bank/savings-to-credit-card repayment | `verifyJWT`, Joi schema (`source_account_id`, `amount_minor > 0`, `timestamp`/`accounting_date`, optional `note`, optional `allow_overpayment`), `Idempotency-Key` support | `201 Created` (or replayed `201`) with `{ repayment_group_id, source_transaction, card_transaction, source_account, card_account, idempotent_replay }` |
| `/api/v1/accounts/:id/refunds` | `POST` | Record explicit contra-expense credit-card refund | `verifyJWT`, Joi schema (`amount_minor > 0`, `category_id` or `original_transaction_id`, `description`, `timestamp`), `Idempotency-Key` support | `201 Created` with `{ refund_transaction, card_account, original_transaction_refunded_minor }` |
| `/api/v1/transactions` | `POST / GET / PATCH / DELETE` | Existing transaction CRUD hardened atomically | Reject `type: "transfer"` on `POST`; strip reserved metadata keys (`transfer_kind`, `transfer_leg`, `transfer_role`, `transfer_group_id`, `refund_of_transaction_id`); return `account.type` in `accountInclude` (`["account_id", "name", "type", "currency_code"]`) | Atomic balances; paired deletion reverses both repayment legs; paired edits restrict non-note core fields |

### 7. Security, Ownership & Input Tampering Controls

- Enforce JWT ownership checks (`account.user_id === req.user.user_id`) under row locks on every account/transaction endpoint.
- Strip or reject client-supplied internal metadata keys (`transfer_kind`, `transfer_leg`, `transfer_role`, `transfer_group_id`, `primary_transaction_id`, `refund_of_transaction_id`, `source_account_id`, `destination_account_id`, `amortization`) on generic `POST /api/v1/transactions` and `PUT/PATCH /api/v1/transactions/:id` so callers cannot forge transfer/refund provenance.
- Enforce `amount_minor` `Joi.number().integer().positive().max(999999999999)` across create/repayment/refund validators.
- Allow deletion/reversal of a paired repayment cleanly via `DELETE /api/v1/transactions/:id` (resolving linked pair via `transfer_group_id` or `metadata.transfer_group_id`), while preventing `POST /api/v1/transactions/bulk/category` from mutating `transfer` or `refund` pairs improperly (specifically blocking `transfer` legs in `bulkUpdateTransactionCategory`).
- Reconcile `transactionCsv.js` so `transfer` (`credit_card_repayment`) exports clear signed CSV amounts (`-` for `repayment_outflow`, `+` for `repayment_inflow`) and readable detail summary (`Credit card repayment to <card>` / `Credit card repayment from <source>`), and `refund` exports `+amount` with `"Refund"` detail text.

### 8. Phase 2 UI Mapping (`design/account page/pocketpal-accounts-liquid-glass-v2.html`)

- **Reference Mapping**:
  - **Credit Card Center** (`.credit-grid`): rendered on `/accounts` when selecting/managing credit-card accounts (with clean card selector if user has >1 credit card, or empty state + Add Card CTA if 0). Left hero panel (`.credit-card-main`) displays card brand/mask/status pill, prominent Outstanding Balance (`₹20,000.00` or overpayment badge when credit balance `> 0`), 4-metric strip (`.credit-metrics`: Current Debt, Credit Limit, Available Credit, Utilization %), Utilization progress bar (`.credit-creditline` with semantic color threshold bands), and Phase 2 primary actions (`.credit-actions`: **Pay Card** primary button + **Record Purchase** + **Record Refund** secondary buttons). *Note*: Phase 3 statement-cycle & due-date panels stay cleanly omitted or tucked behind non-deceptive labels until Phase 3.
  - **Pay Card Bottom/Side Sheet** (`.cc-sheet`): opens from Credit Card Center or card quick action, displays card + selected `bank`/`savings` funding account selector (showing live available balance & disabling closed/wrong-currency sources), integer/decimal sanitized amount input + Phase 2 presets (**Full Outstanding**, **50%**, **Custom** — avoiding unimplemented Phase 3 "Minimum Due" / "Statement Balance" presets), optional note & accounting date, explicit confirmation toggle/banner only when entering amount above outstanding debt, live **Before -> After** ledger delta preview (`.payment-preview` showing Source Balance change, Card Debt reduction, Remaining Available Credit, and `"Net cash position unchanged · Expenses added: ₹0"`), and auto-generated per-submission `Idempotency-Key` disabling submit while in flight.
  - **Record Card Purchase / Refund Modal** (`.cc-kind-tabs`): two-tab flow (`Purchase` -> `POST /api/v1/transactions` with `type: "expense"`, `Refund` -> `POST /api/v1/accounts/:id/refunds`), numeric/decimal sanitized `amount` input, category selector, optional original purchase link picker in Refund tab showing remaining refundable balance, and live preview of updated card debt & available credit.
  - **Inspector & Credit Activity** (`.cc-activity-filters`, `.activity-item`): account inspector / activity drawer on `/accounts` supports filter chips (`All`, `Purchases`, `Refunds`, `Repayments`), renders distinctive paired repayment badges (`Repayment Inflow`, `Repayment Outflow`) and contra-expense `Refund` badges, allows linked delete/reverse of repayments with clear double-leg confirmation text, and syncs seamlessly with `/transactions` where `account.type === "credit_card"` is surfaced clearly.
- **Themes & Responsiveness**: Full Midnight Emerald & Frosted Pearl CSS variable compliance and responsive breakpoints (`desktop >= 1200px`, `iPad 768–1199px`, `iPhone <= 767px`) with `>= 44px` touch targets and zero horizontal overflow.

## Verification & Testing Plan

The Phase 2 automated test suite (implemented during apply phase) MUST cover all 25 scenarios:

1. **Signed card balance & available credit arithmetic**: Debt `< 0`, paid `0`, overpayment `> 0`, over-limit clamping to `0` available credit, utilization % calculation and zero-limit null handling.
2. **Card purchase accounting**: `POST /api/v1/transactions` expense on `credit_card` decrements signed balance, increases `outstanding_debt_minor`, decrements `available_credit_minor`.
3. **Budget & summary inclusion**: Card purchase expense counts immediately in matching `budget.service.js` month/category and `fetchTransactionSummary.expense_minor` on `COALESCE(accounting_date, timestamp)`.
4. **Card repayment execution & net-worth invariance**: `POST /api/v1/accounts/:id/repayments` atomically debits bank/savings source, credits card, leaves budget expenses & summary expenses unchanged (`0`), and keeps total net worth invariant.
5. **Mandatory Nov–Dec multi-month reconciliation scenario**:
   - Start: Bank `₹50,000`, Card `₹0` debt / `₹50,000` limit (`₹50,000` net worth).
   - Nov 28: Card grocery purchase `₹20,000` -> Card `-₹20,000` (`₹20,000` debt, `₹30,000` available, `40%` utilization); Nov expense = `₹20,000`; Net worth = `₹30,000`.
   - Dec 02: Repayment `₹5,000` from Bank -> Bank `₹45,000`, Card `-₹15,000` (`₹15,000` debt, `₹35,000` available, `30%` utilization); Dec expense = `₹0`; Nov expense remains `₹20,000`; Net worth remains `₹30,000`.
   - Dec 05: Card travel purchase `₹3,000` -> Card `-₹18,000` (`₹18,000` debt, `₹32,000` available, `36%` utilization); Dec expense = `₹3,000`; Net worth = `₹27,000`.
6. **Linked purchase refund**: Reduces card debt by refunded amount and reduces `budget.service.js` & summary expense on the refund's accounting date.
7. **Post-repayment refund (positive card credit balance)**: Refunding after card is paid in full yields `balance_minor > 0`, `outstanding_debt_minor === 0`, `utilization_pct === 0`, and increased `available_credit_minor`.
8. **Standalone unlinked refund**: Valid expense category required; updates card debt and contra-expense totals cleanly.
9. **Double-refund guard**: Cumulative linked refunds exceeding `original_tx.amount_minor` (both sequentially and across multiple partial refunds) fail with `422`.
10. **Amortized purchase refund guard**: Attempting linked refund against an amortized transaction rejects cleanly with `400`.
11. **Source funds insufficient**: Repayment > source `bank`/`savings` `balance_minor` rejects with `422` and leaves zero DB/balance mutations.
12. **Accidental overpayment guard**: Repayment > `outstanding_debt_minor` (or when debt is `0`) rejects with `422` unless `allow_overpayment: true`.
13. **Cross-currency repayment block**: Rejects with `422` when `source.currency_code !== card.currency_code`.
14. **Invalid account types & archived/self-target guards**: Rejects card-to-card, cash-to-card (unless bank/savings), archived source, archived card, or `source === card`.
15. **Generic endpoint anti-spoofing**: `POST /api/v1/transactions` rejects `type: "transfer"` and strips/rejects internal transfer/refund metadata keys.
16. **Atomic rollback under injected fault**: Simulated failure mid-repayment (after primary row creation before commit) rolls back both rows, both balances, and the idempotency row.
17. **Paired repayment deletion/reversal**: `DELETE /api/v1/transactions/:id` on either leg atomically soft-deletes both legs and restores exact source & card balances.
18. **Bulk delete & bulk category safeguards**: Bulk delete reverses paired repayments cleanly once per group without double-counting; bulk category rejects `transfer` rows.
19. **Transaction edit atomic balance update & transfer lock**: Updating standard card purchase amount/account adjusts balances atomically inside `LOCK.UPDATE`; editing core financial fields on paired repayment legs is rejected cleanly.
20. **Idempotent repayment replay**: Identical `Idempotency-Key` + identical payload replays exact `201` response with `idempotent_replay: true` and single balance debit/credit.
21. **Idempotent conflict (`409`)**: Same `Idempotency-Key` with altered `amount_minor` or `source_account_id` returns `409 Conflict` without modifying balances.
22. **Concurrent race serialization**: `Promise.all` parallel duplicate repayments / concurrent card repayment + card purchase serialize via ascending `LOCK.UPDATE` without deadlocks, lost updates, or negative source balances.
23. **Authorization / IDOR checks**: User B attempting repayment/refund/credit-summary/reversal referencing User A's card, source account, or original transaction fails with `403`/`404` and zero information leakage.
24. **CSV export & Summary reconciliation**: CSV export formats paired repayments (`-` outflow, `+` inflow) and refunds (`+`) cleanly; `computeBalanceFromTransactions` matches persisted `balance_minor` across mixed purchases, refunds, and repayments.
25. **Frontend unit & responsive Liquid Glass verification**: `AccountsPage` Credit Card Center, `PayCardSheet` live before/after preview & presets, `CreditCardTransactionModal` Purchase/Refund tabs, Credit Card Activity filters, integer/decimal input validation, and Transactions page card attribution verified across Midnight Emerald & Frosted Pearl on desktop, iPad, and iPhone viewports (Vitest + Playwright / visual DOM checks).

## Risks & Mitigations

- **Risk: `budget.service.js` catch-all type normalization misclassifying `refund` or `transfer`**.
  - *Mitigation*: Explicitly update `normalizeBudgetType`, `loadAndAggregateBudgetMonth`, and `fetchTransactionSummary` with exhaustive `switch`/map handling plus automated unit/integration tests covering mixed `expense`, `refund`, `transfer`, and `savings`.
- **Risk: Long-held row locks during external FX API fetches**.
  - *Mitigation*: Always compute FX conversion rates before opening `sequelize.transaction` + `LOCK.UPDATE`, ensuring PostgreSQL row locks wrap only deterministic fast SQL mutations.
- **Risk: Destructive or partial migration rollback**.
  - *Mitigation*: Defer running migrations until explicit Product Owner approval of both the OpenSpec change and the migration step itself; provide an idempotent `down` script that drops `idempotency_keys`, `transfer_group_id`, and `chk_transactions_category_required_unless_transfer`.
- **Risk: Scope bleed into Phase 3 (statements, minimum due, due-date billing cycles)**.
  - *Mitigation*: Exclude statement generation and minimum-due presets from Pay Card sheet in Phase 2 (`Full Outstanding`, `50%`, `Custom` only), while using `balance_minor` + signed `transfer`/`refund` conventions ready for Phase 3 consumption.
