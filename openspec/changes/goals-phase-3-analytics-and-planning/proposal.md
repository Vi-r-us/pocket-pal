# Proposal

## Why

With Goals Phase 1 (financial foundation and attribution integrity) and Phase 2 (responsive Liquid Glass workspace, CRUD, detail inspector, and Add Savings integration) implemented locally, users still lack the forward-looking momentum charts, interactive monthly planning tools, and explainable health guidance from the approved Goals redesign (`design/goal page/pocketpal-goals-page-mockup.html`). Phase 3 completes those analytics, simulation, and rule-based insight capabilities without introducing AI guesses, parallel ledgers, automatic money movement, or unapproved packages.

## What Changes

- **Goals Analytics Backend Endpoint (`goals-analytics-reporting`)**:
  - Add one narrowly scoped authenticated read-only endpoint (`GET /api/v1/goals/analytics`, mounted before `/:id` in `backend/src/routes/goal.routes.js`) reusing Phase 1's batched `Goal`/`Transaction` loading, `isPrimarySavingsContribution(tx)` mirror-leg exclusion, and `BigInt` historical FX conversion (`createGoalContributionConverter`).
  - Reconstruct goal-level cumulative **Savings Pace** series (`actual_saved_minor` from historical qualifying contributions vs. linear `even_target_pace_minor` only when `end_date` is set), multi-goal **Monthly Contributions** series (`6M` and `12M` calendar windows, labeling current month incomplete), and **Funding Mix** shares preserving `6M`/`12M` selection.
  - Introduce strict explicit savings-mode classification (`allocate`, `transfer`, `unclassified`) when `metadata.savings_mode` is missing or unrecognized instead of silently forcing legacy rows into `allocate`, guaranteeing total reconciliation (`allocated + transferred + unclassified === total`).
  - Handle multi-currency analytics honestly: scope Savings Pace to the selected goal's `target_currency`, and aggregate Monthly Contributions / Funding Mix strictly in an explicit `reporting_currency` (with either currency-filter scoping or backend BigInt historical FX conversion clearly disclosed via response metadata).
- **Analytics Visualizations (`goals-analytics-reporting`)**:
  - Build the **"Understand your momentum"** Recharts panels using PocketPal's existing `ChartContainer` / `ChartTooltip` infrastructure (`ComposedChart` with `Area` + `Line` for Savings Pace, stacked `BarChart` + `PieChart` donut for Monthly Contributions & Funding Mix), accessible textual/tabular alternatives, color-independent indicators, loading skeletons, empty states, and explicit FX error recovery.
- **Interactive What-If Savings Planner (`goals-what-if-planner`)**:
  - Build the **"Make the next move"** interactive planner with goal selector, adaptive currency-aware slider (`radix-ui` Slider / styled accessible range + direct numeric input supporting minor-unit exponents without hardcoded `₹1,000–₹50,000` limits), local-only deterministic finish-month projection, explicit fixed-savings assumptions, and **`Save monthly plan`** wired to `PATCH /api/v1/goals/:id` without creating transactions or moving money.
- **Explainable Smart Insights & Final Polish (`goals-smart-insights`)**:
  - Implement deterministic **"Things worth a look"** rule-based insights sharing Phase 1 health thresholds (`attribution_warning`, overdue, monthly plan below required pace, approaching deadline, not started, ahead of pace, target reached, or calm empty/all-good state) with strict deduplication, rule precedence, and working direct actions (Goal Details, Plan tab, Add Savings, What-If Planner), alongside a non-interactive informational note matching the mockup's future-releases footer.
  - Complete responsive (`320×568` through `1920×1080`), WCAG 2.1 AA, reduced-motion, and Midnight Emerald / Frosted Pearl polish across all Goals sections.

## Capabilities

### New Capabilities
- `goals-analytics-reporting`: Authenticated `GET /api/v1/goals/analytics` service contract, historical cumulative Savings Pace reconstruction, Monthly Contributions (`6M`/`12M`) bar series, Funding Mix (`Mix`) breakdown with strict `allocate`/`transfer`/`unclassified` classification, multi-currency reporting integrity, and accessible Recharts cards.
- `goals-what-if-planner`: Client-local interactive monthly savings simulation with adaptive currency-scaled range + precision numeric entry, deterministic timeline math, explicit modeling assumptions, and persisted `Save monthly plan` updates via `PATCH /api/v1/goals/:id`.
- `goals-smart-insights`: Deterministic, explainable rule engine and UI for "Things worth a look" insights aligned with Phase 1 health status definitions, priority precedence, direct contextual actions, and non-fake future-release disclosure.

### Modified Capabilities
- None. (Goals specifications are defined in local Phase 1 and Phase 2 changes not yet archived to `openspec/specs/`.)

## Impact

- **Backend**:
  - `backend/src/utils/savingsTransaction.js` (add strict `resolveExplicitSavingsMode` helper without changing Phase 1 default helper contracts)
  - `backend/src/validators/goal.validation.js` (add `validateGoalAnalyticsQuery` for `goal_id`, `months`, `currency`)
  - `backend/src/services/goal.service.js` (add batched read-only `getGoalAnalytics`)
  - `backend/src/controllers/goal.controller.js` and `backend/src/routes/goal.routes.js` (`GET /api/v1/goals/analytics`)
  - `backend/tests/goals.test.js` (Phase 3 analytics, pace reconciliation, strict unclassified mode, FX errors, ownership isolation tests)
- **Frontend**:
  - `frontend/src/types/goal.ts` & `frontend/src/features/goals/api/goalsApi.ts` (analytics contract & query key)
  - `frontend/src/features/goals/utils/` (`goalsAnalytics.ts`, `goalsPlanner.ts`, `goalsInsights.ts` pure deterministic engines)
  - `frontend/src/features/goals/components/` (`GoalsMomentumSection.tsx`, `GoalSavingsPaceCard.tsx`, `GoalContributionsCard.tsx`, `GoalNextMoveSection.tsx`, `GoalWhatIfPlannerCard.tsx`, `GoalSmartInsightsCard.tsx`, plus Plan tab "Open in What-If planner" link)
  - `frontend/src/pages/GoalsPage.tsx` (render Phase 3 sections, cross-section goal focus links, unified query invalidation)
  - `frontend/tsconfig.test.json` & `frontend/tests/goalsPhase3.test.ts`
- **Database / Dependencies**:
  - Zero database migrations, zero stored historical snapshots, and zero new npm dependencies.
