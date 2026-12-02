# transactions-responsive-layout Specification Delta

## ADDED Requirements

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

## MODIFIED Requirements

### Requirement: iPhone presents a grouped transaction feed and read-only detail sheet

On mobile viewports (`< 768px`), the Transactions page SHALL render a mobile period-filter sub-row, unified segmented type tabs, compact search and top-right-badged filter controls, a `Select` / `Cancel` toggle with selection header banner, a date-grouped transaction feed with circular selection checkboxes in selection mode and pagination, and tapping a transaction row outside selection mode SHALL open a read-only bottom detail sheet exposing Edit, Clone, Duplicate, and Delete actions.

#### Scenario: Tapping a transaction row on iPhone opens its read-only detail sheet
- **WHEN** a mobile user taps a transaction row while not in selection mode
- **THEN** a bottom detail sheet opens showing the transaction's amount, type, category, account, date/time, source, purchase notes, and transfer/spread metadata along with Edit, Clone/Duplicate, and Delete buttons wired to the existing modals and dialogs

#### Scenario: Mobile selection mode toggles circular checkboxes and header scope controls cleanly
- **WHEN** a mobile user activates the `Select` control in the Recent activity header
- **THEN** row category icon tiles swap to circular checkboxes, a selection scope banner above the feed provides `Select all N matching`, the bottom navigation dock yields cleanly, and activating any row toggles its ID-based selection state
