# Tasks

## 1. Theme Tokens and Liquid Glass v3 Foundation

- [x] 1.1 Update `frontend/index.html` (`viewport-fit=cover`), `frontend/src/index.css` (Frosted Pearl `:root` and Midnight Emerald `.dark` tokens, ambient radial glows, `.liquid-glass*` specular rim polish, `.hero-card` surface styling, and safe-area helpers), and `frontend/tailwind.config.js` color mappings; verify `npm run typecheck` and `npm run build` succeed in `frontend/` and toggle light/dark in `ThemeSync` without broken CSS classes.

## 2. Responsive Liquid Glass Navigation Shell

- [x] 2.1 Refactor `frontend/src/components/layout/AppShell.tsx` and `frontend/src/components/layout/PageHeaderControlsSlot.tsx` to implement the floating desktop sidebar (`xl+`, collapsible at `xl+`), compact `74px` iPad floating icon rail (`md`–`xl`), inline page header inside `<main>`, and safe-area-aware iPhone floating bottom dock (`< md`) with a `"Settings"` route item in the profile popover; verify `npx eslint` on modified files, `npm run typecheck`, and desktop/iPad/iPhone visual alignment across `/dashboard`, `/accounts`, `/budgets`, `/goals`, and `/settings`.

## 3. Transactions Summary Cards and Pure Display Helpers

- [x] 3.1 Extract pure transaction display/date-grouping helpers (e.g., `frontend/src/features/transactions/utils/presentation.ts` for date-section grouping, signed amount prefixing, and real-row cash-flow sparkline point calculation) and add unit tests in `frontend/tests/transactionsPresentation.test.ts`; verify `npm test` in `frontend/` passes all new and existing unit tests.
- [x] 3.2 Create `frontend/src/features/transactions/components/TransactionsSummaryGrid.tsx` featuring the Net Cash Flow hero card (signed `tabular-nums`, status signal, and non-fictional sparkline/glow) plus Income, Expenses, and Entries cards across desktop (4-col asymmetric), iPad (3-card adaptive), and iPhone (2-col with full-width hero), preserving mixed-currency and loading states; verify `npx eslint` on the file and `npm run typecheck`.

## 4. Transactions Table, Grouped Feed, Inspector, and Detail Sheet

- [x] 4.1 Apply non-breaking v3 styling refinements to `frontend/src/components/data-table/DataTableBase.tsx`, `DataTableToolbar.tsx`, and `DataTablePagination.tsx` (optional container/header styling and compact pagination support); verify `npm run typecheck` and zero layout regressions on `AccountsPage` and `BudgetsPage`.
- [x] 4.2 Create `frontend/src/features/transactions/components/TransactionsActivityFeed.tsx` (date-grouped touch-friendly list with category icon tiles, selection checkboxes, `TransactionRowActions`, signed `tabular-nums` amounts, loading skeleton, and empty state); verify `npx eslint` and `npm run typecheck`.
- [x] 4.3 Create `frontend/src/features/transactions/components/TransactionInspectorPanel.tsx` (sticky iPad split-view inspector displaying selected transaction details, transfer/spread badges, and Edit/Clone/Delete actions) and `frontend/src/features/transactions/components/TransactionDetailSheet.tsx` (iPhone bottom `Sheet` detail view with Edit/Clone/Delete actions), exporting both from `frontend/src/features/transactions/components/index.ts`; verify `npx eslint` and `npm run typecheck`.
- [x] 4.4 Integrate `TransactionsSummaryGrid`, segmented `All / Income / Expense / Savings` filter tabs, recessed search/filter toolbar, desktop `DataTableBase`, iPad split view (`TransactionsActivityFeed` + `TransactionInspectorPanel`), iPhone feed + `TransactionDetailSheet`, and `DataTablePagination` in `frontend/src/pages/TransactionsPage.tsx` without altering `MonthPickerField`, `TransactionsFiltersSheet`, `CreateTransactionModal`, or bulk-delete behavior; verify `npx eslint src/pages/TransactionsPage.tsx`, `npm run typecheck`, `npm test`, and `npm run build`.

## 5. Cross-Viewport, Theme, Accessibility, and Visual Regression Verification

- [x] 5.1 Run full `frontend/` static/build checks (`npm run typecheck`, `npm test`, `npm run build`, and targeted `npx eslint` on all touched files verifying 0 new errors/warnings) and confirm `backend/` and `frontend/` non-UI logic remain untouched (`git diff --name-only`).
- [x] 5.2 Verify `/transactions` in both Midnight Emerald (`.dark`) and Frosted Pearl (light) at `1440×900` (desktop), `768×1024` (iPad portrait), `1180×820` (iPad landscape), and `390×844` (iPhone) with screenshot inspection against `design/transaction page/pocketpal-liquid-glass-mockup-v3.html`, keyboard focus (`focus-visible`), `prefers-reduced-motion`, `prefers-reduced-transparency`, and smoke checks on `/dashboard`, `/accounts`, `/budgets`, `/goals`, and `/settings`.

## Workflow follow-up

- Archive `transactions-ui-v3-responsive-foundation` via `/openspec-archive-change` after Phase 1 verification and product-owner acceptance.
