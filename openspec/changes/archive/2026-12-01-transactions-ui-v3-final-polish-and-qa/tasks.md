# Tasks

## 1. Critical Financial Integrity & Regression Fixes (P0)

- [x] 1.1 Fix `assertTransferEditableFields` in `backend/src/services/transaction.service.js` to pass `transaction` instead of `metadata` to `isInternalTransferSavings(transaction)` so single `PATCH /transactions/:id` on an internal transfer primary leg rejects changes to `account_id`, `amount_minor`, `currency`, `type`, or `category_id` with HTTP `400`; remove `# TODO` and enforce active assertions in `backend/tests/transactions-and-transfers.test.js`, verifying `npm test --prefix backend` passes with 0 skipped/TODO failures.

## 2. Major Responsive, Visual Parity & Performance Polish (P1)

- [ ] 2.1 Align `PageHeaderControlsSlot` (`frontend/src/components/layout/PageHeaderControlsSlot.tsx`) inline vs mobile sub-row breakpoints to `md:` (`768px`) to match `AppShell`, and verify `Transactions`, `Accounts`, and `Budgets` header controls at `640×768` and `768×1024` render with zero crowding or overflow.
- [x] 2.2 Refine ultra-compact `320×568` sizing across `TransactionsSummaryGrid.tsx` (responsive KPI figure scaling + Hero `.stat-bubble` on `md:`/`xl:`), `TransactionsPage.tsx` (4-tab `ToggleGroup` padding, visible `summaryError` banner with Retry), and `TransactionsBulkBar.tsx` (`< 375px` compact action buttons); verify `npm run typecheck --prefix frontend` and `npm run build --prefix frontend`.
- [x] 2.3 Optimize rendering and scrolling performance: replace `body` `background-attachment: fixed` in `frontend/src/index.css` with a non-repainting backdrop layer, and memoize `transactionColumns` + row activation/selection callbacks via `useMemo`/`useCallback` in `frontend/src/pages/TransactionsPage.tsx`; distinguish checked bulk-selection highlight from inspected-row highlight and verify `npm test --prefix frontend`.

## 3. Minor Token Parity & Shared CI Lint Resolution (P2)

- [x] 3.1 Switch desktop table Type pills in `frontend/src/pages/TransactionsPage.tsx` to `.v3-pill-income` / `.v3-pill-expense` / `.v3-pill-savings` and verify contrast/rim highlights across Frosted Pearl and Midnight Emerald; run scoped ESLint (`--max-warnings 0`) cleanly on all modified files.
- [ ] 3.2 Resolve or confirm handling of pre-existing shared ESLint failures (`ui/*`, `PageHeaderControlsContext.tsx`, `budgets/*`, `DataTableBase.tsx`) with product-owner approval so `npm run lint --prefix frontend` matches `.github/workflows/frontend-ci.yml` (`0 errors`).

## 4. Reproducible Screenshot, Accessibility & Isolated-DB QA Sign-Off (Release Gate)

- [ ] 4.1 Capture and compare screenshots from `design/transaction page/pocketpal-liquid-glass-mockup-v3.html` vs live `/transactions` across all 10 target viewports (`320×568`, `375×812`, `390×844`, `430×932`, `768×1024`, `820×1180`, `1024×768`, `1280×800`, `1440×900`, `1920×1080`, plus `640×768`) in Midnight Emerald and Frosted Pearl, verifying `scrollWidth <= innerWidth`, zero dock/toolbar collisions, keyboard navigation, focus traps, WCAG AA contrast, and `prefers-reduced-motion` / `prefers-reduced-transparency` / `prefers-contrast` fallbacks.
- [ ] 4.2 Execute isolated test-PostgreSQL E2E functional & financial verification (migrated test DB, non-production accounts/users): verify reporting periods (`all`, `month`, `custom`), advanced filters/chips/search/sort/pagination, Create/Edit/Clone two-stage forms, rich-text notes XSS safety & search, internal transfers, amortized slices, `accounting_date` attribution, multi-select scopes (`ids` & `all_matching` `409` drift), atomic bulk category/delete balance & budget/goal recalculation, CSV export (quotes/newlines/Unicode/precision/formula neutralization), and cross-user `404` isolation.

## Workflow follow-up

- Obtain explicit product-owner approval on this plan (including Task 3.2 shared-lint scope) before starting `/openspec-apply-change`.
- Archive Phases 2–6 OpenSpec changes cleanly once all verification gates pass.
