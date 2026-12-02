# Spec Delta

## Purpose

Defines the synchronized Budgets v2 analytics panels (unified Expense/Income/Savings selector, horizontal Budget vs Actual comparison, and planned Allocation donut) alongside responsive Category Budgets table, iPad split inspector, mobile feed cards, search, sorting, and health filtering.

## ADDED Requirements

### Requirement: Unified analytics segmented control synchronizes Budget vs Actual and Allocation charts
A single shared `Expense / Income / Savings` `SegmentedControl` (defaulting to `Expense`) SHALL drive both the Horizontal Budget vs Actual chart and Allocation Donut independently of the Category table type filter.

#### Scenario: Switching analytics type updates charts and copy without altering category table filters
- **WHEN** the user activates `Income` or `Savings` via click or arrow keys in the analytics segmented control
- **THEN** both Budget vs Actual and Allocation Donut update their headings, captions, semantic fills, center totals, and datasets to the selected type while the Category table's `All / Expense / Income / Savings` filter state stays unchanged

### Requirement: Horizontal Budget vs Actual chart compares planned targets against actuals cleanly
The Budget vs Actual card SHALL render horizontal category comparison rows displaying category icon, name, capped visual progress bar, over-budget marker where applicable, actual versus planned currency amounts, and true unclamped percentage sorted by largest allocation or highest utilization.

#### Scenario: Income and savings targets never label actuals as spent or clamp displayed percentages
- **WHEN** a category exceeds `100%` (e.g., `125%` Expense spend or `112%` Income received) or the user toggles sort between `Largest budget` and `Most used`
- **THEN** the visual progress track caps at `100%` width, the numeric percentage label displays the true unclamped percentage (`125%` / `112%`), Expense overspending renders warning (`>=85%`) or over-limit (`>100%`) states, Income and Savings use positive target semantics without `"Spent"` wording, and empty types render an informative empty state

### Requirement: Planned allocation donut shows top categories plus Others by selected analytics type
The Budget Allocation visualization SHALL chart planned category budgets (`amount_minor`) for the active analytics type with the section planned total centered inside the donut and top 5 categories plus an `Others` aggregate in the legend.

#### Scenario: Selecting categories from mixed budgets keeps allocation totals type-isolated
- **WHEN** the active analytics type has 7 planned budgets totaling `planned_minor`
- **THEN** the donut plots the top 5 categories descending by `amount_minor` plus a single `Others` slice summing the remaining 2 categories, the center displays the selected type's planned total without mixing other types, and legend rows show category names, share percentages, and formatted amounts

### Requirement: Category workspace adapts between Desktop table, iPad inspector, and iPhone cards
Category budgets SHALL render as a sortable paginated table on Desktop (`>= 1280px`), a scrollable list paired with a sticky summary inspector on iPad (`768px–1279px`), and compact feed cards before Analytics with `Show more` expansion on iPhone (`< 768px`).

#### Scenario: Selecting a category on iPad updates the contextual inspector with summary metrics
- **WHEN** a tablet user views Category budgets (`768px–1279px`) and selects a row via pointer or keyboard
- **THEN** the row highlights and the side inspector renders planned amount, type-appropriate actual label (`Spent` / `Received` / `Saved`), remaining or to-target amount, progress percentage, health badge, and Edit/Clone/Delete actions without displaying Phase 3 transaction drill-down lists

#### Scenario: iPhone displays compact category cards with Show more access to all rows
- **WHEN** a mobile user views Category budgets (`< 768px`) with more than 5 matching categories
- **THEN** up to 5 compact cards render initially ahead of Analytics, each showing type-appropriate `Actual / Plan`, `Remaining / To target`, capped bar + true `%`, and overflow actions menu, and tapping `Show more` reveals subsequent batches cleanly

### Requirement: Category search, sorting, health filters, active chips, and counter badge stay synchronized
Independent Category controls (`All / Expense / Income / Savings` tabs, case-insensitive name search, 5 sort modes, and health status filter drawer/bottom sheet) SHALL compute results client-side from Phase 1 data, update a corner applied-filter badge, and render removable active chips.

#### Scenario: Applying health filters and sorting updates list, corner badge, and active chips together
- **WHEN** a user filters Expense budgets by `Needs attention` (utilization `>= 85%`) or `Target met` (Income/Savings `>= 100%`), sorts by `Highest usage` or `Lowest remaining`, and enters a search query
- **THEN** matching categories re-sort client-side without extra API calls, pagination resets cleanly, the Filters button displays the emerald active border and corner badge counting only applied advanced filters/non-default sort (excluding draft selections, search, type tabs, and month), and individual filter chips or `Reset all` clear filters accurately

### Requirement: Phase 2 UI excludes Phase 3 analytics, drill-down, and placeholder noise
Phase 2 Budgets UI SHALL consume only authoritative Phase 1 summary and category endpoints and SHALL NOT fabricate Spending Pace time series, MoM comparison deltas, transaction-level insights, or non-functional drill-down links.

#### Scenario: Unimplemented Phase 3 panels and non-functional row links are omitted cleanly
- **WHEN** an automated or manual reviewer inspects the redesigned Budgets page
- **THEN** no fake Spending Pace curve, no MoM delta footer, no fictional transaction insight cards, and no dead clickable links appear on the page
