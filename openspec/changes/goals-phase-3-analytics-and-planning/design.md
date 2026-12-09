# Design

## Context

This change completes the PocketPal Goals redesign ([`design/goal page/pocketpal-goals-page-mockup.html`](file:///e:/prolly%20projects%20abandoned/Web%20Dev/GitHub/pocket-pal/design/goal%20page/pocketpal-goals-page-mockup.html)) on top of Phase 1 (`goals-phase-1-foundation-and-integrity`) and Phase 2 (`goals-phase-2-ui-and-core-workflows`).

### 1. Verified Phase 1 & Phase 2 Dependency Status
- **Phase 1 (Backend Foundation — Verified Locally on `develop`)**: Implemented across `backend/src/models/goal.model.js`, `backend/src/constants/goalIconKeys.js`, `backend/src/validators/goal.validation.js`, `backend/src/controllers/goal.controller.js`, `backend/src/routes/goal.routes.js`, `backend/src/services/goal.service.js`, `backend/src/services/category.service.js`, and migration `backend/src/migrations/20261208000000-extend-goals-foundation.cjs`. Backend unit suite passes (`80/80` tests across `13` suites using mocked DB models), confirming safe 1:1 category attribution, mirror-leg exclusion (`isPrimarySavingsContribution`), BigInt FX conversion (`createGoalContributionConverter`), timezone-safe date boundaries, and deterministic derived health states (`completed`, `on_track`, `needs_attention`, `not_started`, `archived`).
- **Phase 2 (Goals UI & Core Workflows — Verified Static/Unit on `develop`)**: Implemented across `frontend/src/pages/GoalsPage.tsx`, `frontend/src/components/layout/AppShell.tsx`, `frontend/src/features/goals/`, and `CreateTransactionModal.tsx` (`TransactionGoalContext`). Frontend checks pass cleanly (`npm --prefix frontend run typecheck`, `npm --prefix frontend run build`, targeted `eslint` with 0 errors/0 warnings, `npm --prefix frontend test` 86/86 passing). Phase 2 Task `4.2` live browser + screenshot QA against a live backend/PostgreSQL DB remains open and will be executed alongside interactive Phase 3 QA.
- **No Phase 3 Blockers**: Existing API contracts, health rules, and React Query caches provide every primitive needed to add Phase 3 cleanly.

### 2. Current Frontend & Backend Findings
- **Silent Allocation Fallback in `savingsTransaction.js`**: `getSavingsMode(metadata, "allocate")` intentionally treats missing `metadata.savings_mode` as `"allocate"` for Phase 1 summary compatibility, which hides legacy rows with unknown funding mode. Phase 3 analytics must preserve Phase 1 summaries unchanged while introducing a strict explicit classifier for charts/mix.
- **Per-Goal Detail Serialization**: `GET /api/v1/goals/:id` evaluates only a single goal in its `target_currency`. Drawing `6M`/`12M` multi-goal contributions and Funding Mix across a portfolio from the frontend would trigger N+1 requests (`GET /goals/:id` per goal), duplicate historical FX conversion logic missing on the client, and risk inconsistency across currencies.
- **Existing Recharts Infrastructure**: `frontend/src/components/ui/chart.tsx` (`ChartContainer`, `ChartTooltip`, `ChartTooltipContent`), `BudgetSpendingPaceCard.tsx` (`ComposedChart` + `Area` + `Line`), and `CategoryBreakdownChartCard.tsx` (`PieChart`) establish PocketPal's charting pattern with `recharts` (`^2.15.4`) and `"radix-ui"` (`^1.5.0`) already installed in `frontend/package.json`.
- **Slider Support**: `"radix-ui"` `^1.5.0` is already installed; either a thin Radix Slider wrapper or styled native `<input type="range">` synchronized with a decimal numeric `<Input>` satisfies touch + keyboard accessibility with zero new dependencies.

### 3. Exact Affected Files
- **Backend**:
  - `backend/src/utils/savingsTransaction.js` (add strict `resolveExplicitSavingsMode`)
  - `backend/src/validators/goal.validation.js` (add `validateGoalAnalyticsQuery`)
  - `backend/src/services/goal.service.js` (add `getGoalAnalytics` reusing Phase 1 batch loaders and `createGoalContributionConverter`)
  - `backend/src/controllers/goal.controller.js` (`getGoalsAnalytics`)
  - `backend/src/routes/goal.routes.js` (`router.get("/analytics", verifyJWT, getGoalsAnalytics)` before `/:id`)
  - `backend/tests/goals.test.js` (analytics, pace reconciliation, strict unclassified mode, FX error, ownership tests)
- **Frontend**:
  - `frontend/src/types/goal.ts` & `frontend/src/features/goals/api/goalsApi.ts`
  - `frontend/src/features/goals/utils/goalsAnalytics.ts` (pace / contribution / mix helpers + table formatting)
  - `frontend/src/features/goals/utils/goalsPlanner.ts` (adaptive slider bounds & deterministic timeline math)
  - `frontend/src/features/goals/utils/goalsInsights.ts` (pure rule engine + precedence ordering)
  - `frontend/src/features/goals/components/GoalsMomentumSection.tsx`
  - `frontend/src/features/goals/components/GoalSavingsPaceCard.tsx`
  - `frontend/src/features/goals/components/GoalContributionsCard.tsx` (handles `6M`/`12M` stacked BarChart + `Mix` PieChart donut)
  - `frontend/src/features/goals/components/GoalsNextMoveSection.tsx`
  - `frontend/src/features/goals/components/GoalWhatIfPlannerCard.tsx`
  - `frontend/src/features/goals/components/GoalSmartInsightsCard.tsx`
  - `frontend/src/features/goals/components/GoalFutureReleasesNote.tsx` (non-interactive informational tag strip)
  - `frontend/src/features/goals/components/GoalDetailSheet.tsx` (connect "Open in What-If planner" action on `Plan` tab)
  - `frontend/src/pages/GoalsPage.tsx`
  - `frontend/tsconfig.test.json` & `frontend/tests/goalsPhase3.test.ts`

## Goals / Non-Goals

**Goals:**
- Provide accurate, single-request historical Savings Pace, Monthly Contributions (`6M`/`12M`), and Funding Mix charts built strictly on verified database records.
- Deliver adaptive multi-currency What-If simulations strictly isolated to local state until explicit `Save monthly plan` persistence via `PATCH /api/v1/goals/:id`.
- Provide compact, explainable deterministic Smart Insights ("Things worth a look") aligned with Phase 1 health rules and working contextual actions.

**Non-Goals (Explicitly Excluded):**
- No AI/LLM coaching, RAG, automated deposits, recurring transaction scheduling, reminders, bank-linked reserves, investment/inflation/Salary/FX forecasting, stored historical chart snapshot tables, or new npm dependencies.

## Decisions

### 4–5. Analytics Architecture & Data-Source Decision (`GET /api/v1/goals/analytics`)
- **Decision**: Introduce one lightweight, authenticated, read-only endpoint `GET /api/v1/goals/analytics` rather than fetching N individual `GET /goals/:id` responses on the client.
- **Rationale**:
  1. Avoids N+1 HTTP calls per active goal when rendering portfolio-wide `6M`/`12M` contributions and Funding Mix.
  2. Reuses server-side `Goal.findAll`, single batched `Transaction.findAll` (`type = "savings"`, `deleted_at IS NULL`), `isPrimarySavingsContribution(tx)`, `buildCurrencyMinorUnitMap`, and `createGoalContributionConverter` BigInt historical FX math in `fx.service.js`.
  3. Prevents partial-page truncation and preserves zero N+1 DB queries cleanly.
- **Alternative Considered**: Adding an array parameter to `GET /goals` (`?include=transactions`) or querying N `GET /goals/:id` endpoints from React Query. *Rejected*: `GET /goals` payloads would bloat on list views that only need summary metrics, and client aggregation cannot convert mixed-currency goals into a unified reporting currency because no public REST `/fx-rates` endpoint exists.

### 6. Savings Pace Calculation Contract
- **Scope**: Single focus goal selected via `goal_id` (UUIDv4); defaults server-side to first non-archived active goal if omitted. Series evaluates in `focusGoal.target_currency`.
- **Checkpoints**: Generates monthly UTC end-of-month checkpoints starting at `max(startMonth, windowStartMonth)` (`windowStartMonth` = last `24` months ending at current UTC month so long multi-year goals stay compact) through the current UTC date (`cutoff_date` on the last point = `todayUtc`). Wait: **`actual_saved_minor` sums ALL eligible contributions dated from `focusGoal.start_date` through each checkpoint `cutoff_date`**, guaranteeing cumulative continuity even when checkpoints begin later AND guaranteeing final `point.actual_saved_minor === focusGoal.progress_minor`.
- **Linear Target Pace (`even_target_pace_minor`)**:
  - When `focusGoal.end_date === null`: returns `null` for all points (no synthetic deadline target!). UI omits the target line and adjusts the caption/legend cleanly (`Actual cumulative savings (open-ended goal)`).
  - When `focusGoal.end_date !== null`: for checkpoint date `d`, `totalDays = max(1, daysBetween(start_date, end_date))`, `clampedDays = clamp(daysBetween(start_date, min(d, end_date)), 0, totalDays)`, `even_target_pace_minor = BigInt` `(targetMinor * BigInt(clampedDays)) / BigInt(totalDays)` — matching Phase 1 `goal.service.js` health check line-by-line!
- **Multiple same-day / edited / overfunded / zero contributions**: Summed atomically in effective date order (`COALESCE(accounting_date, (timestamp AT TIME ZONE 'UTC')::date)`), capped by today UTC on FX lookup; overfunded values show full actuals above target without clipping; future-start goals display clean 0-progress message.
- **Historical Reconstruction Notice**: API & UI explicitly state series reflects current `target_amount_minor`, `target_currency`, and `start_date` (no historical target revision log exists).

### 7. Monthly Contributions Aggregation Contract
- **Window**: Trailing `months` (`6` or `12`) inclusive calendar UTC months ending in `todayUtc.slice(0, 7)` (matching `goal.service.js` effective-date UTC normalization and preventing client local-timezone month-boundary drift).
- **Eligibility**: All non-archived (`status === "active"`) goals owned by `req.user.user_id` with linked categories (avoiding archived noise while matching active portfolio totals). If user passes `currency_only=true`, only active goals matching `reporting_currency` are included; default (`currency_only=false`) converts active-goal qualifying contributions in `6M`/`12M` to `reporting_currency` via historical transaction-date BigInt FX lookup (`fx_converted: boolean`, `included_currencies: string[]`, `reporting_scope: "single_currency" | "filtered_currency" | "fx_converted"`).
- **Current Month Marking**: Every bucket exposes `{ month_key, label, allocated_minor, transferred_minor, unclassified_minor, total_minor, is_incomplete }`; current UTC month sets `is_incomplete: true`, rendered in tooltip/header badge as `"In progress (month to date)"`. Zero-contribution months remain present with `0` totals so X-axis time spacing stays honest.

### 8. Funding Mix Classification & Strict Legacy Helper
- **Strict Classifier (`resolveExplicitSavingsMode`)**:
  - `metadata.savings_mode === "allocate"` -> `"allocate"`
  - `metadata.savings_mode === "transfer"` -> `"transfer"`
  - Missing/null/any other metadata -> `"unclassified"`
- **Mix Calculation**: Sums the selected `6M` or `12M` contribution buckets so bar view and Mix donut view ALWAYS reconcile (`allocated_minor + transferred_minor + unclassified_minor === total_minor`) and switching `Bars <-> Mix` preserves the active `6M` / `12M` window.
- **Percentages & Zero Guard**: Whole/tenth precision shares (`round((part / total) * 1000) / 10`), returning `0` cleanly when `total_minor === 0`. If `unclassified_minor === 0`, Mix renders 2 slices (`Allocated`, `Transferred`); if `unclassified_minor > 0`, a 3rd slice (`Unclassified (legacy)`) renders cleanly with an explanatory legend note. Tooltips/footer clarify that allocations track earmarked intent inside source accounts rather than separate physical reserve accounts.

### 9. Currency & FX Semantics
- **Savings Pace**: Always denominated in the selected focus goal's exact `target_currency` (zero mixing).
- **Monthly Contributions & Mix**: Denominated in an explicit `reporting_currency` (validated via `Currency.findByPk`), defaulting to focus goal's currency or preferred active currency. When multi-currency active goals exist, user can switch between scoped single-currency view (`currency_only=true`, matching Phase 2 multi-currency honesty!) or FX-converted portfolio view (`fx_converted` via historical `createGoalContributionConverter` BigInt rates, failing explicitly with `502` on missing FX rates and displaying retry UI without silent zeros).

### 10. What-If Planner Adaptive Bounds & Deterministic Formula (`goalsPlanner.ts`)
- **State Isolation**: Selecting a goal seeds local simulation state from `goal.monthly_plan_minor ?? goal.required_monthly_minor ?? sensibleDefaultMinor` cleanly in React state; slider/input edits NEVER invoke mutations or touch ledger state.
- **Adaptive Slider Calculation (`derivePlannerBounds(goal)`)**:
  - Uses `minorUnit = getCurrencyMinorExponent(goal.target_currency)` and `scale = 10 ** minorUnit`.
  - Computes dynamic major ceiling `maxMajor` cleanly from `Math.max(remainingMajor, requiredMonthlyMajor * 2, currentPlanMajor * 2, defaultCurrencyFloor)` rounded to clean human ticks (`ceilNiceNumber`), and sets clean major `step` (`1 / scale` only via synced decimal `<Input>`, while slider moves in ~50–100 clean major steps such as `$25` / `₹1,000` / `¥5,000`), ensuring minor units (`0`, `2`, `3` decimals) round cleanly with `parseDecimalToAccountMinor`.
- **Deterministic Timeline Math (`simulateGoalCompletion`)**:
  - If `remaining_minor <= 0`: `0` months, `"Completed"`, deadline `"completed"`.
  - If `simulated_monthly_minor <= 0`: `null` months, `"No estimate"`, deadline compares `"overdue"` vs `"behind"` vs `"flexible"`.
  - Otherwise: integer ceiling `monthsToGoal = Math.ceil(remaining_minor / simulated_monthly_minor)`, capped smoothly for multi-decade edge cases (`> 1200` months displays `"> 100 years"`), and target finish date calculated via UTC day-clamped `addUtcMonths(todayIso, monthsToGoal)` (identical to `goal.service.js` lines 72–81 so month-ends & Feb 29 leap years never roll forward erroneously!).
  - Explicitly displays assumptions: fixed monthly deposits starting this cycle, zero investment returns, zero inflation/salary/FX forecasting, and zero automated transfers.

### 11. Save Monthly Plan Integration
- Reuses `updateGoal(goal.public_id, { monthly_plan_minor })` (`PATCH /api/v1/goals/:id`).
- Prevents double submission via in-flight ref + loading indicator, leaves unsaved slider/input values intact on network/validation failure so the user can retry without losing their work, shows concise inline error banner + success toast on save, invalidates `["goals"]` (refreshing KPI grid, Goal Detail `Plan` tab, Smart Insights, and goal badges), and labels `"Planned monthly target"` distinctly from `"Actual contributions"`.

### 12. Smart Insights Rules & Precedence (`goalsInsights.ts`)
Evaluated client-side as a pure deterministic function over live `GoalListItem[]` + optional `pace` summary (zero DB storage, zero AI calls), emitting at most **1** insight per goal and showing up to **3** compact cards sorted strictly by priority:
1. `attribution_warning` (`warning`): non-null `goal.attribution_warning` -> action `"Inspect goal"` (`Overview`).
2. `overdue` (`warning`): active, `!is_completed`, `is_overdue` -> action `"Adjust monthly plan"` (`Plan`).
3. `plan_shortfall` (`warning`): active, `!is_completed`, `monthly_plan_minor != null && required_monthly_minor != null && monthly_plan_minor < required_monthly_minor` -> action `"Simulate in What-If"` (selects goal + scrolls/focuses planner).
4. `behind_schedule` (`attention`): active, `!is_completed`, `health_status === "needs_attention"` (without plan shortfall, e.g., no saved plan yet) -> action `"Set monthly plan"` (`What-If`).
5. `not_started` (`info`): active, `!is_completed`, `progress_minor === 0` -> action `"Make first contribution"` (`Add savings` if fundable, else `Inspect goal`).
6. `ahead_of_pace` (`positive`): active, `!is_completed`, `health_status === "on_track"`, `end_date != null` and ahead on focus goal or >50% complete cleanly -> action `"View pace"`.
7. `completed_milestone` (`positive`): active, `is_completed` -> action `"See milestone"` (`Overview`). Never emits negative warnings on completed or archived goals.
8. Empty / healthy fallback (`positive`): `"Looking good"` when no signals fire (`0` goals triggers gentle `"Create a goal"` CTA).

### 13. API Contract: `GET /api/v1/goals/analytics`
- **Auth & Ownership**: Protected by `verifyJWT`; scopes strictly to `req.user.user_id`; returns `404` if `goal_id` does not belong to user, `400` on invalid params, `502` on missing FX rate.
- **Request Validation (`validateGoalAnalyticsQuery`)**:
  - `goal_id?: string` (UUIDv4 optional)
  - `months?: 6 | 12` (defaults `6`)
  - `currency?: string` (3 uppercase letters optional)
  - `currency_only?: boolean` (optional `"true"|"false"` coerced boolean, defaults `false`)
- **Response (`ApiResponse<GoalAnalyticsData>`)**:
  - `generated_at: string` (UTC ISO date)
  - `focus_goal_id: string | null`
  - `pace`: `{ goal_public_id, goal_name, target_currency, target_amount_minor, start_date, end_date, actual_saved_minor, even_target_pace_minor, variance_minor, reconstruction_note, points: Array<{ month_key, label, cutoff_date, is_current_period, actual_saved_minor, even_target_pace_minor }> } | null`
  - `contributions`: `{ months: 6 | 12, reporting_currency, reporting_scope: "single_currency" | "filtered_currency" | "fx_converted", included_currencies: string[], series: Array<{ month_key, label, is_incomplete, allocated_minor, transferred_minor, unclassified_minor, total_minor }>, totals: { allocated_minor, transferred_minor, unclassified_minor, total_minor } }`
  - `funding_mix`: `{ reporting_currency, window_months: 6 | 12, total_minor, allocated_minor, transferred_minor, unclassified_minor, allocated_percent, transferred_percent, unclassified_percent }`

### 14–16. Performance, Responsive Design & Accessibility
- **Performance**: `GET /api/v1/goals/analytics` executes `<= 3` total SQL queries (1 `Goal.findAll`, 1 `Transaction.findAll`, 1 `Currency.findAll` fallback) + memoized FX cache — zero per-goal N+1 roundtrips. React Query caches per `[goalId, months, currency, currencyOnly]` with `staleTime: 20_000`; What-If simulation triggers zero network requests until explicit Save.
- **Responsive Design (`320×568` to `1920×1080`)**:
  - Desktop (`>= 1280px`): 2-column `.goals-chart-grid` (Savings Pace + Monthly Contributions/Mix) and 2-column `.goal-bottom-grid` (What-If Planner + Smart Insights) cleanly aligned with Phases 1–2 Summary & Board.
  - iPad (`768px–1279px`): 1- or 2-column adaptive grid (`grid-cols-1 lg:grid-cols-2`) preventing cramped Recharts ticks on `768px` portrait while pairing side-by-side on `1024px+` landscape.
  - iPhone (`320px–767px`): vertical stack with compact `200px` charts, trimmed 3–4 X-axis ticks on `320px`, wrapping `SegmentedControl`/dropdown selectors, touch-friendly slider thumb (`>= 44px` hit area), stacked insight cards, and safe clearance above mobile dock.
- **Accessibility**:
  - Charts render opaque `bg-card` inner plot backgrounds or `.v3-panel` frames with strong contrast across Midnight Emerald & Frosted Pearl.
  - Non-color visual distinction: Actual line solid vs Even Target Pace dashed (`strokeDasharray="5 4"`); Stacked BarChart / Mix donut expose labels + patterns/textual badges; inline collapsible **"Show data table"** (`<table className="sr-only">` or accessible disclosure toggle) provides 100% keyboard/screen-reader table access to all chart points & Mix shares!
  - Respects `prefers-reduced-motion` (`isAnimationActive={!prefersReducedMotion}` in Recharts components + CSS fallbacks).

### 17. Testing & Verification Plan
- **Backend Tests (`backend/tests/goals.test.js`)**:
  - `resolveExplicitSavingsMode` (`allocate`, `transfer`, `unclassified`).
  - `getGoalAnalytics`: pace reconstruction reconciliation (`final.actual_saved_minor === goal.progress_minor`), no-deadline `null` benchmark, overdue/overfunded/future-start/zero cases, `6M`/`12M` monthly aggregation, zero months, `incomplete` current month, mirror exclusion, multi-currency `currency_only` vs historical BigInt FX conversion, `502` on missing FX, `404` ownership isolation, transaction edit/delete reflection.
- **Frontend Unit Tests (`frontend/tests/goalsPhase3.test.ts` registered in `tsconfig.test.json`)**:
  - `goalsPlanner.ts`: adaptive range bounds across `INR`/`USD`/`JPY`/`KWD`, exact ceiling months, UTC day-clamped leap-year/month-end rollover safety, `0`/completed/overdue/flexible behaviors, zero side effects.
  - `goalsInsights.ts`: rule precedence, deduplication (max 1 per goal), completed goal warning suppression, missing category safety.
  - `goalsAnalytics.ts`: Mix percent formatting + zero total guard (`0%`, no `NaN`), chart-to-table serialization helpers.
- **Build, Lint & Browser QA**:
  - `npm --prefix backend test`, `npm --prefix frontend test`, `npm --prefix frontend run typecheck`, `npm --prefix frontend run build`, targeted `eslint` across all backend/frontend files, AND interactive cross-browser QA across all 10 viewports (`320×568`–`1920×1080`) in Midnight Emerald & Frosted Pearl.

### 18. Risks / Trade-offs & Acceptance Criteria
- **[Risk] Historical target changes not versioned in DB** → **Mitigation**: Explicitly note in API + UI subtitle that Savings Pace reconstructs against current `target_amount_minor` and `start_date`, avoiding fake historical snapshots or unapproved migrations.
- **[Risk] Mixed-currency FX lookup failure inside multi-goal 6M/12M bar chart** → **Mitigation**: Default `reporting_scope` cleanly supports filtering to single currency (`currency_only=true`) while surfacing FX conversion errors visibly with retry and currency-scope toggle so a single missing exotic FX pair never bricks the entire dashboard!
- **Acceptance Criteria**: All Phase 3 capabilities (`Savings Pace`, `Monthly Contributions 6M/12M`, `Funding Mix`, `What-If Planner`, `Save Monthly Plan`, `Smart Insights`, `Future Scope Note`) render live database data faithfully across Desktop/iPad/iPhone & both themes, exclude all out-of-scope AI/bank/automated-deposit features, preserve Phase 1 & 2 behaviors completely, and pass backend tests, frontend tests, typecheck, lint, build, and responsive verification.
