# Spec Delta

## MODIFIED Requirements

### Requirement: Desktop presents a refined transaction panel, toolbar, and paginated table

On desktop viewports (`>= 1280px`), the Transactions page SHALL display the activity panel, type filter tabs, search input, Filter sheet trigger, selection/bulk-delete bar, sortable 7-column transaction table with row-click/keyboard inspection and compact note indicators, and pagination controls.

#### Scenario: Desktop table and toolbar preserve all Phase 1 filtering, sorting, and actions
- **WHEN** a desktop user switches type tabs, searches by pressing Enter, opens the Filters drawer, removes filter chips, sorts by Date or Amount, selects rows for bulk delete, or changes page/page-size
- **THEN** existing API queries and mutations execute cleanly and display updated live results in the refined table

#### Scenario: Desktop table row activation opens the contextual Transaction Inspector
- **WHEN** a desktop user clicks a transaction row or activates it with `Enter` or `Space` outside selection checkboxes and row-action menus
- **THEN** the contextual Transaction Inspector opens displaying that transaction's details and actions without altering checkbox selection or opening the row-action menu

#### Scenario: Desktop table rows display a compact indicator icon when notes exist
- **WHEN** a transaction has non-empty `notes` on desktop
- **THEN** its description cell renders a subtle note icon indicator with an accessible label without expanding row height or rendering full note bodies inside the table

### Requirement: iPad presents a touch-friendly grouped feed paired with a split-view inspector

On tablet viewports (`768px–1279px`), the Transactions page SHALL render a split-view layout pairing a date-grouped transaction feed (showing compact note indicators when notes exist) on the left with a sticky Transaction Inspector on the right displaying formatted purchase notes and Edit, Clone, and Delete actions, plus accessible pagination controls.

#### Scenario: Selecting a transaction in the iPad feed updates the side inspector
- **WHEN** a tablet user taps or selects a transaction row in the date-grouped activity feed
- **THEN** the selected row highlights, the side inspector displays that transaction's category icon, description, formatted purchase notes (if present), signed amount, type, category, account, timestamp, source, and transfer/spread badges (if present), and the Edit, Clone, and Delete buttons open the existing modal/confirmation flows

#### Scenario: Tablet feed keeps multi-page navigation usable
- **WHEN** matching transactions span multiple pages on a tablet viewport
- **THEN** pagination controls remain visible and allow navigating between pages and changing page size

### Requirement: iPhone presents a grouped transaction feed and read-only detail sheet

On mobile viewports (`< 768px`), the Transactions page SHALL render a mobile period-filter sub-row, segmented type tabs, compact search and filter controls, a date-grouped transaction feed with compact note indicators on rows with notes, selection checkboxes, row action menus, pagination, and a bottom detail sheet rendering formatted purchase notes cleanly above sticky actions.

#### Scenario: Tapping a transaction row on iPhone opens its read-only detail sheet
- **WHEN** a mobile user taps a transaction row (outside the checkbox and row-action menu trigger)
- **THEN** a bottom detail sheet opens showing the transaction's amount, type, category, account, date/time, source, transfer/spread metadata, and formatted purchase notes (if present) along with Duplicate, Delete, Done, and Edit transaction actions

### Requirement: Phase 1 preserves existing financial behavior and excludes Phase 2+ features

The Transactions implementation SHALL preserve existing financial calculations and responsive states across all viewports while excluding Phase 5 mobile/tablet bulk category and CSV export actions.

#### Scenario: Loading, empty, error, and mixed-currency states render consistently on all breakpoints
- **WHEN** transactions are loading, fail to load, return zero results, or span multiple currencies in summary totals
- **THEN** layout-appropriate skeletons, inline error alerts with Retry, empty states, and mixed-currency fallback indicators render across desktop, iPad, and iPhone without altering any financial calculation or introducing Phase 5 bulk category/CSV features
