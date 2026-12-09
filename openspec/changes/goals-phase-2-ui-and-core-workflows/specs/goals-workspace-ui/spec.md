# Spec Delta

## Purpose
Defines the observable layout, navigation chrome integration, multi-currency summary cards, attention indicators, filtering/sorting/view modes, responsive breakpoints, accessibility compliance, and Phase 3 exclusions for the PocketPal Goals workspace page.

## ADDED Requirements

### Requirement: Shell header and toolbar integrate Goals actions cleanly
The authenticated Goals route SHALL integrate with the shared application shell header by displaying a primary goal-creation action button ("New goal" on desktop/tablet, compact "New" / circular action on mobile) and registering page-level toolbar controls (view switcher and Add Savings quick trigger when active fundable goals exist) inside the shared route-controls slot without duplicating page titles.

#### Scenario: User triggers goal creation from the shared shell header
- **WHEN** an authenticated user views the Goals page on desktop, tablet, or mobile and activates the shell header's primary "New goal" action button
- **THEN** the Create Goal workflow opens immediately without navigating away from `/goals`

#### Scenario: User has no active fundable goals
- **WHEN** the user has zero active goals (or only archived/uncategorized goals)
- **THEN** the quick Add Savings trigger in the header toolbar SHALL either be disabled with explanatory context or replaced cleanly while keeping the primary "New goal" creation flow prominently accessible

### Requirement: Overview summary bento presents truthful metrics without cross-currency distortion
The Goals workspace SHALL render a 4-card Overview Summary grid (`Total Saved`, `Target & Remaining`, `Monthly Plan & Pace`, and `Active & Health Mix`) above a concise financial-accuracy disclaimer explaining how progress is computed from posted savings transactions. All monetary totals SHALL be derived strictly from `/api/v1/goals` data in minor units without adding distinct currencies together or inventing client-side exchange rates.

#### Scenario: Active goals share a single target currency
- **WHEN** all active goals share a single `target_currency` (for example `INR`)
- **THEN** the 4 summary cards display exact summed saved minor units, summed target and remaining minor units, overall weighted completion percentage, total active `monthly_plan_minor` compared against `required_monthly_minor` (for timed goals), and active goal health counts formatted in that currency using `tabular-nums`

#### Scenario: Active goals span multiple target currencies
- **WHEN** active goals use two or more distinct `target_currency` codes (for example `INR` and `USD`)
- **THEN** the summary section SHALL display an explicit currency-scope selector permitting selection among present currencies, scope `Total Saved`, `Target & Remaining`, weighted progress, and monthly plan metrics strictly to the selected currency, and display a companion per-currency summary strip for the remaining currencies without adding minor units across currencies

#### Scenario: User has no goals yet
- **WHEN** the user has zero active and archived goals
- **THEN** the summary section displays zero-state monetary values without placeholder demo data alongside an onboarding callout prompting creation of the user's first goal

### Requirement: Focus attention banner surfaces actionable goal risks dynamically
Between the summary metrics and the goals board, the workspace SHALL surface a concise focus banner when one or more active goals are overdue (`is_overdue === true`), flagged with `health_status === "needs_attention"`, or contain a backend `attribution_warning`, providing one-click inspection or Add Savings action on the highest-priority flagged goal without fabricating warnings when all active goals are healthy or completed.

#### Scenario: Overdue or behind-pace goals exist
- **WHEN** at least one active goal is overdue, `needs_attention`, or has an `attribution_warning`
- **THEN** the focus banner summarizes the affected goal count, highlights the top flagged goal by urgency (attribution warning / overdue / high priority), and provides a direct action to inspect that goal

#### Scenario: All active goals are on track, completed, or absent
- **WHEN** zero active goals require attention or have warnings
- **THEN** no alarm banner is shown; instead the layout stays clean or displays a quiet all-on-track confirmation when completed/on-track goals exist

### Requirement: Goals board supports status tabs, search, sorting, multi-criteria filters, and grid or list views
The "Your goals" panel SHALL provide status tabs with live counts, debounced search across goal and category names, configurable sorting, an advanced filter panel with removable active chips and corner count badge, and Grid or List view switching tailored cleanly across breakpoints.

#### Scenario: User filters and searches across goals
- **WHEN** the user selects the `Active` status tab (`Active`, `Completed`, `Archived`, `All`), searches `"laptop"`, sorts (`Priority`, `Progress`, `Target date`, `Remaining amount`, `Name`), or filters by priority (`High`/`Medium`/`Low`), health status, attribution warnings, or linked category
- **THEN** only matching goals are shown, removable active-filter chips reflect every active filter, the filter button displays a corner count badge when closed filters apply, and clearing filters restores the full tab set

#### Scenario: Filtered search returns no matches
- **WHEN** active filters or search yield zero goals while goals exist under other filters
- **THEN** the panel displays a filter-empty state with a one-click "Reset filters" control rather than showing the brand-new-user onboarding state

#### Scenario: User toggles between Grid and List presentation
- **WHEN** the user switches between `Grid` and `List` view
- **THEN** `Grid` renders structured goal cards (`1` column on mobile, `2` on tablet and narrow desktop, `3` on wide desktop `>= 1280px` / `>= 1440px`) and `List` renders structured dense summary rows/table on solid opaque card surfaces (`card`), with every goal exposing icon, name, category/currency/priority/deadline context, `allocated_minor` / `transferred_minor` hint or summary, progress bar, health badge, and direct `Add savings`, `Details`, and `Edit`/`Archive` actions

### Requirement: Workspace honors Midnight Emerald, Frosted Pearl, responsive breakpoints, accessibility, and Phase 3 exclusions
The Goals workspace SHALL adapt across Desktop (`1280px+`), iPad (`768px–1279px`), and iPhone (`320px–767px`) without horizontal overflow, honor WCAG 2.1 AA contrast, keyboard navigation, and `prefers-reduced-motion` across Midnight Emerald and Frosted Pearl, surface loading and API failures visibly with retry controls, and exclude all Phase 3 analytics, forecasting charts, and simulation sliders.

#### Scenario: Loading and API failure states remain explicit and recoverable
- **WHEN** `GET /api/v1/goals` is pending or fails with a network/server error (including FX conversion errors)
- **THEN** the page renders structured loading skeletons during initial fetch and a visible recoverable error banner with the normalized error message plus a `Retry` button on failure without fabricating zeroed numbers as verified totals

#### Scenario: User switches theme or resizes down to iPhone 320px width
- **WHEN** the viewport narrows to `320px` or switches between Midnight Emerald and Frosted Pearl
- **THEN** all monetary values, progress badges, tab bars, action buttons, drawers, and modals remain readable with no horizontal overflow or clipped labels, Liquid Glass styling stays limited to shell chrome and floating drawers/modals while dense cards/lists stay legible opaque `card` surfaces, and no Phase 3 chart or slider controls appear anywhere on the page
