# Proposal

## Why

Phase 1 and Phase 2 of PocketPal's Liquid Glass v3 redesign modernized the `/transactions` layout, KPI cards, reporting period selector, and advanced filtering experience, while leaving two core interaction flows behind: desktop rows cannot open a details inspector directly, and creating, editing, or cloning a transaction still relies on an unstyled three-step dialog (`Details` → `More details` → `Review`) that sends locked fields on linked transfers and amortized expenses instead of honoring backend edit constraints. Aligning the Transaction Inspector and the Create / Edit / Clone Transaction workflow with `design/transaction page/pocketpal-liquid-glass-mockup-v3.html` completes a cohesive, responsive, financially safe transaction management workflow across desktop, iPad, and iPhone.

## What Changes

- **Responsive Transaction Inspector (`Desktop`, `iPad`, `iPhone`):**
  - Enable clicking or keyboard-activating (`Enter` / `Space`) desktop table rows in `TransactionsPage` (ignoring clicks inside checkboxes, action buttons, and menu items) to open a Liquid Glass details inspector drawer/panel without altering Phase 1's table column density or layout.
  - Refine `TransactionInspectorPanel` (iPad sticky split-view right inspector) and `TransactionDetailSheet` (iPhone native-style bottom sheet) to share unified metadata formatting (`title` + parsed `notes` block, amount & currency, type, date & time, account, category, source, budget/accounting date, savings transfer destination details, and spread/amortization schedule details), along with `Edit Transaction`, `Duplicate Transaction`, `Delete Transaction` (with confirmation), and `Close` / `Done` actions.
  - Surface explicit guardrails for linked transfer mirror legs (`transfer_leg === "mirror"`, which the backend prohibits editing directly) and clear explanations of locked fields on primary transfers and spread expenses.

- **Two-Stage Reusable Create / Edit / Clone Composer (`CreateTransactionModal`):**
  - Replace the current three-step wizard (`Details` → `More details` → `Review`) with the v3 two-stage flow (`Stage 1: Details` → `Stage 2: Review`) shared across `"create"`, `"edit"`, and `"clone"` modes.
  - Present a prominent hero amount input with account-derived currency, compact segmented `Expense / Income / Savings` selector, account, category, title/payee, date & time, plain-text notes (`maxLength={120}` serialized via the existing `Payee (notes)` `description` convention), and contextual type-specific options (Expense 1–24 month spreading, Income `"Count toward next month"` accounting date, Savings `"Allocate on this account"` vs `"Transfer to another account"` with same-currency active destination filtering and external option).
  - Enforce Stage 1 validation before advancing to Stage 2, show clear backend-faithful financial effects on `Review` with context-sensitive labels (`Save Transaction`, `Save Changes`, `Create Clone`), prevent double-submission, and add an unsaved-changes discard confirmation dialog before closing on `Escape`, backdrop click, or `Cancel`.
  - Fix existing edit-mode payload mismatches against `backend/src/services/transaction.service.js`: lock `Type`, `Account`, `Category`, `Amount`, and spread/transfer settings when editing an existing internal savings transfer or spread expense, omit locked fields from the `PATCH /transactions/:id` payload so title/notes/timestamp/accounting-date updates succeed cleanly, and block direct edits on `transfer_leg === "mirror"` records.
  - Adapt composer presentation responsively: centered Liquid Glass dialog on Desktop (`>= 1280px`) and iPad (`768px–1279px`), and near-full-height sticky-footer bottom sheet (`91dvh`) with safe-area padding and keyboard scroll clearance on iPhone (`< 768px`).

- **Explicit Scope Exclusions:**
  - **Excluded (Phase 4):** Rich-text HTML notes (`contenteditable` editor, Bold/Italic/Lists formatting, HTML sanitization, separate notes schema/API persistence). Plain-text notes remain serialized in `description` as today.
  - **Excluded (Phase 5):** Multi-select toggle mode on tablet/mobile, floating pill bulk bar, bulk category update, and CSV export. Existing Phase 1 checkbox selection and bulk delete remain unchanged.
  - **No backend or schema modifications:** Preserve all Express/Sequelize models, migrations, endpoints, validators, account-balance deltas, FX computations, transfer linking, and amortization slice creation unchanged.

## Capabilities

### New Capabilities

- `transactions-inspector-and-forms`: Defines the responsive Liquid Glass v3 Transaction Inspector (desktop inspector drawer, iPad sticky inspector, iPhone bottom sheet with mirror-leg and locked-record indicators) and the responsive two-stage (`Details` → `Review`) reusable Create / Edit / Clone transaction composer including type-specific effects, edit locks, unsaved-changes guardrails, and financial review summaries.

### Modified Capabilities

- `transactions-responsive-layout`: Extends Desktop transaction table interaction so row activation opens the contextual Transaction Inspector while keeping existing action menus and selection intact, and narrows the deferral requirement to explicitly keep Phase 4 rich-text notes and Phase 5 bulk actions out of scope while enabling the Phase 3 inspector and two-stage composer.

## Impact

- **Affected Frontend Modules:**
  - `frontend/src/features/transactions/components/CreateTransactionModal.tsx` (and extracted Stage 1 / Stage 2 / Inspector / Confirm subcomponents if helpful)
  - `frontend/src/features/transactions/components/TransactionInspectorPanel.tsx`
  - `frontend/src/features/transactions/components/TransactionDetailSheet.tsx`
  - `frontend/src/features/transactions/components/TransactionRowActions.tsx`
  - `frontend/src/features/transactions/components/index.ts`
  - `frontend/src/features/transactions/utils/presentation.ts` and new pure helper utilities (`frontend/src/features/transactions/utils/transactionForm.ts`) + unit tests (`frontend/tests/`)
  - `frontend/src/components/data-table/DataTableBase.tsx` (optional `onRowClick` / keyboard row activation support without breaking other pages)
  - `frontend/src/pages/TransactionsPage.tsx` and `frontend/src/index.css`
- **Unaffected Systems:** `backend/`, PostgreSQL schema/migrations, `MonthPickerField.tsx`, `BudgetsPage.tsx`, `AccountsPage.tsx`, and `package.json` dependencies remain untouched.
