# Proposal

## Why

PocketPal's existing Goals backend (`backend/src/services/goal.service.js`, `goal.model.js`, `goal.validation.js`) suffers from critical financial-integrity and extensibility gaps: `listGoals` comments out `type: "savings"` while `getGoalDetail` enforces it; `createGoal` silently reuses existing categories (and allows system categories) without atomicity or uniqueness checks, causing accidental multi-goal double-counting; date boundaries shift via `sanitizeDate` / local-UTC coercion and drop post-deadline contributions; FX conversions suffer from N+1 queries, un-clamped future-date lookups, and floating-point drift; and the model lacks `priority`, `monthly_plan_minor`, and `icon_key` required by the approved Goals page redesign (`design/goal page/pocketpal-goals-page-mockup.html`). Fixing these backend foundations now ensures Phase 2 (Liquid Glass UI) and Phase 3 (analytics) build on financially accurate, safely attributable, and backward-compatible data.

## What Changes

- **Goal Data Model Extensions (`goals` table & `Goal` model)**:
  - Add additive, backward-compatible columns: `priority` (`VARCHAR(16) NOT NULL DEFAULT 'medium'`, `high | medium | low`), `monthly_plan_minor` (`BIGINT NULL DEFAULT NULL`, `>= 0` in `target_currency` minor units), and `icon_key` (`VARCHAR(64) NULL DEFAULT NULL`, validated against an approved allowlist).
  - Keep `status` (`active | archived`) as the sole persisted lifecycle enum; treat `Completed`, `On Track`, `Needs Attention`, `Not Started`, and `Overdue` as deterministic derived states.
  - Do not store presentation colors (`tone`) or cached/derived progress totals.
- **1:1 Dedicated Savings Category Attribution & Atomic Creation**:
  - Adopt dedicated 1:1 user-owned `savings` category attribution per goal (requiring `category.user_id = userId`, `is_system = false`, `is_active = true`, and uniqueness across all `active` and `archived` goals).
  - Wrap automatic category creation + goal creation in a single `sequelize.transaction(...)` with concurrency-safe unique category naming so failed goal creation never orphans categories.
  - Guard `category.service.js` (`deleteCategory`) against deleting categories linked to any `Goal` or `Transaction` (`409 Conflict`).
  - Detect and surface legacy shared-category or system-category goals via an explicit non-destructive `attribution_warning` flag and a pre-migration production audit, without silently reassigning transactions or altering balances.
- **Shared Financial Progress, Savings Mode Semantics & Deadline Integrity**:
  - Unify `listGoals` and `getGoalDetail` onto one shared calculation pipeline querying `type = "savings"`, `deleted_at IS NULL`, `isPrimarySavingsContribution(tx)` (excluding `transfer_leg === "mirror"`), and `effective_date >= start_date` using timezone-safe `DATEONLY` / `COALESCE(accounting_date, (timestamp AT TIME ZONE 'UTC')::date)` semantics.
  - Treat `progress_minor` as lifetime eligible funding since `start_date` (never erasing saved money or blocking post-deadline funding when `end_date` passes), while exposing additive `on_time_progress_minor`, `post_deadline_minor`, `is_overdue`, and funding-method breakdown (`allocated_minor`, `transferred_minor`, and per-transaction `savings_mode` / `transfer_destination`).
  - Use `BigInt` scaled integer arithmetic for FX conversion and minor-unit rounding, prefer direct exact amounts when `tx.currency === goal.target_currency` or `tx.base_currency === goal.target_currency`, clamp future FX lookup dates to today UTC, fail loudly on missing FX rates, and eliminate N+1 queries via batched transaction/currency/account loading and per-request FX memoization.
- **Derived Health & Planning Contracts + API Compatibility**:
  - Expose deterministic derived fields (`remaining_minor`, `completion_percent`, `required_monthly_minor`, `months_remaining`, `estimated_months_to_goal`, `estimated_completion_date`, `health_status`, `is_completed`, `is_overdue`) across `GET /api/v1/goals` and `GET /api/v1/goals/:id`.
  - Preserve existing `/api/v1/goals` endpoints, `ApiResponse`/`ApiError` envelopes, `public_id` UUID identifiers, and archive/restore behavior (`DELETE` sets `archived`, `PATCH` supports `status: "active"`).
  - Tighten Joi validators (`target_amount_minor >= 1`, strict `YYYY-MM-DD` date validation, `end_date > start_date` cross-check on both create and update, `priority`, `monthly_plan_minor`, `icon_key`) and redact unnecessary request payload logging.
- **Regression Test Suite (`backend/tests/goals.test.js`)**:
  - Add comprehensive unit/service/validator/controller/migration tests covering lifecycle, attribution, allocate vs transfer semantics, mirror exclusion, FX precision, date/timezone/deadline edge cases, ownership/security isolation, and non-mutation of account balances and budgets.

## Capabilities

### New Capabilities
- `goal-data-and-attribution`: Persisted goal model extensions (`priority`, `monthly_plan_minor`, `icon_key`), atomic 1:1 user-owned savings category attribution and concurrency protection, category-deletion guards, and non-destructive legacy shared-category detection and migration safety.
- `goal-financial-progress`: Shared, deterministic goal progress calculation across list and detail queries, primary-only `allocate`/`transfer` funding breakdown, timezone-safe date-only boundaries, overdue/post-deadline rules, BigInt minor-unit FX conversion, batched query performance, and derived health/planning contracts.
- `goal-api-and-security`: Backward-compatible `/api/v1/goals` REST contracts, Joi request validation, per-user goal/category/transaction ownership isolation, safe structured logging, and regression verification.

### Modified Capabilities
- None. (No existing `openspec/specs/` capability defines goals.)

## Impact

- **Backend**:
  - `backend/src/models/goal.model.js`
  - `backend/src/constants/constants.js` (and/or `backend/src/constants/goalIconKeys.js`)
  - `backend/src/validators/goal.validation.js`
  - `backend/src/controllers/goal.controller.js`
  - `backend/src/services/goal.service.js`
  - `backend/src/services/category.service.js` (`deleteCategory` goal/transaction usage guard)
  - `backend/src/migrations/<timestamp>-extend-goals-foundation.cjs`
  - `backend/tests/goals.test.js` and `backend/tests/migrations.test.js`
- **Database**:
  - Additive, non-destructive `ALTER TABLE goals` migration (`priority`, `monthly_plan_minor`, `icon_key`, indexes, and conditional/guarded uniqueness on `goals.category_id` after pre-flight legacy audit). Zero mutations to `transactions`, `accounts`, or `budgets`.
- **Frontend**:
  - No UI implementation in Phase 1 (`frontend/src/pages/GoalsPage.tsx` remains untouched until Phase 2).
- **Explicit Exclusions**:
  - Phase 2 Goals Liquid Glass UI (`GoalsPage.tsx`, drawers, charts, Add Savings modal), Phase 3 advanced analytics/insights endpoints, AI/LLM coaching, automatic deposits, and new npm dependencies.
