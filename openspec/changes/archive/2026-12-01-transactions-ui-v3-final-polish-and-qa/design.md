# Design

## Context

See [proposal.md](proposal.md) for scope and motivation.

### 1. Verified Local Implementation Status (Phases 1–5)

| Phase / OpenSpec Change | Code State (Local `develop`) | Automated Unit / Build Checks | Live Browser / Live Postgres QA |
| :--- | :--- | :--- | :--- |
| **Phase 1** (`transactions-responsive-layout`, archived) | Implemented | Covered in `npm run build --prefix frontend` & `npm test --prefix frontend` | Previously verified pre-Phase 2 |
| **Phase 2** (`transactions-ui-v3-period-and-filters`) | Implemented (`9/9` tasks `[x]`) | Passing unit tests (`transactionPeriodAndFilters.test.ts`, `transactionQueryParams.test.ts`) | Verified during Phase 2; requires final integrated regression pass |
| **Phase 3** (`transactions-ui-v3-inspector-and-forms`) | Implemented (`9/10` tasks `[x]`) | Passing (`transactionForm.test.ts`, `noteMarkdown.test.ts`, `transactions-and-transfers.test.js`) | Task `4.2` live browser check pending |
| **Phase 4** (`transactions-ui-v3-rich-text-notes`) | Implemented (`9/10` tasks `[x]`) + DB migration applied (`20261129000000`) | Passing (`transactionNotes.test.js`, `migrations.test.js`) | Task `4.2` live browser check pending |
| **Phase 5** (`transactions-ui-v3-bulk-actions`) | Implemented (`10/11` tasks `[x]`) | Passing (`transactionBulkCsv.test.js`, `transactionBulkSelection.test.ts`, `transactions-and-transfers.test.js`, scoped ESLint `0` warnings) | Task `5.2` blocked (no Chrome `DevToolsActivePort`) |

- **Visual Reference Path Note:** `design/pocketpal-transactions-v3.html` does not exist on disk; the actual approved HTML v3 mockup in this repository is `design/transaction page/pocketpal-liquid-glass-mockup-v3.html`.
- **Pre-existing CI / Financial Defects Surfaced:**
  1. `backend/src/services/transaction.service.js` line 847 (`assertTransferEditableFields`) passes `metadata` instead of `transaction` to `isInternalTransferSavings(metadata)` (tracked as `# TODO` in `backend/tests/transactions-and-transfers.test.js` line 39).
  2. Repo-wide `npm run lint --prefix frontend` exits `1` on 11 pre-existing ESLint errors and 1 warning in shared UI and Budgets files outside Transactions (`badge.tsx`, `button.tsx`, `button-group.tsx`, `tabs.tsx`, `toggle.tsx`, `monthpicker.tsx`, `PageHeaderControlsContext.tsx`, `budgets/`, `DataTableBase.tsx`).

---

## Goals / Non-Goals

**Goals:**
- Resolve every Critical and Major visual, responsive, accessibility, performance, and financial-integrity defect discovered across Phases 1–5.
- Verify reproducible visual parity against `design/transaction page/pocketpal-liquid-glass-mockup-v3.html` across `320×568`–`1920×1080` in both **Midnight Emerald** and **Frosted Pearl**.
- Validate full financial-integrity and functional regression behavior against an **isolated test PostgreSQL database** using non-production fixtures.

**Non-Goals:**
- Redesigning unrelated pages (`Dashboard`, `Accounts`, `Budgets`, `Goals`, `Settings`).
- Introducing bulk duplication, database migrations, or new npm packages.
- Modifying shared CI lint files outside approval boundaries unless explicitly authorized during apply (keep optional shared lint cleanup explicitly separated).

---

## Decisions & Audit Findings (Classified by Severity)

### Severity Matrix

| ID | Severity | Area | Finding & Impact | Planned Resolution |
| :--- | :--- | :--- | :--- | :--- |
| **C1** | **Critical** | Financial Integrity (`backend/src/services/transaction.service.js`) | `assertTransferEditableFields(transaction, data)` passes `metadata` instead of `transaction` to `isInternalTransferSavings`, allowing single `PATCH /transactions/:id` on an internal transfer primary leg to mutate locked fields (`account_id`, `category_id`, `amount_minor`, `type`). | Pass `transaction` (`isInternalTransferSavings(transaction)`), promote the `# TODO` test in `transactions-and-transfers.test.js` to an active `it(...)` assertion, and verify zero side effects on mirror legs/balances. |
| **C2** | **Critical** | Live Visual & Multi-Viewport QA | Phases 3–5 have not completed live Chromium visual/E2E verification because Chrome remote debugging (`DevToolsActivePort`) was unavailable, and backend tests used mocked Sequelize models rather than live PostgreSQL. | Execute screenshot capture + live interactive API & DB regression suite against isolated test DB + local Chromium once remote debugging is active. |
| **C3** | **Critical** | CI Gate (`frontend-ci.yml`) | Repo-wide `npm run lint --prefix frontend` fails with 11 pre-existing errors + 1 warning in `ui/*`, `PageHeaderControlsContext`, and `budgets/`, preventing green CI pushes. | Resolve or isolate shared ESLint blockers cleanly (explicitly requested/approved during apply) without changing runtime behavior on unrelated pages. |
| **M1** | **Major** | Responsive Shell (`PageHeaderControlsSlot.tsx` vs `AppShell.tsx`) | `AppShell` switches mobile -> tablet at `md:` (`768px`), whereas `PageHeaderControlsSlot` switches at `sm:` (`640px`), causing `640px–767px` intermediate mobile widths to squeeze the period selector inline beside the mobile header title and `+` CTA. | Align `PageHeaderControlsInline` (`hidden md:flex`) and `PageHeaderControlsMobileToolbar` (`md:hidden`) cleanly with `AppShell`'s `768px` breakpoint. |
| **M2** | **Major** | Ultra-Compact Mobile `320×568` (`TransactionsSummaryGrid`, `TransactionsPage`, `TransactionsBulkBar`) | At `320px` width: (a) Income/Expense KPI values (`text-[21px]`) inside `~108px` inner card width risk numeric truncation; (b) 4 segmented filter tabs (`px-2.5`) squeeze `"Expense"` / `"Savings"`; (c) floating `TransactionsBulkBar` 3-column grid (`~84px` per button) squeezes icon + text labels (`Category`, `Export`, `Delete`). | Tune `< 360px` responsive typography/padding (`text-[clamp(17px,5vw,21px)]` on mobile KPIs, `px-1.5 sm:px-2.5` on `ToggleGroupItem`, tighter mobile bulk button spacing/text scaling `text-[10px] min-[375px]:text-[11px]`). |
| **M3** | **Major** | Summary Error Visibility (`TransactionsPage.tsx` lines 295–297) | `fetchTransactionsSummary` `catch` sets `summary = null` silently, rendering `"—"` in KPIs without alerting the user or offering a retry when `/transactions/summary` fails independently. | Track `summaryError` state in `TransactionsPage` and display an inline warning/Retry banner cleanly when `/transactions/summary` fails. |
| **M4** | **Major** | Visual Parity (`TransactionsSummaryGrid.tsx`) | Hero `Net cash flow` card omits the `.stat-bubble` rounded `29px` icon tile shown on Desktop and iPad cards in the v3 mockup (`design/transaction page/pocketpal-liquid-glass-mockup-v3.html`). | Add the `hidden size-[29px] place-items-center rounded-[10px] border border-stroke bg-hover text-v3-accent md:grid` `.stat-bubble` left of `"Net cash flow"` on `md:`/`xl:` while keeping mobile clean. |
| **M5** | **Major** | Performance (`index.css`, `TransactionsPage.tsx`) | (a) `body` uses `background-attachment: fixed`, causing compositor/repaint scroll jank on Safari & mobile WebKit; (b) `transactionColumns` array & row callbacks inside `TransactionsPage` re-allocate on every controlled `searchInput` keystroke. | Move ambient radial background to a lightweight fixed/layered pseudo-element or remove `background-attachment: fixed`, and wrap `transactionColumns` + callbacks in `useMemo`/`useCallback`. |
| **M6** | **Major** | Selection vs Inspector Row Clarity (`TransactionsPage.tsx`) | On Desktop, bulk-checked rows and the currently inspected row both use identical `bg-chip`, making it ambiguous which rows are checked vs opened in the inspector. | Keep `bg-chip` for checked bulk rows and use a subtle accent inset ring (`ring-1 ring-inset ring-v3-accent/45 bg-chip/55`) when active in the inspector only. |
| **N1** | **Minor** | Token Consistency (`TransactionsPage.tsx` lines 72–76) | Desktop table Type pills use Tailwind `bg-type-*/12` utilities whereas Inspector & Detail Sheet use `.v3-pill-income` / `.v3-pill-expense` / `.v3-pill-savings` semantic CSS classes. | Switch desktop table Type pills to `.v3-pill-*` classes so light Frosted Pearl and dark Midnight Emerald tints stay 100% consistent. |
| **N2** | **Minor** | Frosted Pearl Rim & Modal Contrast (`index.css`) | Verify `.v3-panel-md::before` top highlight visibility and `--muted-foreground` WCAG AA (`>= 4.5:1`) contrast on `.v3-hero-card` and `.liquid-glass-strong` in Frosted Pearl during screenshot audit. | Measure contrast ratios via DevTools computed styles and adjust token opacity minimally if any element falls below AA (`4.5:1` / `3:1`). |

---

## Reproducible Screenshot Comparison Strategy

1. **Test Environment & Synthetic Fixture Parity:**
   - Start local PostgreSQL test instance (`docker-compose.yml` or `TEST_DATABASE_URL`, **never production**), run migrations cleanly, and seed/populate deterministic sample transactions covering: single expenses/incomes, spread expense (`amortization`), internal transfer pair (`primary` + `mirror`), external transfer, and multi-line rich-text `notes`.
2. **Mockup Baseline Capture:**
   - Open `design/transaction page/pocketpal-liquid-glass-mockup-v3.html` via local HTTP server, selecting **Desktop (`>=1280`)**, **Tablet**, and **Mobile** presets in both **Emerald** and **Pearl** appearances; capture inner `.app-frame` / `.app-layout` states (default, period popover open, filter drawer open, detail inspector open, two-stage edit modal + rich notes open, mobile/tablet selection mode + bulk bar + bulk category modal).
   - **Explicit Exclusion:** Do NOT copy the mockup's outer studio frame, simulated hardware bezel borders, or fake `.ios-status` bar into the React application.
3. **Production React App Capture Matrix:**
   - Capture live React `/transactions` at all **10 target viewports** (`320×568`, `375×812`, `390×844`, `430×932`, `768×1024`, `820×1180`, `1024×768`, `1280×800`, `1440×900`, `1920×1080`) plus `640×768` intermediate check across **both Midnight Emerald and Frosted Pearl** themes.
   - Verify programmatic DOM metrics alongside visual inspection:
     - `document.documentElement.scrollWidth <= window.innerWidth` at every viewport.
     - Zero overlapped rects between `.mobile-dock` (when visible), `TransactionsBulkBar`, modals/sheets, and sticky footers.
     - Emulated media features (`prefers-reduced-motion: reduce`, `prefers-reduced-transparency: reduce`, `prefers-contrast: more`).

---

## Exact Affected Files

**Backend:**
- `backend/src/services/transaction.service.js` — fix `isInternalTransferSavings(transaction)` in `assertTransferEditableFields`
- `backend/tests/transactions-and-transfers.test.js` — activate & assert the internal-transfer edit guard test cleanly

**Frontend:**
- `frontend/src/index.css` — remove `background-attachment: fixed` scroll jank cleanly; check Frosted Pearl rim & AA contrast tokens
- `frontend/src/components/layout/PageHeaderControlsSlot.tsx` — align `md:` (`768px`) breakpoint with `AppShell`
- `frontend/src/features/transactions/components/TransactionsSummaryGrid.tsx` — add Hero `.stat-bubble` on `md:`/`xl:` and tune `< 360px` currency typography
- `frontend/src/features/transactions/components/TransactionsBulkBar.tsx` — tighten `320px` button padding/text fitting cleanly
- `frontend/src/pages/TransactionsPage.tsx` — memoize `transactionColumns` & callbacks, unify `.v3-pill-*`, distinguish checked vs inspected row styling, display visible `summaryError` banner, tune `320px` tab padding
- **If CI-lint cleanup is approved:** `frontend/src/components/ui/{badge,button,button-group,tabs,toggle,monthpicker}.tsx`, `frontend/src/contexts/PageHeaderControlsContext.tsx`, `frontend/src/components/data-table/DataTableBase.tsx`, `frontend/src/features/budgets/components/{CloneBudgetCategoryModal,CloneBudgetPeriodModal,CreateBudgetModal}.tsx` (to be confirmed with product owner before editing shared/non-Transaction files).

---

## Financial-Integrity & Regression Verification Plan

- **Isolated PostgreSQL Lifecycle Verification:**
  - Verify `npm run db:migrate` cleanly on test DB; run live API CRUD + Bulk + Export requests via authenticated test user session (ownership check with a second isolated test user returning `404` across `GET`, `PATCH`, `DELETE`, `bulk/preview`, `bulk/category`, `bulk/delete`, and `export`).
  - Assert `Account.balance_minor` before & after: ordinary expense/income/allocate savings, internal transfer create + attempt prohibited edit (`400`) + delete both legs, amortized spread create (remainder on slice 0) + notes edit + full group delete, bulk category reassignment (single type passes, mixed/transfer/spread rejected `400`, `409` drift rollback), bulk delete atomic balance reversal + repeat-delete safety, and budget summary (`GET /api/v1/budgets/:yyyyMm/summary`) + goal progress (`GET /api/v1/goals`) recalculation.

---

## Risks / Trade-offs

- **Risk 1: Fixing `assertTransferEditableFields` enforces `400` on callers that previously accidentally edited primary transfer amounts/accounts** → *Mitigation*: Expected behavior per financial-integrity rules & already surfaced by Phase 3 UI edit locks (`CreateTransactionModal` already omits those fields).
- **Risk 2: Aligning `PageHeaderControlsSlot` to `md:` affects `Accounts` & `Budgets` pages at `640px–767px`** → *Mitigation*: Check `Budgets` (`Copy month` + `MonthPickerField`) and `Accounts` at `640px` and `768px` during QA to confirm cleaner sub-row presentation on both routes.
- **Risk 3 (Approval Required): Shared UI / Budgets ESLint fixes vs Transactions-only scope** → Fixing the 11 pre-existing ESLint errors across `ui/*` and `budgets/*` unblocks `frontend-ci.yml`, but touches files outside `TransactionsPage`; keep this cleanly gated on product-owner approval.
- **Risk 4 (Live Prerequisite): Chrome DevTools & Test DB availability** → Live screenshot comparison and PostgreSQL E2E require remote debugging + local test DB running during Phase 6 execution.
