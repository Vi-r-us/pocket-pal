# Proposal

## Why

Phases 1–5 of PocketPal's Liquid Glass v3 redesign are implemented locally across the frontend and backend, yet two critical gaps block production readiness: (1) live Chromium visual parity and interactive QA across viewports `320×568` through `1920×1080` (including open tasks from Phases 3–5) have not yet been executed against `design/transaction page/pocketpal-liquid-glass-mockup-v3.html`, and (2) code inspection reveals concrete visual, responsive (`320×568` / `640–767px`), accessibility, performance, CI-lint, and financial-integrity defects (notably a pre-existing `transaction.service.js` `# TODO` bug where single-edit `assertTransferEditableFields` passes `metadata` instead of `transaction`, failing to block forbidden primary-leg edits). Phase 6 (`transactions-ui-v3-final-polish-and-qa`) plans targeted polish, defect resolution, reproducible screenshot comparison, and full financial/functional regression sign-off without introducing any new design direction, schema migration, or npm dependency.

## What Changes

- **Targeted Visual & Responsive Polish (`TransactionsPage` & shared shell tokens):**
  - Align `PageHeaderControlsSlot` inline-vs-subrow breakpoint with `AppShell`'s `md:` (`768px`) mobile boundary so `640px–767px` viewports do not squeeze inline period controls into the mobile header.
  - Polish Hero `Net cash flow` card `.stat-bubble` icon badge on `>= 768px`, unify desktop table type pills onto `.v3-pill-income` / `.v3-pill-expense` / `.v3-pill-savings` semantic tokens, distinguish checked bulk-selection rows from active inspector focus, and tune `320×568` compact sizing for KPI figures, 4-tab filter segments, and floating `TransactionsBulkBar` buttons so text and currency never clip or overflow.
  - Surface partial `/transactions/summary` fetch failures visibly with Retry instead of silently showing empty/zero fallback indicators.
- **Accessibility, Performance & CI Readiness:**
  - Replace `background-attachment: fixed` on `body` in `frontend/src/index.css` to eliminate iOS Safari / Chromium scroll repaint jank.
  - Memoize `transactionColumns` and stable row handlers in `TransactionsPage.tsx` so typing in the search bar does not rebuild table definitions or force avoidable row re-renders.
  - Verify WCAG AA contrast, keyboard navigation, focus traps, `prefers-reduced-motion`, `prefers-reduced-transparency`, and `prefers-contrast` across Midnight Emerald and Frosted Pearl.
  - Audit and clean up pre-existing ESLint violations if explicitly scoped (or separate shared-UI lint blocker resolution so `frontend-ci.yml` `npm run lint` passes).
- **Financial-Integrity Bug Fix & Isolated PostgreSQL Verification:**
  - Fix the pre-existing `# TODO` defect in `backend/src/services/transaction.service.js` (`assertTransferEditableFields`: pass `transaction` instead of `metadata` to `isInternalTransferSavings(transaction)`), turning the `# TODO` test in `backend/tests/transactions-and-transfers.test.js` into an enforced passing regression test.
  - Run isolated test-database migrations + live API integration checks and reproducible side-by-side Chromium screenshot verification against `design/transaction page/pocketpal-liquid-glass-mockup-v3.html` across all 10 viewports (`320×568` to `1920×1080`) in both themes before archiving Phases 2–6.

## Capabilities

### New Capabilities

- `transactions-final-qa-and-polish`: Severity-ranked visual fidelity polish, responsive edge-case hardening (`320px–1920px`), `TransactionsPage` render/compositor performance optimizations, partial summary error visibility, single-edit internal-transfer guard fix, reproducible mockup-vs-app screenshot QA process, and full isolated-DB financial & functional sign-off gates.

### Modified Capabilities

- `transactions-responsive-layout`: Clarifies Hero `.stat-bubble` parity, table pill token consistency, bulk-selected vs inspector-focused row distinction, `320px` ultra-compact control sizing, and visible summary error states across viewports.
- `liquid-glass-shell-theme`: Aligns `PageHeaderControlsSlot` responsive switch (`md:` `768px`) with `AppShell` mobile/tablet boundaries and removes `body` `background-attachment: fixed` compositor overhead while preserving Midnight Emerald, Frosted Pearl, and reduced-transparency fallbacks.

## Impact

- **Visual Reference Note:** The approved HTML v3 mockup in the repository is at `design/transaction page/pocketpal-liquid-glass-mockup-v3.html` (no `design/pocketpal-transactions-v3.html` path exists on disk).
- **Primary Affected Files:**
  - `frontend/src/index.css`, `frontend/src/components/layout/PageHeaderControlsSlot.tsx`
  - `frontend/src/features/transactions/components/TransactionsSummaryGrid.tsx`, `TransactionsBulkBar.tsx`, `TransactionsActivityFeed.tsx`, `CreateTransactionModal.tsx`, `TransactionsFiltersSheet.tsx`, `TransactionsPeriodControl.tsx`
  - `frontend/src/pages/TransactionsPage.tsx`
  - `backend/src/services/transaction.service.js`, `backend/tests/transactions-and-transfers.test.js`
  - Optional shared-lint cleanup if approved (`frontend/src/components/ui/*`, `PageHeaderControlsContext.tsx`, `budgets/*`) to unblock `frontend-ci.yml`
- **Dependencies & Schema:** Zero new npm packages; zero database migrations or schema modifications.
- **Unfinished Prerequisites:** Chrome remote debugging (`chrome://inspect/#remote-debugging`) and an isolated local/test PostgreSQL instance are required during implementation for screenshot comparison and live financial/API QA.
