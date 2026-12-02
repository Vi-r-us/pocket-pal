# Spec Delta

## MODIFIED Requirements

### Requirement: Transactions summary section elevates Net Cash Flow and adapts by viewport

The Transactions page SHALL display a featured Net Cash Flow hero card (including its `.stat-bubble` icon tile on tablet and desktop viewports) alongside Income, Expenses, and Entries cards backed strictly by live summary/list API data, adapting across desktop, iPad, and mobile viewports down to `320×568` without clipping monetary values or using fictional demo numbers.

#### Scenario: Desktop displays four-card asymmetric overview with featured Net Cash Flow hero
- **WHEN** the Transactions page loads on a desktop viewport (`>= 1280px`)
- **THEN** the summary grid renders the wider Net Cash Flow hero card first (with rounded `.stat-bubble`, signed `tabular-nums` value, sparkline, and signal dot), followed by Income, Expenses, and Entries cards with semantic intent colors

#### Scenario: iPad displays an adaptive three-card overview
- **WHEN** the Transactions page loads on a tablet viewport (`768px–1279px`) in portrait or landscape
- **THEN** the summary grid adapts to three balanced cards (Net Cash Flow hero with `.stat-bubble`, Income, and Expenses) without crowding or clipping currency values, while transaction count remains visible in the activity panel header

#### Scenario: iPhone displays a two-row compact overview with full-width Net Cash Flow hero
- **WHEN** the Transactions page loads on a mobile viewport (`320px–767px`)
- **THEN** the Net Cash Flow hero spans full width (`2` columns) above side-by-side compact Income and Expenses cards with responsive font scaling so amounts never clip even at `320px` width

### Requirement: Desktop presents a refined transaction panel, toolbar, and paginated table

On desktop viewports (`>= 1280px`), the Transactions page SHALL display the activity panel, type filter tabs, search input, Filter drawer trigger, removable active-filter chips, sortable 7-column table (tri-state page checkbox, row checkboxes, `.v3-pill-*` type pills, compact note indicators, row-click/keyboard inspection), pagination, and floating Liquid Glass bulk toolbar.

#### Scenario: Desktop table and toolbar preserve all Phase 1 filtering, sorting, and actions
- **WHEN** a desktop user switches type tabs, searches by pressing Enter, opens the Filters drawer, removes filter chips, sorts by Date or Amount, activates a row with click/`Enter`/`Space`, views note indicators, or changes page/page-size
- **THEN** live API queries and mutations execute cleanly without unnecessary column re-creation per keystroke, and checked rows remain visually distinguishable from the active inspector row

#### Scenario: Desktop row checkboxes and header checkbox drive floating bulk actions cleanly
- **WHEN** a desktop user checks one or more rows or toggles the header page checkbox
- **THEN** selected rows highlight cleanly, the header checkbox updates between unchecked, indeterminate, and checked for the active page, and the floating Liquid Glass bulk toolbar appears centered inside the content area without clipping or overlapping

### Requirement: iPad presents a touch-friendly grouped feed paired with a split-view inspector

On tablet viewports (`768px–1279px`), the Transactions page SHALL pair a date-grouped activity feed (`Select` / `Cancel` circular selection mode, compact note indicators, floating bulk toolbar) on the left with a sticky Transaction Inspector on the right displaying formatted notes and actions, plus accessible pagination controls across portrait and landscape sizes.

#### Scenario: Selecting a transaction in the iPad feed updates the side inspector
- **WHEN** a tablet user taps a transaction row in the date-grouped activity feed while selection mode is inactive
- **THEN** the selected row highlights, the side inspector displays that transaction's details, formatted purchase notes (if present), and Edit/Clone/Delete actions cleanly across `768×1024`, `820×1180`, and `1024×768`

#### Scenario: Tablet feed keeps multi-page navigation usable
- **WHEN** matching transactions span multiple pages on a tablet viewport
- **THEN** pagination controls and the floating bulk bar remain cleanly proportioned without clipping or horizontal overflow across portrait and landscape orientations

### Requirement: iPhone presents a grouped transaction feed and read-only detail sheet

On mobile viewports (`< 768px`, down to `320×568`), the Transactions page SHALL render a period sub-row, segmented type tabs, compact search/filter controls, removable filter chips, a date-grouped feed with `Select` / `Cancel` circular selection mode, bottom detail sheet, and floating Liquid Glass bulk toolbar above safe areas without overlapping the mobile dock.

#### Scenario: Tapping a transaction row on iPhone opens its read-only detail sheet
- **WHEN** a mobile user taps a transaction row while selection mode is inactive
- **THEN** a bottom detail sheet opens showing the transaction's metadata, transfer/spread badges, and formatted purchase notes above Duplicate, Delete, Done, and Edit actions cleanly even at `320×568`

### Requirement: Phase 1 preserves existing financial behavior and excludes Phase 2+ features

The Transactions implementation SHALL preserve all financial calculations, balances, transfers, amortization semantics, reporting-period/filter behavior, two-stage creation/editing, rich-text purchase notes, and Phase 5 bulk actions across viewports while excluding bulk duplication and surfacing summary API failures visibly.

#### Scenario: Loading, empty, error, and mixed-currency states render consistently on all breakpoints
- **WHEN** transactions or summary totals are loading, fail to load, return zero results, or span multiple currencies
- **THEN** layout-appropriate skeletons, inline error alerts with Retry (including summary failure alerts), empty states, and mixed-currency fallback indicators render across desktop, iPad, and iPhone without altering financial calculations or introducing bulk duplication
