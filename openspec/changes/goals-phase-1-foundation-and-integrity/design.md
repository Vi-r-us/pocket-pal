# Design

## Context

This design specifies the Phase 1 backend, database, financial-integrity, and API foundations described in [proposal.md](./proposal.md) for PocketPal's Goals feature, preparing the backend for the Liquid Glass UI redesign documented in [design/goal page/pocketpal-goals-page-mockup.html](../../../design/goal%20page/pocketpal-goals-page-mockup.html) (without implementing Phase 2 UI or Phase 3 analytics).

### 1. Verified Current Implementation Findings

Direct audit of local `develop` code (and untracked design reference `design/goal page/pocketpal-goals-page-mockup.html`):

- **Schema & Models**:
  - `backend/src/models/goal.model.js` & `backend/src/migrations/20250314120000-initial-schema.cjs`: `goals` table has `goal_id` (SERIAL PK), `public_id` (UUID UNIQUE NOT NULL), `user_id` (FK -> `users.user_id`), `name` (`VARCHAR(80)` NOT NULL), `target_amount_minor` (`BIGINT` NOT NULL), `target_currency` (`VARCHAR(3)` FK -> `currencies.code`), `category_id` (`INTEGER` nullable FK -> `categories.category_id`), `start_date` (`DATE` NOT NULL), `end_date` (`DATE` nullable), `status` (`goal_status_enum('active', 'archived')` DEFAULT `'active'`), `created_at`, `updated_at`.
  - Existing indexes on `goals`: `idx_goals_user_id`, `idx_goals_public_id`, `idx_goals_status`. There is **no index** and **no uniqueness constraint** on `goals.category_id`.
  - `backend/src/models/category.model.js`: `categories` supports global system categories (`user_id = NULL`, `is_system = true`) and user-owned categories (`user_id = userId`, `is_system = false`), with `type ENUM('income','expense','savings')`, `is_active`, `icon_key VARCHAR(64)`, and `uq_categories_user_type_name` on `(user_id, type, name)`.
  - `backend/src/models/transaction.model.js`: uses `paranoid: true` (`deleted_at`), `amount_minor` + `currency`, `amount_base_minor` + `base_currency`, `fx_rate_id`, `type` (`VALID_LEDGER_TRANSACTION_TYPES`), `source`, `metadata` (`JSONB`), `timestamp` (`TIMESTAMPTZ`), `accounting_date` (`DATEONLY` nullable), and `transfer_group_id` (`UUID` nullable).
- **Routes, Controller, Validators**:
  - `backend/src/app.js` mounts `backend/src/routes/goal.routes.js` at `/api/v1/goals`.
  - `goal.routes.js` protects `POST /`, `GET /`, `GET /:id`, `PATCH /:id`, `DELETE /:id` with `verifyJWT`.
  - `backend/src/controllers/goal.controller.js` uses `asyncHandler`, validates params/body via `backend/src/validators/goal.validation.js`, scopes by `req.user.user_id`, and returns `ApiResponse` (`201` on create, `200` on list/get/update/archive).
  - `goal.validation.js` validates `:id` as UUIDv4, accepts `categoryId` or `category_id`, allows `target_amount_minor >= 0`, parses `start_date` / `end_date` via `Joi.date()`, omits `end_date > start_date` validation on `PATCH`, and has no `priority`, `monthly_plan_minor`, or `icon_key` fields.
- **Goal Service (`backend/src/services/goal.service.js`)**:
  - `createGoal` runs outside `sequelize.transaction(...)`. When `category_id` is omitted, it builds `name = capitalizeTitleCase("Goal: " + name.trim().slice(0, 60))` and reuses any existing `(user_id, 'savings', name)` category even if already linked to another active or archived goal. When `category_id` is supplied, it accepts any `savings` category where `user_id IS NULL OR user_id = userId` without checking uniqueness across goals, `is_active`, or system-category exclusion.
  - `listGoals` comments out `type: "savings"` (`line 177`), whereas `getGoalDetail` includes `type: "savings"` (`line 242`).
  - Both `listGoals` and `getGoalDetail` clamp query range via `startDate.setUTCHours(0,0,0,0)` through `endDate = goal.end_date ? new Date(goal.end_date) : new Date(); endDate.setUTCHours(23,59,59,999)` wrapped in `sanitizeDate(...)` (`toISOString().replace("Z","").replace("T"," ")`), which drops timezone info, drops contributions after `end_date`, ignores `accounting_date`, and treats `goal.category_id === null` as `category_id: null` in `Transaction.findAll`.
  - `computeGoalProgress` calls `Currency.findByPk(targetCurrency)` per goal and `getOrFetchRate` + `Currency.findByPk(fromCurrency)` per transaction with zero memoization, zero future-date clamping, and IEEE-754 `Number` arithmetic.
  - `createGoal` and `updateGoal` log raw `data` via `logger.info({ userId, data }, ...)`.
- **Related Services & Utilities**:
  - `backend/src/utils/savingsTransaction.js` defines `VALID_SAVINGS_MODES = ["allocate", "transfer"]`, `getSavingsMode(metadata, "allocate")`, `isPrimarySavingsContribution(tx)` (`metadata.transfer_leg !== "mirror"`), and metadata builders for `allocate`, `external` transfer, `internal` transfer `primary`, and `mirror`.
  - `backend/src/services/transaction.service.js` creates 1 row for `allocate` (`balance delta = 0`), 1 row for external `transfer` (`-amount`), and 2 paired rows (`primary` `-amount` on source, `mirror` `+amount` on destination) for internal `transfer`; blocks editing `amount_minor`, `account_id`, `category_id`, `type` on internal transfer savings and direct edits on `mirror` legs.
  - `backend/src/services/category.service.js` (`deleteCategory`) has `// TODO: Add transaction usage check` commented out (`lines 251-260`) and does not guard against `Goal` or `Transaction` references before `category.destroy()`.
  - `backend/src/constants/category-icon-data.json` + `backend/src/constants/categoryIconKeys.js` define pocket-pal's Lucide icon allowlist (`47` keys).
  - `frontend/src/pages/GoalsPage.tsx` is currently a 5-line `PagePlaceholder`; no frontend files consume `/api/v1/goals` yet.
  - `backend/tests/` contains no `goals.test.js` file (`backend/package.json` runs `node --test tests/*.test.js`).

### 2. Confirmed Defects vs. Potential Risks

| # | Classification | Finding | Impact / Consequence |
| --- | --- | --- | --- |
| 1 | **Confirmed Defect** | `listGoals` comments out `type: "savings"` while `getGoalDetail` enforces it | List and detail progress can disagree if non-savings transactions ever exist on a category |
| 2 | **Confirmed Defect** | `createGoal` silently reuses categories by name and allows shared or system categories | Two goals (active or archived) can point to the same `category_id`, double-counting contributions |
| 3 | **Confirmed Defect** | `createGoal` provisions category and goal outside `sequelize.transaction` | Failed `Goal.create` leaves orphaned categories; concurrent requests race on `uq_categories_user_type_name` |
| 4 | **Confirmed Defect** | `listGoals` / `getGoalDetail` query `category_id: goal.category_id` even when `null` | A legacy goal with `category_id = null` could match `category_id IS NULL` transfer rows |
| 5 | **Confirmed Defect** | `sanitizeDate(...)` strips `Z` and `end_date` cuts off post-deadline / `now()` timestamps | Timezone-dependent boundary shifts; saved money disappears after `end_date` passes or `end_date` moves earlier |
| 6 | **Confirmed Defect** | `computeGoalProgress` omits future-date FX clamping and memoization and uses `Number` math | Future-dated transactions trigger `502` from Frankfurter; N+1 DB/FX calls; precision drift on large `BIGINT`s |
| 7 | **Confirmed Defect** | `updateGoal` lacks `end_date > start_date` check; `createGoal` allows `target_amount_minor = 0` | Invalid goal state (`end_date <= start_date`) and zero-target division ambiguity |
| 8 | **Confirmed Defect** | `category.service.js` `deleteCategory` lacks `Goal` and `Transaction` usage checks | Deleting a goal-linked category triggers unhandled Postgres FK error (`500`) |
| 9 | **Potential Risk** | Production/staging DB may already hold legacy goals sharing a `category_id` or linked to a system category | Blindly adding a `UNIQUE` index on `goals(category_id)` could fail migration; resolved via pre-flight audit + non-destructive warning flag |
| 10 | **Potential Risk** | Double FX conversion (`tx.currency -> base_currency -> target_currency`) when `tx.currency === goal.target_currency` | Minor-unit rounding drift (`±1` unit) when user `base_currency` differs from `target_currency` |
| 11 | **Potential Risk** | `goal.service.js` logs full `data` payload on create/update | Unnecessary logging of request inputs |

## Goals / Non-Goals

**Goals:**
- Deliver exact, consistent, auditable backend financial semantics across `goals` persistence, `goal.service.js`, `goal.validation.js`, and `category.service.js`.
- Support all data requirements of `pocketpal-goals-page-mockup.html` (`priority`, `monthly_plan_minor`, `icon_key`, derived health/planning metrics, `allocate`/`transfer` breakdown) with backward compatibility.
- Guarantee 1:1 goal-to-category attribution for all new goals while safely detecting and surfacing any pre-existing legacy shared-category anomalies without rewriting history.

**Non-Goals:**
- Implementing `GoalsPage.tsx` or any Phase 2 frontend UI components, drawers, or charts.
- Phase 3 multi-month analytics/pacing endpoints or insights feeds (unless shared foundational fields on `GET /goals*` already cover them naturally).
- AI coaching, automated deposits, bank-linked reserves, or new npm dependencies.

## Decisions

### 3. Exact Affected Files

- `backend/src/constants/constants.js` (add `GOAL_PRIORITIES`, `GOAL_HEALTH_STATUSES`, `GOAL_ICON_KEYS` or import from `goalIconKeys.js`)
- `backend/src/constants/goalIconKeys.js` (new helper exporting `ALLOWED_GOAL_ICON_KEYS` and `isAllowedGoalIconKey`, reusing/aligning with Lucide keys from `category-icon-data.json` plus `Camera` / `ShieldCheck` if approved)
- `backend/src/models/goal.model.js` (add `priority`, `monthly_plan_minor`, `icon_key`, indexes)
- `backend/src/validators/goal.validation.js` (strict `YYYY-MM-DD`, `target_amount_minor >= 1`, `priority`, `monthly_plan_minor`, `icon_key`, `end_date > start_date`, conflict guard when both `categoryId` and `category_id` differ)
- `backend/src/controllers/goal.controller.js` (keep thin; validate and forward validated query/body/params)
- `backend/src/services/goal.service.js` (atomic creation, 1:1 attribution checks, batched queries, `BigInt` FX/minor-unit math, shared eligibility pipeline, derived health/planning metrics, funding breakdown, safe logging)
- `backend/src/services/category.service.js` (`deleteCategory` guard checking `Goal` and `Transaction` references before destroy)
- `backend/src/migrations/<timestamp>-extend-goals-foundation.cjs` (additive columns, check constraints, indexes, guarded uniqueness check)
- `backend/tests/goals.test.js` (new comprehensive unit/service/validator/controller suite)
- `backend/tests/migrations.test.js` (structural up/down test for the new migration)

### 4. Proposed Schema Changes

Extend `goals` in place (no new tables, no persisted derived totals, no presentation color columns):

| Column | PostgreSQL Type | Nullability & Default | Constraints | Relationship / Notes |
| --- | --- | --- | --- | --- |
| `priority` | `VARCHAR(16)` | `NOT NULL DEFAULT 'medium'` | `CHECK (priority IN ('high', 'medium', 'low'))` | Avoids Postgres `ENUM` `ALTER TYPE` lock/rollback friction; matches `accounts.type` & `transactions.type` pattern |
| `monthly_plan_minor` | `BIGINT` | `NULL DEFAULT NULL` | `CHECK (monthly_plan_minor IS NULL OR monthly_plan_minor >= 0)` | Stored in `goals.target_currency` minor units; `null` = unplanned, `0` = explicitly zero, existing rows get `NULL` |
| `icon_key` | `VARCHAR(64)` | `NULL DEFAULT NULL` | App-level allowlist (`ALLOWED_GOAL_ICON_KEYS`) | PascalCase Lucide key matching `category.icon_key` pattern; `null` = frontend falls back to default `Target` icon. Presentation `tone` is derived on frontend, NOT persisted |

**Lifecycle status**: Retain existing `status` (`goal_status_enum('active', 'archived')`, `NOT NULL DEFAULT 'active'`). `completed`, `on_track`, `needs_attention`, `not_started`, and `overdue` are derived dynamically at read time.

**Indexes**:
- `idx_goals_user_status` on `goals (user_id, status)` for filtered user listings.
- `idx_goals_category_id` on `goals (category_id) WHERE category_id IS NOT NULL`.
- `uq_goals_category_id` (`UNIQUE` partial index on `goals (category_id) WHERE category_id IS NOT NULL`), created after verifying zero duplicate `category_id` rows exist (see Section 10).

### 5. Contribution Attribution Decision & Alternatives

| Criterion | Option 1: Dedicated 1:1 User Savings Category per Goal *(Recommended)* | Option 2: Explicit `transactions.goal_id` FK | Option 3: Separate `goal_contributions` Join Table |
| --- | --- | --- | --- |
| **Financial correctness** | Prevents cross-goal double-counting via 1:1 ownership + DB uniqueness across active & archived goals | Prevents double-counting at TX level, but risks category-vs-goal mismatch | Risks drift from `transactions` edits/deletes/FX snapshots |
| **Backward compatibility** | 100% compatible with existing `goals.category_id` and historical `transactions` | Existing transactions have `goal_id = NULL`; breaks historical progress unless backfilled | Existing transactions unlinked; requires full backfill |
| **Migration complexity** | Minimal (`goals` index + service guards); zero changes to `transactions` | Medium-high (`transactions` DDL + all TX create/edit/bulk/import paths) | High (new table + sync hooks across all TX mutations) |
| **Performance** | Single indexed `IN (...)` query on `transactions` | Indexed `goal_id` query | Extra JOIN on every read |
| **User experience** | Phase 2 Add Savings & existing `CreateTransactionModal` both auto-attribute by category | Users creating savings in Transactions page must manually pick both category and goal | Complex split UX not needed by approved mockup |
| **Future shared category** | Clean forward path: Option 2 (`goal_id`) can be layered additively later; 1:1 goals migrate unambiguously | Native | Native |

**Decision & Rules (Option 1)**:
- **Auto-created categories (`category_id` omitted)**: Inside `sequelize.transaction`, generate a fresh user-owned `savings` category (`is_system: false`, `is_active: true`, `user_id: userId`). Never reuse an existing goal's category or silently attach to an unlinked pre-existing category that may already hold transactions. If `"Goal: <Name>"` collides with `uq_categories_user_type_name`, append `" (2)"`, `" (3)"`, etc. (truncating base name safely to fit `VARCHAR(80)`).
- **Explicitly selected category (`category_id` provided)**: Permitted only when:
  1. `category.user_id === userId` (system categories `user_id IS NULL` and other users' categories are rejected with `400`).
  2. `category.type === "savings"` and `category.is_active === true` (`400` otherwise).
  3. No existing `Goal` (`active` or `archived`) already references `category_id` (`409 Conflict`). Lock the `Category` row (`SELECT ... FOR UPDATE`) inside `sequelize.transaction` before checking and creating the `Goal`.
- **Archived goals**: Retain their `category_id` reservation so restoring an archived goal never conflicts with a newer goal.
- **Category deletion / deactivation**: `category.service.js` `deleteCategory` checks `Goal.count({ where: { category_id } })` and `Transaction.count({ where: { category_id }, paranoid: false })`, returning `409 Conflict` if referenced. Deactivating (`is_active: false`) preserves historical progress on reads while preventing new linkage.
- **Transaction recategorization**: Updating `transaction.category_id` (single `PATCH` or bulk category update) updates goal progress automatically on next read because progress is never cached.

### 6. Allocation vs. Transfer Semantics

- Reuse existing `POST /api/v1/transactions` (`type: "savings"`, `savings_mode: "allocate" | "transfer"`). No parallel savings ledger or separate money-movement endpoint.
- Eligibility and classification via `backend/src/utils/savingsTransaction.js`:
  - Exclude `metadata.transfer_leg === "mirror"` (`isPrimarySavingsContribution(tx)`).
  - Include `allocate`, internal-transfer `primary`, external-transfer `primary`, and legacy null-metadata `savings` rows.
  - Classify via `getSavingsMode(tx.metadata, "allocate")`:
    - `"allocate"` -> summed into `allocated_minor` (no account balance change).
    - `"transfer"` -> summed into `transferred_minor` (source balance deducted once; destination mirror leg excluded from goal totals and income/expense reporting).
  - `allocated_minor + transferred_minor === progress_minor` (exact invariant).

### 7. Progress, Date Boundaries, Deadlines & Derived Health Contracts

- **Shared Eligibility Pipeline**: Both `listGoals` and `getGoalDetail` filter:
  - `user_id = userId`
  - `category_id = goal.category_id` (short-circuit to `0` if `goal.category_id == null`)
  - `type = "savings"`
  - `deleted_at IS NULL`
  - `COALESCE(accounting_date, (timestamp AT TIME ZONE 'UTC')::date) >= goal.start_date`
  - `isPrimarySavingsContribution(tx)` (`transfer_leg !== "mirror"`)
- **Date-Only Semantics**: Store and parse `start_date` and `end_date` strictly as `YYYY-MM-DD` strings (never `new Date(input).toISOString()` on non-UTC inputs or `sanitizeDate` without `Z`). Effective transaction date = `tx.accounting_date ? String(tx.accounting_date).slice(0, 10) : new Date(tx.timestamp).toISOString().slice(0, 10)`.
- **Overdue & Post-Deadline Product Rule**:
  - `progress_minor` includes **all** eligible savings from `start_date` onward, regardless of whether `end_date` is `null`, in the past, or edited. Passing a deadline never hides saved money or blocks post-deadline contributions from funding the goal.
  - Additive transparency fields when `end_date != null`:
    - `on_time_progress_minor`: sum of eligible contributions with `start_date <= effective_date <= end_date` (`progress_minor` when `end_date == null`).
    - `post_deadline_minor`: `progress_minor - on_time_progress_minor`.
- **Derived Health & Planning Metrics** (computed deterministically in a pure helper relative to `todayUtc`, injectable for tests):
  - `remaining_minor = Math.max(0, target_amount_minor - progress_minor)`
  - `is_completed = target_amount_minor > 0 ? progress_minor >= target_amount_minor : progress_minor > 0`
  - `completion_percent = target_amount_minor > 0 ? Number(((progress_minor / target_amount_minor) * 100).toFixed(2)) : (progress_minor > 0 ? 100 : 0)`
  - `is_overdue = Boolean(status !== "archived" && !is_completed && end_date && todayUtc > end_date)`
  - `months_remaining`: `0` if `is_completed` or `is_overdue`; `null` if `end_date == null`; else `Math.max(1, Math.ceil((endMs - todayMs) / (86400000 * 30.4375)))`
  - `required_monthly_minor`: `0` if `remaining_minor === 0`; `null` if `end_date == null`; `remaining_minor` if `is_overdue`; else `Math.ceil(remaining_minor / months_remaining)`
  - `estimated_months_to_goal` / `estimated_completion_date`: `0` / `null` if `is_completed`; `null` / `null` if `monthly_plan_minor == null || monthly_plan_minor <= 0`; else `months = Math.ceil(remaining_minor / monthly_plan_minor)` added in UTC months from `todayUtc` (`YYYY-MM-DD`).
  - `health_status`:
    1. `status === "archived"` -> `"archived"`
    2. `is_completed` -> `"completed"`
    3. `is_overdue` -> `"needs_attention"`
    4. `progress_minor === 0` -> `"not_started"`
    5. `end_date != null`:
       - If `monthly_plan_minor != null`: `monthly_plan_minor < required_monthly_minor` -> `"needs_attention"`, else `"on_track"`.
       - If `monthly_plan_minor == null` (legacy/unplanned goal): compare `progress_minor` against straight-line elapsed target (`target * elapsedDays / totalDays`, clamped `>= 0`) -> `"needs_attention"` if behind pace, else `"on_track"`.
    6. `end_date == null` (`progress_minor > 0`) -> `"on_track"`.

### 8. Currency Precision & FX Strategy

- **Direct-Currency Short-Circuit**:
  1. If `tx.currency === goal.target_currency`: use `tx.amount_minor` directly (avoids `tx.currency -> base_currency -> target_currency` double-conversion drift).
  2. Else if `tx.base_currency === goal.target_currency`: use `tx.amount_base_minor` directly.
  3. Else: convert `tx.amount_base_minor` from `tx.base_currency` -> `goal.target_currency` using `getOrFetchRate(tx.base_currency, goal.target_currency, clampedFxDate)` where `clampedFxDate = effectiveDate > todayUtc ? todayUtc : effectiveDate`.
- **BigInt Exact Scaling & Rounding**:
  - Parse `fx_rates.rate` (`DECIMAL(10,6)`) into scaled integer `BigInt` (`rate * 10^6`) without `Number` float multiplication.
  - `numerator = BigInt(amountMinor) * rateScaled * (10n ** BigInt(toMinorUnit))`
  - `denominator = 1000000n * (10n ** BigInt(fromMinorUnit))`
  - Half-up integer rounding: `(numerator + denominator / 2n) / denominator`.
  - Keep `BIGINT` sums in `BigInt` during accumulation before converting safe integer totals for JSON serialization (validating user inputs up to `999999999999999` minor units).
- **Failure Handling**: Never fall back to `1.0` or `0` on FX miss/outage; propagate `ApiError(502, ...)`.

### 9. API Request / Response Changes

All 5 existing endpoints under `/api/v1/goals` stay intact with `ApiResponse` / `ApiError`:

- **`POST /api/v1/goals`** & **`PATCH /api/v1/goals/:id` (Requests)**:
  - `POST` accepts existing fields (`name`, `target_amount_minor >= 1`, `target_currency`, `start_date`, optional `end_date > start_date`, optional `category_id` / `categoryId` rejecting conflicting values if both supplied) plus optional `priority` (`high|medium|low`), `monthly_plan_minor` (`integer >= 0` or `null`), `icon_key` (`ALLOWED_GOAL_ICON_KEYS` or `null`).
  - `PATCH` accepts optional `name`, `target_amount_minor >= 1`, `target_currency`, `end_date` (`YYYY-MM-DD` or `null`, validated `> persisted start_date`), `status` (`active|archived`), `priority`, `monthly_plan_minor` (`>= 0 | null`), `icon_key` (`ALLOWED_GOAL_ICON_KEYS | null`).
- **`GET /api/v1/goals` & `GET /api/v1/goals/:id` (Responses)**:
  - Preserve all existing fields: `public_id`, `name`, `target_amount_minor`, `target_currency`, `category_id`, `category` (enriched with `icon_key`, `is_active`), `start_date`, `end_date`, `status`, `progress_minor`, `created_at`, `updated_at`, and `contributing_transactions` (detail only).
  - Add: `priority`, `monthly_plan_minor`, `icon_key`, `allocated_minor`, `transferred_minor`, `on_time_progress_minor`, `post_deadline_minor`, `remaining_minor`, `completion_percent`, `required_monthly_minor`, `months_remaining`, `estimated_months_to_goal`, `estimated_completion_date`, `is_completed`, `is_overdue`, `health_status`, `attribution_warning` (`null` or `{ code, message }`).
  - Enrich `contributing_transactions[]` items on `GET /api/v1/goals/:id` with: `amount_minor`, `currency`, `accounting_date`, `effective_date`, `savings_mode` (`"allocate" | "transfer"`), `transfer_destination` (`"internal" | "external" | null`), `account_id`, `account_name`.

### 10. Migration, Concurrency & Rollback Plan

1. **Pre-Migration Production/Staging Audit (Read-Only)**:
   Run before adding unique constraint on `goals.category_id`:
   - Detect duplicate `category_id` across goals: `SELECT category_id, COUNT(*), ARRAY_AGG(goal_id) FROM goals WHERE category_id IS NOT NULL GROUP BY category_id HAVING COUNT(*) > 1;`
   - Detect system/foreign category links: `SELECT g.goal_id, g.user_id, c.category_id, c.user_id AS cat_user_id, c.is_system FROM goals g JOIN categories c ON c.category_id = g.category_id WHERE c.user_id IS NULL OR c.user_id <> g.user_id;`
2. **Migration (`<timestamp>-extend-goals-foundation.cjs`)**:
   - Inside `sequelize.transaction(...)` (or DDL transaction):
     - `ALTER TABLE goals ADD COLUMN IF NOT EXISTS priority VARCHAR(16) NOT NULL DEFAULT 'medium'`, plus `CHECK (priority IN ('high', 'medium', 'low'))`.
     - `ALTER TABLE goals ADD COLUMN IF NOT EXISTS monthly_plan_minor BIGINT NULL`, plus `CHECK (monthly_plan_minor IS NULL OR monthly_plan_minor >= 0)`.
     - `ALTER TABLE goals ADD COLUMN IF NOT EXISTS icon_key VARCHAR(64) NULL`.
     - `CREATE INDEX IF NOT EXISTS idx_goals_user_status ON goals (user_id, status)`.
     - `CREATE INDEX IF NOT EXISTS idx_goals_category_id ON goals (category_id) WHERE category_id IS NOT NULL`.
     - Conditional unique index: only create `uq_goals_category_id` if zero duplicate `category_id` rows exist (or fail loudly with actionable remediation message if PO requires hard DB enforcement before deploy — see Decisions Requiring PO Approval). Wait: creating the unique index conditionally vs unconditionally is an explicit PO decision captured in Section 16; in the migration design, check for duplicates first so a shared-category staging/prod DB doesn't crash mid-deploy unexpectedly without reporting!
   - **Rollback (`down()`)**:
     - `DROP INDEX IF EXISTS uq_goals_category_id;`
     - `DROP INDEX IF EXISTS idx_goals_category_id;`
     - `DROP INDEX IF EXISTS idx_goals_user_status;`
     - Drop check constraints and `DROP COLUMN IF EXISTS icon_key, monthly_plan_minor, priority;`.
3. **Concurrency Protection**:
   - `createGoal` runs inside `sequelize.transaction`: locks existing `Category` row (`lock: dbTransaction.LOCK.UPDATE`) when `category_id` is passed, checks `Goal.findOne` before `Goal.create`, and retries suffix `(2)`, `(3)` on `UniqueConstraintError` for auto-created categories; maps `uq_goals_category_id` violations to `409 Conflict`.

### 11. Legacy Data Compatibility

- Existing goals get `priority = "medium"`, `monthly_plan_minor = null`, `icon_key = null` automatically without rewriting rows.
- Legacy goals with `category_id = null` report `0` progress and `attribution_warning: { code: "missing_category", message: ... }`.
- Legacy goals sharing a `category_id` or linked to a system category (`user_id IS NULL`) keep functioning read-only with `attribution_warning: { code: "shared_category" | "system_category", message: ... }` — transactions are never silently moved or split.
- Legacy `savings` transactions with `metadata = null` or missing `savings_mode` are counted once as `"allocate"`.

### 12. Security & Ownership Verification

- `verifyJWT` enforced on all `/api/v1/goals` routes; `userId = req.user.user_id`.
- Every `Goal`, `Category`, and `Transaction` query filters explicitly by `user_id = userId`. Cross-user `public_id` returns `404` (never `403`, preventing ID enumeration).
- Foreign or system `category_id` rejected on `createGoal` without leaking category details.
- Validate all monetary integers (`target_amount_minor` `1..999999999999999`, `monthly_plan_minor` `0..999999999999999`), strict `YYYY-MM-DD` dates, enum allowlists (`priority`, `status`, `icon_key`).
- Redact full request `data` payloads from `logger.info` in `createGoal` / `updateGoal` (log only non-sensitive metadata such as `userId`, `goalPublicId`, `updatedFields`).

### 13. Query-Performance Considerations

- **`listGoals` batching**:
  - `1` query for all user `Goal` rows + `Category` + `Currency`.
  - `1` batched `Transaction.findAll` across `category_id IN (uniqueGoalCategoryIds)` with `user_id = userId`, `type = "savings"`, `effective_date >= minStartDate` (`order: [["timestamp", "ASC"], ["transaction_id", "ASC"]]`).
  - `1` batched `Currency.findAll` for all referenced `currency` / `base_currency` / `target_currency` codes into an in-memory `Map`.
  - Per-request memoized `Map` for `getOrFetchRate(from, to, clampedDate)` lookups.
  - `1` batched `Goal.findAll` / `GROUP BY` check (or in-memory count across the user's loaded goals, plus `user_id IS NULL` check from included `Category`) to detect `shared_category` / `system_category` without extra N+1 queries!
- **`getGoalDetail` batching**:
  - `1` query for `Goal`, `1` query for `Transaction` rows (filtered by `category_id`, `type: "savings"`, `effective_date >= start_date`), `1` batched `Account.findAll` for `account_id IN (...)`, `1` batched `Currency.findAll`, plus memoized FX cache.

### 14. Test Plan

Create `backend/tests/goals.test.js` (`node --test`, mocked Sequelize models matching `budgets.test.js` & `transactions-and-transfers.test.js` patterns) and extend `backend/tests/migrations.test.js`:
- **Goal Lifecycle**: auto-category create, eligible existing user category create, reject system/foreign/inactive/wrong-type/already-linked category, update target/currency/deadline/priority/monthly_plan/icon_key, reject `end_date <= start_date`, archive & restore, post-migration legacy defaults.
- **Attribution & Concurrency**: independent goals, blocked duplicate category (`409`), legacy shared-category warning without double-mutating, concurrent create rollback (no orphaned category on failure), transaction recategorization updates progress, archived goal retains category lock, `deleteCategory` rejects goal-linked category (`409`).
- **Financial Integrity**: `allocate` vs internal `transfer` (primary counted once, mirror excluded), external `transfer`, legacy null-metadata savings, transaction edits/soft-deletes, zero account balance mutation on goal edits, zero impact on budgets/cash-flow.
- **Dates & Currencies**: same-currency direct exactness (`tx.currency === target_currency`), cross-currency historical FX with `JPY` (`minor_unit: 0`) & `INR`/`USD`, `BigInt` large-amount precision, missing FX `502` failure (no silent fallback), future-date FX clamping, month-end/year-end/UTC midnight boundaries, no deadline, overdue + post-deadline contributions (`on_time_progress_minor` vs `post_deadline_minor`), `accounting_date` precedence.
- **Derived Health & Security**: `not_started`, `on_track`, `needs_attention` (plan shortfall, overdue, behind pace), `completed`, overfunded (`remaining_minor = 0`, `completion_percent > 100`), cross-user `GET/PATCH/DELETE` isolation (`404`), invalid UUID (`400`), safe logging assertions.

### 15. Acceptance Criteria

1. `listGoals` and `getGoalDetail` produce identical `progress_minor`, `allocated_minor`, `transferred_minor`, and `health_status` for every goal.
2. No two newly created goals can share a `category_id`, failed goal creation leaves zero orphaned categories, and system categories cannot be bound to goals.
3. Internal savings transfer mirror legs are never counted, `allocate` vs `transfer` breakdowns sum to `progress_minor`, and goal mutations never alter account balances or unrelated budgets/transactions.
4. Overdue goals preserve all saved progress and count post-deadline contributions cleanly.
5. `npm --prefix backend test` and `npm --prefix backend run lint` pass with zero errors/warnings after implementation.

### 16. Risks, Trade-offs & Decisions Requiring Product-Owner Approval

- **[Risk] Legacy shared-category data in existing DB** -> **Mitigation**: Run the read-only pre-migration SQL audit before enforcing `uq_goals_category_id`. If duplicate `category_id` rows exist in production/staging, the migration skips creating `uq_goals_category_id` (while service validation still blocks all *new* sharing and surfaces `attribution_warning`) until PO reviews affected rows.
- **[Trade-off] `category.service.js` `deleteCategory` guard** -> Blocking deletion of categories with `Goal` or `Transaction` links changes unhandled `500` FK errors into explicit `409 Conflict` responses.
- **[PO Decision 1] `icon_key` allowlist scope**: Confirm whether Goals should reuse the existing 47-key `category-icon-data.json` allowlist or add mockup-specific keys (`Camera`, `ShieldCheck`) to a shared/goal allowlist.
- **[PO Decision 2] `target_amount_minor` minimum**: Confirm tightening `target_amount_minor` from `>= 0` to `>= 1` on create/update (preserving read compatibility if any legacy goal has `0`).
- **[PO Decision 3] Legacy shared-category handling**: Confirm whether any existing shared-category goals discovered in the DB audit should be left flagged read-only (`attribution_warning`) or manually split/re-linked by PO before applying `uq_goals_category_id`.
- **[PO Decision 4] `on_time_progress_minor` / `post_deadline_minor` vs `progress_minor`**: Confirm that `progress_minor` counts all eligible savings from `start_date` onward (including post-deadline contributions) while exposing `on_time_progress_minor` and `post_deadline_minor` for deadline transparency.
