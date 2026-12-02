# Tasks

## 1. Types, Authoritative Period State, and Currency-Scoped Filter Helpers

- [x] 1.1 Update `frontend/src/types/transaction.ts` (`TransactionPeriodFilter` union and `AdvancedFilterState` excluding drawer date fields) and `frontend/src/features/transactions/utils/queryParams.ts` (`buildTransactionQueryParams` consuming unified `period: TransactionPeriodFilter` cleanly without `date_from`/`date_to` overrides); update `frontend/tests/transactionQueryParams.test.ts` and verify `npm test` and `npm run typecheck` pass in `frontend/`.
- [x] 1.2 Create `frontend/src/features/transactions/utils/periodAndFilters.ts` (period header label formatting, custom date range validation, currency exponent resolution, major-to-minor / minor-to-major conversion helpers, mixed-currency account guard, active filter chip builder, and advanced filter counter), register in `frontend/tsconfig.test.json`, add comprehensive unit tests in `frontend/tests/transactionPeriodAndFilters.test.ts`, and verify `npm test` and `npx eslint` pass.

## 2. Liquid Glass v3 Styling Tokens and Viewport Hook

- [x] 2.1 Add Liquid Glass v3 Phase 2 utility classes to `frontend/src/index.css` (`.v3-period-popover`, `.v3-filter-drawer`, `.v3-month-cell`, `.v3-active-chip`, light/dark `color-scheme` date input rules, and `prefers-reduced-transparency` / `prefers-reduced-motion` fallbacks) and create `frontend/src/hooks/useMediaQuery.ts` matching Tailwind `md` (`(max-width: 767px)`); verify `npm run typecheck`, `npx eslint src/hooks/useMediaQuery.ts`, and `npm run build` succeed.

## 3. Unified Reporting Period Control and Active Filter Chips

- [x] 3.1 Create `frontend/src/features/transactions/components/TransactionsPeriodControl.tsx` implementing the three-mode period selector (`All time`, `Month` with Jan–Dec grid and prev/next year controls, `Custom` date range with inline validation), rendered as an anchored Liquid Glass `Popover` on Desktop/iPad (`>= 768px`) and a touch-friendly bottom `Sheet` (`min-h-[44px]` cells) on iPhone (`< 768px`), plus header/sub-row trigger button matching `design/transaction page/pocketpal-liquid-glass-mockup-v3.html`; verify `npx eslint` and `npm run typecheck`.
- [x] 3.2 Create `frontend/src/features/transactions/components/TransactionsActiveFilterChips.tsx` rendering removable active filter chips (`Period`, `Type`, `Account`, `Category`, `Source`, `Min`, `Max`, `Search`) and `Reset all` button with accessible labels and wrapping mobile layout; verify `npx eslint` and `npm run typecheck`.

## 4. Responsive Liquid Glass Filter Drawer and Page Synchronization

- [x] 4.1 Redesign `frontend/src/features/transactions/components/TransactionsFiltersSheet.tsx` to adapt between a right-side Liquid Glass drawer (Desktop `427px`, iPad `380px`) and a near-full-height sticky-footer bottom sheet (`91dvh`) on iPhone, remove conflicting date inputs in favor of the Period/Type cross-reference note, surface currency-scoped major-unit amount range inputs with multi-currency guardrails, implement `Clear filters` (advanced filters only) vs `Apply filters`, and preserve option loading/error/validation states; verify `npx eslint` and `npm run typecheck`.
- [x] 4.2 Export new components in `frontend/src/features/transactions/components/index.ts` and integrate `TransactionsPeriodControl`, `TransactionsFiltersSheet`, `TransactionsActiveFilterChips`, 2-way `All / Income / Expense / Savings` type synchronization, pagination reset (`page = 1`), synchronous `selectedTransactionIds` clearing on filter/period changes, and list/summary query parity in `frontend/src/pages/TransactionsPage.tsx`; verify `npx eslint src/pages/TransactionsPage.tsx`, `npm run typecheck`, `npm test`, and `npm run build`.

## 5. End-to-End Verification and Visual Parity Audit

- [x] 5.1 Run full `frontend/` checks (`npm run typecheck`, `npm test`, `npm run build`, and `npx eslint` across all modified/created files) and confirm `backend/`, `MonthPickerField.tsx`, and `BudgetsPage.tsx` remain untouched (`git diff --name-only`).
- [x] 5.2 Capture and inspect screenshots of `/transactions` in both **Midnight Emerald** (`.dark`) and **Frosted Pearl** (`light`) against `design/transaction page/pocketpal-liquid-glass-mockup-v3.html` across Desktop (`1280×800`, `1440×900`, `1920×1080`), iPad (`768×1024`, `820×1180`, `1024×768`), and iPhone (`375×812`, `390×844`, `430×932`), verifying Period popover/sheet modes, Filter drawer/sheet responsiveness, chip removal, `Clear filters` vs `Reset all`, mixed-currency amount guard, keyboard focus, reduced transparency/motion, and `/budgets` smoke check.

## Workflow follow-up

- Archive `transactions-ui-v3-period-and-filters` via `/openspec-archive-change` after Phase 2 verification and product-owner acceptance.
