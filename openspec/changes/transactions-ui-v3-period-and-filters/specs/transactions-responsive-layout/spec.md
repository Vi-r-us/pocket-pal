# Spec Delta

## RENAMED Requirements

- FROM: `### Requirement: Phase 1 preserves existing financial behavior and excludes Phase 2+ features`
- TO: `### Requirement: Transactions workspace preserves financial behavior while excluding future-phase authoring changes`

## MODIFIED Requirements

### Requirement: Desktop presents a refined transaction panel, toolbar, and paginated table

On desktop viewports (`>= 1280px`), the Transactions page SHALL display a unified reporting period header control, a rounded activity panel with segmented filter tabs, search input, filter drawer trigger, removable active filter chips strip, bulk selection bar, 7-column sortable table, and pagination controls.

#### Scenario: Desktop table and toolbar preserve all Phase 1 filtering, sorting, and actions
- **WHEN** a desktop user switches type tabs, searches by pressing Enter, opens the Filters drawer, sorts by Date or Amount, selects rows for bulk delete, or changes page/page-size
- **THEN** the existing API queries and mutations execute identically and display updated live results in the refined table

#### Scenario: Unified period picker and active filter chips synchronize on desktop
- **WHEN** a desktop user changes the header reporting period or dismisses an active filter chip
- **THEN** the chips row, toolbar type tab, period label, summary KPIs, and table rows stay synchronized on equivalent filters

### Requirement: iPhone presents a grouped transaction feed and read-only detail sheet

On mobile viewports (`< 768px`), the Transactions page SHALL render a period bottom-sheet trigger sub-row, segmented type tabs, compact search and filter controls, wrapping active filter chips, a date-grouped feed with checkboxes, pagination, and a read-only detail sheet with Edit, Clone, and Delete actions.

#### Scenario: Tapping a transaction row on iPhone opens its read-only detail sheet
- **WHEN** a mobile user taps a transaction row (outside the selection checkbox)
- **THEN** a bottom detail sheet opens showing the transaction's amount, type, category, account, date/time, source, and transfer/spread metadata along with Edit, Clone, and Delete buttons wired to the existing modals and dialogs

#### Scenario: Mobile period and filter bottom sheets avoid dock overlap
- **WHEN** a mobile user opens the reporting period bottom sheet, filter bottom sheet, or taps wrapping filter chips on viewports `< 768px`
- **THEN** interactive controls stay clear of safe-area bottom insets and render without horizontal overflow

### Requirement: Transactions workspace preserves financial behavior while excluding future-phase authoring changes

Phase 2 SHALL NOT introduce the redesigned two-stage transaction form, rich-text purchase notes editor, or bulk category/CSV export actions, and SHALL preserve loading, empty, mixed-currency summary, and error-retry states across all viewports.

#### Scenario: Loading, empty, error, and mixed-currency states render consistently on all breakpoints
- **WHEN** transactions are loading, fail to load, return zero results under active period/filter criteria, or span multiple currencies in summary totals
- **THEN** layout-appropriate skeletons, inline error alerts with Retry, empty states, and mixed-currency fallback indicators render across desktop, iPad, and iPhone without altering any financial calculation
