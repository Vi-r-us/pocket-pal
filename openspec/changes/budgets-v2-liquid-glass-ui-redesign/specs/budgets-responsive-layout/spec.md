# Spec Delta

## Purpose

Defines the responsive Liquid Glass v2 layout, expense-first KPI hierarchy, shared shell month navigation integration, Midnight Emerald and Frosted Pearl visual alignment, and accessibility fallbacks for the PocketPal Budgets page across desktop, iPad, and iPhone viewports.

## ADDED Requirements

### Requirement: Expense-first KPI overview highlights remaining expense room and separates savings
The Budgets overview SHALL render a primary Expense Budget Remaining hero card alongside three supporting cards (Expense Budget, Total Expenses, and Savings Target) populated directly from Phase 1 API sections without combining Income or Savings targets into Expense limits.

#### Scenario: Expense-first hero displays utilization bar and unbudgeted spending callout
- **WHEN** the Budgets summary loads for a month with `sections.expense.planned_minor`, `actual_minor`, `remaining_minor`, and `unbudgeted_actual_minor > 0`
- **THEN** the hero card displays `remaining_minor` in `tabular-nums` (highlighting negative overspending in destructive expense tone), renders a semantic progress bar with warning (`>= 85%`) and over-budget (`> 100%`) states, displays total actual versus planned expenses and true utilization percentage, and annotates the unbudgeted expense amount without recalculating backend totals

#### Scenario: Zero-planned or missing-period months avoid invalid percentages
- **WHEN** `sections.expense.planned_minor` is `0` or `has_budget_period` is `false`
- **THEN** the hero utilization indicator renders `0%` cleanly without `NaN` or `Infinity`, while still displaying any recorded unbudgeted expenses or savings actuals

### Requirement: Overview cards adapt across desktop, iPad, and iPhone without monetary clipping
The Budgets KPI grid SHALL adapt column proportions and card density across Desktop (`>= 1280px`), iPad (`768px–1279px`), and iPhone (`320px–767px`) so currency figures and metadata fit without horizontal overflow or truncation.

#### Scenario: Desktop displays dominant hero plus three cards while iPad compacts cleanly
- **WHEN** viewed on Desktop (`>= 1280px`) versus iPad (`768px–1279px`)
- **THEN** Desktop renders an asymmetric 4-card row (`1.32fr` hero plus 3 equal supporting cards) and iPad adapts gracefully without horizontal scrolling or cramped labels

#### Scenario: iPhone displays full-width hero above three compact supporting cards
- **WHEN** viewed on mobile viewports (`320px–767px`)
- **THEN** the Expense Budget Remaining hero spans full width above a 3-column compact row for Expense Budget, Total Expenses, and Savings Target using responsive font scaling down to `320×568`

### Requirement: Budgets page integrates with AppShell header, month selector, and overflow actions
The Budgets page SHALL inject its month selector and `Copy month` secondary action into the shared `AppShell` header and mobile sub-row (`PageHeaderControlsSlot`) alongside the shared `Add Budget` primary CTA without rendering duplicate page chrome.

#### Scenario: Selecting a month refreshes summary data while keeping valid controls synchronized
- **WHEN** the user picks a new month via the themed month selector on desktop, iPad, or iPhone mobile sub-row
- **THEN** the selected month updates without UTC day-shift bugs, summary metrics refetch for that `YYYYMM` period, pagination resets cleanly, and no prototype preview banner or second app header appears

#### Scenario: Copy month remains accessible on both wide viewports and iPhone overflow menu
- **WHEN** the user opens `Copy month` from the desktop/iPad inline header button or the mobile overflow menu (`More page actions`)
- **THEN** the Copy Month workflow opens pre-filled with the active month and preserves the selected month if canceled

### Requirement: Budgets sections adapt ordering and presentation between Desktop, iPad, and iPhone
The Budgets workspace SHALL place Analytics ahead of Category Budgets on Desktop and iPad (`>= 768px`) and elevate Category cards ahead of Analytics on iPhone (`< 768px`) with docked bottom clearance.

#### Scenario: Desktop and iPad render Analytics before Categories while iPhone prioritizes Category cards
- **WHEN** inspecting section order on `>= 768px` versus `< 768px` viewports
- **THEN** Desktop and iPad present Overview -> Analytics -> Category Budgets, whereas iPhone presents Overview -> Category Cards -> Analytics stacked cleanly with zero overlap behind the floating mobile dock

### Requirement: Budgets UI uses semantic theme tokens, tabular numbers, and accessibility fallbacks
All redesigned Budgets cards, panels, charts, and controls SHALL use PocketPal semantic CSS variables across Midnight Emerald and Frosted Pearl themes with mandatory `tabular-nums`, keyboard focus indicators, and reduced-motion/reduced-transparency compliance.

#### Scenario: Switching themes or enabling reduced-motion/transparency updates surfaces cleanly
- **WHEN** the user toggles between Frosted Pearl (light) and Midnight Emerald (dark) or enables `prefers-reduced-motion` / `prefers-reduced-transparency`
- **THEN** translucent chrome yields to solid high-contrast surfaces when reduced transparency is requested, bar/progress transitions resolve immediately under reduced motion, and text/numbers remain WCAG 2.1 AA legible without hardcoded prototype colors

### Requirement: Loading, empty, and error states render clearly without losing budget actions
The Budgets page SHALL provide layout-matched skeletons during loading, clear empty-month guidance when no budgets exist, and inline error alerts while keeping Create and Copy actions reachable.

#### Scenario: Empty or failed summary states remain actionable across viewports
- **WHEN** `/budgets/month/:yyyyMm/summary` is loading, returns an empty `summaries` list (with or without unbudgeted spending), or fails with an API error
- **THEN** matching skeletons, informative empty guidance (still showing actual unbudgeted totals if present), or accessible inline error alerts render while header month picker and Create actions remain usable
