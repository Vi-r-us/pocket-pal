# Spec Delta

## Purpose
Defines client-side interactive What-If savings projection controls, adaptive multi-currency slider bounds, deterministic finish-date math, non-forecasting disclosures, and persisted monthly-plan updates for PocketPal goals.

## ADDED Requirements

### Requirement: What-If Planner simulates timelines locally without mutating financial state
The Interactive What-If Planner SHALL maintain the user's simulated monthly savings amount strictly in local UI state for the selected goal without creating transactions, transferring money, changing account balances, altering recorded goal progress, or persisting changes until the user explicitly activates `Save monthly plan`.

#### Scenario: User drags slider or edits numeric input without saving
- **WHEN** the user switches goals or moves the simulated monthly savings control
- **THEN** estimated completion month, months to completion, and deadline pace status recalculate instantaneously in UI state while account balances, transactions, goal progress, and persisted `monthly_plan_minor` remain unchanged

### Requirement: Planner range slider and numeric input adapt cleanly across goal currencies and amounts
The simulated monthly savings controls SHALL compute adaptive slider bounds and step increments from each selected goal's currency minor units, remaining amount, required monthly savings, and saved monthly plan—rather than hardcoding INR bounds—paired with an accessible keyboard-friendly numeric input for arbitrary exact amounts.

#### Scenario: Planning a JPY goal versus a high-value INR or KWD goal
- **WHEN** the selected goal uses `JPY` (`0` decimals), `INR`, or `KWD` (`3` decimals) with varying remaining targets
- **THEN** the slider range, min/max captions, and step increments adapt dynamically to readable rounded bounds in that currency, and the synchronized decimal numeric input accepts exact valid amounts outside or between slider steps without floating-point rounding drift

### Requirement: Deterministic projection handles zero, completed, overdue, and flexible goals with explicit assumptions
Completion estimates SHALL apply a transparent deterministic monthly contribution model assuming fixed monthly savings with no investment returns, salary growth, inflation, future FX changes, or automatic transfers, displaying these assumptions explicitly beside clear handling for zero, completed, overdue, and undated goals.

#### Scenario: Estimating timeline across completed, zero-plan, overdue, or undated goals
- **WHEN** the simulated monthly amount is `0`, the goal is already `completed`, the goal is `overdue`, or `end_date` is unset
- **THEN** zero simulated amount displays `"No estimate"` without division-by-zero; completed goals show `0 months / Completed`; overdue goals show simulated months to finish the remaining balance alongside an `"Overdue"` deadline badge; and undated goals show `"Flexible"` deadline comparison alongside estimated finish month

### Requirement: Save Monthly Plan persists goal planning intent independently of ledger transactions
Activating `Save monthly plan` SHALL submit the goal's updated `monthly_plan_minor` via `PATCH /api/v1/goals/:id` without generating any savings transaction, prevent duplicate clicks during flight, preserve unsaved simulation values on request failure with inline error feedback, and refresh affected goal health indicators and planning summaries on success while distinguishing planned monthly savings from actual recorded contributions.

#### Scenario: Save Monthly Plan succeeds versus fails
- **WHEN** the user enters a valid simulated monthly amount and clicks `Save monthly plan`
- **THEN** a successful save shows confirmation feedback and updates cached goal health and plan indicators; if the request fails, an actionable error message renders inline and the user's simulated amount stays preserved in the planner input
