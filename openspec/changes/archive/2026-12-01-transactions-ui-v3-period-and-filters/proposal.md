# Proposal

## Why

Phase 1 (`transactions-ui-v3-responsive-foundation`) delivered PocketPal's Liquid Glass v3 theme, adaptive shell, KPI cards, desktop table, iPad split inspector, and iPhone grouped feed, while intentionally keeping legacy `MonthPickerField` and `TransactionsFiltersSheet` controls. In the current implementation, header month selection (`selectedYyyyMm`) silently overrides independent `date_from`/`date_to` pickers inside the filter drawer, amount range filters expose raw integer minor units (`e.g. 1000`), and active filter chips are missing. Phase 2 (`transactions-ui-v3-period-and-filters`) aligns the reporting period and advanced filter UX with the approved Liquid Glass v3 design (`design/transaction page/pocketpal-liquid-glass-mockup-v3.html`) while strengthening financial correctness.

## What Changes

- Consolidate date filtering into one authoritative 3-mode **Reporting Period** state (`all`, `month`, `custom`) with a **Jan–Dec** year-navigable month grid, validated custom start/end date inputs (`YYYY-MM-DD`), explicit **All time** mode, and synchronized header period label.
- Render the Reporting Period control as an anchored Liquid Glass popover on Desktop (`>= 1280px`) and iPad (`768px–1279px`), and as a touch-friendly bottom sheet on iPhone (`< 768px`).
- Redesign `TransactionsFiltersSheet` to match Liquid Glass v3 responsive presentation: a right-side Liquid Glass drawer on Desktop (`~427px`) and iPad (`~380px`), and a near-full-height sticky-footer bottom sheet (`~91dvh`) on iPhone (`< 768px`).
- Remove redundant independent `date_from` / `date_to` pickers from `TransactionsFiltersSheet` and direct date-range edits to the unified Reporting Period control while retaining Type, Source, Account, Category, and Amount range filters plus loading, option-fetch error, validation, and empty states.
- Upgrade amount range presentation from raw minor-unit integers to currency-aware major-unit decimal inputs mapped explicitly to backend integer `amount_min` / `amount_max` (`amount_minor`), guarded when accounts span multiple currencies without FX conversion rules.
- Synchronize `All / Income / Expense / Savings` toolbar tabs with the advanced `Type` filter, display removable **Active Filter Chips** with one-click removal (`×`), distinguish drawer-only **Clear filters** from global **Reset all**, reset `page` to `1` and clear stale `selectedTransactionIds` on filter/period changes, and keep `/transactions` rows and `/transactions/summary` KPIs backed by identical query parameters.

## Capabilities

### New Capabilities

- `transactions-period-and-filtering`: Unified 3-mode reporting period state and responsive popover/sheet control, Liquid Glass responsive advanced filter drawer/sheet, synchronized toolbar tabs and removable active filter chips (`Clear filters` vs `Reset all`), selection/pagination hygiene, and currency-scoped major-to-minor amount filter presentation.

### Modified Capabilities

- `transactions-responsive-layout`: Supersede the Phase 1 exclusion of the multi-mode period picker and active filter chips bar cleanly, and define responsive placement and accessibility behavior for the Phase 2 period trigger, chips bar, and filter drawer/sheet across Desktop, iPad, and iPhone without altering transaction creation, editing, notes, or bulk actions.

## Impact

- **Affected Frontend Modules:** `frontend/src/pages/TransactionsPage.tsx`, `frontend/src/types/transaction.ts`, `frontend/src/features/transactions/utils/queryParams.ts`, new pure helpers (e.g. `periodAndFilters.ts` + minor-unit conversion helpers), `frontend/src/features/transactions/components/TransactionsFiltersSheet.tsx`, new `TransactionsPeriodControl.tsx` and `TransactionsActiveFilterChips.tsx`, `frontend/src/features/transactions/components/index.ts`, `frontend/src/index.css`, and unit tests under `frontend/tests/`.
- **Unaffected Systems & Explicit Non-Goals:** Zero modifications to `backend/`, PostgreSQL schemas, migrations, or REST API contracts; `MonthPickerField.tsx` (used by `BudgetsPage.tsx`) remains intact and untouched; `CreateTransactionModal.tsx`, rich-text purchase notes, and bulk category/export features remain out of scope for Phase 2; no new npm packages introduced.
