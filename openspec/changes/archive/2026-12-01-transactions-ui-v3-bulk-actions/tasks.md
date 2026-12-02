# Tasks

## 1. Backend CSV Serialization & Joi Bulk Scope Validators

- [x] 1.1 Create `backend/src/utils/transactionCsv.js` implementing pure BigInt/integer minor-unit decimal amount formatting, `notesToPlainText` export formatting, RFC 4180 quoting/newlines/Unicode escaping, UTF-8 BOM output, and spreadsheet formula-injection neutralization (`=`, `+`, `-`, `@` with optional leading whitespace, excluding signed numeric Amount cells), and verify with new unit tests in `backend/tests/transactionBulkCsv.test.js` (`npm test --prefix backend`).
- [x] 1.2 Extend `backend/src/validators/transaction.validation.js` with `bulkScopeSchema` (`ids` vs `filter` + `exclude_ids` + `expected_total`), `bulkPreviewSchema`, `bulkCategorySchema`, `bulkDeleteSchema`, and `exportTransactionsSchema`, and verify validation edge cases (empty IDs, oversized arrays, invalid filters, missing `category_id`) in `backend/tests/transactionBulkCsv.test.js`.

## 2. Backend Bulk Services, Routes, Rollback & Financial Integrity

- [x] 2.1 Implement `previewBulkTransactions`, `bulkUpdateTransactionCategory`, `bulkDeleteTransactions`, and `exportTransactionsCsv` in `backend/src/services/transaction.service.js` enforcing `user_id` ownership, `expected_total` `409` concurrency detection, single-transaction atomicity (`sequelize.transaction`), mixed-type and internal-transfer/mirror/amortized category guards, deduplicated linked-group deletion and per-account balance reversals, and privacy-safe `void createLog(...)` audits; verify via unit/regression tests in `backend/tests/transactions-and-transfers.test.js` covering transfer pair deduping, spread group deduping, rollback on error, repeat-delete safety, cross-user rejection, and category type mismatches.
- [x] 2.2 Register `/bulk/preview`, `/bulk/category`, `/bulk/delete`, and `/export` routes before `/:id` in `backend/src/routes/transaction.routes.js` and add `previewBulkTransactions`, `bulkUpdateCategory`, `bulkDeleteTransactions`, and `exportTransactions` handlers in `backend/src/controllers/transaction.controller.js` (`text/csv; charset=utf-8` headers + `ApiResponse`); verify route ordering and controller error mapping with `npm run lint --prefix backend` and `npm test --prefix backend`.

## 3. Frontend Selection-State Architecture, Scope Helpers & UI Foundations

- [x] 3.1 Extend `frontend/src/types/transaction.ts` with `TransactionSelectionScope`, bulk preview, bulk category, bulk delete, and CSV export contracts, and create `frontend/src/features/transactions/utils/bulkSelection.ts` implementing scope transitions (toggle ID, toggle current page, upgrade to `all_matching`, per-row exclusions, page/limit preservation, filter/period/search/sort reset, vanished-ID reconciliation, client eligibility checks, and Blob CSV download helper); verify all scope and eligibility rules in `frontend/tests/transactionBulkSelection.test.ts` (`npm test --prefix frontend`).
- [x] 3.2 Update `frontend/src/components/ui/checkbox.tsx` to render `Minus` indicator on `"indeterminate"` state, and add minimal `isMobileTransactionSelectionActive` state in `frontend/src/stores/useUIStore.ts` plus conditional mobile dock hiding (`opacity-0 invisible pointer-events-none`) in `frontend/src/components/layout/AppShell.tsx` (resetting safely on route unmount); verify `npm run typecheck --prefix frontend`.

## 4. Responsive Liquid Glass Selection UI & TransactionsPage Integration

- [x] 4.1 Update `frontend/src/features/transactions/components/TransactionsActivityFeed.tsx` to remove permanent row checkboxes, render `24px` circular selection indicators replacing category icon tiles when `isSelectionMode` is active, and toggle selection on row click when selecting; create `frontend/src/features/transactions/components/TransactionsBulkBar.tsx` matching `.liquid-glass-strong` v3 styling, counts, `"Select all N matching"` toggle, `Category` / `Export` / `Delete` actions, and Desktop/iPad/iPhone layouts (`frontend/src/index.css` safe-area & tablet centering rules); export from `frontend/src/features/transactions/components/index.ts`.
- [x] 4.2 Create `frontend/src/features/transactions/components/TransactionsBulkDialogs.tsx` implementing accessible Liquid Glass v3 dialogs for Bulk Category (mixed-type notice, linked-record block notice, type-filtered active category `Select`, budget/goal attribution notice, submit spinner lock) and Bulk Delete (irreversible count + linked-group disclosure, duplicate-submit lock, `409`/error handling preserving selection).
- [x] 4.3 Wire selection scope state, desktop tri-state header checkbox, mobile/tablet `Select` / `Cancel` heading toggle, multi-page ID retention, filter/period/search/sort reset, preview-backed Category/Delete/Export flows, post-success ledger/summary/account refreshes, and `sonner` feedback toasts into `frontend/src/pages/TransactionsPage.tsx`; verify `npm run lint --prefix frontend`, `npm run build --prefix frontend`, and `npm test --prefix frontend` pass cleanly.

## 5. End-to-End Integration, Security & Visual Fidelity Verification

- [x] 5.1 Execute full backend and frontend automated verification suites (`npm run lint --prefix backend`, `npm test --prefix backend`, `npm run lint --prefix frontend`, `npm run build --prefix frontend`, `npm test --prefix frontend`) and verify zero regressions across Phases 1–4 features (period picker, filters, inspector, create/edit/clone, rich-text notes).
- [ ] 5.2 Verify end-to-end visual fidelity against `design/transaction page/pocketpal-liquid-glass-mockup-v3.html` across Desktop (`>= 1280px`), iPad (`768px–1279px`), and iPhone (`< 768px`) in both Midnight Emerald and Frosted Pearl, plus live API checks against non-production test data for multi-page selection, `all_matching` `409` concurrency guard, atomic linked bulk delete balance reversal, bulk category restrictions, and CSV formula/Unicode/notes fidelity.

## Workflow follow-up

- Obtain user/product-owner approval before implementing any backend or frontend code changes.
- Archive `transactions-ui-v3-bulk-actions` via `openspec archive` once implementation and verification pass acceptance criteria.
