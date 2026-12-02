# Proposal

## Why

Phases 1–4 of PocketPal's Liquid Glass v3 redesign modernized the `/transactions` responsive layout, reporting period & advanced filters, contextual inspector & composer, and rich-text purchase notes, while multi-selection and bulk operations remain incomplete and unsafe: `TransactionsPage` deletes selected items via parallel `Promise.allSettled(DELETE /transactions/:id)` calls (risking partial balance reversals or race conditions when linked transfer legs or spread slices are both selected), `TransactionsActivityFeed` renders permanent checkboxes on tablet/mobile rows instead of a dedicated selection mode, pagination drops cross-page selections silently, and there is no floating contextual toolbar, bulk category change, or CSV export. Implementing Phase 5 (`transactions-ui-v3-bulk-actions`) completes the approved Liquid Glass v3 experience (`design/transaction page/pocketpal-liquid-glass-mockup-v3.html`) backed by atomic, server-authoritative financial operations.

## What Changes

- **Responsive Multi-Selection UX (`Desktop`, `iPad`, `iPhone`):**
  - **Desktop (`>= 1280px`):** Keep clean row checkboxes plus a tri-state `Select all on page` header checkbox (`checked` / `indeterminate` / `unchecked`), keyboard-accessible row selection (`Space`/checkbox), and selected row highlighting (`.bg-chip`).
  - **iPad (`768px–1279px`) & iPhone (`< 768px`):** Remove permanent checkboxes from normal feed rows to eliminate visual clutter. Add a dedicated `Select` / `Cancel` (`aria-pressed`) toggle in the panel heading beside the transaction count; entering selection mode reveals `24px` circular selection indicators (swapping category icon tiles) and switches row tap from inspecting to toggling selection. On iPhone, hide the fixed bottom navigation dock while selecting so the floating Liquid Glass bulk action bar sits cleanly above device safe areas.
  - **Floating Contextual Liquid Glass Bulk Bar:** Replace the Phase 1 inline delete banner with the responsive `.liquid-glass-strong` floating bottom pill toolbar showing live selected count, explicit selection-scope toggle (`Select all N matching` / `All matching selected` / clear), separator, and `Category`, `Export`, and destructive `Delete` actions (3-column grid + floating `Clear` chip on iPhone; compact single pill anchored over main content on iPad/Desktop).

- **Explicit Selection Scope & Pagination/Filter Hygiene:**
  - Model two explicit scopes: **Selected IDs** (known `transaction_id` set preserved across page/limit changes within the active filter query) and **Select all matching** (`all_matching` across all pages of the active server-side filter query, optionally tracking per-row deselections as `exclude_ids`, backed by `expected_total` snapshot validation).
  - Clear selection and exit selection mode whenever filters, reporting period, search query, or sort order change, and reset invalid/vanished selections gracefully after data refresh without surprising hidden mutations.

- **Server-Authoritative Atomic Bulk Endpoints (Backend):**
  - `POST /api/v1/transactions/bulk/preview` — Inspects the intended scope (`ids` or active `filter` + `exclude_ids`) scoped by `req.user.user_id`, returning exact matched count, effective delete count (expanding linked transfer groups and amortized spread groups), distinct normalized `type` set, linked-record eligibility flags, and shared `category_id` if uniform.
  - `PATCH /api/v1/transactions/bulk/category` — Validates `expected_total` (aborting with `409 Conflict` if matching records drifted), enforces single normalized transaction type across all targeted records (`400` on mixed types), blocks internal savings transfers, mirror legs, and amortized spread slices (`400`, matching existing edit invariants), validates active/accessible category compatibility (`category.type === tx.type` and owned/system/non-hidden/active), updates all targeted rows inside a single `sequelize.transaction(...)` without altering amounts, balances, FX snapshots, or transfer metadata, and logs non-blocking privacy-safe audit metadata.
  - `POST /api/v1/transactions/bulk/delete` — Replaces unsafe client-side parallel `DELETE` loops with one atomic `sequelize.transaction(...)` operation scoped by `req.user.user_id` with `expected_total` revalidation, deduplicated resolution of linked transfer pairs (`transfer_group_id`) and amortized expense groups (`amortization.group_id`), deterministic balance reversals per affected account, soft-delete (`paranoid: true`) of every resolved record, all-or-nothing rollback on any failure, and non-blocking audit logging.
  - `POST /api/v1/transactions/export` — Server-side scoped CSV export (`text/csv; charset=utf-8` with UTF-8 BOM and strict `POST` JSON body so filters/selected IDs never leak into URLs/logs, scoped strictly by `req.user.user_id`) outputting all intended records (single page, multi-page explicit IDs, or all matching filters across pages), preserving formatted Phase 4 `notes` (human-readable plain/structured text plus optional Markdown integrity), handling quotes/commas/newlines/Unicode/currency decimal precision, and neutralizing spreadsheet formula injection (`=`, `+`, `-`, `@`, leading whitespace/tabs).

- **Explicit Scope Exclusions:**
  - **No bulk duplication:** Bulk duplicate is explicitly out of scope for Phase 5.
  - **No database schema migration:** Zero new columns or tables required (`transactions`, `categories`, `accounts`, `logs` already support all required fields).
  - **No new npm dependencies:** Reuse existing Radix/shadcn primitives (`Dialog`, `AppModal`, `Checkbox`, `Select`, `Button`), `lucide-react`, `sonner` toasts, Express/Joi/Sequelize, and Node/TS test runners.

## Capabilities

### New Capabilities

- `transactions-bulk-actions`: Multi-select scope architecture (`ids` vs `all_matching` with `expected_total` revalidation), floating Liquid Glass contextual bulk toolbar and dialogs across Desktop/iPad/iPhone, atomic server-side bulk category reassignment with mixed-type and linked-record guardrails, atomic server-side bulk deletion with deduplicated linked transfer/amortization balance reversals and rollback, and injection-safe multi-scope CSV export preserving Phase 4 rich-text notes.

### Modified Capabilities

- `transactions-responsive-layout`: Supersedes permanent tablet/mobile row checkboxes with dedicated `Select` / `Cancel` selection mode (`24px` circular row indicators, tap-to-toggle, iPhone bottom-dock auto-hide during selection), replaces the inline desktop selection bar with the floating Liquid Glass bulk action bar, and removes the Phase 1–4 deferral on Phase 5 bulk category, bulk delete, and CSV export while keeping bulk duplication excluded.

## Impact

- **Backend (`backend/`):**
  - `backend/src/routes/transaction.routes.js` (register `/bulk/preview`, `/bulk/category`, `/bulk/delete`, `/export` routes before `/:id`)
  - `backend/src/validators/transaction.validation.js` (Joi schemas for bulk scope `ids` vs `filter`, `expected_total`, bulk category payload, bulk delete payload, CSV export payload)
  - `backend/src/controllers/transaction.controller.js` (controller handlers validating inputs, scoping by `req.user.user_id`, setting safe CSV download headers, returning `ApiResponse`)
  - `backend/src/services/transaction.service.js` (+ small helper module e.g. `backend/src/utils/transactionCsv.js` if extracted for pure CSV escaping/unit testing)
  - `backend/tests/transactions-and-transfers.test.js` & `backend/tests/transactionBulkCsv.test.js`
- **Frontend (`frontend/`):**
  - `frontend/src/types/transaction.ts` (selection scope & bulk preview/mutation request/response contracts)
  - `frontend/src/features/transactions/utils/bulkSelection.ts` (pure scope helpers, client-side fallback/formatting helpers, selection transitions)
  - `frontend/src/features/transactions/components/TransactionsBulkBar.tsx` (floating Liquid Glass v3 toolbar for Desktop/iPad/iPhone)
  - `frontend/src/features/transactions/components/TransactionsBulkDialogs.tsx` (Bulk Change Category modal with mixed-type/linked-record blockers & category selector + confirmation preview, and Bulk Delete irreversible confirmation modal with linked-group disclosure)
  - `frontend/src/features/transactions/components/TransactionsActivityFeed.tsx` (iPad/iPhone `isSelecting` circular indicator mode)
  - `frontend/src/features/transactions/components/index.ts`
  - `frontend/src/components/layout/AppShell.tsx` (clean hide of mobile bottom dock when `TransactionsPage` selection mode is active via shared UI/event/context state, restoring automatically on unmount/cancel)
  - `frontend/src/pages/TransactionsPage.tsx` & `frontend/src/index.css`
  - `frontend/tests/transactionBulkSelection.test.ts` (plus CSV/scope unit tests)
- **Risks & Approvals Required Prior to Implementation:**
  - **New Backend API Endpoints:** Adds 4 authenticated endpoints under `/api/v1/transactions/*` per `tooling-ci-workflow` checklist (no DB schema migration needed).
  - **Cross-Page `all_matching` Mutation Risk:** Mitigated via server-authoritative `expected_total` snapshot check (`409 Conflict` if records changed between selection and confirmation) plus explicit preview step disclosing exact affected count (and linked transfer/spread expansion count) before destructive delete or category update.
  - **No New Packages / No Schema Changes:** Zero package installations (`dependency-approval.md`) and zero migrations.
