# Proposal

## Why

PocketPal's Transactions and Budgets pages have already been redesigned to the Liquid Glass design language, while `AccountsPage` and `CreateAccountModal` remain flat legacy views with critical UX and financial presentation gaps. Specifically, `AccountsPage` currently sums all active accounts into an undifferentiated "Total Balance" metric—treating credit-card liabilities identically to cash/bank assets and ignoring multi-currency separation—computes a misleading "vs last month" balance delta from global cashflow, lacks search, filtering, grouping, asset distribution visibility, an account details inspector, and balance privacy masking, forces mobile users through all three sections stacked simultaneously instead of a genuine stepped wizard, hardcodes `/ 100` minor-unit math, blocks valid negative opening balances supported by the backend, and labels write-capable ledger recalculation endpoints (`/sync-balance`, `/sync-balances`) as "Sync balances" without confirmation or explanation.

Designing **Accounts Liquid Glass v2 — Phase 1 Foundation** (`accounts-v2-phase1-foundation`) establishes an accurate, accessible, responsive desktop/iPad/iPhone Accounts UX & management foundation aligned with [`design/account page/pocketpal-accounts-liquid-glass-v2.html`](../../../design/account%20page/pocketpal-accounts-liquid-glass-v2.html), while cleanly scoping out Phase 2 credit-card repayment flows and Phase 3 statement billing/historical trends for subsequent phases of this release.

## What Changes

- **Expense-safe Account Overview & Current Asset Distribution (`accounts-overview-and-distribution`)**:
  - Replace flat equal summary cards with a clear Liquid Glass overview hierarchy: dominant **Tracked Assets** hero card (`bank`, `savings`, and `cash` positive active balances with active asset count and explicit currency scope), **Savings** supporting card (`savings` balance and percentage share of tracked assets), and conditional **Credit outstanding** (when active `credit_card` accounts exist, displayed distinctly as a liability metric without unverified statement claims) or **Bank & cash** supporting card, plus an unobtrusive `X active · Y total` secondary counter.
  - Remove the misleading global-cashflow `"vs last month"` balance comparison and intentionally exclude prototype-only historical `"Balance history"` time-series charts from Phase 1.
  - Add an interactive **Where your money sits** current asset distribution donut chart covering positive active asset balances by type (`Bank`, `Savings`, `Cash`), excluding credit-card liabilities, supporting click-to-filter type selection and strict multi-currency safety (no cross-currency summation when active accounts span multiple currencies without FX valuation rules).
- **Accounts Workspace, Full-Portfolio Filtering, Inspector & Safe Deep Links (`accounts-workspace-and-inspector`)**:
  - Upgrade the Accounts workspace with account-type segmented tabs (`All`, `Bank`, `Savings`, `Cash`, `Credit cards`), case-insensitive search (`name`, `institution_name`, `account_number_last4`), Desktop/iPad `Cards | Table` view switcher, dedicated responsive mobile cards, and a Liquid Glass **Refine accounts** filter drawer/bottom sheet (`Status`, `Included in net worth`, `Sort by`, `Group by` `None | Type | Institution`), corner applied-filter counter badge, and removable active filter chips (`Clear filters` vs `Reset all`).
  - Add a minimal backward-compatible `include_in_net_worth` boolean query filter to `GET /api/v1/accounts` and guarantee full-portfolio consistency across grouping, sorting, overview metrics, and asset distribution (never computing partial groups or portfolio stats over a single paginated slice).
  - Add a responsive **Account Details Inspector** (right-side drawer on desktop/iPad, bottom sheet on mobile) displaying current balance/liability, account metadata, read-only credit-card utilization metadata (limit, outstanding debt, statement/due day metadata explicitly labeled as non-statement records), opening/ledger details, **Edit account**, **Activate / Deactivate** confirmation, **Reconcile balance** trigger, and **View in Transactions** deep link (`/transactions?account_id=<id>`). Explicitly omit **Delete account** from Phase 1 UI due to unguarded foreign-key deletion behavior in `account.service.js`.
- **Stepped Account Wizard, Balance Privacy & Ledger Reconciliation UX (`accounts-wizard-privacy-reconciliation`)**:
  - Redesign `CreateAccountModal` into a genuine 3-step wizard (`Details` -> `Financial setup` -> `Review`) across desktop, iPad, **and** mobile bottom sheet layouts, adding visual account-type cards (locked in edit mode), currency-exponent-safe minor-unit parsing/formatting, negative opening balance support aligned with backend validation, edit-mode explanation that modifying `opening_balance_minor` shifts `balance_minor` by the delta, explicit review summary, and dirty-form unsaved-changes discard confirmation.
  - Introduce a **Balance privacy** toggle (`eye` / `eye-off`) masking displayed monetary amounts cleanly across Overview, Distribution, Cards, Table, Inspector, and Review surfaces without mutating stored balances or breaking accessibility.
  - Rename misleading `"Sync balance"` / `"Sync balances"` controls to **Reconcile balance** / **Reconcile balances**, explicitly clarify that recalculation uses `opening_balance_minor + recorded transaction deltas` (not an external bank link), require confirmation before invoking write-capable reconciliation endpoints, prevent duplicate submissions, and report adjusted counts clearly.
- **Explicit Exclusions (Deferred to Phases 2–3 or Out of Scope)**:
  - **Phase 2 exclusions**: Credit-card purchase/refund ledger semantics, `Pay card` repayment workflows, paired transfer reversals, and credit-card center/committed-cash previews.
  - **Phase 3 exclusions**: Manual/imported billing cycles, statement due vs unbilled math, minimum due tracking, historical ledger balance-history charts, and insight cards requiring statement/historical services.
  - **Out-of-scope entirely**: AI/LLM summaries, live bank/institution synchronization, statement OCR/matching, third-party aggregators, and demo/illustrative fixture numbers.

## Capabilities

### New Capabilities
- `accounts-overview-and-distribution`: Asset-vs-liability KPI hierarchy, multi-currency valuation guards, "Where your money sits" current asset distribution donut, responsive desktop/iPad/iPhone visual layout, and Midnight Emerald / Frosted Pearl accessibility fallbacks.
- `accounts-workspace-and-inspector`: Searchable, filterable, sortable, and groupable `Your accounts` cards/table workspace (`include_in_net_worth` backend filter parity), responsive Account Details Inspector with credit metadata and safe Transactions navigation, and removal of unsafe delete affordances.
- `accounts-wizard-privacy-reconciliation`: Cross-device 3-step Create/Edit Account wizard with currency-exponent safety and opening-balance/credit-card semantic clarity, Balance Privacy masking, and confirmation-guarded ledger reconciliation terminology/UX.

### Modified Capabilities
- None. (Existing `transactions-period-and-filtering` core filter requirements remain unchanged; `TransactionsPage` URL hydration receives a backwards-compatible optional `account_id` query-param extension.)

## Impact

- **Backend**:
  - `backend/src/validators/account.validation.js` & `backend/src/services/account.service.js` — minimal backward-compatible optional `include_in_net_worth` boolean query filter on `GET /api/v1/accounts` (and optionally a read-only currency reference or reuse of active currencies; zero database schema migrations and zero changes to `transaction.service.js` accounting logic).
  - `backend/tests/` — integration/unit regression coverage for `include_in_net_worth` filtering and Phase 1 account creation/opening-balance delta/reconciliation invariants.
- **Frontend**:
  - `frontend/src/pages/AccountsPage.tsx`
  - `frontend/src/types/account.ts`
  - `frontend/src/features/accounts/` (components, hooks, utilities, filter/grouping/aggregation selectors, inspector drawer/sheet, stepped wizard, reconciliation dialog, privacy store/state)
  - `frontend/src/features/budgets/utils.ts` & `frontend/src/pages/TransactionsPage.tsx` (optional `?account_id=<id>` URL query hydration for `"View in Transactions"` deep link)
  - `frontend/src/components/layout/AppShell.tsx` (sync `/accounts` subtitle & header controls slot without altering app-shell architecture)
  - `frontend/src/index.css` (reuse `.v3-*` / `.v4-*` Liquid Glass primitives plus minimal semantic account-type/privacy utilities for Frosted Pearl and Midnight Emerald)
  - `frontend/tests/` (unit tests covering asset/liability separation, multi-currency guard, filter/sort/group composition, wizard minor-unit precision, privacy masking, and URL deep-link parsing)
- **Visual Design Reference**: [`design/account page/pocketpal-accounts-liquid-glass-v2.html`](../../../design/account%20page/pocketpal-accounts-liquid-glass-v2.html) (Note: prompt cited `design/pocketpal-accounts-v2.html`, which does not exist in this repository; `design/account page/pocketpal-accounts-liquid-glass-v2.html` is the verified local v2 HTML mockup).
