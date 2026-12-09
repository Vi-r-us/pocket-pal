# Spec Delta

## Purpose

Defines shared, financially accurate goal progress calculation across list and detail endpoints, primary-only `allocate` vs `transfer` savings semantics, timezone-safe date boundaries and overdue handling, multi-currency minor-unit FX precision, and deterministic derived health and planning metrics.

## ADDED Requirements

### Requirement: List and detail APIs apply identical contributing-transaction eligibility rules
Both the goals list endpoint and the single-goal detail endpoint SHALL compute `progress_minor` and derived metrics using identical eligibility rules: transactions owned by the goal's user, matching the goal's non-null `category_id`, with `type = "savings"`, not soft-deleted (`deleted_at IS NULL`), not a transfer mirror leg (`metadata.transfer_leg !== "mirror"`), and with effective date `>= goal.start_date`.

#### Scenario: Goal without a category_id reports zero progress
- **WHEN** a legacy goal has `category_id = null`
- **THEN** its `progress_minor`, `allocated_minor`, and `transferred_minor` all equal `0` and no uncategorized transfer rows are matched

#### Scenario: List and detail totals agree after transaction creation, edit, category change, or soft deletion
- **WHEN** a savings transaction in the goal's category is created, edited in amount/date, moved to/from another savings category, or soft-deleted
- **THEN** both `GET /api/v1/goals` and `GET /api/v1/goals/:id` immediately reflect the exact same updated `progress_minor` and contributing-transaction list without storing cached progress totals or altering account balances

### Requirement: Savings allocations and transfers are counted once without mirror duplication
Goal progress SHALL count eligible `allocate`, internal-transfer primary, external-transfer primary, and legacy null-metadata `savings` transactions exactly once, SHALL exclude paired internal-transfer `mirror` legs, and SHALL classify each contribution by funding method (`allocate` vs `transfer`).

#### Scenario: Internal savings transfer pair contributes once to the goal and exposes transfer breakdown
- **WHEN** a user records a `15000` internal savings transfer from a checking account to a savings account tagged with the goal's category (creating both a primary leg and a destination mirror leg)
- **THEN** the goal's `progress_minor` increases by `15000` (not `30000`), `transferred_minor` includes `15000`, `allocated_minor` is unchanged, and the goal's `contributing_transactions` lists only the primary leg with `savings_mode = "transfer"` and `transfer_destination = "internal"`

#### Scenario: Allocate savings contributes without altering account balances and reports allocated breakdown
- **WHEN** a user records a `10000` `allocate` savings transaction tagged with the goal's category
- **THEN** the goal's `progress_minor` and `allocated_minor` each increase by `10000`, account balances remain unchanged, and `contributing_transactions` reports `savings_mode = "allocate"`

#### Scenario: Legacy savings transactions without savings_mode metadata default safely to allocate
- **WHEN** an older `type = "savings"` transaction has `metadata = null` or omits `savings_mode` and `transfer_leg`
- **THEN** the system counts it once as a primary contribution under `allocated_minor` with `savings_mode = "allocate"`

### Requirement: Date-only boundaries are inclusive, timezone-safe, and preserve post-deadline funding
Goal `start_date` and `end_date` SHALL be evaluated as UTC calendar `DATEONLY` values against each transaction's effective UTC calendar date (`COALESCE(accounting_date, (timestamp AT TIME ZONE 'UTC')::date)`), counting all eligible contributions with `effective_date >= start_date` including contributions on `start_date`, contributions when `end_date` is `null`, and contributions after `end_date` has passed.

#### Scenario: Contributions on start_date and at UTC day boundaries are included without timezone shifting
- **WHEN** a goal has `start_date = "2026-07-01"` and a savings transaction has `timestamp = "2026-07-01T00:05:00.000Z"` or `"2026-07-01T23:55:00.000Z"` (or `accounting_date = "2026-07-01"`)
- **THEN** the transaction is included in the goal's progress regardless of the database or application server local timezone

#### Scenario: Passing a goal deadline does not erase saved progress or ignore post-deadline contributions
- **WHEN** a goal has `end_date = "2026-11-30"` (in the past), `80000` saved before `2026-11-30`, and `20000` saved on `2026-12-05`
- **THEN** `progress_minor` equals `100000`, `on_time_progress_minor` equals `80000`, `post_deadline_minor` equals `20000`, and previously saved progress is never dropped

#### Scenario: Editing a goal deadline preserves existing contributions and updates derived planning status
- **WHEN** a user extends or shortens `end_date` on an existing goal
- **THEN** `progress_minor` retains all eligible contributions since `start_date`, while `is_overdue`, `months_remaining`, `required_monthly_minor`, and `health_status` recalculate deterministically from the updated `end_date`

### Requirement: Currency conversion preserves minor-unit precision and fails loudly on missing FX rates
Goal progress SHALL normalize each contributing transaction into `goal.target_currency` minor units using exact deterministic `BigInt` integer scaling, preferring exact native amounts when `tx.currency` or `tx.base_currency` matches `goal.target_currency`, clamping future FX lookup dates to today UTC, and returning an explicit error when an FX rate cannot be resolved.

#### Scenario: Direct currency match avoids double-FX rounding drift
- **WHEN** a user whose `base_currency` is `INR` saves `10000` (`$100.00` `USD`) into a `USD`-targeted goal
- **THEN** the contribution counts as exactly `10000` in `USD` without converting `USD -> INR -> USD`

#### Scenario: Cross-currency contribution converts using historical date FX rate and minor-unit scaling
- **WHEN** a `USD`-targeted goal receives a contribution whose `base_currency` is `JPY` (`minor_unit = 0`) or `INR` (`minor_unit = 2`)
- **THEN** the conversion applies the historical FX rate for the transaction's clamped effective date (`min(effective_date, today_utc)`) using integer `BigInt` scaling with deterministic half-up rounding

#### Scenario: Missing FX rate does not silently fall back to an assumed rate
- **WHEN** converting a cross-currency contribution fails because no cached rate exists and the upstream FX provider is unavailable
- **THEN** the endpoint fails explicitly with HTTP `502` rather than substituting `1.0` or omitting the conversion silently

### Requirement: Goal responses include deterministic derived health and planning metrics
Goal list and detail responses SHALL compute and expose `remaining_minor`, `completion_percent`, `required_monthly_minor`, `months_remaining`, `estimated_months_to_goal`, `estimated_completion_date`, `is_completed`, `is_overdue`, and derived `health_status` (`completed`, `on_track`, `needs_attention`, `not_started`, or `archived`).

#### Scenario: Overfunded goal clamps remaining_minor to zero while retaining full progress_minor
- **WHEN** a goal with `target_amount_minor = 50000` has `progress_minor = 62000`
- **THEN** `remaining_minor` is `0`, `is_completed` is `true`, `health_status` is `"completed"`, `progress_minor` remains `62000`, and `completion_percent` is `124`

#### Scenario: Overdue incomplete goal reports needs_attention and overdue status
- **WHEN** an active goal with `end_date` before today UTC has `progress_minor < target_amount_minor` (including `progress_minor = 0`)
- **THEN** `is_overdue` is `true`, `months_remaining` is `0`, `required_monthly_minor` equals `remaining_minor`, and `health_status` is `"needs_attention"`

#### Scenario: Goal without a deadline computes progress without failing or inventing a deadline
- **WHEN** an active goal has `end_date = null` and `progress_minor > 0` below `target_amount_minor`
- **THEN** `months_remaining` is `null`, `required_monthly_minor` is `null`, `is_overdue` is `false`, `health_status` is `"on_track"`, and `estimated_completion_date` is computed only if `monthly_plan_minor > 0`

#### Scenario: Goal with monthly_plan_minor below required_monthly_minor reports needs_attention
- **WHEN** an active in-progress goal with a future `end_date` has `monthly_plan_minor` set below `required_monthly_minor` (including `0`)
- **THEN** `health_status` is `"needs_attention"`
