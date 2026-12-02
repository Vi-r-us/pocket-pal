# transactions-responsive-layout Specification

## Purpose

Defines the Phase 1 responsive visual foundation for the PocketPal Transactions page across desktop, tablet (iPad), and mobile (iPhone) viewports while preserving all existing transaction filtering, pagination, creation, editing, cloning, deletion, and financial summary behavior.

## Requirements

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
- **THEN** live API queries and mutations execute cleanly without unnecessary column re-creation per keystroke, the Transaction Inspector opens without altering checkbox selection or opening the row-action menu, and checked rows remain visually distinguishable from the active inspector row

#### Scenario: Unified period picker and active filter chips synchronize on desktop
- **WHEN** a desktop user changes the header reporting period or dismisses an active filter chip
- **THEN** the chips row, toolbar type tab, period label, summary KPIs, and table rows stay synchronized on equivalent filters

#### Scenario: Desktop table row activation opens the contextual Transaction Inspector
- **WHEN** a desktop user clicks a transaction row or activates it with `Enter` or `Space` outside selection checkboxes and row-action menus
- **THEN** the contextual Transaction Inspector opens displaying that transaction's details and actions without altering checkbox selection or opening the row-action menu

#### Scenario: Desktop table rows display a compact indicator icon when notes exist
- **WHEN** a transaction has non-empty `notes` on desktop
- **THEN** its description cell renders a subtle note icon indicator with an accessible label without expanding row height or rendering full note bodies inside the table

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

#### Scenario: Tablet feed hides selection clutter by default and swaps into circular selection indicators on Select
- **WHEN** an iPad user views Transactions normally versus tapping the `Select` button in the panel heading
- **THEN** normal rows display category icon tiles with zero checkboxes, whereas entering selection mode swaps icon tiles for `24px` circular selection indicators and makes row taps toggle selection while showing the floating Liquid Glass bulk toolbar

### Requirement: iPhone presents a grouped transaction feed and read-only detail sheet

On mobile viewports (`< 768px`, down to `320×568`), the Transactions page SHALL render a period sub-row, unified type tabs, search and top-right-badged filter controls, a `Select` / `Cancel` toggle with selection header banner, filter chips, a date-grouped feed with circular selection checkboxes, pagination, and a bottom detail sheet while suppressing the dock in selection mode.

#### Scenario: Tapping a transaction row on iPhone opens its read-only detail sheet
- **WHEN** a mobile user taps a transaction row while selection mode is inactive
- **THEN** a bottom detail sheet opens showing the transaction's amount, type, category, account, date/time, source, transfer/spread metadata, and formatted purchase notes along with Duplicate, Delete, Done, and Edit actions cleanly even at `320×568`

#### Scenario: Mobile selection mode toggles circular checkboxes and header scope controls cleanly
- **WHEN** a mobile user activates the `Select` control in the Recent activity header
- **THEN** row category icon tiles swap to `24px` circular checkboxes, a selection scope banner above the feed provides `Select all N matching`, the bottom navigation dock yields cleanly, and activating any row toggles its ID-based selection state

#### Scenario: Mobile period and filter bottom sheets avoid dock overlap
- **WHEN** a mobile user opens the reporting period bottom sheet, filter bottom sheet, or taps wrapping filter chips on viewports `< 768px`
- **THEN** interactive controls stay clear of safe-area bottom insets and render without horizontal overflow

### Requirement: Transactions workspace preserves financial behavior while excluding future-phase authoring changes

The Transactions implementation SHALL preserve all financial calculations, balances, transfers, amortization semantics, reporting-period/filter behavior, two-stage creation/editing, rich-text purchase notes, and Phase 5 bulk actions across viewports while excluding bulk duplication and surfacing summary API failures visibly.

#### Scenario: Loading, empty, error, and mixed-currency states render consistently on all breakpoints
- **WHEN** transactions or summary totals are loading, fail to load, return zero results, or span multiple currencies
- **THEN** layout-appropriate skeletons, inline error alerts with Retry (including summary failure alerts), empty states, and mixed-currency fallback indicators render across desktop, iPad, and iPhone without altering financial calculations or introducing bulk duplication

### Requirement: Advanced filter button indicates applied advanced filters with a corner counter badge

The advanced filter button SHALL remain visually neutral when zero applied advanced filters are active and transition to an emerald-accented active outline with a top-right corner counter badge derived strictly from `appliedFilters`, without shifting internal button alignment or conflating active state with keyboard focus rings.

#### Scenario: Zero applied advanced filters or unapplied draft edits keep the trigger neutral
- **WHEN** no advanced filter fields are applied in `appliedFilters` (including while draft filters are edited unsubmitted in the drawer or when a reporting period is active)
- **THEN** the Filters trigger renders with neutral border/background styling, hides the numeric counter badge, and uses neutral accessible labeling (`Open advanced filters`)

#### Scenario: Applied advanced filters highlight the button and position the badge at the top-right corner
- **WHEN** one or more filters in `appliedFilters` are active on mobile (`320px+`), tablet, or desktop
- **THEN** the Filters trigger displays the emerald active border/chip tint (`border-v3-accent bg-chip text-v3-accent`) distinct from `:focus-visible` outlines, renders the applied count inside an absolutely positioned top-right pill (`-top-[7px] -right-[7px]`) without resizing or displacing the icon/label on narrow screens, and updates `aria-label` to announce the active count

### Requirement: Bulk selection toolbar and selection header prevent overflow across breakpoints

When transactions are selected or compact selection mode is active, the floating bulk action bar SHALL adapt cleanly to viewport width without width/height overrides, showing accessible icon-first controls and a top selection-header banner for `Select all matching` on mobile (`< 768px`) while keeping desktop text labels and suppressing the mobile bottom dock.

#### Scenario: Narrow mobile viewports render icon-first bulk actions with top selection banner
- **WHEN** a mobile user (`320px–767px`) enters selection mode or selects transactions
- **THEN** a selection header banner above the feed displays the selected count (or prompt to select) alongside `Select all N matching` (or `All matching selected`), the mobile bottom dock stays hidden, and the floating bottom bulk bar renders without width clipping: showing count, icon-only `Category`, `Export`, and `Delete` actions (`aria-label` + tooltip), and an inline cancel (`X`) button

#### Scenario: Tablet and desktop viewports adapt bulk toolbar density and labels safely
- **WHEN** transactions are selected on tablet (`768px–1279px`) or desktop (`>= 1280px`)
- **THEN** desktop renders full text labels alongside icons plus inline `Select all N matching` and clear control centered over the content pane, while tablet avoids bar overflow by using compact spacing and icon-only buttons where narrow rails constrain horizontal space
