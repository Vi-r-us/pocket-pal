# Spec Delta

## Purpose
Defines observable user workflows and client-side validation rules for creating, editing, inspecting (`Overview`, `Activity`, `Plan`), updating monthly plans, diagnosing attribution warnings, archiving, and restoring savings goals against the Phase 1 `/api/v1/goals` API.

## ADDED Requirements

### Requirement: Create and Edit Goal form validates financial inputs and icon allowlist faithfully
The Create / Edit Goal modal (`Dialog` on tablet/desktop, bottom `Sheet` on mobile `< 768px`) SHALL collect only persisted backend fields (`name`, decimal amount converted safely to `target_amount_minor`, `target_currency`, `start_date` on create, optional `end_date`, `priority`, optional `monthly_plan_minor`, and `icon_key`), enforce matching validation and unsaved-discard protection, and display server errors inline without adding unpersisted tags or colors.

#### Scenario: Creating a new goal with valid details and approved icon
- **WHEN** the user enters a non-empty goal name (`<= 80` characters), selects `target_currency`, enters a positive decimal amount converted safely to integer minor units for that currency, retains or edits the default `start_date` (today's date), optionally sets `end_date` strictly after `start_date`, chooses `priority` (`high`, `medium`, or `low`), optionally enters a non-negative `monthly_plan_minor`, picks an `icon_key` from the approved 49-key allowlist (including `Camera` and `ShieldCheck`), and submits
- **THEN** the UI sends `POST /api/v1/goals`, displays a pending state preventing duplicate submission, closes the dialog on `201`, shows a confirmation toast, and adds/refreshes the created goal in the workspace

#### Scenario: Editing an existing goal preserves immutable start date and distinguishes blank vs zero monthly plan
- **WHEN** the user opens Edit Goal for an existing goal
- **THEN** `start_date` SHALL be displayed as read-only context (not sent in `PATCH /api/v1/goals/:id`), `monthly_plan_minor = null` populates as an empty optional input whereas `monthly_plan_minor = 0` populates as `"0"`, clearing `end_date` sends `end_date: null`, setting `end_date <= start_date` fails validation inline before submit, and unsaved edits trigger a discard confirmation dialog when dismissing the modal

### Requirement: Goal Detail drawer exposes Overview, Activity, and Plan tabs from live goal detail data
Selecting a goal card or row SHALL open the Goal Detail drawer (`Sheet` right side on desktop/tablet, bottom `Sheet` / responsive drawer on mobile) backed by `GET /api/v1/goals/:id` with accessible keyboard tabs (`Overview`, `Activity`, `Plan`), loading state, and retryable error recovery.

#### Scenario: Overview tab summarizes financial progress, deadline split, and attribution diagnostics
- **WHEN** the Goal Detail drawer loads on the `Overview` tab
- **THEN** it displays the goal's `progress_minor` vs `target_amount_minor`, `remaining_minor`, `completion_percent`, funding-method breakdown (`allocated_minor` vs `transferred_minor`), deadline breakdown (`on_time_progress_minor` and `post_deadline_minor` when overdue), derived `required_monthly_minor`, `months_remaining`, `estimated_months_to_goal`, `estimated_completion_date`, and any non-null `attribution_warning.message` or deactivated-category warning inline

#### Scenario: Activity tab renders contributing transactions newest-first with currency transparency
- **WHEN** the user switches to the `Activity` tab
- **THEN** contributing transactions returned from `GET /api/v1/goals/:id` SHALL be ordered newest-first (`timestamp` descending, tie-breaking by `transaction_id` descending), each showing description, effective/accounting date, source account name, savings method badge (`Allocated` vs `Transfer (Internal)` / `Transfer (External)`), exact transaction amount in source `currency`, converted `amount_in_target_minor` in `target_currency` when currencies differ, and a "View in Transactions" navigation action to `/transactions` filtered to that goal's category (when linked)

#### Scenario: Plan tab persists updated monthly savings plan without fabricating Phase 3 projections
- **WHEN** the user edits `monthly_plan_minor` on the `Plan` tab (entering an amount or clearing it to remove the plan) and saves
- **THEN** the client submits `PATCH /api/v1/goals/:id` with `{ monthly_plan_minor }`, refreshes both detail and list goal queries, updates the deterministic comparison between `monthly_plan_minor` and `required_monthly_minor`, and displays a saved confirmation toast without rendering simulated charts or unpersisted sliders

### Requirement: Archive and Restore workflows manage goal lifecycle safely without mutating ledger history
Archived and active lifecycle transitions SHALL execute through explicit confirmation dialogs using `PATCH /api/v1/goals/:id` (`status: "archived"` / `status: "active"`) or `DELETE /api/v1/goals/:id` and clearly inform users that historical savings transactions and account balances remain intact.

#### Scenario: User archives an active goal
- **WHEN** the user triggers `Archive goal` from a goal card or the detail drawer and confirms the Archive dialog
- **THEN** the UI submits archive persistence, closes or updates the detail drawer, removes the goal from the default `Active` view into `Archived` (updating tab counters immediately), and keeps all past transactions untouched

#### Scenario: User restores an archived goal
- **WHEN** the user switches to `Archived` (or `All`) and clicks `Restore` on an archived goal
- **THEN** the UI confirms (or submits) `PATCH /api/v1/goals/:id` with `{ status: "active" }`, recalculates goal progress cleanly from the backend, and returns the goal to the `Active` tab
