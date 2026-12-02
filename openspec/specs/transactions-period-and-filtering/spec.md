# transactions-period-and-filtering Specification

## Purpose

Defines the Transactions page unified three-mode reporting period control (`All time`, `Month`, and `Custom`), responsive Liquid Glass advanced filtering drawer/sheet, two-way filter synchronization with toolbar type tabs and removable active filter chips, and currency-scoped minor-unit amount filter behavior.

## Requirements

### Requirement: Unified reporting period supports All time, Month, and Custom modes

The Transactions page SHALL replace independent month and drawer date filters with a single authoritative reporting period state supporting `All time`, `Month`, and `Custom` modes, mapping unambiguously to effective `date_from` and `date_to` (`YYYY-MM-DD`) API query bounds.

#### Scenario: Switching reporting period modes clears conflicting bounds
- **WHEN** the user switches from a selected `Month` (e.g. `Nov 2026`) to `Custom` date range or `All time`, or removes the `Period` chip
- **THEN** only the newly active mode determines `date_from` and `date_to` in both list and summary requests, the header period trigger label updates immediately (`All time`, `<Month Year>`, or human-readable custom range summary), and no stale month or prior custom dates remain in query params

#### Scenario: Month mode presents a Jan–Dec grid with year navigation
- **WHEN** the user opens the reporting period selector on `Month` mode (or opens it from `All time`, which focuses `Month` draft controls by default)
- **THEN** the control displays previous/next year arrows and a 12-month (`Jan`–`Dec`) grid highlighting the active month, and selecting any month immediately applies that month's inclusive start and end dates, updates the header label, and closes the selector

#### Scenario: Custom mode validates inclusive YYYY-MM-DD date bounds
- **WHEN** the user enters custom `From` and/or `To` dates and activates `Apply date range`
- **THEN** if neither date is provided or `From` is after `To`, an accessible inline validation message renders (`aria-live="polite"`) without mutating applied queries; otherwise valid single-sided or bounded `YYYY-MM-DD` bounds apply to effective `accounting_date`/`timestamp` filtering

### Requirement: Reporting period control adapts between Liquid Glass popover and bottom sheet

The reporting period selector SHALL render as an anchored Liquid Glass popover on Desktop and iPad viewports and as a touch-friendly bottom sheet on iPhone viewports.

#### Scenario: Desktop and iPad display an anchored Liquid Glass period popover
- **WHEN** a user opens the reporting period trigger on viewports `>= 768px`
- **THEN** a translucent Liquid Glass popover opens anchored below the trigger button with `All time | Month | Custom` tabs, keyboard-navigable controls, and `Escape`/outside-click dismissal without clipping off-screen

#### Scenario: iPhone displays a bottom sheet period picker with 44px touch targets
- **WHEN** a user taps the reporting period trigger on viewports `< 768px`
- **THEN** a rounded Liquid Glass bottom sheet opens with drag handle, full-width segmented mode tabs, minimum `44px` height month buttons, safe-area bottom clearance, and themed `<input type="date">` controls matching active light/dark polarity

### Requirement: Advanced filters drawer omits date fields and adapts cleanly by device

`TransactionsFiltersSheet` SHALL filter transactions by `Type`, `Source`, `Account`, `Category`, and `Amount range`, direct users to the header reporting period control instead of duplicating date pickers, and adapt between a right-side Liquid Glass drawer (`md+`) and a sticky-footer bottom sheet (`< md`).

#### Scenario: Desktop and iPad display a right-side Liquid Glass drawer while iPhone uses a tall bottom sheet
- **WHEN** a user opens advanced filters via the `Filters` button
- **THEN** Desktop (`>= 1280px`) opens a `427px` right-side Liquid Glass drawer, iPad (`768px–1279px`) opens a `380px` right-side drawer, and iPhone (`< 768px`) opens a near-full-height bottom sheet (`~91dvh`) with sticky `Clear filters` and `Apply filters` footer buttons, preserving loading, option-fetch error, validation error, and Escape-to-dismiss behavior

#### Scenario: Conflicting date pickers are absent from the advanced filters drawer
- **WHEN** the user inspects the advanced filters drawer or sheet
- **THEN** no `Date from` or `Date to` inputs appear inside the drawer, and a contextual note directs users to the reporting period picker and toolbar type tabs

### Requirement: Amount range filters present major units while preserving integer minor-unit API contracts and multi-currency safety

Amount range controls SHALL preserve integer `amount_min` and `amount_max` (`amount_minor`) parameters on `/transactions` and `/transactions/summary` without converting currencies implicitly, presenting major-unit currency inputs only when a single currency context is unambiguous.

#### Scenario: Single-currency context converts major decimal inputs explicitly to minor integers
- **WHEN** all active accounts (or the currently selected `Account` filter) share a single currency (e.g. `INR`) and the user enters major amounts such as `1000` or `249.50`
- **THEN** the client validates up to the currency's fraction digits, converts exact major values to integer minor units (`100000`, `24950`), formats the active `Min`/`Max` chips in display currency, enforces `Min <= Max` and non-negative validation, and dispatches integer `amount_min`/`amount_max` query parameters

#### Scenario: Multi-currency accounts guard ambiguous cross-currency amount comparisons
- **WHEN** active accounts span more than one currency and `Account` filter is set to `All accounts`
- **THEN** amount range inputs disable or block submission with an explicit notice requiring an account selection first so raw `amount_minor` values across incompatible currencies (without established FX conversion rules) are not compared silently

### Requirement: Type tabs, active filter chips, search, pagination, and selection stay synchronized

Toolbar `All / Income / Expense / Savings` tabs, advanced `Type` filters, active filter chips, summary KPIs, pagination, and row selections SHALL operate over a single synchronized query state.

#### Scenario: Segmented type tabs and advanced Type select stay in two-way sync
- **WHEN** the user clicks `Expense` in the toolbar tab group or changes `Type` to `Expense` inside the filters drawer and applies
- **THEN** both controls reflect `Expense` immediately, an `Type: Expense` active chip renders (unless `All`), and switching back to `All` clears that chip

#### Scenario: Active filter chips support granular removal and distinguish Clear filters from Reset all
- **WHEN** any combination of Period, Type, Account, Category, Source, Amount range, or Search is active
- **THEN** each active criterion displays a removable chip button (`×`) that clears only that criterion and refetches, clicking `Clear filters` inside the drawer clears only the 5 advanced filter fields (leaving active Period and Search intact), and clicking `Reset all` on the chips bar clears Period, Type, Advanced filters, and Search simultaneously

#### Scenario: Filter or period transitions reset pagination and clear stale selections while preserving list/summary parity
- **WHEN** the effective period, type tab, advanced filters, or search query changes (including chip removal or reset)
- **THEN** `page` resets to `1`, any previously checked `selectedTransactionIds` are cleared immediately so stale bulk selections cannot affect filtered-out rows, sorting order is preserved, and `/transactions` and `/transactions/summary` execute with equivalent filter parameters
