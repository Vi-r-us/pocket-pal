# Spec Delta

## MODIFIED Requirements

### Requirement: Desktop presents a refined transaction panel, toolbar, and paginated table

On desktop viewports (`>= 1280px`), the Transactions page SHALL display the activity panel, type filter tabs, search input, Filter drawer trigger, removable active-filter chips, sortable 7-column table (tri-state page-selection header checkbox, row checkboxes, compact note indicators, row-click/keyboard inspection), pagination, and the floating Liquid Glass bulk action bar when rows are selected.

#### Scenario: Desktop table and toolbar preserve all Phase 1 filtering, sorting, and actions
- **WHEN** a desktop user switches type tabs, searches by pressing Enter, opens the Filters drawer, removes filter chips, sorts by Date or Amount, activates a row with click/`Enter`/`Space` outside checkboxes/menus, views note indicators, or changes page/page-size
- **THEN** existing API queries and mutations execute cleanly, the Transaction Inspector opens without toggling selection, and updated live results render in the refined table

#### Scenario: Desktop row checkboxes and header checkbox drive floating bulk actions cleanly
- **WHEN** a desktop user checks one or more rows or toggles the header page checkbox
- **THEN** selected rows highlight subtly, the header checkbox updates between unchecked, indeterminate, and checked for the active page, and the floating Liquid Glass bulk toolbar appears at the bottom center without shifting table layout

### Requirement: iPad presents a touch-friendly grouped feed paired with a split-view inspector

On tablet viewports (`768px–1279px`), the Transactions page SHALL pair a date-grouped activity feed (clean rows by default, `Select` / `Cancel` toggle mode with circular row selection indicators, compact note indicators, and floating bulk toolbar) on the left with a sticky Transaction Inspector on the right displaying formatted notes and actions, plus accessible pagination controls.

#### Scenario: Selecting a transaction in the iPad feed updates the side inspector
- **WHEN** a tablet user taps or selects a transaction row in the date-grouped activity feed while selection mode is inactive
- **THEN** the selected row highlights, the side inspector displays that transaction's category icon, description, formatted purchase notes (if present), signed amount, type, category, account, timestamp, source, and transfer/spread badges (if present), and the Edit, Clone, and Delete buttons open the existing modal/confirmation flows

#### Scenario: Tablet feed keeps multi-page navigation usable
- **WHEN** matching transactions span multiple pages on a tablet viewport
- **THEN** pagination controls remain visible and allow navigating between pages, changing page size, and preserving cross-page selections within the same active query

#### Scenario: Tablet feed hides selection clutter by default and swaps into circular selection indicators on Select
- **WHEN** an iPad user views Transactions normally versus tapping the `Select` button in the panel heading
- **THEN** normal rows display category icon tiles with zero checkboxes, whereas entering selection mode swaps icon tiles for `24px` circular selection indicators and makes row taps toggle selection while showing the floating Liquid Glass bulk toolbar

### Requirement: iPhone presents a grouped transaction feed and read-only detail sheet

On mobile viewports (`< 768px`), the Transactions page SHALL render a period sub-row, segmented type tabs, compact search/filter controls, removable filter chips, a date-grouped feed with clean rows by default and `Select` / `Cancel` circular selection mode, bottom detail sheet, and floating Liquid Glass bulk toolbar stacked cleanly above safe areas with the bottom dock hidden while selecting.

#### Scenario: Tapping a transaction row on iPhone opens its read-only detail sheet
- **WHEN** a mobile user taps a transaction row while selection mode is inactive
- **THEN** a bottom detail sheet opens showing the transaction's amount, type, category, account, date/time, source, transfer/spread metadata, and formatted purchase notes (if present) along with Duplicate, Delete, Done, and Edit actions

#### Scenario: Entering selection mode on iPhone reveals circular selection indicators and hides the mobile dock
- **WHEN** an iPhone user taps `Select` in the activity panel heading and taps one or more feed rows
- **THEN** category icon tiles swap for `24px` circular selection indicators, row taps toggle multi-select state instead of opening the detail sheet, the fixed bottom navigation dock hides cleanly, and the floating Liquid Glass bulk toolbar renders at the bottom with `Cancel` / `Clear` restoring normal navigation

### Requirement: Phase 1 preserves existing financial behavior and excludes Phase 2+ features

The Transactions implementation SHALL preserve all financial calculations, balances, transfers, amortization semantics, reporting-period/filter behavior, two-stage creation/editing, rich-text purchase notes, and Phase 5 bulk actions across viewports while excluding bulk duplication.

#### Scenario: Loading, empty, error, and mixed-currency states render consistently on all breakpoints
- **WHEN** transactions are loading, fail to load, return zero results, or span multiple currencies in summary totals
- **THEN** layout-appropriate skeletons, inline error alerts with Retry, empty states, and mixed-currency fallback indicators render across desktop, iPad, and iPhone without altering any financial calculation or introducing bulk duplication
