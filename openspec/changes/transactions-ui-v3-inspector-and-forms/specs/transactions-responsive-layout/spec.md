# Spec Delta

## MODIFIED Requirements

### Requirement: Desktop presents a refined transaction panel, toolbar, and paginated table

On desktop viewports (`>= 1280px`), the Transactions page SHALL display the activity panel, type filter tabs, search input, Filter sheet trigger, selection/bulk-delete bar, sortable 7-column transaction table with row-click/keyboard inspection, and pagination controls.

#### Scenario: Desktop table and toolbar preserve all Phase 1 filtering, sorting, and actions
- **WHEN** a desktop user switches type tabs, searches by pressing Enter, opens the Filters drawer, removes filter chips, sorts by Date or Amount, selects rows for bulk delete, or changes page/page-size
- **THEN** existing API queries and mutations execute cleanly and display updated live results in the refined table

#### Scenario: Desktop table row activation opens the contextual Transaction Inspector
- **WHEN** a desktop user clicks a transaction row or activates it with `Enter` or `Space` outside selection checkboxes and row-action menus
- **THEN** the contextual Transaction Inspector opens displaying that transaction's details and actions without altering checkbox selection or opening the row-action menu

### Requirement: Phase 1 preserves existing financial behavior and excludes Phase 2+ features

The Transactions implementation SHALL preserve existing financial calculations and responsive states across all viewports while excluding rich-text purchase notes (Phase 4) and mobile/tablet bulk category or CSV export actions (Phase 5).

#### Scenario: Loading, empty, error, and mixed-currency states render consistently on all breakpoints
- **WHEN** transactions are loading, fail to load, return zero results, or span multiple currencies in summary totals
- **THEN** layout-appropriate skeletons, inline error alerts with Retry, empty states, and mixed-currency fallback indicators render across desktop, iPad, and iPhone without altering any financial calculation or introducing Phase 4/5 features
