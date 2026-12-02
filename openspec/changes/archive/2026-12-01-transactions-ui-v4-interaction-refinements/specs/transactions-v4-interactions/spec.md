# transactions-v4-interactions Specification

## Purpose

Defines the Liquid Glass v4 interactive input and control refinements for the Transactions experience—unifying segmented control geometry, replacing native date/time inputs with custom themed Popover/Sheet pickers, and fixing scoped dropdown positioning, scrolling, and overlay stacking across desktop, iPad, and iPhone.

## ADDED Requirements

### Requirement: Transaction type and reporting-period segmented controls share unified geometry

The `All / Income / Expense / Savings` filter tabs and `All time / Month / Custom` period-mode tabs SHALL share identical track radius, inset padding, gap spacing, active pill depth, font hierarchy, and responsive touch spacing while keeping type filter state and reporting-period state independent.

#### Scenario: Switching between type tabs and period modes preserves independent state and matching appearance
- **WHEN** a user views or switches options in the transaction type segmented control and inside the reporting period control in Midnight Emerald or Frosted Pearl
- **THEN** both controls render identical segmented track (`14px` outer radius, `4px` padding, `3px` gap) and active pill (`10px` radius, `35px+` height, `font-bold`, raised pill highlight) geometry, squeeze cleanly without horizontal clipping at `320px`, and dispatch their respective independent queries without cross-mutating state

### Requirement: Transaction date selection uses a themed calendar overlay across desktop, tablet, and mobile

Transaction form date entry SHALL replace raw browser native date inputs with a themed calendar picker using `react-day-picker` navigation (month steppers, 7-column day grid, `Today` quick action, outside/today/selected/focused visual states), opening in an anchored Popover on desktop/tablet (`>= 768px`) and a bottom Sheet on mobile (`< 768px`), while preserving exact `YYYY-MM-DD` storage and timezone conversion.

#### Scenario: Choosing a transaction date via Calendar updates the form in YYYY-MM-DD format
- **WHEN** a user opens the Date field trigger in Create, Edit, or Clone transaction flows, navigates months or clicks `Today` or a day button, and commits the date
- **THEN** the control closes and returns focus to the trigger, displays a readable localized date label on the trigger, stores `YYYY-MM-DD` in form state, preserves validation (`Enter a valid date`) and `buildTimestampIso` / `accounting_date` semantics, and leaves Custom period bounds accurate

#### Scenario: Date picker adapts between Popover and mobile Sheet without clipping inside dialogs
- **WHEN** the Date picker opens inside the transaction modal on desktop/iPad versus mobile (`< 768px`)
- **THEN** desktop/iPad anchors the calendar above the dialog (`z-[60]`) within viewport collision bounds, while mobile opens a safe-area bottom Sheet (`>= 44px` / large touch targets) with no horizontal overflow

### Requirement: Transaction time selection uses a themed 12-hour interactive picker preserving HH:mm format

Transaction form time entry SHALL replace raw browser native time inputs with a themed `12`-hour (`Hour`, `Minute`, `AM`/`PM`) column picker supporting quick `Use current time` and `Set time` actions inside an anchored Popover (`>= 768px`) or bottom Sheet (`< 768px`), preserving underlying `24`-hour `HH:mm` string state and timestamp serialization.

#### Scenario: Selecting hour, minute, and period stores exact 24-hour HH:mm time
- **WHEN** a user opens the Time field trigger, selects `08`, `15`, and `PM` (or triggers `Use current time`), and confirms `Set time`
- **THEN** the trigger displays `08:15 PM`, `form.timeValue` updates to `"20:15"`, scrollable columns remain keyboard-navigable and touch-friendly, and `buildTimestampIso(dateValue, timeValue)` serializes the exact local-to-UTC timestamp

### Requirement: Scoped transaction and filter dropdown pick-lists open cleanly without trigger overlap or dialog clipping

Account, Category, Destination, Source, Type filter, and Bulk Category dropdowns SHALL render anchored separately from their triggers using `popper` positioning (`sideOffset`, viewport collision avoidance, matching trigger width, `max-h-[260px]` scroll viewport, active `bg-chip` highlight with emerald checkmark, `z-[60]` stacking) and valid Tailwind v3 sizing classes, without regressing untouched shared `Select` consumers on other routes.

#### Scenario: Opening long category or account lists inside dialogs and sheets avoids overlap and clipping
- **WHEN** a user opens Account, Category, Destination Account, or Source pick-lists inside Create/Edit modal, Filter drawer/sheet, or Bulk Category dialog on any viewport (`320px–1920px`)
- **THEN** the menu separates from its trigger rather than overlapping it, matches trigger width (`w-[var(--radix-select-trigger-width)]`), highlights the active selection with `bg-chip` and emerald check icon, scrolls long option lists cleanly inside the menu bounds above modal/sheet layers (`z-[60]`), supports Arrow/Enter/Escape keyboard navigation, and preserves shared `Select` behavior across existing chart, pagination, account, budget, and settings consumers
