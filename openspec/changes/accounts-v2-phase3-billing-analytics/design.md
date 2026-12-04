# Design: Accounts Liquid Glass v2 — Phase 3 Statements, Billing & Financial Analytics

## Context

See [proposal.md](./proposal.md) for business motivation, scope boundaries, and verified Phase 1 / Phase 2 prerequisites.

### Verified Codebase & Design Baseline

- **Authoritative HTML Visual Reference**: `design/account page/pocketpal-accounts-liquid-glass-v2.html` is present in the workspace (`design/pocketpal-accounts-v2.html` does not exist).
- **Phase 2 Balance Sign Convention** (`backend/src/utils/creditCardMetrics.js`, `backend/src/utils/accountBalance.js`):
  - On `credit_card` accounts, `balance_minor <= 0` represents debt (`outstanding_debt_minor = Math.max(0, -balance_minor)`), and `balance_minor > 0` represents credit/overpayment (`overpayment_credit_minor = Math.max(0, balance_minor)`).
  - Phase 2 repayments create atomic dual-leg `transactions` with `type = "transfer"`, `source = "transfer"`, `category_id = null`, server-stamped `transfer_group_id` (UUID), and `metadata.transfer_kind = "credit_card_repayment"` (`transfer_role = "repayment_outflow"` debiting `bank`/`savings`, `transfer_role = "repayment_inflow"` crediting `credit_card`).
  - Phase 2 card refunds create `type = "refund"` contra-expense credits on the card account (`getBalanceDelta` returns `+amount`).
- **Existing Schema Fields on `accounts`** (`backend/src/models/account.model.js`): `opening_balance_minor`, `balance_minor`, `credit_limit_minor`, `statement_day`, `payment_due_day`, `currency_code`, `include_in_net_worth`, `is_active`.
- **Effective Accounting Date Pattern** (`backend/src/migrations/20260621000000-add-transaction-accounting-date.cjs`): `COALESCE(accounting_date, DATE(timestamp))` determines cycle/period attribution consistently across budgets, amortization slices, and card analytics.
- **Operational Prerequisite Flag**: Phase 2 migration `backend/src/migrations/20261203000000-add-credit-card-repayments-and-idempotency.cjs` must be applied to any target PostgreSQL database before Phase 3 migrations and live DB integration tests run.

---

## Goals / Non-Goals

**Goals:**
- Separate billing records (`credit_card_statements`) and payment links (`credit_card_statement_allocations`) cleanly from account ledger state so recording, editing, or deleting statements never corrupts `accounts.balance_minor` or `transactions`.
- Distinguish `outstanding_debt_minor`, `total_unpaid_billed_minor`, `latest_statement_remaining_minor`, `unbilled_activity_minor`, and `minimum_due_remaining_minor` cleanly across Nov–Dec boundary cycles, carry-forward balances, partial payments, and overpayments.
- Reconcile issuer statement amounts transparently against PocketPal cycle net activity (`discrepancy_minor`, `reconciliation_status`) without blocking legitimate fee/interest/cutoff differences.
- Compute monthly `Spending ≠ repayment` comparisons, ledger-reconstructed Balance History curves, and deterministic billing insights strictly per ISO currency using real persisted ledger data.
- Preserve existing Liquid Glass design language (`Frosted Pearl` / `Midnight Emerald`), Privacy Mode, Recharts chart primitives, and desktop/tablet/mobile responsiveness.

**Non-Goals (Explicitly Excluded):**
- AI/LLM summarization, RAG, or predictive APR/interest/credit-score modeling.
- Open banking / Plaid / live issuer API connectivity or OCR/PDF/CSV issuer statement parsing.
- Automated recurring bill-pay execution or email/push/cron reminder notification infrastructure.
- Cross-currency unweighted summation in analytics charts, planned commitments, or billing KPIs.

---

## Decisions

### Decision 1: Relational Billing Schema (`credit_card_statements` + `credit_card_statement_allocations`)

Instead of embedding statement JSON blobs on `accounts` or mutating `transactions.metadata`, Phase 3 adds two dedicated normalized PostgreSQL tables:

1. **`credit_card_statements`**
   - `statement_id` `SERIAL PRIMARY KEY`
   - `user_id` `INTEGER NOT NULL REFERENCES users(user_id)`
   - `account_id` `INTEGER NOT NULL REFERENCES accounts(account_id)`
   - `period_start` `DATE NOT NULL`
   - `period_end` `DATE NOT NULL`
   - `statement_date` `DATE NOT NULL`
   - `due_date` `DATE NOT NULL`
   - `billed_amount_minor` `BIGINT NOT NULL` (`CHECK (billed_amount_minor >= 0)`)
   - `minimum_due_minor` `BIGINT NULL` (`CHECK (minimum_due_minor IS NULL OR (minimum_due_minor >= 0 AND minimum_due_minor <= billed_amount_minor))`)
   - `ledger_cycle_net_minor` `BIGINT NOT NULL DEFAULT 0` (snapshot computed at write time for audit traceability)
   - `discrepancy_minor` `BIGINT NOT NULL DEFAULT 0` (`billed_amount_minor - ledger_cycle_net_minor` snapshot)
   - `notes` `TEXT NULL`
   - `created_at` `TIMESTAMPTZ NOT NULL DEFAULT NOW()`
   - `updated_at` `TIMESTAMPTZ NOT NULL DEFAULT NOW()`
   - `deleted_at` `TIMESTAMPTZ NULL` (Sequelize `paranoid: true` consistent with `transactions`)
   - Constraints & Indexes:
     - `CHECK (period_start <= period_end AND period_end <= statement_date AND statement_date <= due_date)`
     - Partial unique index `uq_cc_stmt_account_period` on `(account_id, period_start, period_end) WHERE deleted_at IS NULL`
     - Composite index `idx_cc_stmt_user_acct_due` on `(user_id, account_id, due_date) WHERE deleted_at IS NULL`

   *Alternative considered*: PostgreSQL `EXCLUDE USING gist` with `daterange(period_start, period_end, '[]')`. Rejected because `btree_gist` extension creation is unavailable to non-superuser roles on some managed Postgres providers (e.g., Neon/Render restricted schemas). Overlapping periods are enforced inside `creditCardBilling.service.js` under an `Account` row `LOCK.UPDATE` (`period_start <= existing.period_end AND period_end >= existing.period_start` where `deleted_at IS NULL`), backed by the partial unique index above.

2. **`credit_card_statement_allocations`**
   - `allocation_id` `SERIAL PRIMARY KEY`
   - `user_id` `INTEGER NOT NULL REFERENCES users(user_id)`
   - `statement_id` `INTEGER NOT NULL REFERENCES credit_card_statements(statement_id) ON DELETE CASCADE`
   - `repayment_transaction_id` `INTEGER NOT NULL REFERENCES transactions(transaction_id) ON DELETE CASCADE` (always the card `repayment_inflow` leg)
   - `transfer_group_id` `UUID NULL`
   - `allocated_amount_minor` `BIGINT NOT NULL` (`CHECK (allocated_amount_minor > 0)`)
   - `allocation_source` `VARCHAR(24) NOT NULL DEFAULT 'auto_oldest'` (`'auto_oldest' | 'statement'`)
   - `created_at` `TIMESTAMPTZ NOT NULL DEFAULT NOW()`
   - `updated_at` `TIMESTAMPTZ NOT NULL DEFAULT NOW()`
   - Constraints & Indexes:
     - `UNIQUE (statement_id, repayment_transaction_id)` (`uq_cc_stmt_alloc_stmt_tx`)
     - `idx_cc_stmt_alloc_user_stmt` on `(user_id, statement_id)`
     - `idx_cc_stmt_alloc_tx` on `(repayment_transaction_id)`
     - `idx_cc_stmt_alloc_group` on `(transfer_group_id)`

   *Why link `repayment_transaction_id` to the card `repayment_inflow` leg*: Phase 2 `deleteTransaction` and `bulkDeleteTransactions` already resolve every paired leg by `transfer_group_id`. Cleaning allocations by matching `repayment_transaction_id IN (inflowTxIds)` OR `transfer_group_id IN (deletedGroupIds)` guarantees deleting *either* the bank outflow leg or the card inflow leg atomically removes statement allocations in the same DB transaction.

---

### Decision 2: Derived Billing Metrics, Discrepancy Transparency & Debt Separation

1. **Per-Statement Metrics** (derived on read using live SQL/service aggregation + optional `asOfDate` defaulting to today UTC date `YYYY-MM-DD`):
   - `paid_amount_minor = SUM(alloc.allocated_amount_minor)`
   - `remaining_amount_minor = Math.max(0, billed_amount_minor - paid_amount_minor)`
   - `over_allocated_minor = Math.max(0, paid_amount_minor - billed_amount_minor)`
   - `minimum_due_remaining_minor = minimum_due_minor == null ? null : Math.max(0, minimum_due_minor - paid_amount_minor)`
   - `status`:
     - `"over_allocated_review"` if `over_allocated_minor > 0`
     - `"paid"` if `remaining_amount_minor === 0`
     - `"overdue"` if `remaining_amount_minor > 0 && asOfDate > due_date`
     - `"partial"` if `remaining_amount_minor > 0 && paid_amount_minor > 0 && asOfDate <= due_date`
     - `"unpaid"` if `remaining_amount_minor > 0 && paid_amount_minor === 0 && asOfDate <= due_date`

2. **Live Cycle Reconciliation (`ledger_cycle_net_minor`, `discrepancy_minor`)**:
   - On write AND on statement detail/list reads, compute live cycle net activity on `account_id` for effective date `eff_date = COALESCE(accounting_date, DATE(timestamp))` within `[period_start, period_end]` (`deleted_at IS NULL`):
     - `cycle_purchases_minor`: `SUM(amount_minor)` where normalized `type = 'expense'`
     - `cycle_refunds_minor`: `SUM(amount_minor)` where normalized `type = 'refund'`
     - `ledger_cycle_net_minor = cycle_purchases_minor - cycle_refunds_minor`
     - `discrepancy_minor = billed_amount_minor - ledger_cycle_net_minor`
     - `reconciliation_status = discrepancy_minor === 0 ? "reconciled" : "mismatch"`
   - Unlike the prototype HTML (`amount === recorded`), mismatches NEVER block statement save. Users routinely face bank interest, annual fees, GST/surcharges, or settlement cutoff shifts not manually logged on the exact day.

3. **Card Debt Taxonomy (Why NOT `outstanding - billed`)**:
   - Mockup HTML computed `unbilled = outstanding - totalUnpaidBilled`. That breaks when a card has unrecorded historical debt, statement fees (`discrepancy_minor > 0`), or unallocated repayments.
   - Authoritative formulas per card:
     - `outstanding_debt_minor = Math.max(0, -account.balance_minor)`
     - `overpayment_credit_minor = Math.max(0, account.balance_minor)`
     - `total_unpaid_billed_minor = SUM(remaining_amount_minor across non-deleted statements)`
     - `latest_statement` = latest statement ordered by `period_end DESC, statement_date DESC, statement_id DESC`
     - `unbilled_raw_net_minor` = `SUM(purchases) - SUM(refunds)` where `eff_date > latest_statement.period_end` (or all active `purchases - refunds` if `latest_statement === null`)
     - `unbilled_activity_minor = Math.max(0, unbilled_raw_net_minor)`
     - `unbilled_refund_credit_minor = Math.max(0, -unbilled_raw_net_minor)`
     - `pre_statement_or_discrepancy_gap_minor = outstanding_debt_minor - total_unpaid_billed_minor - unbilled_raw_net_minor` (surfaced in breakdown so the UI can explain pre-existing opening debt or fee adjustments cleanly if non-zero).

4. **Amortization & FX Independence**:
   - Amortized expenses write dated ledger transactions (`accounting_date`), so `COALESCE(accounting_date, DATE(timestamp))` places each monthly installment into its correct billing cycle automatically without double-counting.
   - All billing math uses native `amount_minor` in `account.currency_code` (never FX-converted `amount_base_minor`, which would drift relative to issuer statements).

---

### Decision 3: Repayment Allocation Engine & Atomic Reversal

**Hybrid Allocation Policy**:
- `POST /api/v1/accounts/:id/repayments` extends optional payload fields:
  - `allocation_mode`: `"auto_oldest"` (default when omitted) | `"statement"` | `"unallocated"`
  - `statement_id`: optional positive integer (required when `allocation_mode === "statement"`).
- Inside `createCardRepayment`'s single Sequelize transaction:
  1. Existing ascending `LOCK.UPDATE` locks `sourceAccount` and `cardAccount`.
  2. Lock all non-deleted `credit_card_statements` for `(userId, parsedCardId)` using `LOCK.UPDATE`, ordered `due_date ASC, statement_date ASC, statement_id ASC`.
  3. Load existing allocations for those statements inside the same transaction to get exact current `remaining_amount_minor` per statement.
  4. If `allocation_mode === "statement"`, verify target statement belongs to `(userId, parsedCardId)` and is not deleted (404 otherwise) and has `remaining_amount_minor > 0` (409 otherwise).
  5. Compute candidate sequence:
     - `"auto_oldest"`: all statements with `remaining_amount_minor > 0` in `(due_date ASC, statement_date ASC, statement_id ASC)` order.
     - `"statement"`: `[targetStatement, ...otherOpenStatementsInOldestOrder]`.
     - `"unallocated"`: `[]` (entire repayment reduces unbilled/overall ledger debt without tying to statements).
  6. Walk candidate list: allocate `chunk = Math.min(remainingToAllocate, stmtRemaining)`, insert `CreditCardStatementAllocation` row (`repayment_transaction_id = cardTx.transaction_id`, `transfer_group_id`), decrement `remainingToAllocate`.
  7. Any leftover `remainingToAllocate > 0` remains unallocated (reducing unbilled debt / increasing `overpayment_credit_minor` when `allow_overpayment = true`).
  8. Store allocation summary metadata snapshot in returned API response (`statement_allocations[]`, `allocated_total_minor`, `unallocated_minor`).

**Statement Edit & Delete Safety**:
- `PATCH /api/v1/accounts/:id/statements/:statementId`: Locks statement row + allocations; rejects (`409`) if `new_billed_amount_minor < already_allocated_minor` or if new dates overlap another active statement (`409`).
- `DELETE /api/v1/accounts/:id/statements/:statementId`: Locks statement inside transaction, deletes `credit_card_statement_allocations` for that `statement_id`, and soft-deletes the statement (`statement.destroy({ transaction })`). Does NOT touch `transactions` or `accounts.balance_minor`.

**Linked Repayment Reversal (`transaction.service.js`)**:
- Inside existing `deleteTransaction` and `bulkDeleteTransactions` atomic DB transactions, prior to destroying the `transfer` transactions of a `transfer_group_id`, execute `CreditCardStatementAllocation.destroy({ where: { user_id: userId, [Op.or]: [{ repayment_transaction_id: { [Op.in]: deletedTxIds } }, { transfer_group_id: { [Op.in]: deletedTransferGroupIds } }] }, transaction })`.

---

### Decision 4: Ledger-Derived Financial Analytics & Multi-Currency Safety

1. **Monthly Flow Comparison (`Spending ≠ repayment`)**:
   - Scope: mandatory `currency_code` (defaults to requested currency or user's primary active currency), optional `account_id` (filter to one credit card or all active credit cards in `currency_code`), `months` in `[3, 6, 12]` (default `6`).
   - Query active/historical `credit_card` accounts matching `(user_id, currency_code)` (note: include inactive cards if filtered explicitly or if they have activity in window, or parameterize `include_inactive`? Default: include all owned `credit_card` accounts in `currency_code` so paid-off closed cards don't distort historical months!).
   - Build continuous trailing `N`-month calendar buckets ending at current month `[YYYY-MM ... YYYY-MM]`.
   - Aggregate `transactions` where `deleted_at IS NULL` and effective date `COALESCE(accounting_date, DATE(timestamp))` falls inside window:
     - `purchases_minor`: `type = 'expense'` on scoped cards
     - `refunds_minor`: `type = 'refund'` on scoped cards
     - `net_spending_minor = purchases_minor - refunds_minor`
     - `repayments_minor`: `type = 'transfer'` on scoped cards where `metadata->>'transfer_role' = 'repayment_inflow'`
     - `variance_minor = net_spending_minor - repayments_minor`

2. **Ledger-Reconstructed Account Balance History**:
   - Scope: mandatory `currency_code` for `scope=portfolio`, or explicit `account_id` for `scope=account` (whose currency determines chart currency automatically), `range` in `['1m', '3m', '6m', '1y', 'all']` (default `'3m'`).
   - Reconstruction algorithm per scoped account `A`:
     - Verify `currentComputed = computeBalanceFromTransactions(A.opening_balance_minor, allNonDeletedTxsForA)`. Compare with `A.balance_minor` to detect `drift_minor = A.balance_minor - currentComputed` (`is_reconciled_to_current_balance = (drift_minor === 0)`).
     - Sort all non-deleted transactions for scoped accounts by effective date `eff_date = COALESCE(accounting_date, DATE(timestamp)) ASC, timestamp ASC, transaction_id ASC`.
     - Baseline balance before `rangeStartDate`: `opening_balance_minor + SUM(getBalanceDeltaFromTransaction(tx) for tx with eff_date < rangeStartDate)`.
     - Walk daily/event buckets from `rangeStartDate` through `today` (downsampled cleanly to daily points for `1m`/`3m` or weekly/monthly bucket EOD checkpoints for `6m`/`1y`/`all` so chart payload stays compact & responsive while exact end-of-period checkpoints remain bit-exact).
   - Honest Availability / Multi-Currency Behavior:
     - If user holds accounts across multiple currencies and queries portfolio history, return `available_currencies` and require/filter one active currency at a time (never summing cross-currency minor units).
     - If any scoped account has `drift_minor !== 0`, set `history_status = "partial_drift"` and surface a non-blocking banner prompting "Sync balances" rather than silently misstating history.
     - If user has 0 accounts in scope or 0 transactions across history (flat opening balances only), return `history_status = "empty"` / `"flat_opening_only"` cleanly with clear UI messaging.

3. **Deterministic Insights Engine (`billing_insights[]`)**:
   - Pure deterministic rules evaluated from `billing_summary`, `statements`, `planned_commitments`, and `spending_vs_repayment` (0 LLM calls, 0 interest guesswork):
     - `overdue_statement`: when any open statement has `due_date < today` (severity `danger`)
     - `upcoming_due_soon`: when soonest open statement is due within 7 days (severity `warning`)
     - `statement_mismatch`: when latest/open statement has `discrepancy_minor !== 0` (severity `info` / `warning`)
     - `commitment_coverage_gap`: when `total_unpaid_billed_minor > eligible_bank_savings_minor` in the same currency (severity `warning`)
     - `spending_repayment_gap`: when latest completed/current month has `net_spending_minor` vs `repayments_minor` gap > 0 (informational factual readout)

---

### Decision 5: Backend API Contracts (Under `/api/v1/accounts`)

All routes use `verifyJWT`, Joi validation, `ApiResponse`, and `ApiError`.

| Method & Path | Purpose | Key Query / Body | Response Shape |
|---|---|---|---|
| `GET /accounts/:id/statements` | List statements + billing summary | `?include_paid=true` | `{ card, billing_summary, latest_statement, upcoming_due, items[] }` |
| `GET /accounts/:id/statements/preview-check` | Live cycle discrepancy check before save | `?period_start&period_end&billed_amount_minor` | `{ ledger_cycle_net_minor, purchases_minor, refunds_minor, tx_count, discrepancy_minor, reconciliation_status }` |
| `POST /accounts/:id/statements` | Create manual statement (balance-neutral) | `{ period_start, period_end, statement_date, due_date, billed_amount_minor, minimum_due_minor?, notes? }` | `{ statement, billing_summary }` (`201`) |
| `GET /accounts/:id/statements/:statementId` | Get statement + cycle activity + allocations | — | `{ statement, allocations[], cycle_activity_summary }` |
| `PATCH /accounts/:id/statements/:statementId` | Edit statement dates/amounts/notes | partial statement fields | `{ statement, billing_summary }` |
| `DELETE /accounts/:id/statements/:statementId` | Balance-neutral delete + unlink allocations | — | `{ deleted_statement_id, unlinked_allocations_count, billing_summary }` |
| `GET /accounts/:id/credit-summary` *(extended)* | Existing Phase 2 card summary + Phase 3 billing | — | Adds `billing_summary`, `latest_statement`, `unpaid_statements[]`, `upcoming_due`, `insights[]` |
| `POST /accounts/:id/repayments` *(extended)* | Existing Phase 2 repayment + allocation | Adds `allocation_mode?`, `statement_id?` | Adds `allocation_summary: { allocation_mode, allocated_total_minor, unallocated_minor, allocations[] }` |
| `GET /accounts/billing-overview` | Upcoming dues ribbon + planned commitments | `?currency_code` | `{ currency_code, available_currencies[], upcoming_due, open_statements_count, total_unpaid_billed_minor, liquid_funding_balance_minor, coverage_delta_minor, insights[] }` |
| `GET /accounts/analytics/spending-vs-repayment` | Monthly `Spending ≠ repayment` buckets | `?currency_code&months=6&account_id` | `{ currency_code, months, items[], totals }` |
| `GET /accounts/analytics/balance-history` | Ledger-reconstructed historical balances | `?scope=portfolio\|account&account_id&currency_code&range=3m` | `{ scope, currency_code, range, points[], summary, history_status, drift_minor }` |

---

### Decision 6: Frontend Component Architecture & Visual Fidelity

Following `DESIGN.md`, `frontend/DESIGN_LANGUAGE.md`, and `design/account page/pocketpal-accounts-liquid-glass-v2.html`:

- **Pages & Layout Order on `AccountsPage.tsx`**:
  1. `UpcomingDuesRibbon` (`#due-ribbon` pattern — Liquid Glass tinted banner visible only when `open_statements_count > 0` for active cards; shows urgent card, due countdown/overdue pill, masked/formatted remaining balance, `View bill` & `Pay card` CTAs).
  2. Existing `AccountsSummaryGrid` + `AccountsDistributionCard`.
  3. **Phase 3 Analytics Row / Section**:
     - `BalanceHistoryCard` (`#history-panel` pattern — Portfolio vs individual account switcher, currency selector when multi-currency, `1M`/`3M`/`6M`/`1Y`/`All` range pills, Recharts `AreaChart`/`LineChart` via `ChartContainer` & `ChartTooltip`, interactive selected-point note, partial/unavailable drift state banner).
     - `MonthlyCardFlowSection` (`#monthly-flow` pattern — `3M`/`6M`/`12M` switcher, dual-track horizontal comparison bars / Recharts breakdown + right-hand selected-month detail card with `Card purchases`, `Refunds`, `Net spending`, `Repayments`, explanation copy, and `Explore in Transactions` link).
     - `BillingInsightsStrip` (compact factual insight pills derived from `billing-overview`).
  4. **Upgraded `CreditCardCenter.tsx`**:
     - Left panel (existing Phase 2 debt, limit, utilization bar, actions: `Pay card`, `Record purchase`, `Refund`).
     - Right `.credit-bill-panel`: Latest statement status pill, Remaining on latest statement / Total billed, Cycle dates, Payments applied, Minimum due recorded & still required, Due date countdown, `Statement history` & `Record statement` buttons.
     - Bottom `.credit-commitment` strip: `Planned payment commitments` showing eligible bank/savings cash vs unpaid statement dues (strictly informational).
  5. **Upgraded `AccountInspectorSheet.tsx`**:
     - Adds `"bills"` tab (`Bills`) conditionally when `account.type === "credit_card"` -> renders `AccountBillsTab` (`Statement` cards list, status & reconciliation badges, `Record statement` button, empty state).
  6. **New Modals / Drawers**:
     - `RecordStatementSheet.tsx`: Form for `period_start`, `period_end`, `statement_date`, `due_date`, `billed_amount`, `minimum_due`, `notes` (uses PocketPal numeric decimal input helpers & minor-unit scaling); live queries `/statements/preview-check` to show `PocketPal cycle activity: X` vs `Difference: Y` transparently.
     - `StatementDetailSheet.tsx`: Readout of statement header, cycle dates, billed/paid/remaining/minimum figures, discrepancy notice if `discrepancy_minor !== 0`, list of linked repayment allocations, and `Pay statement`, `Edit`, `Delete` actions.
  7. **Upgraded `PayCardSheet.tsx`**:
     - Adds statement-aware presets (`Statement due`, `Minimum due`, `Total debt`, `Custom`) when unpaid statements exist (disabling `Statement due` / `Minimum due` cleanly with helper text when 0/unavailable).
     - Shows real-time `Statement allocation preview` inside `.payment-preview` listing which statements will be reduced (oldest-due-first preview or chosen statement target) alongside post-payment bank balance, card debt, and net-worth neutrality.

---

## Concrete Walkthrough Scenarios

1. **November Purchase -> December Statement -> December Repayment**:
   - Card `Axis Magnus` (`balance_minor = 0`).
   - Nov 24 purchase: `-₹15,000.00` (`expense`, `accounting_date = 2026-11-24`) -> `outstanding_debt = ₹15,000.00`, `unbilled_activity = ₹15,000.00`. `Spending ≠ repayment` Nov shows `net_spending = ₹15,000`, `repayments = ₹0`.
   - Dec 02 user records statement (`Nov 01 – Nov 30`, issued `Dec 01`, due `Dec 20`, `billed = ₹15,000.00`, `min_due = ₹1,500.00`):
     - `accounts.balance_minor` unchanged (`-1500000`), `discrepancy_minor = 0` (`reconciled`).
     - `total_unpaid_billed = ₹15,000`, `unbilled_activity = ₹0`.
   - Dec 04 user adds new purchase `-₹3,200.00` -> `outstanding_debt = ₹18,200`, `total_unpaid_billed = ₹15,000`, `unbilled_activity = ₹3,200`.
   - Dec 05 user pays `Statement due` (`₹15,000.00`) from `HDFC Bank`:
     - Allocation marks Nov statement `paid` (`remaining = ₹0`, `minimum_due_remaining = ₹0`).
     - `outstanding_debt = ₹3,200`, `total_unpaid_billed = ₹0`, `unbilled_activity = ₹3,200`.
     - `Spending ≠ repayment` Dec shows `net_spending = ₹3,200`, `repayments = ₹15,000`.
2. **Same-Month Purchase & Repayment**:
   - Dec 01 purchase ₹4,000 + Dec 15 repayment ₹4,000 -> `outstanding_debt = ₹0`, Dec `Spending ≠ repayment` shows `net_spending = ₹4,000`, `repayments = ₹4,000`, `variance = ₹0`.
3. **Multi-Statement Carry-Forward + Partial + Deletion Reversal**:
   - Oct statement remaining ₹5,000 (due Nov 15); Nov statement remaining ₹8,000 (due Dec 15).
   - User pays ₹7,000 (`auto_oldest`): allocates ₹5,000 to Oct statement (`paid`) and ₹2,000 to Nov statement (`partial`, ₹6,000 remaining).
   - If user later deletes that ₹7,000 repayment transfer pair: allocation rows are destroyed atomically, Oct statement reverts to `overdue` (₹5,000 remaining), Nov statement reverts to ₹8,000 remaining, and both bank & card balances reverse cleanly.

---

## Risks / Trade-offs

- **Risk**: Large transaction histories per user in `balance-history` endpoint -> **Mitigation**: Restrict SQL projection strictly to required columns (`transaction_id`, `account_id`, `type`, `amount_minor`, `timestamp`, `accounting_date`, `metadata`), filter by `user_id` & `account_id` indexes, and downsample `6m`/`1y`/`all` output to <= 90 periodic EOD checkpoints plus exact start/end points.
- **Risk**: Users enter overlapping or out-of-order manual statement dates -> **Mitigation**: Strict Joi validation (`period_start <= period_end <= statement_date <= due_date`), DB `CHECK` constraint, and `LOCK.UPDATE` overlap detection returning actionable HTTP 409 error copy.
- **Risk**: Phase 2 migration unapplied on local/CI environment -> **Mitigation**: Block Phase 3 migration until Phase 2 `20261203000000` is confirmed applied, and cover Phase 3 migration `up`/`down` structurally in `backend/tests/migrations.test.js` as well as live PostgreSQL verification.
- **Trade-off**: Statement reconciliation uses transaction currency (`amount_minor`), not `amount_base_minor` -> Chosen intentionally so domestic card billing cycles never drift due to daily FX conversions; base-currency reporting remains isolated to Budgets/Transactions FX views.

---

## Migration Plan

1. **Pre-check**: Confirm `20261203000000-add-credit-card-repayments-and-idempotency.cjs` is recorded in `SequelizeMeta` on target DB (execute `npx sequelize-cli db:migrate` after Product Owner approval).
2. **Apply Phase 3 Migration**: `backend/src/migrations/<timestamp>-add-credit-card-statements-and-allocations.cjs` creates `credit_card_statements` and `credit_card_statement_allocations` using idempotent `CREATE TABLE IF NOT EXISTS`, `CREATE INDEX IF NOT EXISTS`, and guarded constraints.
3. **Rollback (`down`)**: Drops `credit_card_statement_allocations` first (reverse FK order), then drops `credit_card_statements`. Safe and non-destructive to existing Phase 1/2 `accounts` and `transactions` data because statements never mutate `accounts.balance_minor` or `transactions`.

---

## Exact Files Planned for Implementation

### Backend
- **Create**: `backend/src/migrations/<timestamp>-add-credit-card-statements-and-allocations.cjs`
- **Create**: `backend/src/models/creditCardStatement.model.js`
- **Create**: `backend/src/models/creditCardStatementAllocation.model.js`
- **Create**: `backend/src/services/creditCardBilling.service.js`
- **Create**: `backend/src/services/accountAnalytics.service.js`
- **Create**: `backend/src/utils/creditCardBilling.js`
- **Create**: `backend/src/controllers/accountAnalytics.controller.js` (or extend `account.controller.js`)
- **Create**: `backend/src/validators/creditCardBilling.validation.js`
- **Modify**: `backend/src/models/index.js`, `backend/src/models/account.model.js`, `backend/src/models/transaction.model.js`
- **Modify**: `backend/src/routes/account.routes.js`, `backend/src/controllers/account.controller.js`, `backend/src/validators/account.validation.js`
- **Modify**: `backend/src/services/account.service.js`, `backend/src/services/creditCard.service.js`, `backend/src/services/transaction.service.js`
- **Tests**: `backend/tests/creditCardBillingPhase3.test.js`, `backend/tests/accountAnalyticsPhase3.test.js`, update `backend/tests/migrations.test.js`

### Frontend
- **Create**: `frontend/src/features/accounts/api/billing.ts`
- **Create**: `frontend/src/features/accounts/api/analytics.ts`
- **Create**: `frontend/src/features/accounts/utils/billing.ts`
- **Create**: `frontend/src/features/accounts/components/UpcomingDuesRibbon.tsx`
- **Create**: `frontend/src/features/accounts/components/PlannedCommitmentsBanner.tsx` (or integrated section)
- **Create**: `frontend/src/features/accounts/components/RecordStatementSheet.tsx`
- **Create**: `frontend/src/features/accounts/components/StatementDetailSheet.tsx`
- **Create**: `frontend/src/features/accounts/components/AccountBillsTab.tsx`
- **Create**: `frontend/src/features/accounts/components/MonthlyCardFlowSection.tsx`
- **Create**: `frontend/src/features/accounts/components/BalanceHistoryCard.tsx`
- **Create**: `frontend/src/features/accounts/components/BillingInsightsStrip.tsx`
- **Modify**: `frontend/src/types/account.ts`, `frontend/src/pages/AccountsPage.tsx`, `frontend/src/features/accounts/components/CreditCardCenter.tsx`, `frontend/src/features/accounts/components/AccountInspectorSheet.tsx`, `frontend/src/features/accounts/components/PayCardSheet.tsx`, `frontend/src/features/accounts/components/index.ts`, `frontend/src/features/accounts/utils/creditCard.ts`
- **Tests**: `frontend/src/features/accounts/utils/__tests__/billing.test.ts` and component tests under `frontend/src/features/accounts/components/__tests__/`

---

## Open Questions

None that block implementation. Default currency selection for multi-currency users resolves deterministically on the client/API by preferring `displayCurrency` when an active account matches it, otherwise selecting the first active card/portfolio currency and offering an explicit currency selector.
