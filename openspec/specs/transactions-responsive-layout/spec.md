# transactions-responsive-layout Specification

## Purpose

Defines the Phase 1 responsive visual foundation for the PocketPal Transactions page across desktop, tablet (iPad), and mobile (iPhone) viewports while preserving all existing transaction filtering, pagination, creation, editing, cloning, deletion, and financial summary behavior.

## Requirements

### Requirement: Transactions summary section elevates Net Cash Flow and adapts by viewport

The Transactions page SHALL display a featured Net Cash Flow hero card alongside Income, Expenses, and Entries cards backed strictly by live summary/list API data, adapting its grid layout across desktop, iPad, and iPhone without using fictional demo numbers.

#### Scenario: Desktop displays four-card asymmetric overview with featured Net Cash Flow hero
- **WHEN** the Transactions page loads on a desktop viewport (`>= 1280px`)
- **THEN** the summary grid renders the wider Net Cash Flow hero card first (showing signed `tabular-nums` value and positive/negative/balanced cash-flow signal), followed by Income, Expenses, and Entries cards with semantic intent colors

#### Scenario: iPad displays an adaptive three-card overview
- **WHEN** the Transactions page loads on a tablet viewport (`768px–1279px`) in portrait or landscape
- **THEN** the summary grid adapts to three balanced cards (Net Cash Flow hero, Income, and Expenses) without crowding or clipping currency values, while transaction count remains visible in the activity panel header

#### Scenario: iPhone displays a two-row compact overview with full-width Net Cash Flow hero
- **WHEN** the Transactions page loads on a mobile viewport (`< 768px`)
- **THEN** the Net Cash Flow hero spans full width (`2` columns) above side-by-side compact Income and Expenses cards, with `tabular-nums` alignment on every figure

### Requirement: Desktop presents a refined transaction panel, toolbar, and paginated table

On desktop viewports (`>= 1280px`), the Transactions page SHALL display a rounded activity panel with header count, segmented `All / Income / Expense / Savings` filter tabs, recessed search input, existing Filter sheet trigger with active-filter badge, existing selection/bulk-delete bar when rows are checked, a refined 7-column transaction table with sortable Date and Amount headers, and pagination controls.

#### Scenario: Desktop table and toolbar preserve all Phase 1 filtering, sorting, and actions
- **WHEN** a desktop user switches type tabs, searches by pressing Enter, opens the existing Filters sheet, sorts by Date or Amount, selects rows for bulk delete, or changes page/page-size
- **THEN** the existing API queries and mutations execute identically and display updated live results in the refined table

### Requirement: iPad presents a touch-friendly grouped feed paired with a split-view inspector

On tablet viewports (`768px–1279px`), the Transactions page SHALL render a split-view layout pairing a date-grouped transaction feed on the left with a sticky read-only Transaction Inspector on the right displaying the selected transaction's details and existing Edit, Clone, and Delete actions, plus accessible pagination controls.

#### Scenario: Selecting a transaction in the iPad feed updates the side inspector
- **WHEN** a tablet user taps or selects a transaction row in the date-grouped activity feed
- **THEN** the selected row highlights, the side inspector displays that transaction's category icon, description, signed amount, type, category, account, timestamp, source, and transfer/spread badges (if present), and the Edit, Clone, and Delete buttons open the existing modal/confirmation flows

#### Scenario: Tablet feed keeps multi-page navigation usable
- **WHEN** matching transactions span multiple pages on a tablet viewport
- **THEN** pagination controls remain visible and allow navigating between pages and changing page size

### Requirement: iPhone presents a grouped transaction feed and read-only detail sheet

On mobile viewports (`< 768px`), the Transactions page SHALL render a mobile period-filter sub-row, segmented type tabs, compact search and filter controls, a date-grouped transaction feed with touch-friendly rows, selection checkboxes, row action menus, and pagination, and tapping a transaction row SHALL open a read-only bottom detail sheet exposing Edit, Clone, and Delete actions.

#### Scenario: Tapping a transaction row on iPhone opens its read-only detail sheet
- **WHEN** a mobile user taps a transaction row (outside the checkbox and row-action menu trigger)
- **THEN** a bottom detail sheet opens showing the transaction's amount, type, category, account, date/time, source, and transfer/spread metadata along with Edit, Clone, and Delete buttons wired to the existing modals and dialogs

### Requirement: Phase 1 preserves existing financial behavior and excludes Phase 2+ features

Phase 1 SHALL NOT introduce a multi-mode period picker, active filter chips bar, redesigned creation/edit form, rich-text purchase notes, or new bulk category/CSV export actions, and SHALL preserve loading, empty, mixed-currency, and error-retry states across all viewports.

#### Scenario: Loading, empty, error, and mixed-currency states render consistently on all breakpoints
- **WHEN** transactions are loading, fail to load, return zero results, or span multiple currencies in summary totals
- **THEN** layout-appropriate skeletons, inline error alerts with Retry, empty states, and mixed-currency fallback indicators render across desktop, iPad, and iPhone without altering any financial calculation
