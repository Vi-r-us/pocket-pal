# Spec Delta

## Purpose
Defines authenticated goal analytics reporting contracts and accessible visual behavior for Savings Pace, Monthly Contributions (`6M`/`12M`), and Funding Mix (`Mix`) charts grounded in real posted savings transactions and historical FX rules.

## ADDED Requirements

### Requirement: Goals analytics data enforces ownership, eligibility, and complete ledger history
The system SHALL compute Goals analytics through an authenticated per-user query covering all qualifying posted primary savings transactions (excluding transfer mirror legs and soft-deleted records) across full analysis windows without truncation by UI pagination, N+1 queries, or unverified demo data.

#### Scenario: Transaction edits or deletions occur on another route
- **WHEN** a qualifying savings transaction is created, edited (amount, category, or date), or deleted in Transactions
- **THEN** invalidating or refetching Goals analytics reflects the updated historical cumulative pace, monthly totals, and funding mix cleanly while cross-user or non-owned goal requests fail authorization

#### Scenario: Historical FX rate lookup fails during analytics aggregation
- **WHEN** converting a cross-currency contribution to the goal or reporting currency encounters a missing exchange rate
- **THEN** the analytics service fails explicitly rather than defaulting missing values to zero, and the UI renders an actionable error state with retry

### Requirement: Savings Pace chart reconstructs cumulative goal history and straight-line deadline benchmark
The Savings Pace panel SHALL render a selectable goal's cumulative actual eligible savings (`actual_saved_minor` in the goal's target currency) against a straight-line deadline benchmark when a deadline exists, reconciling the final cumulative point to backend progress and clearly labeling historical reconstruction against current goal parameters.

#### Scenario: Goal has a start date and fixed deadline
- **WHEN** a goal with a target date is selected in Savings Pace
- **THEN** cumulative actual contributions reflect transactions dated on or after `start_date` up through each historical checkpoint, and the even target line rises linearly from zero at `start_date` toward `target_amount_minor` at the deadline (clamped through evaluation date when overdue), with tooltip, legend, color-independent stroke styling, and summary footer displaying actual vs. even-pace amounts

#### Scenario: Goal has no deadline, zero contributions, or exceeds target
- **WHEN** the selected goal has `end_date = null`, no contributions, or is overfunded (`progress_minor > target_amount_minor`)
- **THEN** open-ended goals omit synthetic deadline benchmarks and display actual progress only, zero-contribution goals render a flat zero series with guidance, and overfunded goals display full actual amounts without clipping negative variance as errors

### Requirement: Monthly Contributions chart groups active-goal savings across 6M and 12M windows with strict mode classification
The Monthly Contributions view SHALL toggle between `6M` and `12M` calendar windows, group eligible active-goal savings by effective reporting date (`accounting_date` when set, otherwise UTC date of `timestamp`) without UTC boundary shifting, include zero-contribution months, mark the current ongoing month incomplete, and distinguish `Allocate`, `Transfer`, and `Unclassified` metadata rows without inflating totals.

#### Scenario: Active goals include legacy contributions lacking savings_mode metadata
- **WHEN** qualifying active-goal savings transactions within the selected `6M` or `12M` window contain missing or unrecognized savings-mode metadata alongside `allocate` and `transfer` entries
- **THEN** the chart separates explicitly tagged `Allocated`, `Transferred`, and `Unclassified` segments summing strictly to total window contributions rather than coercing unknown records into `Allocated`, excluding all mirror transfer legs

#### Scenario: Active goals span multiple target currencies
- **WHEN** active goals hold distinct target currencies inside the multi-goal Monthly Contributions panel
- **THEN** amounts aggregate strictly into the explicit reporting currency using historical transaction-date FX conversion (disclosed transparently in the header/caption) or scope cleanly by currency without summing unconverted minor units across currencies

### Requirement: Funding Mix chart visualizes contribution composition across the active reporting window
Switching the Monthly Contributions card to `Mix` SHALL display a proportional breakdown and monetary amounts across `Allocated`, `Transferred`, and `Unclassified` (when non-zero) funding methods within the preserved `6M` or `12M` reporting period, handling zero totals safely and clarifying that allocations do not segregate funds into separate bank accounts.

#### Scenario: User switches from 12M bars to Mix and back
- **WHEN** the user selects `12M`, switches to `Mix`, and later returns to bar view
- **THEN** the `Mix` donut displays `12M` shares and amounts (using exact sums cleanly or zero-state copy when total equals zero without NaN percentages), and toggling back preserves `12M`

### Requirement: Analytics cards provide keyboard-accessible controls, textual alternatives, and reduced-motion rendering
Every Goals analytics panel SHALL provide keyboard-accessible selectors and view toggles, screen-reader chart summaries paired with an expandable or inline textual data-table alternative, non-color visual signifiers, responsive fit down to `320px`, and reduced-motion compatibility across Midnight Emerald and Frosted Pearl.

#### Scenario: Keyboard user or mobile viewport accesses analytics visualizations
- **WHEN** a user navigates Goals analytics by keyboard or resizes between `320×568` and desktop viewports in dark or light mode
- **THEN** selectors, legends, tooltips, and summary data tables stay readable without overlapping ticks or horizontal page scroll
