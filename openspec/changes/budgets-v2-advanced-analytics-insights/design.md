# Design

## Context

See [proposal.md](./proposal.md) for product motivation. Phase 1 (`correct-budget-financial-foundation`) established independent `expense`, `income`, and `savings` budget aggregation, unbudgeted expense tracking, primary-only savings filtering (`isPrimarySavingsContribution`), `COALESCE(accounting_date, timestamp)` UTC month bucketing, and per-request memoized FX normalization (`resolveSummaryCurrency`, `resolveTxFxDate`, `createSummaryConverter`) in [`backend/src/services/budget.service.js`](../../../backend/src/services/budget.service.js). Phase 2 (`budgets-v2-liquid-glass-ui-redesign`) delivered the Liquid Glass Budgets UI (`BudgetsPage`, `BudgetMetricsGrid`, `BudgetChartsSection`, `BudgetVsActualCard`, `CategoryBreakdownChartCard`, `BudgetCategoryTable`, `BudgetCategoryInspector`) using Midnight Emerald and Frosted Pearl tokens in [`frontend/src/index.css`](../../../frontend/src/index.css) (`--warning`, `--warning-wash`, `--alloc-1..6`, `.v3-panel`, `.v4-segmented-*`, `.budget-utilization-track`).

*Visual Reference Inspection Note*: Host Chrome DevTools remote debugging remained unreachable in prior workspace verification (`DevToolsActivePort` missing / HTTP `403`), and the workspace proceeded from direct source inspection. All Phase 3 visual, interaction, copy, and responsive details in this design were verified directly from the full 1,491-line specification in [`design/budget page/pocketpal-budgets-liquid-glass-v2.html`](../../../design/budget%20page/pocketpal-budgets-liquid-glass-v2.html); live browser screenshot parity against the implemented React build will be executed once Chrome DevTools is available during implementation QA.

## Goals / Non-Goals

**Goals:**
- Deliver real backend-driven **Spending Pace** (`daily` & `cumulative` across `expense`, `income`, `savings`), **Budget Insights** (`Things worth a look`), **Previous-Month Comparison** (`MoM`), **Category Transaction Drill-Down**, and **Unbudgeted Expense Drill-Down**.
- Guarantee exact mathematical reconciliation (`sum(daily) === monthly section actual`, `sum(unpaginated drill-down) === category/unbudgeted actual`) across multi-currency accounts, `accounting_date` overrides, unbudgeted categories, and savings transfer legs.
- Reuse existing Phase 1 backend primitives, Phase 2 Liquid Glass tokens/components, Recharts (`ChartContainer` / `ChartTooltip` already used in `CashFlowChartCard.tsx`), and PostgreSQL indexes (`transactions_user_id`, `idx_transactions_user_accounting_date`).
- Provide smooth keyboard/mouse/touch drill-down across Desktop (`>= 1280px`), iPad (`768px–1279px`), and iPhone (`< 768px`) in Midnight Emerald and Frosted Pearl.

**Non-Goals / Explicit Exclusions:**
- Mutating or refactoring transaction creation/editing/deletion balance side effects, transfer mirror leg generation, or multi-month amortization splits (`transaction.service.js`, `savingsTransaction.js`).
- AI/LLM-generated financial advice, predictive spending forecasts, recurring budget templates, budget rollovers, multi-year BI reporting, or background worker/Redis caching infrastructure.
- Adding new npm dependencies or schema migrations unless an explicit runtime bottleneck demonstrates necessity.
- Unrelated redesigns of Dashboard, Accounts, Goals, or Settings routes (beyond optional mount-time query-param filter initialization on `TransactionsPage` for deep links).

---

## Reporting Cutoff and Historical Comparison Policy

Phase 3 queries and aggregates transactions identically to Phase 1 using **`COALESCE(Transaction.accounting_date, Transaction.timestamp)`** in **UTC** calendar bounds (`[YYYY-MM-01T00:00:00.000Z, YYYY-MM-lastDayT23:59:59.999Z]`), preventing browser timezone drift between `/budgets` and `/transactions`.

### Month Classification Relative to Current UTC Date
Given requested `yyyyMm` and `todayUtc` (`new Date().toISOString().slice(0, 10)`):
- **`month_status = "past"`** (`yyyyMm < currentUtcYyyyMm`): All `1..daysInMonth` days are elapsed (`is_elapsed = true`, `cutoff_day = daysInMonth`). Zero-activity days carry numeric `0` so the actual curve spans the entire month cleanly.
- **`month_status = "current"`** (`yyyyMm === currentUtcYyyyMm`): `cutoff_day = currentUtcDay` (`1..daysInMonth`).
  - Days `1..cutoff_day` have `is_elapsed = true` and numeric `actual_daily_minor` / `actual_cumulative_minor`.
  - Days `cutoff_day + 1 .. daysInMonth` have `is_elapsed = false`. When no transaction has an effective date on a future day within the active month, future days carry `actual_daily_minor: null` and `actual_cumulative_minor: null` so the plotted actual line terminates cleanly at `todayUtc` instead of dropping misleadingly to `0` through month-end.
  - *Future-dated effective-date edge case*: If the user logged amortized/scheduled transactions inside the current month with `accounting_date > todayUtc`, those transactions **still count** in `sections[type].actual_minor` per Phase 1. To uphold strict reconciliation (`sum(daily) === section actual`), days after `cutoff_day` containing activity expose non-null `actual_daily_minor` (`future_attributed_minor` summarized explicitly in metadata) while days strictly beyond `max(cutoff_day, maxActiveDay)` remain `null`.
- **`month_status = "future"`** (`yyyyMm > currentUtcYyyyMm`): `cutoff_day = 0`, `is_elapsed = false` across all days. If the user planned budgets or pre-attributed future amortized entries, `planned_cumulative_minor` renders (or active future days plot if `actual_minor > 0`); if both `planned_minor === 0` and `actual_minor === 0`, the API flags `has_activity_or_plan = false` and UI renders an empty state.

### Previous-Month Comparison Window (`comparison`)
Prototype `pocketpal-budgets-liquid-glass-v2.html` compared raw total current spend against raw total prior-month spend (`(current - previous) / previous * 100`). For real active months, comparing day 1–10 against a full 30-day prior month creates misleading `-65%` drops. Phase 3 adopts this explicit deterministic policy:
1. **`past` month (`yyyyMm < currentUtcYyyyMm`)**: `comparison_mode = "full_month"`. Compares full `YYYYMM` (`1..daysInMonth`) against full prior calendar month `prevYYYYMM` (`1..daysInPrevMonth`).
2. **`current` active month (`yyyyMm === currentUtcYyyyMm`)**: `comparison_mode = "elapsed_same_days"`. Compares `YYYY-MM-01 .. YYYY-MM-DD(cutoff_day)` against `prevYYYY-MM-01 .. prevYYYY-MM-DD(min(cutoff_day, daysInPrevMonth))`. Both windows include budgeted + unbudgeted normalized expenses using `COALESCE(accounting_date, timestamp)`.
3. **`future` month (`yyyyMm > currentUtcYyyyMm`)**: `comparison_mode = "none"`, `percent_change = null` (do not emit speculative deltas for future months).
4. **Zero / Missing Baseline Guard**: Whenever `previous_actual_minor === 0` (either zero prior expense activity or brand-new user with no prior month history), `percent_change` MUST be **`null`** (never `Infinity`, `NaN`, or `-100%` unless `previous_actual_minor > 0 && current_actual_minor === 0`). Currency normalization for the prior comparison window converts prior-month transactions into the **requested month's `currency_code`** using the existing `resolveTxFxDate` + `createSummaryConverter` policy so FX shifts never mix currencies in `delta_minor`.
5. **No-Forecast Disclaimer**: UI comparison copy explicitly notes `"not a forecast"` matching mockup footer copy (or omits `%` cleanly when `percent_change === null`).

---

## Financial Reconciliation Contract

Phase 3 shares the single authoritative accounting pipeline extracted within [`backend/src/services/budget.service.js`](../../../backend/src/services/budget.service.js) so no metric drifts across endpoints:

| Invariant | Authoritative Formula / Source | Guaranteed Parity |
| --- | --- | --- |
| **Transaction eligibility** | User-owned (`user_id = req.user.user_id`), non-deleted, normalized via `normalizeBudgetType(VALID_TRANSACTION_TYPE_INPUTS)` (`deposit -> income`, `withdrawal -> expense`), excluding `savings` rows where `!isPrimarySavingsContribution(tx)` (`metadata.transfer_leg === "mirror"`). | Identical across `summary`, `analytics`, `category/:id/transactions`, and `unbudgeted/transactions`. |
| **Effective month placement** | `COALESCE(Transaction.accounting_date, Transaction.timestamp)` within UTC `[monthStart, monthEnd]`. Day bucket `1..daysInMonth` derived from `.getUTCDate()` of effective date. | Daily chart sums and drill-down rows match Phase 1 `yyyy_mm` totals exactly. |
| **Currency & FX conversion** | Resolved once per request via `resolveSummaryCurrency(userId, existingPeriod, transactions)` and converted per transaction using `resolveTxFxDate(effectiveDate, endDate)` + memoized `createSummaryConverter(targetCurrency)` (`round` using currency `minor_unit` scaling). | `delta_minor`, drill-down `converted_amount_minor`, and `pace` series all share one target currency. |
| **Pace-to-Section reconciliation** | `sum(days.map(d => d.actual_daily_minor ?? 0))` for `expense`, `income`, and `savings`. | Strictly equals `sections[type].actual_minor` from `GET /api/v1/budgets/month/:yyyyMm/summary`. |
| **Planned-to-Target reconciliation** | `pace[type].planned_minor === sections[type].planned_minor`; `days[last].planned_cumulative_minor === planned_minor`. Note: cumulative reference uses exact integer distribution or `Math.round(planned_minor * (i + 1) / n)` ending cleanly on `planned_minor`; daily reference `daily_target_minor = Math.round(planned_minor / n)`. | Reference curve ends cleanly on exact planned total with zero floating-point drift in stored totals. |
| **Category drill-down reconciliation** | Unpaginated sum of `converted_amount_minor` across matching `category_id` rows (with `type === category.type`, plus primary-only check when `savings`). | Strictly equals the category's `actual_minor` (`spent_minor`) in `summary.summaries[]`. |
| **Unbudgeted drill-down reconciliation** | Unpaginated sum of `converted_amount_minor` across `expense` rows whose `category_id` has no `Budget` row in `budgetPeriod`. | Strictly equals `sections.expense.unbudgeted_actual_minor` and `unbudgeted.expense_minor`. |

---

## Analytics API Contract

All endpoints live under `/api/v1/budgets` behind `verifyJWT`, enforce `req.user.user_id` scoping, validate parameters via Joi (`{ abortEarly: false }`), and use `ApiResponse`.

### 1. `GET /api/v1/budgets/month/:yyyyMm/analytics`
Returns consolidated pace curves (`expense`, `income`, `savings`), deterministic insights, and previous-month expense comparison in a single payload so switching between `Expense / Income / Savings` tabs requires zero extra network requests.
- **Query Params**: none required (future-safe optional validation rejecting unknown junk only if standard). `:yyyyMm` validated via existing `YYYYMM` validator.
- **Sample Response *(illustrative schema & sample figures — not production data)***:
```json
{
  "statusCode": 200,
  "message": "Budget analytics fetched successfully",
  "data": {
    "yyyy_mm": "202606",
    "currency_code": "INR",
    "month_status": "past",
    "days_in_month": 30,
    "cutoff_day": 30,
    "cutoff_date": "2026-06-30",
    "pace": {
      "expense": {
        "planned_minor": 6500000,
        "actual_minor": 4820000,
        "daily_target_minor": 216667,
        "future_attributed_minor": 0,
        "has_activity_or_plan": true,
        "days": [
          {
            "day": 1,
            "date": "2026-06-01",
            "is_elapsed": true,
            "actual_daily_minor": 320000,
            "actual_cumulative_minor": 320000,
            "planned_daily_minor": 216667,
            "planned_cumulative_minor": 216667
          }
        ]
      },
      "income": { "planned_minor": 14500000, "actual_minor": 14500000, "daily_target_minor": 483333, "future_attributed_minor": 0, "has_activity_or_plan": true, "days": [] },
      "savings": { "planned_minor": 3000000, "actual_minor": 2500000, "daily_target_minor": 100000, "future_attributed_minor": 0, "has_activity_or_plan": true, "days": [] }
    },
    "insights": [
      {
        "code": "over_budget",
        "severity": "over",
        "count": 1,
        "top_category_id": 14,
        "top_category_name": "Dining",
        "amount_minor": 145000,
        "utilization_percent": 118.1,
        "action": { "kind": "filter_categories", "category_type": "expense", "health_filter": "over" }
      },
      {
        "code": "near_limit",
        "severity": "warn",
        "count": 2,
        "top_category_id": 9,
        "top_category_name": "Utilities",
        "amount_minor": null,
        "utilization_percent": 91.5,
        "action": { "kind": "filter_categories", "category_type": "expense", "health_filter": "near" }
      },
      {
        "code": "unbudgeted_expense",
        "severity": "warn",
        "count": 2,
        "top_category_id": null,
        "top_category_name": null,
        "amount_minor": 185000,
        "utilization_percent": null,
        "action": { "kind": "open_unbudgeted" }
      }
    ],
    "comparison": {
      "previous_yyyy_mm": "202605",
      "comparison_mode": "full_month",
      "currency_code": "INR",
      "current_window": { "from": "2026-06-01", "to": "2026-06-30", "days": 30 },
      "previous_window": { "from": "2026-05-01", "to": "2026-05-31", "days": 31 },
      "current_actual_minor": 4820000,
      "previous_actual_minor": 4480000,
      "delta_minor": 340000,
      "percent_change": 7.6
    }
  }
}
```
*Note on Insights Priority & Healthy Fallback*: Server emits in deterministic order: (1) `over_budget` if `overCount > 0`; (2) `near_limit` if `nearCount > 0`; (3) `unbudgeted_expense` if `unbudgetedActualMinor > 0`; (4) `healthy` ONLY when `overCount === 0 && nearCount === 0` (carrying `has_planned_expense_budgets: boolean` so UI accurately distinguishes on-track budgets from an unconfigured month).

### 2. `GET /api/v1/budgets/month/:yyyyMm/category/:categoryId/transactions`
- **Params**: `:yyyyMm` (validated `YYYYMM`), `:categoryId` (positive integer via `validateCategoryIdParam`).
- **Query Params**: `page` (`>= 1`, default `1`), `limit` (`1..50`, default `10`), `sort_order` (`"desc" | "asc"`, default `"desc"`).
- **Security**: Queries `Category.findOne({ where: { category_id: categoryId } })` and verifies `category.is_system === true || Number(category.user_id) === Number(userId)`; returns `404 Category not found` otherwise. Filters `Transaction` strictly by `user_id`, `category_id`, normalized type matching `normalizeBudgetType(category.type)`, UTC month bounds (`COALESCE(accounting_date, timestamp)`), and primary-only savings check when `savings`.
- **Sorting**: Ordered deterministically by `COALESCE(accounting_date, timestamp) DESC|ASC, transaction_id DESC|ASC`.
- **Sample Response *(illustrative schema & sample figures — not production data)***:
```json
{
  "statusCode": 200,
  "message": "Budget category transactions fetched successfully",
  "data": {
    "yyyy_mm": "202606",
    "currency_code": "INR",
    "category": { "category_id": 14, "name": "Dining", "type": "expense", "icon_key": "utensils" },
    "budget": {
      "budget_id": 42,
      "planned_minor": 800000,
      "actual_minor": 945000,
      "remaining_minor": -145000,
      "utilization_percent": 118.13
    },
    "reconciliation": { "matched_total_minor": 945000, "transaction_count": 12 },
    "items": [
      {
        "transaction_id": 501,
        "description": "Friday Team Dinner",
        "effective_date": "2026-06-24T19:15:00.000Z",
        "timestamp": "2026-06-24T19:15:00.000Z",
        "accounting_date": null,
        "type": "expense",
        "source": "manual",
        "account_id": 3,
        "account_name": "HDFC Everyday",
        "original_amount_minor": 420000,
        "original_currency": "INR",
        "base_amount_minor": 420000,
        "base_currency": "INR",
        "converted_amount_minor": 420000
      }
    ],
    "pagination": { "page": 1, "limit": 10, "total": 12, "totalPages": 2 }
  }
}
```
*(If no `Budget` row exists for `:categoryId` in `:yyyyMm`, `budget` returns `{ budget_id: null, planned_minor: 0, actual_minor, remaining_minor: -actual_minor (for expense), utilization_percent: actual_minor > 0 ? 100 : 0 }` or allows inspecting unbudgeted category activity cleanly without 500s.)*

### 3. `GET /api/v1/budgets/month/:yyyyMm/unbudgeted/transactions`
- **Query Params**: `page` (`>= 1`, default `1`), `limit` (`1..50`, default `10`), `sort_order` (`"desc" | "asc"`, default `"desc"`).
- **Behavior**: Resolves budgeted `category_id` set for `userId` + `yyyyMm` (if a `BudgetPeriod` exists), finds all user `expense` transactions (`VALID_TRANSACTION_TYPE_INPUTS` normalized to `"expense"`) whose `category_id` is NOT in that budgeted set within the UTC month bounds, applies FX conversion to `currency_code`, computes per-category unbudgeted breakdown matching Phase 1 `unbudgeted.expense_categories`, and returns paginated `items` sorted by effective date `DESC|ASC, transaction_id DESC|ASC`.

---

## Budgets v2 — Phase 3 Mockup-to-Implementation Mapping

| Mockup Element (`pocketpal-budgets-liquid-glass-v2.html`) | Existing Phase 2 Code | Phase 3 Component / Change | Backend Data Source | Responsive Behavior | Accessibility & Theme Fidelity |
| --- | --- | --- | --- | --- | --- |
| `#pace-chart`, `.pace-visual`, `#pace-mode` (`Total` / `Daily`), `#pace-heading`, `#pace-caption`, `.pace-bottom` | Omitted in Phase 2 (`BudgetChartsSection` only had `BudgetVsActualCard` + `CategoryBreakdownChartCard`) | New [`BudgetSpendingPaceCard.tsx`](../../../frontend/src/features/budgets/components/BudgetSpendingPaceCard.tsx) placed next to `BudgetVsActualCard` in `.budget-chart-grid` (`grid-cols-1 md:grid-cols-2`) using Recharts `ComposedChart`/`AreaChart` via shared `ChartContainer` & `ChartTooltip` | `analytics.pace[analyticsType]` (`days[]`, `planned_minor`, `actual_minor`, `daily_target_minor`, `month_status`) | Desktop & iPad: 2-up primary chart row; iPhone (`< 768px`): stacked beneath `BudgetVsActualCard` inside mobile `order-3` Analytics section | Uses `--line-chart` / `--chart-1` actual gradient fill + `--muted` dashed `Even target pace`; `SegmentedControl` or `.v4-segmented-*` toggle with `aria-pressed` |
| `#insights`, `#insight-list`, `#insights-foot`, `.insight-mark.{warn,over}` | Omitted in Phase 2 (`BudgetPageAlerts` kept for errors/no-period notice) | New [`BudgetInsightsCard.tsx`](../../../frontend/src/features/budgets/components/BudgetInsightsCard.tsx) placed beside `CategoryBreakdownChartCard` in `.budget-secondary-grid` (`grid-cols-1 md:grid-cols-2 xl:grid-cols-[0.96fr_1.04fr]`) | `analytics.insights[]`, `analytics.comparison`, `summary.currency_code` | Desktop & iPad: 2-up secondary row (`Allocation` + `Things worth a look`); iPhone: stacked below Allocation | Interactive `<button>` cards with semantic `--type-expense` (over), `--warning` (near/unbudgeted), `--trend-positive` (healthy) washes; focus-visible outline |
| `goAttention` / Insight click -> Filter & scroll to `#categories` | `BudgetsPage` owns `categoryTypeFilter`, `healthFilter`, `budgetPage`, and section ref targets | Add `handleInsightSelect` in `BudgetsPage` (`setCategoryTypeFilter("expense")`, `setHealthFilter(filter)`, reset page, `scrollIntoView({ behavior })` unless `prefers-reduced-motion`) | `insight.action` | Works uniformly across Desktop table, iPad split view, iPhone feed | Preserves focus/aria announcements; does not alter `analyticsType` |
| Hero unbudgeted callout trigger (`action: 'unbudgeted'`) | `BudgetMetricsGrid.tsx` renders plain informational unbudgeted text when `unbudgeted > 0` | Turn Hero unbudgeted callout in `BudgetMetricsGrid.tsx` into an accessible button triggering `onOpenUnbudgeted()` when `unbudgeted > 0` | `summary.sections.expense.unbudgeted_actual_minor` | Full touch target (`>= 36px` / inline chip button) on mobile, tablet, desktop | Explicit `aria-label` + focus ring; never clickable when `unbudgeted === 0` |
| `#sheet-overlay` Category Details (`openDetail`, `renderDetail`, `.budget-detail-hero`, `.budget-detail-actions`, `.budget-transaction-item`) | `BudgetCategoryTable` had `"edit" \| "clone" \| "delete"`; `BudgetCategoryInspector` showed summary only | New [`BudgetCategoryDetailSheet.tsx`](../../../frontend/src/features/budgets/components/BudgetCategoryDetailSheet.tsx); wire Desktop table row click, `BudgetVsActualCard` bar click, `CategoryBreakdownChartCard` slice click (`"Others"` -> scroll/filter table to `analyticsType`), `BudgetCategoryInspector` CTA, and iPhone card click | Phase 2 row summary + `GET /budgets/month/:yyyyMm/category/:categoryId/transactions` | Desktop (`>= 1280px`) & iPad (`768–1279px`): right Liquid Glass `Sheet` (`420px`–`480px`, `.v3-filter-drawer` matching `TransactionDetailSheet`); iPhone (`< 768px`): tall bottom `Sheet` (`88vh`) with sticky footer | Keyboard `Enter`/`Space` on category rows/cards, loading skeleton, error retry, pagination controls, Edit/Clone/Delete buttons, `"View in Transactions"` link |
| `#sheet-overlay` Unbudgeted Spending (`openUnbudgeted`, `renderUnbudgeted`) | Omitted in Phase 2 | New [`UnbudgetedSpendingSheet.tsx`](../../../frontend/src/features/budgets/components/UnbudgetedSpendingSheet.tsx) | `GET /budgets/month/:yyyyMm/unbudgeted/transactions` | Desktop/iPad right `Sheet`; iPhone bottom `Sheet` | Displays unbudgeted total, category breakdown chips/totals, explanatory note matching financial contract, and paginated transactions |
| `"View in Transactions"` link inside Detail Sheet | `TransactionsPage.tsx` uses local `useState(DEFAULT_ADVANCED_FILTERS)` only | Update `TransactionsPage.tsx` to read optional URL query params (`category_id`, `type`, `date_from`, `date_to`) on mount to initialize `appliedFilters` cleanly | Route link `/transactions?category_id=<id>&type=<type>&date_from=YYYY-MM-DD&date_to=YYYY-MM-DD` | Same responsive behavior on `TransactionsPage` | Uses existing `TransactionsActiveFilterChips` & `Reset` cleanly; no effect when navigated without query params |

---

## Decisions

### 1. Shared Aggregation Helpers Instead of Duplicated Service Logic
- **Decision**: Extract `fetchBudgetPeriodAndScope(userId, yyyyMm)`, `buildBudgetEligibilityWhere(...)`, and `loadNormalizedMonthTransactions(userId, range, targetCurrency, converter)` inside `backend/src/services/budget.service.js`, and share them across `getBudgetSummary`, `getBudgetAnalytics`, `getBudgetCategoryTransactions`, and `getUnbudgetedBudgetTransactions`.
- **Rationale**: Eliminates any chance of drift between Phase 1 totals and Phase 3 pace curves, MoM deltas, or drill-down totals.
- **Alternative Considered**: Calling `transaction.service.js`'s `fetchTransactions` directly for budget drill-down. **Rejected** because `fetchTransactions` sums raw `amount_minor` / stores transaction snapshots in user base currency on creation without applying month-period `BUDGET_FX_AS_OF` conversion or enforcing category-type matching and primary-only savings exclusions for a specific `BudgetPeriod`.

### 2. Recharts `AreaChart` Inside `ChartContainer` for Spending Pace
- **Decision**: Build `BudgetSpendingPaceCard.tsx` using Recharts (`AreaChart`, `Area`, `Line`, `XAxis`, `YAxis`, `CartesianGrid`) inside the project's existing [`ChartContainer`](../../../frontend/src/components/ui/chart.tsx) and `ChartTooltip` (already battle-tested in `CashFlowChartCard.tsx`), with SVG `linearGradient` for `--line-chart`/`--chart-1` area fill and dashed `Line` for the linear `Even target pace`.
- **Rationale**: Preserves bundle neutrality (zero new packages), gets responsive resize handling, dark/light Midnight Emerald/Frosted Pearl CSS variables, reduced-motion respect, and accessible hover/focus tooltips out of the box rather than hand-rolling fragile custom SVG coordinate math.

### 3. Single `/analytics` Fetch vs Per-Tab Endpoints
- **Decision**: Serve `pace` (`expense`, `income`, `savings`), `insights`, and `comparison` from one `GET /api/v1/budgets/month/:yyyyMm/analytics` query keyed under `["budgets", "analytics", yyyyMm]` in TanStack Query (`useBudgetAnalyticsQuery`), invalidated alongside `["budgets", "summary", yyyyMm]` on budget mutations and transaction mutations (`invalidateBudgetQueries` helper).
- **Rationale**: One indexed PostgreSQL query fetches transactions for `yyyyMm` and maps all three `days[]` arrays in memory in `<1ms`, plus one lightweight expense query for the prior comparison window. Switching between `Expense | Income | Savings` tabs is instant with zero extra HTTP round trips or loading flicker.

### 4. Performance, Indexing, and Payload Size
- **Existing Indexes Checked**: [`20250314120000-initial-schema.cjs`](../../../backend/src/migrations/20250314120000-initial-schema.cjs) provides `transactions_user_id (user_id)` and [`20260621000000-add-transaction-accounting-date.cjs`](../../../backend/src/migrations/20260621000000-add-transaction-accounting-date.cjs) provides `idx_transactions_user_accounting_date (user_id, accounting_date)`. Combined with `Category` primary key lookups and SQL `LIMIT/OFFSET` (`findAndCountAll` or two-pass count/slice when FX total reconciliation is computed once on matching IDs? Wait: let's optimize carefully!):
  - In `getBudgetCategoryTransactions` and `getUnbudgetedBudgetTransactions`, filter in SQL by `user_id`, normalized `type` list, `category_id` (single ID or `NOT IN budgetedCategoryIds`), and `COALESCE(accounting_date, timestamp) BETWEEN startDate AND endDate` (plus SQL JSONB check or lightweight filter for `savings` mirror leg: `(metadata->>'transfer_leg') IS DISTINCT FROM 'mirror'` on PostgreSQL, or deterministic JS filter before slicing cleanly when `savings`—note: keep Sequelize dialect safety clear: using SQL `(metadata->>'transfer_leg') IS DISTINCT FROM 'mirror'` works cleanly in PostgreSQL and keeping JS fallback / clean helper tests intact!). Wait: remember Phase 1 uses `isPrimarySavingsContribution(tx)` in Node and PostgreSQL `budgets.test.js` runs mocked/unit tests OR real Postgres tests. Using PostgreSQL-safe query + exact `isPrimarySavingsContribution(tx)` guarantee keeps mocked unit tests and real DB integration tests both green! Specifically: query matching attributes cleanly, filter `isPrimarySavingsContribution` if `savings`, convert matching rows for `matched_total_minor` with per-request memoized `createSummaryConverter` (max 1 FX DB lookup per `(fromCurrency, toCurrency, fxDate)`), and slice/paginate `(page - 1) * limit .. page * limit` (or SQL pagination for non-savings + exact totals via single scan since a single category in 1 month holds bounded personal finance rows). We'll enforce `limit <= 50` and `page >= 1` via Joi validation.
- **No DB Migration Required**: Reuses existing indexes; zero destructive or schema-altering migrations.

### 5. Exact Affected Files (Phase 3 Scope)
- **Backend**:
  - `backend/src/services/budget.service.js` — extract shared helpers + implement `getBudgetAnalytics`, `getBudgetCategoryTransactions`, `getUnbudgetedBudgetTransactions`.
  - `backend/src/validators/budget.validation.js` — add `validateBudgetTransactionsQuery` (`page`, `limit <= 50`, `sort_order`).
  - `backend/src/controllers/budget.controller.js` — add `getBudgetAnalytics`, `getBudgetCategoryTransactions`, `getUnbudgetedBudgetTransactions`.
  - `backend/src/routes/budget.routes.js` — register `GET /month/:yyyyMm/analytics`, `GET /month/:yyyyMm/category/:categoryId/transactions`, `GET /month/:yyyyMm/unbudgeted/transactions` under `verifyJWT`.
  - `backend/tests/budgets.test.js` (and/or `backend/tests/budgetAnalytics.test.js`) — comprehensive unit + controller/service tests.
- **Frontend**:
  - `frontend/src/features/budgets/types.ts` — add `BudgetAnalyticsData`, `BudgetPaceSeries`, `BudgetPaceDayPoint`, `BudgetInsightItem`, `BudgetComparisonData`, `BudgetCategoryTransactionsData`, `BudgetUnbudgetedTransactionsData`, `BudgetTransactionDrilldownItem`.
  - `frontend/src/features/budgets/utils.ts` — formatting helpers for pace tooltips, compact axis ticks, MoM comparison labels, and detail view calculations (zero business-rule recomputation).
  - `frontend/src/features/budgets/hooks/useBudgetAnalytics.ts` *(new focused TanStack Query hook suite)* — fetches `analytics`, `categoryTransactions`, and `unbudgetedTransactions` with proper cancellation, retry, and query keys.
  - `frontend/src/features/budgets/components/BudgetSpendingPaceCard.tsx` *(new)* — Recharts area+dashed reference card with `Total | Daily` segmented toggle, cutoff discontinuity handling, empty/loading/error states.
  - `frontend/src/features/budgets/components/BudgetInsightsCard.tsx` *(new)* — `Things worth a look` interactive signals card + MoM comparison footer + empty/loading/error states.
  - `frontend/src/features/budgets/components/BudgetCategoryDetailSheet.tsx` *(new)* — Liquid Glass drawer/bottom sheet showing remaining hero, utilization bar, Edit/Clone/Delete actions, paginated real category transactions, FX secondary note when `original_currency !== currency_code`, and `"View in Transactions"` link.
  - `frontend/src/features/budgets/components/UnbudgetedSpendingSheet.tsx` *(new)* — Liquid Glass drawer/bottom sheet showing unbudgeted expense total, category breakdown pills/rows, explanatory copy, and paginated unbudgeted transactions.
  - `frontend/src/features/budgets/components/BudgetChartsSection.tsx` — render primary 2-col grid (`BudgetVsActualCard` + `BudgetSpendingPaceCard`) + secondary 2-col grid (`CategoryBreakdownChartCard` + `BudgetInsightsCard`); wire bar clicks and donut slice clicks (`"Others"` filters table to active `analyticsType`; named category slice opens `BudgetCategoryDetailSheet`).
  - `frontend/src/features/budgets/components/BudgetMetricsGrid.tsx` — wire Hero unbudgeted annotation button to `onOpenUnbudgeted`.
  - `frontend/src/features/budgets/components/BudgetCategoryTable.tsx` & `BudgetCategoryInspector.tsx` — support row/card detail click & `"View details"` overflow item (`"detail"` action alongside `"edit" | "clone" | "delete"`) and `"Open category details"` button inside iPad inspector.
  - `frontend/src/features/budgets/components/index.ts` — export new Phase 3 components.
  - `frontend/src/pages/BudgetsPage.tsx` — connect analytics query, sheet open/selection state (reset cleanly or update smoothly on month switch), insight click-to-filter/scroll handler, and `queryClient.invalidateQueries` after mutations.
  - `frontend/src/pages/TransactionsPage.tsx` — read optional `?category_id=&type=&date_from=&date_to=` URL query parameters on mount to initialize `appliedFilters` safely.
  - `frontend/src/index.css` — minimal additive classes for Phase 3 insight icon washes / pace legend / detail-sheet list rows if existing utilities don't already cover them cleanly.
  - `frontend/tests/` — add/expand Vitest suites for Phase 3 helpers, components, and URL param hydration.

---

## Risks / Trade-offs

- **[Risk] Active-month future days vs daily sum reconciliation**: Stopping a Recharts line cleanly at `cutoff_day` requires `null` values on non-elapsed days, whereas Phase 1 totals could include future-dated `accounting_date` entries within the active month. → **Mitigation**: Explicitly emit `is_elapsed` flags and non-null `actual_daily_minor` on any day with recorded activity (even if `day > cutoff_day`), keeping non-elapsed empty future days `null` while summing `(d.actual_daily_minor ?? 0)` guarantees `100%` reconciliation with Phase 1 `sections[type].actual_minor`.
- **[Risk] Multi-currency MoM delta distortion when FX rates differ across months**: Converting prior-month transactions in prior-month currency without aligning to the requested month's `currency_code` would produce invalid `delta_minor`. → **Mitigation**: Convert prior-window transactions to the requested month's resolved `currency_code` via `createSummaryConverter` using each prior transaction's `resolveTxFxDate`.
- **[Risk] Sheet focus restoration or dirty Edit/Clone transitions from inside `BudgetCategoryDetailSheet`**: Opening `Edit`/`Clone`/`Delete` from inside the Detail Sheet could conflict with Radix modal focus traps. → **Mitigation**: Close `BudgetCategoryDetailSheet` cleanly (`onOpenChange(false)`) before opening `CreateBudgetModal`, `CloneBudgetCategoryModal`, or Delete `AlertDialog` (matching how `TransactionDetailSheet` transitions into Edit/Clone/Delete cleanly in [`TransactionDetailSheet.tsx`](../../../frontend/src/features/transactions/components/TransactionDetailSheet.tsx)).
- **[Risk] `CategoryBreakdownChartCard` `"Others"` bucket click ambiguity**: When >5 categories exist, clicking `"Others"` has no single `category_id`. → **Mitigation**: Map `"Others"` slice click to setting Category Budgets `tableType = analyticsType`, clearing narrowing health/search filters, and scrolling smoothly to the Category Budgets section (matching `handleAction('others')` in the HTML mockup!).
- **[Risk] Missing or uncached external Frankfurter FX rates under offline test environments**: Calling real external FX APIs in tests would fail or flake. → **Mitigation**: Keep unit/integration tests seeding/mocking `FXRate` DB cache rows and `fx.service.js`, never hitting production or live third-party endpoints in automated tests.

---

## Test & Verification Matrix

- **Backend (`npm --prefix backend test` & `npm --prefix backend run lint`)**:
  - Pace series independence (`expense`, `income`, `savings`), unbudgeted expense inclusion, and `mirror` leg exclusion (`isPrimarySavingsContribution`).
  - Exact invariant: `sum(pace[type].days[].actual_daily_minor ?? 0) === sections[type].actual_minor`.
  - UTC cutoff behavior (`past` full month, `current` active month stopping at `cutoff_day` vs future-dated `accounting_date`, `future` empty month).
  - MoM comparison modes (`full_month`, `elapsed_same_days` including `Feb 28`/`Mar 31` day clamping, `future -> none`), zero/empty baseline returning `percent_change: null`, multi-currency FX conversion alignment.
  - Deterministic Insights ordering (`over_budget`, `near_limit`, `unbudgeted_expense`, `healthy`) matching `85%` / `100%` / `0`-plan thresholds.
  - Category drill-down & Unbudgeted drill-down: pagination (`page`, `limit <= 50`), deterministic sorting, ownership `404` on foreign private category, mirror leg exclusion in savings category drill-down, and reconciliation against category/unbudgeted totals.
- **Frontend (`npm --prefix frontend test`, `typecheck`, targeted `eslint --max-warnings 0`, `build`)**:
  - `BudgetSpendingPaceCard` & pace helper tests (`Total`/`Daily` toggling, `Expense`/`Income`/`Savings` headings & labels, empty month state, `null` non-elapsed future points).
  - `BudgetInsightsCard` & MoM formatter tests (`over`/`near`/`unbudgeted`/`healthy`, `percent_change === null` fallback, click actions).
  - Drill-down sheets (`BudgetCategoryDetailSheet` & `UnbudgetedSpendingSheet`) pagination, Edit/Clone/Delete trigger handoff, empty/error states, and `"View in Transactions"` query param serialization + `TransactionsPage` mount-time hydration tests.
  - Live Browser QA (Desktop `1280×800`/`1440×900`, iPad `768×1024`/`820×1180`, iPhone `375×812`/`320×568` in Midnight Emerald & Frosted Pearl) scheduled during Phase 3 implementation once Chrome DevTools is available.
