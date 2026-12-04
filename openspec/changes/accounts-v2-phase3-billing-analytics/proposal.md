# Proposal: Accounts Liquid Glass v2 — Phase 3 Statements, Billing & Financial Analytics

## Why

Phase 1 (`accounts-v2-phase1-foundation`) delivered the Accounts Liquid Glass v2 portfolio workspace and account lifecycle management, and Phase 2 (`accounts-v2-phase2-credit-card-engine`) established financially sound credit-card purchases, merchant refunds, and atomic linked bank/savings repayments (`transfer_group_id`). However, credit-card users still cannot track real issuer statement periods, due dates, minimum dues, remaining billed balances across partial repayments, upcoming payment commitments, or accurate purchase-versus-repayment and historical balance analytics. Phase 3 completes the intended Accounts Liquid Glass v2 release by adding a manual billing/statement layer, deterministic statement repayment allocation, and ledger-derived financial analytics without corrupting Phase 2 account balances, net worth, or cashflow budgets.

## Prerequisite & Visual Reference Verification

1. **HTML Visual Reference Discrepancy (Verified)**: The prompt-referenced path `design/pocketpal-accounts-v2.html` does not exist in the local workspace (`Test-Path` = `False`). The verified Accounts v2 HTML visual and interaction reference in the workspace is `design/account page/pocketpal-accounts-liquid-glass-v2.html` (`Test-Path` = `True`), whose Phase 3 UI patterns (`#due-ribbon`, `.credit-bill-panel`, `.credit-commitment`, `#monthly-flow`, `#history-panel`, Inspector `Bills` tab, `cardStatementMarkup`, `statementViewMarkup`, and Pay Card Phase 3 presets) inform this design.
2. **Phase 1 & Phase 2 Codebase Prerequisites**:
   - Phase 1 account management, privacy toggle, liquid glass styling tokens, and `accounts.statement_day` / `accounts.payment_due_day` / `accounts.credit_limit_minor` schema fields exist on disk (`accounts-v2-phase1-foundation` currently shows 10/11 OpenSpec tasks complete).
   - Phase 2 credit-card engine (`backend/src/services/creditCard.service.js`, paired `type = "transfer"` repayments with `transfer_group_id`, `type = "refund"` contra-expenses, `PayCardSheet`, `CardTransactionModal`, `CreditCardCenter`, and `GET /api/v1/accounts/:id/credit-summary`) is complete and verified against mocked DB/controller/unit tests (`62/62` backend tests, `73/73` frontend tests).
   - **Operational Prerequisite Flag**: Phase 2 migration `backend/src/migrations/20261203000000-add-credit-card-repayments-and-idempotency.cjs` exists and passes structural mock migration checks, but must be applied cleanly to a live PostgreSQL instance prior to applying Phase 3 migrations or executing live integration tests.

## What Changes

- **Manual Credit-Card Statement & Billing-Cycle Layer**: Introduce persistent `credit_card_statements` tied to user-owned `credit_card` accounts with explicit cycle dates (`period_start`, `period_end`, `statement_date`, `due_date`), `billed_amount_minor`, optional `minimum_due_minor`, and a ledger-reconciliation metadata check (`ledger_cycle_net_minor`, `discrepancy_minor`, `reconciliation_status`) that surfaces legitimate differences (fees, interest, timing cutoff) transparently instead of rejecting user entry as the prototype HTML did (`amount === recorded`). Recording, editing, or deleting a statement NEVER mutates `accounts.balance_minor` or `transactions`.
- **Clear Debt & Cycle Taxonomy**: Separate **Current Outstanding Debt** (authoritative account ledger balance), **Total Unpaid Billed Debt** / **Remaining on Latest Statement** (derived from unpaid statement balances minus allocated repayments), **Current / Unbilled Activity** (post-latest-statement net ledger charges minus refunds, clamped accurately when statements are absent or credits exceed charges), and **Planned Payment Commitments** (visual cash coverage vs bank/savings funds that does not reserve or deduct real bank balances).
- **Deterministic Statement Repayment Allocation**: Introduce `credit_card_statement_allocations` linking Phase 2 repayment card-inflow legs (`transfer_role = "repayment_inflow"`) to `credit_card_statements` under row-level locking inside database transactions. Default policy allocates repayments to unpaid statements in chronological `due_date ASC, statement_date ASC, statement_id ASC` order (with preview and single-statement override support), derives statement status (`open` / `unpaid`, `partial`, `paid`, `overdue`, `over_allocated_review`), and reverses allocations atomically when a Phase 2 linked repayment is deleted.
- **Credit Card Center, Upcoming Dues Ribbon & Inspector Bills UI**: Upgrade `AccountsPage`, `CreditCardCenter`, `AccountInspectorSheet`, and `PayCardSheet` to match `design/account page/pocketpal-accounts-liquid-glass-v2.html`:
  - Upcoming Dues Ribbon above the workspace showing soonest unpaid / overdue statement dues with direct `View bill` and `Pay card` actions.
  - Credit Card Center right-hand `.credit-bill-panel` + `.credit-commitment` summary card + Statement Detail sheet + Manual Record/Edit Statement drawer.
  - Account Inspector `Bills` tab (shown cleanly for `credit_card` accounts) listing cycle status, billed/paid/remaining figures, discrepancy indicator, and drill-down.
  - Phase 3 `PayCardSheet` smart presets (`Pay statement due`, `Pay minimum due`, `Pay total debt`, `Custom`) plus live preview of which statement(s) will be reduced.
- **Ledger-Derived Financial Analytics & Insights**:
  - Replace hardcoded/random chart offsets with real backend-computed **`Spending ≠ repayment`** monthly comparison (purchasing activity minus refunds by effective `COALESCE(accounting_date, DATE(timestamp))` vs actual bank/savings cash repayments by repayment date) using existing Recharts patterns and design tokens.
  - Add ledger-reconstructed **Account Balance History** (`1M`, `3M`, `6M`, `1Y`, `All`, portfolio vs individual account scope, currency-safe grouping, interactive point inspection) reconstructed backward/forward from `opening_balance_minor` and chronological ledger deltas (`type`, `amount_minor`), showing an honest partial/unavailable-history notice when currency scopes diverge or history is incomplete.
  - Add deterministic **Billing & Portfolio Insights** (unreconciled statement difference, overdue/upcoming minimum-due callouts, unbilled activity vs card spend-vs-repayment variance) with zero AI/predictive guessing.

## Explicit Exclusions (Out of Scope)

- No AI/LLMs, RAG, conversational assistants, or predictive interest/APR/minimum-payoff forecasting.
- No live bank/card issuer integrations, Plaid/open banking, webhook ingestion, or third-party card feeds.
- No automatic PDF/CSV/image OCR statement upload, parsing, or fuzzy bank-statement matching.
- No automated scheduled card autopay execution, credit score tracking/simulation, or email/push/cron reminder notification infrastructure.

## Capabilities

### New Capabilities

- `credit-card-statements-and-billing-cycles`: Manual creation, editing, deletion, reconciliation-check computation, cycle-classified activity breakdown, and billed/unbilled/outstanding metric derivation for `credit_card` accounts without modifying account ledger balances.
- `statement-repayment-allocation`: Persistent allocation of Phase 2 linked credit-card repayments across statements, oldest-due-first default allocation with preview/override, overpayment credit preservation, discrepancy handling on historical edits, and atomic allocation reversal on repayment deletion.
- `credit-card-billing-center-and-upcoming-dues`: Phase 3 UI surfaces including the portfolio Upcoming Dues Ribbon, Credit Card Center Statement & Planned Commitment panels, Statement Detail & Manual Record/Edit Statement sheets, Account Inspector `Bills` tab, and statement/minimum presets in `PayCardSheet`.
- `accounts-financial-analytics`: Ledger-derived portfolio/account Balance History series (`1M`/`3M`/`6M`/`1Y`/`All`), `Spending ≠ repayment` monthly purchase-vs-repayment comparison analytics, currency-scoped multi-currency safety, and deterministic billing insights in Light (`Frosted Pearl`) and Dark (`Midnight Emerald`) themes with Privacy Mode support.

### Modified Capabilities

<!-- None archived in openspec/specs/ yet; Phase 3 builds directly on Phase 1 (accounts-v2-phase1-foundation) and Phase 2 (accounts-v2-phase2-credit-card-engine). -->

## Impact

- **Backend**:
  - New Sequelize migration creating `credit_card_statements` and `credit_card_statement_allocations` (plus constraints/indexes). *(Requires Product Owner schema/migration approval before apply.)*
  - New models in `backend/src/models/` (`creditCardStatement.model.js`, `creditCardStatementAllocation.model.js`) registered in `backend/src/models/index.js`.
  - New/extended services, validators, controllers, and routes under `/api/v1/accounts` (statement CRUD & detail, allocation engine integrated with `creditCard.service.js` and `transaction.service.js`, plus `/api/v1/accounts/analytics/*` or `/api/v1/accounts/balance-history` & `/spending-vs-repayment` endpoints).
- **Frontend**:
  - Extended `frontend/src/types/account.ts`, new API helpers under `frontend/src/features/accounts/api/`, updated `AccountsPage.tsx`, `CreditCardCenter.tsx`, `AccountInspectorSheet.tsx`, `PayCardSheet.tsx`, and new analytics/billing components & sheets under `frontend/src/features/accounts/components/` reusing Recharts/UI primitives.
- **Verification**:
  - Comprehensive financial regression unit/controller/migration tests (Nov–Dec billing split, same-month purchase+repayment, multi-statement carry-forward, partial repayments, full repayment, minimum-due tracking, overpayments, purchase edit/delete discrepancy flagging, repayment reversal allocation cleanup, non-card rejection, and multi-currency non-mixing) plus frontend component & responsive/theme/privacy QA.
