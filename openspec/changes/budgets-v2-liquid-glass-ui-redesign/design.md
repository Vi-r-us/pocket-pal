# Design

## Context

See [proposal.md](./proposal.md) for motivation. Budgets v2 Phase 1 (`correct-budget-financial-foundation`) is implemented and verified (`8/8` tasks complete, `46/46` backend unit tests passing, `49/49` frontend tests passing, `tsc -b` & Vite production build passing). Phase 2 transforms PocketPal's Budgets UI into an expense-first Liquid Glass v2 experience matching [design/budget page/pocketpal-budgets-liquid-glass-v2.html](../../../design/budget%20page/pocketpal-budgets-liquid-glass-v2.html) and the live Liquid Glass v4 system in [frontend/src/index.css](../../../frontend/src/index.css) and `TransactionsPage`.

### 1. Current Implementation Findings

Audit of local `develop` workspace files:
- **`frontend/src/pages/BudgetsPage.tsx`**: Integrates month picker + `Copy month` via `usePageHeaderControls` (`PageHeaderControlsSlot`), listens for `APP_HEADER_PRIMARY_ACTION_EVENT` (`"create-budget"` from `AppShell`), renders 4 equal stat cards (`BudgetMetricsGrid`), 2 independent-toggle charts (`BudgetChartsSection`), `BudgetCategoryTable`, and `CreateBudgetModal` / `CloneBudgetCategoryModal` / `CloneBudgetPeriodModal` / delete `AlertDialog`. Currently has a dead `"reset"` branch in `handleCategoryAction`.
- **`frontend/src/features/budgets/hooks/useBudgetDerivedData.ts` & `useResponsiveTableView.ts`**: `useResponsiveTableView` classifies tablet only at `768–1023px`, whereas `AppShell` and `TransactionsPage` treat tablet as `768–1279px` (`(min-width: 768px) and (max-width: 1279px)`) and mobile as `< 768px`. Search, sorting, status filtering, iPad inspector selection, and mobile `Show more` slicing are absent.
- **`frontend/src/features/budgets/components/BudgetChartsSection.tsx`**: Renders two separate `CategoryTypeToggle` switchers (`selectedBreakdownType` and `selectedBarType`), consumes `CategoryBreakdownChartCard` (which already implements `.chart-cq` donut + legend + `Others` cleanly) and `MultiBarChartCard` (vertical Recharts bars, lacking horizontal rows, icons, capped tracks + true unclamped `%`, or `Largest budget`/`Most used` sort).
- **`frontend/src/features/budgets/components/BudgetCategoryTable.tsx`**: Desktop table uses generic columns (`Spent` even for Income/Savings) and renders a dead `Reset` dropdown item; tablet hides Budget/Remaining without an inspector; mobile cards appear below charts and render raw `Spent` without planned/remaining comparison or `Show more`.
- **`frontend/src/features/budgets/components/CreateBudgetModal.tsx`**: Uses `AppModal`, `MonthPickerField`, `Select`, and `resolveCategoryIcon`, but lacks `Expense / Income / Savings` type filtering tabs, running allocation total, dirty-close discard confirmation, and mobile full-height bottom-sheet adaptation.
- **Shared Liquid Glass v4 Primitives Already Live (`index.css`, `AppShell.tsx`, `SegmentedControl`, `TransactionsFiltersSheet`, `TransactionsActiveFilterChips`)**: `.v3-stat-card`, `.v3-hero-card`, `.v3-panel`, `.v4-segmented-track`, `.v4-segmented-item`, `.v4-filter-btn-active`, `.v4-filter-badge`, `.v3-filter-drawer`, `.v3-modal-glass`, and `AppShell` safe-area mobile dock clearance (`136px + safe-area`) are already implemented and tested across light (`Frosted Pearl`) and dark (`Midnight Emerald`).

### 2. Verification of Phase 1 Dependencies (`correct-budget-financial-foundation`)

Verified locally (remains in `openspec/changes/correct-budget-financial-foundation/`, awaiting separate PO archival):
- `GET /api/v1/budgets/month/:yyyyMm/summary` returns `yyyy_mm`, `currency_code`, `has_budget_period`, `sections` (`expense`, `income`, `savings` with `planned_minor`, `actual_minor`, `budgeted_actual_minor`, `unbudgeted_actual_minor`, `remaining_minor`, `utilization_percent`, `planned_category_count`, `unbudgeted_category_count`), `unbudgeted` (`expense_minor`, `expense_categories`), `summaries[]` (`budget_id`, `category_id`, `category` including `icon_key`, `category_type`, `amount_minor`, `actual_minor`, `spent_minor`, `remaining_minor`, `utilization_percent`), and corrected backward-compatible `totals`.
- `PUT /api/v1/budgets/month/:yyyyMm` and `DELETE /api/v1/budgets/month/:yyyyMm/category/:categoryId` execute atomically inside Sequelize transactions, reject duplicate `category_id` (`400`), inactive categories (`400`), and foreign private categories (`404`), without mutating transactions or account balances.
- **Confirmed compatible**: Phase 2 needs zero backend or DB changes; no transaction-list drill-down or client-side transaction re-aggregation will be added in React.

### 3. Approved HTML Reference Analysis (`pocketpal-budgets-liquid-glass-v2.html`)

*Inspection note*: Live Chrome DevTools connection failed (`DevToolsActivePort` missing / HTTP `403`), and the user instructed `"proceed from source"`. Accordingly, analysis covers the complete `1491`-line HTML/CSS/JS specification in `design/budget page/pocketpal-budgets-liquid-glass-v2.html` across `desktop`, `tablet`, and `mobile` rules and `emerald`/`pearl` CSS custom properties; live browser verification & screenshot comparison against the real React app is scheduled in Group C once Chrome DevTools is available.

- **Key Prototype Tokens & Primitives**: Uses `--warning: #edbf6b` (dark) / `#a16c17` (light), `--warning-wash`, and stepped green allocation shades `--alloc-1..6` (using `--chart-1..5` or semantic type palettes cleanly in `index.css`). Uses `.v4-segmented-*`, `.v3-hero-card`, `.v3-stat-card`, `.v3-panel`, `.v4-filter-badge`, `.v3-filter-drawer`, and bottom-sheet drawers on `< 768px`.
- **Prototype Elements Excluded**: Preview studio chrome (`.studio`, `#device-controls`, `#appearance-controls`, `.studio-tour`, `.ios-status`), hardcoded `INR` formatters/sample seed data, mock profile menu footer, `.budget-demo-line`, `.planning-strip` future tags, and **Phase 3 panels** (`Spending pace`, `Things worth a look`, MoM comparison footer, Category Detail transactions list, and Unbudgeted transactions sheet).

## Goals / Non-Goals

**Goals:**
- Deliver the complete Phase 2 Budgets v2 Liquid Glass UI across Desktop (`>= 1280px`), iPad (`768px–1279px`), and iPhone (`320px–767px`) in both Midnight Emerald and Frosted Pearl.
- Keep 100% of financial calculations authoritative on Phase 1 backend data (`sections`, `unbudgeted`, `summaries`, `currency_code`).
- Preserve shared `AppShell`, navigation, month selection, Create/Edit, Clone, Copy Month, and Delete reliability without regressions.

**Non-Goals:**
- Backend API/validator/database changes or new endpoints.
- Any Phase 3 functionality (`Spending Pace`, MoM historical deltas, Insights rules engine, or category/unbudgeted transaction drill-down lists).
- Placeholder cards claiming upcoming interactive actions.

## Decisions

### 4. Exact Affected Files (Phase 2 Only)

- `frontend/src/index.css` — Add semantic `--warning`, `--warning-wash`, `--alloc-1..6`, and `.budget-*` track/bar utility classes supporting Frosted Pearl, Midnight Emerald, `prefers-reduced-motion`, and `prefers-reduced-transparency`.
- `frontend/src/components/layout/AppShell.tsx` — Optional `/budgets` subtitle sync (`"A little clarity for every monthly decision."`); zero structural chrome changes.
- `frontend/src/pages/BudgetsPage.tsx` — Coordinate overview, unified analytics state, independent category search/filter/sort state, iPad selected category ID, mobile section ordering (`flex-col` order classes), and refined Create/Edit/Clone/Copy/Delete orchestration (removing dead `"reset"` branch).
- `frontend/src/features/budgets/types.ts`, `utils.ts`, `constants.ts` — Health status classifier helper, sort comparator helpers, chip builders, `BudgetSortOption` / `BudgetHealthFilter` types, type-aware labels (`Spent` / `Received` / `Saved`, `Remaining` / `To target`).
- `frontend/src/features/budgets/hooks/useResponsiveTableView.ts` (or `useMediaQuery`) — Align breakpoints consistently (`< 768px` mobile, `768px–1279px` tablet, `>= 1280px` desktop).
- `frontend/src/features/budgets/hooks/useBudgetDerivedData.ts` — Unified analytics type derivation, `BudgetVsActual` sorting (`planned` / `utilization`), Allocation top-5 + `Others`, and Category table/inspector/feed filtering & sorting from Phase 1 data.
- `frontend/src/features/budgets/components/`:
  - `BudgetMetricsGrid.tsx` — Expense-first hero + 3 supporting KPI cards + skeletons.
  - `BudgetChartsSection.tsx` — Shared `Expense / Income / Savings` `SegmentedControl` + 2-column grid (`BudgetVsActualCard` + `CategoryBreakdownChartCard`).
  - `BudgetVsActualCard.tsx` *(new focused component)* — Horizontal progress rows with category icons, capped visual fill + over-budget tick, unclamped numeric `%`, sort selector, and type-safe labels.
  - `BudgetCategorySection.tsx` / updated `BudgetCategoryTable.tsx` — `All / Expense / Income / Savings` tabs, Search + Sort + Filter trigger with corner counter badge, `BudgetActiveFilterChips`, Desktop paginated table, iPad scrollable feed + `BudgetCategoryInspector`, iPhone compact cards + `Show more`.
  - `BudgetCategoryFiltersDrawer.tsx` *(new focused component)* — Liquid Glass right drawer (`>= 768px`) / bottom sheet (`< 768px`) matching `TransactionsFiltersSheet` with Budget Health chips + Sort select + type note.
  - `BudgetCategoryInspector.tsx` *(new focused component)* — iPad side summary card showing planned, actual, remaining/to-target, utilization %, health tag, and Edit/Clone/Delete actions.
  - `CreateBudgetModal.tsx`, `CloneBudgetCategoryModal.tsx`, `CloneBudgetPeriodModal.tsx` — Responsive Dialog/Sheet styling, type filter `SegmentedControl` in Create mode, running allocation total, dirty-edit discard `AlertDialog`, and consistent Delete confirmation.
- `frontend/tests/` — Expand `budgetClone.test.ts` and/or add `budgetDerivedData.test.ts` verifying filtering, sorting, health statuses, zero-budget/over-budget edge cases, and dirty detection.

### 5. Reuse vs New Component Strategy

- **Reuse directly**: `AppShell`, `PageHeaderControlsSlot`, `MonthPickerField`, `SegmentedControl`, `CategoryBreakdownChartCard` (already implements `.chart-cq` donut + legend + `Others`), `DataTableBase` / `DataTablePagination`, `AppModal`, `Sheet`, `AlertDialog`, `Popover`, `Select`, `useMediaQuery`, `resolveCategoryIcon`, and existing `.v3-*`/`.v4-*` CSS primitives in `index.css`.
- **Replace/adapt locally inside `features/budgets/`**: Instead of mutating shared `MultiBarChartCard` (which serves other routes with vertical bars), introduce a focused `BudgetVsActualCard` matching the horizontal bar layout of the Budgets v2 mockup without affecting other pages or adding chart libraries. Similarly, build a dedicated `BudgetCategoryFiltersDrawer` mirroring `TransactionsFiltersSheet`'s accessible drawer/bottom-sheet geometry rather than overloading transaction filter props.

### 6. Desktop / iPad / iPhone Layout Specifications

- **Header (`AppShell` + `PageHeaderControlsSlot`)**: Inline Month picker + `Copy month` button + `Add Budget` CTA on `>= 768px`; compact circular `+` CTA in header + dedicated mobile sub-row (`MonthPickerField` + `More page actions` overflow containing `Copy month`) on `< 768px`. Selected month persists cleanly across modal open/cancel using existing `yyyyMm` helpers (`src/lib/month.ts`) without timezone shifts.
- **Section Ordering**:
  - `>= 768px` (Desktop & iPad): `Overview KPIs` -> `Budget Analytics` -> `Category Budgets`.
  - `< 768px` (iPhone): `Overview KPIs` -> `Category Cards` -> `Budget Analytics` (matching `TransactionsPage` feed-first ergonomics). Clear bottom safe-area scrolling above floating dock via `AppShell`'s existing mobile clearance.

### 7. Expense-First KPI Specifications

- **Hero Card (`Expense Budget Remaining`)**: `.v3-stat-card.v3-hero-card` displaying `sections.expense.remaining_minor` (`tabular-nums`, destructive expense color when `< 0`), `.utilization-line` semantic progress bar (`--trend-positive` `< 85%`, `--warning` `85%–100%`, `--trend-negative` `> 100%`), `<actual> spent of <planned> · <utilization>% used`, and when `sections.expense.unbudgeted_actual_minor > 0`, a non-interactive (or clear text) annotation `"Includes <amount> unbudgeted spending"` *(Phase 2 omits the interactive unbudgeted transaction drawer since transaction drill-down belongs to Phase 3; rendered as crisp informational callout rather than a dead link!)*.
- **Supporting Card 1 (`Expense Budget`)**: `sections.expense.planned_minor` + `"N planned spending categories"`.
- **Supporting Card 2 (`Total Expenses`)**: `sections.expense.actual_minor` + `"Includes unbudgeted transactions"` (or `"Tracked expenses for <month>"`).
- **Supporting Card 3 (`Savings Target`)**: `sections.savings.planned_minor` + `"<saved> saved · separate from expenses"`.
- **Responsive KPI Grid**:
  - Desktop (`>= 1280px`): `grid-cols-[1.32fr_repeat(3,minmax(0,0.89fr))]`.
  - iPad (`768px–1279px`): Balanced 2-row or 3+1 adaptive grid (`md:grid-cols-2 lg:grid-cols-[1.15fr_1fr_1fr_1fr]`) so all 4 KPIs (including `Savings Target`) stay readable without cramping.
  - iPhone (`< 768px`): Hero spans full width (`col-span-3`), supporting 3 cards sit in a 3-column compact strip (`grid-cols-3`, concise labels, `clamp(13px, 3.7vw, 17px)` tabular font scaling so `320×568` never clips).

### 8. Chart & Analytics Control Specifications

- **Unified Control**: One `SegmentedControl` (`Expense | Income | Savings`, defaults `"expense"`) in the `Understand your plan` section toolbar drives both `BudgetVsActualCard` and `CategoryBreakdownChartCard` simultaneously while leaving the Category table filter completely independent.
- **Horizontal `BudgetVsActualCard`**: Displays top sorted budgeted categories (`Largest budget` vs `Most used`), category icon tile, clamped visual bar (`[0, 100]`) + over-limit end tick on overspent Expense rows, actual vs planned tabular currency values, and true unclamped `%` (e.g. `124.5%`). Uses `"Spent"` only for `expense`, `"Received"` for `income`, and `"Saved"` for `savings`. Clicking rows on iPad can optionally select the corresponding category in the inspector only if desired, or keep bars purely visual to avoid promising non-existent drill-down sheets.
- **Allocation Donut**: Reuses `CategoryBreakdownChartCard`, charting `amount_minor` top 5 + `Others`, center displaying `sections[analyticsType].planned_minor` in selected currency.

### 9. Category Table, iPad Inspector & iPhone Card Specifications

- **Desktop (`>= 1280px`)**: `bb-panel` / `.v3-panel` wrapping controls, active chips, sortable 6-column table (`Category` + type + health pill, `Plan`, `Actual`, `Remaining / To target`, `Progress` capped bar + true `%`, `Actions` overflow menu with `Edit`, `Clone`, `Delete`—removing dead `Reset`), and pagination (`5 / 8 / 10 / 20` per page matching Transaction pagination ergonomics).
- **iPad (`768px–1279px`)**: Two-column `.v3-panel` workspace (`minmax(0,1.1fr)` scrollable list of compact cards + `minmax(250px,0.85fr)` sticky `BudgetCategoryInspector`) showing full figures, health pill, and quick `Edit / Clone / Delete` buttons.
- **iPhone (`< 768px`)**: Cards above Analytics without outer heavy card wrapper (`category-panel` flattened cleanly on mobile), displaying compact `Actual / Plan`, `Remaining / To target`, progress bar + `%`, overflow menu (`Edit`, `Clone`, `Delete`), and `Show more` incrementing 5 items at a time.

### 10. Search, Sorting, Health Filtering & Badge Rules

- **Search**: Client-side case-insensitive substring match against `category_name`; resets page/mobile batch limit cleanly without API calls.
- **Sort options (`BudgetSortOption`)**: `"category"` (A–Z default), `"utilization"` (highest % first, tie-break A–Z), `"planned"` (highest `amount_minor`), `"actual"` (highest `actual_minor`), `"remaining"` (lowest `remaining_minor`, surfacing biggest overruns first). Note: desktop renders an inline `<Select>` alongside `Filters`, synchronized with the `Sort categories` `<Select>` inside `BudgetCategoryFiltersDrawer`.
- **Health Classification (Deterministic from Phase 1 Data)**:
  - For `expense`: if `budget_minor > 0`, `> 100%` -> `"over"` (`Over budget`), `>= 85%` -> `"near"` (`Near limit`), else `"on"` (`On track`). If `budget_minor === 0`, `spent_minor > 0` -> `"over"` (`Over budget`), else `"on"`.
  - For `income` and `savings`: if `budget_minor > 0 && utilization_percent >= 100` -> `"met"` (`Target met`), else `"progress"` (`In progress`).
  - Filter options: `"all"` (`All categories`), `"attention"` (`Needs attention`: `expense` with `"near"` or `"over"`), `"near"`, `"over"`, `"met"`. Note inside drawer reiterates that Income/Savings targets `>= 100%` are positive outcomes, never overspending.
- **Filter Badge & Chips**: Filter button adopts `.v4-filter-btn-active` + `.v4-filter-badge` counting applied advanced criteria (`(statusFilter !== "all" ? 1 : 0) + (sortBy !== "category" ? 1 : 0)`—never counting draft changes, search, category type tab, analytics type, or month). Removable chips render for `Type` (`!== "all"`), `Health` (`!== "all"`), and `Search` (`!== ""`), plus `Reset all`.

### 11. Budget-Management Interaction Specifications

- **Create & Edit (`CreateBudgetModal`)**: Uses responsive modal presentation (`Dialog` on `>= 768px`, tall sticky-footer `Sheet` on `< 768px`), adds `Expense / Income / Savings` `SegmentedControl` in Create mode (locked in Edit mode) filtering active categories by type, live running allocation total (`tabular-nums`), duplicate-category and already-budgeted-category detection, accessible inline errors, disabled double-submit lock, and unsaved-changes confirmation `AlertDialog` on close/Escape when dirty. Edit locks month and category cleanly so balances/transactions never change.
- **Clone Category & Copy Month (`CloneBudgetCategoryModal`, `CloneBudgetPeriodModal`)**: Preserves `skip` / `overwrite` strategy preview, blocks same-month target, states explicitly that transactions/balances are untouched, and adapts cleanly inside responsive Dialog/Sheet bounds.
- **Delete Confirmation (`BudgetsPage` `AlertDialog`)**: Shows category + month and explicitly states historical transactions and balances remain untouched (expenses become unbudgeted).

### 12. Theme & Accessibility Requirements

- Map all Midnight Emerald & Frosted Pearl surfaces cleanly to `index.css` tokens (`--warning`, `--warning-wash`, `--alloc-1..6`, `--v3-accent`, `--type-expense`, `--type-income`, `--type-savings`, `--surface`, `--surface-solid`, `--raised`, `--chip`, `--stroke`, `--stroke-strong`).
- Enforce `tabular-nums` on every figure/percentage, WCAG 2.1 AA contrast over glass/opaque layers, keyboard-navigable `SegmentedControl` (`role="tablist"`), descriptive `aria-label` on icon buttons/progress bars, focus-visible rings, and `@media (prefers-reduced-motion)` / `(prefers-reduced-transparency)` fallbacks.

### 13. Budgets v2 — HTML Mockup to React Component Mapping

| Mockup Element | Existing React Component / Primitive | Proposed Modification or New Focused Component | Source of Financial Data | Responsive Behavior | Interaction Requirements | Phase 2 vs Phase 3 Ownership |
| --- | --- | --- | --- | --- | --- | --- |
| Page header (`Budgets`, subtitle, Month picker, Copy month, Add Budget, mobile sub-row + overflow) | `AppShell.tsx`, `PageHeaderControlsSlot.tsx`, `MonthPickerField.tsx` | Reuse `AppShell` + `PageHeaderControlsSlot` via `usePageHeaderControls`; optional subtitle sync; responsive `MonthPickerField` styling | Active `selectedYyyyMm` & `summary.yyyy_mm` | Inline buttons (`>= 768px`); compact circle CTA + mobile sub-row & overflow menu (`< 768px`) | Changing month refetches summary & resets pagination; Cancel in dialogs preserves active month | **Phase 2** |
| Overview Grid (`Hero Remaining`, `Expense Budget`, `Total Expenses`, `Savings Target`) | `BudgetMetricsGrid.tsx`, `MetricStatCard.tsx` | Redesign `BudgetMetricsGrid` using `.v3-stat-card` / `.v3-hero-card` and `.utilization-line` | `summary.sections.expense.*`, `summary.sections.savings.*`, `summary.currency_code` | Desktop asymmetric 4-col; iPad balanced multi-card showing all 4 KPIs; iPhone full-width hero + 3 compact cards | Tabular numbers, `<0` destructive tone, `>=85%`/`>100%` bar color, non-interactive unbudgeted annotation (no dead drawer link) | **Phase 2** (unbudgeted tx drawer -> **Phase 3**) |
| Analytics Section Toolbar + Type Tabs (`Expense / Income / Savings`) | `BudgetChartsSection.tsx`, `SegmentedControl` | Replace dual per-chart toggles with one shared `SegmentedControl` defaulting to `expense` | Controls slice selection across `summary.sections` & `summaries` | Inline right-aligned (`>= 768px`); full-width (`< 768px`), above categories on desktop/iPad and below categories on iPhone | Arrow-key `tablist` navigation; independent from category table type tabs | **Phase 2** |
| Budget vs Actual / Target vs Actual Horizontal Chart | `MultiBarChartCard.tsx` *(kept untouched for other routes)* | Create focused `BudgetVsActualCard.tsx` matching `.bar-line` horizontal track + over-tick + true `%` | `summary.summaries[]` filtered by `analyticsType` (`amount_minor`, `actual_minor`, `utilization_percent`) | Responsive columns (`>= 768px` with icons; `< 768px` hides icons for tighter spacing) | `Largest budget` / `Most used` sort select; type-safe labels (`Spent`/`Received`/`Saved`); empty state | **Phase 2** |
| Spending Pace Chart (`#pace-chart`) | None | **Omit in Phase 2** (no fake/placeholder chart) | Requires Phase 3 per-day `dailySeries` endpoint | — | Deferred cleanly | **Phase 3** |
| Budget Allocation Donut | `CategoryBreakdownChartCard.tsx` | Reuse `CategoryBreakdownChartCard` fed with top 5 planned + `Others` and section planned total center | `summary.summaries[]` (`amount_minor`) + `summary.sections[type].planned_minor` | Container query horizontal (`>= 480px`) / stacked narrow (`< 480px`) | Dynamic type heading/center label; non-clickable legend rows (no fake drill-down) | **Phase 2** |
| Things Worth a Look Insights (`#insights`) + MoM Footer | None (`BudgetPageAlerts` keeps API/empty alerts) | **Omit in Phase 2** (retain `BudgetPageAlerts` for error/empty month states) | Requires Phase 3 MoM historical data & insights rules | — | Deferred cleanly | **Phase 3** |
| Category Table, Tabs, Search, Sort, Filter Badge, Chips, iPad Inspector, iPhone Cards | `BudgetCategoryTable.tsx`, `SegmentedControl`, `DataTablePagination`, `TransactionsActiveFilterChips` pattern | Refactor into `BudgetCategoryTable.tsx` + focused `BudgetCategoryFiltersDrawer.tsx`, `BudgetCategoryInspector.tsx`, `BudgetCategoryFeed.tsx`, `BudgetActiveFilterChips.tsx` | `summary.summaries[]` filtered/sorted client-side with `category_id`, `category_type`, `amount_minor`, `actual_minor`, `remaining_minor`, `utilization_percent` | Desktop 6-col table + pagination; iPad scrollable cards + sticky Inspector (`768–1279px`); iPhone compact cards before Analytics + `Show more` (`< 768px`) | `All/Expense/Income/Savings` tabs, live search, 5 sorts, Drawer/BottomSheet health filter, corner badge, removable chips, `Edit/Clone/Delete` (remove `Reset`) | **Phase 2** (tx list in inspector/sheet -> **Phase 3**) |
| Create / Edit / Clone / Copy / Delete Modals | `CreateBudgetModal.tsx`, `CloneBudgetCategoryModal.tsx`, `CloneBudgetPeriodModal.tsx`, `AlertDialog` | Refine dialogs with `.v3-modal-glass` / bottom Sheet on `< 768px`, type filter tabs + running total + dirty guard in Create/Edit, conflict preview in Clone/Copy | `GET /categories`, `GET /budgets/month/:yyyyMm`, `PUT /budgets/month/:yyyyMm`, `DELETE /budgets/month/:yyyyMm/category/:categoryId` | Centered modal (`>= 768px`); sticky-footer scrollable sheet (`< 768px`) | Duplicate/existing checks, dirty close confirmation, disabled submit while saving, non-destructive delete confirm | **Phase 2** |

### 14. Functional Regression Risks & Trade-offs

- **Risk**: Tight horizontal card widths at `320px` could wrap or clip long INR/multi-currency strings -> **Mitigation**: Enforce `min-w-0`, `tabular-nums`, compact `clamp(13px, 3.7vw, 17px)` values on the 3-up iPhone supporting strip, and compact axis/legend wrapping tested explicitly at `320×568`.
- **Risk**: `useResponsiveTableView` breaking at `1024px` previously conflicted with `AppShell` (`1280px` desktop collapse threshold) -> **Mitigation**: Standardize breakpoints across `BudgetsPage` to match `AppShell` / `TransactionsPage` (`< 768px` mobile, `768px–1279px` tablet, `>= 1280px` desktop).
- **Risk**: Shared component regressions (`CategoryBreakdownChartCard`, `MultiBarChartCard`, `AppModal`, `MonthPickerField`, `index.css`) -> **Mitigation**: Keep shared chart components untouched (build `BudgetVsActualCard` locally inside `features/budgets/`) and add CSS custom tokens/classes safely without altering global `.v3-*` / `.v4-*` behavior.
- **Risk**: Dirty-edit guard blocking legitimate cancel after save -> **Mitigation**: Track `isDirty` only from user modifications after modal initialization and bypass confirmation upon successful API save.

### 15. Browser Screenshot Comparison Plan

Once Chrome remote debugging is active during Phase 2 implementation QA (against controlled local seed/mock API state, never production data):
1. Serve `pocketpal-budgets-liquid-glass-v2.html` alongside the live React `/budgets` route.
2. Verify all 6 primary device × theme combinations + narrow edge (`320×568`, `375×812`, `390×844`, `430×932`, `768×1024`, `820×1180`, `1024×768`, `1280×800`, `1440×900`, `1920×1080`) in **Midnight Emerald** and **Frosted Pearl**.
3. Capture and inspect states: default overview & analytics, Income/Savings analytics tabs, desktop table + filter badge + chips, iPad split inspector, iPhone feed-first stack + `Show more` + mobile filter sheet + bottom dock clearance, Create/Edit multi-row modal + dirty confirm, Copy Month modal, Delete dialog, and empty-month state.

### 16. Test Plan & Acceptance Criteria

- **Automated Verification**:
  - Expand `frontend/tests/` unit coverage for health classification (`on`, `near`, `over`, `in progress`, `target met`, zero-budget overruns), `All/Expense/Income/Savings` filtering, search, all 5 sort comparators, applied-filter counter badge calculation, active chip construction/removal, `BudgetVsActual` sorting/unclamped `%`, Allocation top-5 + `Others` math, and Create/Edit dirty detection & validation.
  - Run `npm --prefix frontend test`, `npm --prefix frontend run typecheck`, targeted `eslint --max-warnings 0` on all edited/added files, `npm --prefix frontend run build`, and `npm --prefix backend test` (sanity check unchanged backend).
- **Acceptance Criteria**: Match Section 6/18 parity across layouts, visual fidelity, real Phase 1 data binding, accessible controls, zero Phase 3/prototype leakage, zero regressions in CRUD/clone/copy/month navigation, and zero TypeScript/build regressions.

### 17. Explicit Phase 3 Exclusions

Explicitly excluded from Phase 2: Daily/cumulative **Spending Pace** chart and endpoint, prior-month **MoM expense delta**, **Things worth a look** insights engine, **Category Detail** transaction list modal/drawer, **Unbudgeted spending** transaction drill-down modal, AI recommendations, recurring budget templates, and rollover budgets.
