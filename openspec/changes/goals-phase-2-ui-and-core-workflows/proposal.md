# Proposal

## Why

With Phase 1 (`goals-phase-1-foundation-and-integrity`) establishing financially accurate goal progress, atomic 1:1 savings category attribution, BigInt FX conversion, priority/monthly-plan/icon metadata, and derived health metrics in `/api/v1/goals`, `frontend/src/pages/GoalsPage.tsx` still renders a static placeholder (`PagePlaceholder`). Replacing that placeholder with the approved responsive Liquid Glass Goals workspace connects PocketPal users end-to-end to real savings goals across Midnight Emerald, Frosted Pearl, desktop, tablet, and phone viewports while leaving Phase 3 forecasting charts and simulations decoupled for future delivery.

## What Changes

- **Goals Workspace Foundation (`goals-workspace-ui`)**:
  - Replace the placeholder in `frontend/src/pages/GoalsPage.tsx` with a full responsive feature module under `frontend/src/features/goals/` aligned with the approved visual reference (`design/goal page/pocketpal-goals-page-mockup.html`) and PocketPal's Midnight Emerald / Frosted Pearl Liquid Glass architecture.
  - Wire `/goals` primary action metadata (`"create-goal"` / `"New goal"`) in `frontend/src/components/layout/AppShell.tsx` and register page-level toolbar controls (view switcher, quick Add Savings trigger) via `usePageHeaderControls`.
  - Render a 4-card Overview Summary grid (`Total Saved`, `Target & Remaining`, `Monthly Plan & Pace`, `Active & Health Mix`), explicit financial-accuracy attribution disclaimer, and dynamic Focus attention strip surfacing overdue, legacy attribution-warning, or behind-pace goals.
  - Enforce financially honest multi-currency summary handling: compute exact single-currency KPI totals when active goals share one `target_currency`, and provide an explicit currency-scope selector + per-currency breakdown when active goals span multiple `target_currency` values (zero cross-currency raw minor-unit addition and zero fabricated client FX rates).
  - Build the "Your goals" workspace panel with status tabs (`Active`, `Completed`, `Archived`, `All`), debounced text search, sorting (`priority`, `completion_percent`, `end_date`, `remaining_minor`, `name`), advanced filters drawer/sheet (`priority`, `health_status`, linked category, attribution warnings) with removable active-filter chips, Grid/List view switching (desktop 2–3 columns, tablet 2 columns, mobile stacked cards / responsive list), and explicit loading, empty, and recoverable error states.
- **Goal Management & Detail Workflows (`goal-management-workflows`)**:
  - Build responsive Create / Edit Goal modal/sheet (`Dialog` on desktop/tablet, bottom `Sheet` on mobile `< 768px`) supporting `name`, minor-unit-safe decimal `target_amount_minor` input, `target_currency` selector (`SUPPORTED_CURRENCY_CATALOG`), `start_date` (defaulting to today UTC/local ISO on create, read-only on edit per `updateGoalSchema`), optional `end_date` (`> start_date`), `priority` (`high | medium | low`), optional `monthly_plan_minor`, approved `icon_key` picker (`ALLOWED_GOAL_ICON_KEYS`, adding `Camera` and `ShieldCheck` icon resolution), and unsaved-changes discard protection.
  - Build responsive Goal Detail inspector sheet (`Overview`, `Activity`, and `Plan` tabs) displaying full funding progress (`allocated_minor`, `transferred_minor`, `on_time_progress_minor`, `post_deadline_minor`), derived schedule metrics (`required_monthly_minor`, `months_remaining`, `estimated_completion_date`), legacy `attribution_warning` or deactivated-category callouts, newest-first `contributing_transactions` feed with source-to-target currency detail and deep-links to `/transactions`, and inline saved `monthly_plan_minor` updates on the `Plan` tab via `PATCH /api/v1/goals/:id`.
  - Implement explicit Archive (`DELETE /api/v1/goals/:id` or `PATCH` `status: "archived"`) and Restore (`PATCH` `status: "active"`) confirmation workflows without permanently deleting historical ledger transactions.
- **Add Savings & Ledger Integration (`goal-funding-integration`)**:
  - Reuse `CreateTransactionModal` (`POST /api/v1/transactions`) via an optional typed `goalContext` prefill (`type: "savings"`, goal's dedicated `category_id`, default savings method, goal currency & remaining context banner) so adding savings from a goal card, detail sheet, or page CTA flows through PocketPal's existing two-stage (`details -> review`) validation, account filtering, same-currency internal transfer guard, and balance-safe ledger pipeline without duplicating transaction creation logic.
  - Guard against goals missing a category (`category_id === null`) or linked to an inactive category (`category.is_active === false`) with clear user guidance instead of submitting invalid transactions.
  - Synchronize TanStack Query caches (`goals`, `goal`, `transactions`, `transactions-summary`, `accounts`, `budgets`) upon goal mutations and savings submissions.
- **Explicit Phase 3 Exclusions**:
  - Defer SVG Savings Pace chart, Monthly Contributions 6M/12M/Mix charts, interactive What-If simulation slider, AI coaching cards, automated/recurring savings transfers, scheduled reminders, and bank-linked reserves; omit fake chart placeholders or disabled mockup controls.

## Capabilities

### New Capabilities
- `goals-workspace-ui`: Responsive Goals workspace page layout, header/toolbar integration, multi-currency-safe summary cards, attention banner, multi-criteria filtering/sorting/search, grid/list views, accessible Midnight Emerald / Frosted Pearl presentation, and clean Phase 3 exclusion boundaries.
- `goal-management-workflows`: Create, edit, inspect (`Overview` / `Activity` / `Plan`), update monthly plan, archive, and restore lifecycle flows backed by Phase 1 `/api/v1/goals` contracts, icon resolution, and attribution-warning diagnostics.
- `goal-funding-integration`: Goal-scoped "Add savings" workflow reusing `CreateTransactionModal` and `/api/v1/transactions`, deactivated/missing-category guards, `/transactions` filtered navigation, and cross-domain TanStack Query cache invalidation.

### Modified Capabilities
- None. (Goals has no existing `openspec/specs/` capability; `AppShell` primary-action wiring in `AppShell.tsx` implements the existing `liquid-glass-shell-theme` shell requirement for `/goals` using the already-defined `"create-goal"` action key.)

## Impact

- **Frontend**:
  - `frontend/src/components/layout/AppShell.tsx` (add `/goals` entry to `pageHeaderPrimaryAction` using `"create-goal"` from `constants/headerActions.ts`)
  - `frontend/src/lib/categoryIcons.ts` and/or `frontend/src/lib/goalIcons.ts` (support `"Camera"` and `"ShieldCheck"` alongside the 47 category icons to cover all 49 `ALLOWED_GOAL_ICON_KEYS`)
  - `frontend/src/types/goal.ts` (Phase 1 `/goals` response & payload TypeScript contracts)
  - `frontend/src/pages/GoalsPage.tsx` (replace placeholder with responsive Goals workspace controller)
  - `frontend/src/features/goals/` (components, hooks, query keys/API functions, pure calculation/filter/form utilities)
  - `frontend/src/features/transactions/components/CreateTransactionModal.tsx` and `frontend/src/features/transactions/utils/transactionForm.ts` (optional `goalContext` prefill for Add Savings)
  - `frontend/tsconfig.test.json` and `frontend/tests/goals*.test.ts` (pure logic, multi-currency summary, form validation, sorting/filtering, and prefill unit tests)
- **Backend / Database / Dependencies**:
  - Zero backend edits, zero database migrations, and zero new npm packages (`package.json` unchanged).
