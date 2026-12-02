# Proposal

## Why

With the Phase 1 financial foundation (`correct-budget-financial-foundation`) completed and verified, PocketPal's `BudgetsPage` still uses four flat equally weighted cards, duplicated per-chart type toggles, a basic vertical bar chart, and a plain table without responsive iPad inspector, compact iPhone category cards, health filtering, or Liquid Glass v4 polish. Upgrading the Budgets experience now delivers an expense-first, responsive Liquid Glass v2 UI aligned with the approved [pocketpal-budgets-liquid-glass-v2.html](../../../design/budget%20page/pocketpal-budgets-liquid-glass-v2.html) reference and Transactions v4 while consuming Phase 1's authoritative financial APIs directly.

## What Changes

- **Expense-first KPI Overview & Responsive Hierarchy**:
  - Replace the four equal KPI cards with a dominant **Expense Budget Remaining** hero card (utilization bar with `85%` near-limit and `>100%` over-budget states plus non-zero unbudgeted expense annotation) paired with three supporting cards (**Expense Budget**, **Total Expenses**, and **Savings Target**).
  - Adapt card density across Desktop (`1.32fr` hero + 3 supporting cards), iPad (`3`-card compact top row preserving key expense metrics cleanly), and iPhone (`full-width` hero above `3` compact supporting cards without amount clipping down to `320px`).
- **Unified Analytics Controls, Horizontal Budget vs Actual & Allocation Donut**:
  - Consolidate duplicate chart type selectors into one shared `Expense / Income / Savings` `SegmentedControl` driving both **Budget vs Actual** (horizontal comparison rows with sort by `Largest budget` / `Most used`, true unclamped percentage labels, and type-accurate copy—never "Spent" for Income/Savings) and **Budget Allocation** donut (top 5 planned categories + `Others` with planned total in center and container-query responsive legend).
- **Category Budgets Workspace (Desktop Table, iPad Split Inspector, iPhone Cards)**:
  - Render category budgets above analytics on iPhone (`< 768px`) and below analytics on Desktop/iPad (`>= 768px`).
  - Provide independent `All / Expense / Income / Savings` category tabs, case-insensitive search, 5-mode sorting, budget health filters (`All`, `Needs attention`, `Near limit`, `Over budget`, `Target met`) in a Liquid Glass drawer/bottom sheet with corner applied-filter badge, removable active chips, Desktop sortable paginated table, iPad master-detail list + sticky inspector, and iPhone compact cards with `Show more`.
- **Refined Header Integration & Budget Management Workflows**:
  - Preserve shared `AppShell` + `PageHeaderControlsSlot` integration (month picker, `Copy month`, primary `Add Budget`, mobile sub-row + overflow menu) while avoiding duplicate headers or navigation chrome.
  - Refine Create/Edit (`type` filter, running allocation total, duplicate checks, unsaved-changes discard confirmation, mobile bottom-sheet sizing), Clone, Copy Month (`skip` / `overwrite`), and Delete confirmation dialogs; remove the existing no-op `Reset` row menu item.
- **Explicit Exclusions (Deferred to Phase 3)**:
  - Daily/cumulative `Spending Pace` time-series charts, historical Month-over-Month comparison calculations, `Things worth a look` insights panel, and category/unbudgeted transaction drill-down lists.

## Capabilities

### New Capabilities
- `budgets-responsive-layout`: Expense-first Liquid Glass KPI hierarchy, shared shell/month header integration, desktop/iPad/iPhone section ordering and density, Midnight Emerald & Frosted Pearl token fidelity, and reduced-motion/reduced-transparency accessibility fallbacks.
- `budgets-analytics-and-filtering`: Unified `Expense / Income / Savings` analytics control, horizontal Budget vs Actual chart, planned Allocation donut, and independent Category table/inspector/feed search, sorting, health filter drawer/sheet, corner counter badge, and removable filter chips.
- `budgets-management-workflows`: Multi-row Create/Edit budget dialog and mobile sheet with running total and unsaved-changes guard, Clone category and Copy month conflict flows, non-destructive Delete confirmation, and dead `Reset` action removal.

### Modified Capabilities
- None. (`correct-budget-financial-foundation` remains in `openspec/changes/` unarchived and is consumed as a verified Phase 1 dependency without altering its backend contracts; `AppShell` and `Transactions` specs remain unchanged.)

## Impact

- **Frontend (Phase 2 scope)**:
  - `frontend/src/pages/BudgetsPage.tsx`
  - `frontend/src/features/budgets/types.ts`, `utils.ts`, `constants.ts`, `budgetClone.ts`
  - `frontend/src/features/budgets/hooks/useBudgetDerivedData.ts`, `useResponsiveTableView.ts` (aligned with Tailwind `md`/`xl` breakpoints)
  - `frontend/src/features/budgets/components/*` (refined KPI grid, unified analytics section, horizontal Budget vs Actual & allocation cards, category table/inspector/cards, filter drawer/sheet & active chips, refined Create/Edit/Clone/Copy/Delete modals)
  - `frontend/src/index.css` (semantic `--warning` / `--warning-wash` tokens and budget allocation palette tokens in Frosted Pearl and Midnight Emerald, strictly reusing existing `.v3-*` / `.v4-*` primitives)
  - `frontend/src/components/layout/AppShell.tsx` (optional minor `/budgets` subtitle sync only; zero shell layout changes)
  - `frontend/tests/` (new unit tests for budget filtering, health classification, sorting, chart derivations, and dirty-form guards)
- **Backend / Database**: None — strictly consumes existing Phase 1 APIs (`/api/v1/budgets/month/:yyyyMm*`) and `/categories` without schema, route, or accounting-rule changes.
