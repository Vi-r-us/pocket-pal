# Design

## Context

This design implements the Phase 1 financial, persistence, and API foundation described in [proposal.md](./proposal.md) for PocketPal's Budgets feature, preparing the backend for the Liquid Glass v2 redesign in [design/budget page/pocketpal-budgets-liquid-glass-v2.html](../../../design/budget%20page/pocketpal-budgets-liquid-glass-v2.html).

### 1. Confirmed Current Implementation Findings

Audit of local code (uncommitted and committed):

- **Routes (`backend/src/routes/budget.routes.js`)**: Exposes `PUT /api/v1/budgets/month/:yyyyMm`, `GET /api/v1/budgets/month/:yyyyMm`, `GET /api/v1/budgets/month/:yyyyMm/summary`, and `DELETE /api/v1/budgets/month/:yyyyMm/category/:categoryId`, all protected by `verifyJWT`.
- **Controller (`backend/src/controllers/budget.controller.js`)**: Validates `:yyyyMm` (via `validateYyyyMmParam`), `PUT` body (via `validatePutBudget`), and `categoryId` (`Number(req.params.categoryId)` with integer > 0 check), and delegates to `budget.service.js`. Note `deleteBudgetCategory` route params are validated inline in controller (`categoryId`).
- **Validators (`backend/src/validators/budget.validation.js`)**:
  - `yyyyMmParamSchema`: Accepts integer or 6-digit string `/^\d{4}(0[1-9]|1[0-2])$/`.
  - `putBudgetSchema`: Requires non-empty `categoryBudgets` (`min(1)`) of `{ category_id: positive integer, amount_minor: integer >= 0 }`. Does **not** reject duplicate `category_id` items in the array.
- **Service (`backend/src/services/budget.service.js`)**:
  - `resolveBaseCurrencyForBudget(userId)` resolves `User.base_currency` (if exists in `currencies`), else oldest `Account.currency_code` (ordered by `account_id ASC`), else `"INR"`. Note: `transaction.service.js` (`resolveBaseCurrency`) checks `User.base_currency`, else `account.currency_code`.
  - `parseYyyyMm(yyyyMm)` builds UTC bounds `Date.UTC(year, month - 1, 1, 0, 0, 0, 0)` through `Date.UTC(year, month, 0, 23, 59, 59, 999)`.
  - `putBudgetMonth` runs outside `sequelize.transaction(...)`, queries `Category.findOne` per entry (N+1) without checking `is_active`, calls `BudgetPeriod.findOrCreate`, and calls `Budget.upsert` per entry in a loop.
  - `getBudgetSummary` checks `if (!period)` (`lines 248-254`) and immediately returns `{ summaries: [], totals: { budget_minor: 0, spent_minor: 0, savings_minor: 0, remaining_minor: 0, currency_code: null }, yyyy_mm: yyyyMm }` without querying transactions.
  - When `period` exists, `getBudgetSummary` queries `Transaction.findAll` for the UTC month over `COALESCE(accounting_date, timestamp)` with `type IN ("expense", "income", "savings")`. It builds `spentByCategory` without filtering out internal savings mirror legs (`isPrimarySavingsContribution(tx)` is only checked for `savingsByCurrency` at line 295). It then loops solely over `period.budgets`, summing all budgeted categories regardless of `category.type` into `totalBudget` and `totalSpent`, dropping all unbudgeted transactions, and computing `remaining_minor = totalBudget - totalSpent`.
  - `getBudgetSummary` and `getBudgetMonth` `await createLog(...)` before null-checking `userId` (`createLog` writes `"audit"` logs synchronously via `await Log.create(entry)` in `backend/src/services/log.service.js`, caught only inside `log.service.js` lines 116-120 — though mocking `Log.create` or pre-guard execution remains fragile).
- **Constants & Utilities**:
  - `backend/src/constants/constants.js` defines `TRANSACTION_TYPE_NORMALIZATION_MAP` (`deposit -> income`, `withdrawal -> expense`) and `BUDGET_FX_AS_OF = process.env.BUDGET_FX_AS_OF || "period_end"`.
  - `backend/src/utils/savingsTransaction.js` exports `isPrimarySavingsContribution(tx)` (`metadata.transfer_leg !== "mirror"`), used correctly in `transaction.service.js` (`fetchTransactionSummary`) and `goal.service.js`, but omitted from category-level totals in `budget.service.js`.
- **Import Caller (`backend/src/services/import.service.js`)**:
  - `commitBudgets` (`lines 428-467`) aggregates rows per `yyyy_mm` and calls `putBudgetMonth(userId, Number(monthKey), { categoryBudgets })`.
- **Models & Constraints (`backend/src/models/budget.model.js`, `budgetPeriod.model.js`)**:
  - `budget_periods`: unique `(user_id, yyyy_mm)` (`uq_budget_periods_user_yyyy_mm`).
  - `budgets`: unique `(budget_period_id, category_id)` (`uq_budgets_period_category`).
- **Frontend Consumers (`frontend/src/features/budgets/`, `frontend/src/pages/BudgetsPage.tsx`)**:
  - Only `BudgetsPage.tsx` (via `useBudgetSummary` -> `useBudgetDerivedData`, `BudgetMetricsGrid`, `BudgetChartsSection`, `BudgetCategoryTable`, `budgetClone.ts`, `CreateBudgetModal`) calls `/budgets/month/*` endpoints.
  - Note: `BudgetCategoryTable.tsx` currently renders a `Reset` menu item (`onCategoryAction("reset", row)`) that no-ops in `BudgetsPage.tsx`; `CreateBudgetModal` supports `edit` / `create`, while `budgetClone.ts` uses `GET /budgets/month/:yyyyMm` and `PUT /budgets/month/:yyyyMm`.
- **Baseline Tests (`backend/tests/budgets.test.js`)**:
  - Currently contains 3 unit tests, two of which explicitly encode the broken behaviors (empty summary returning `currency_code: null` / zero activity, and `totals.budget_minor = 80000`, `totals.spent_minor = 53000` mixing Expense 50k + Savings 30k and double-counting mirror leg into category `spentByCategory`).

### 2. Financial Problems & Root Causes

| # | Observed Problem | Root Cause in `budget.service.js` | Financial Consequence |
| --- | --- | --- | --- |
| 1 | Expense, Income, and Savings targets mix into unified totals | Lines `305-340` iterate all `period.budgets` regardless of `category.type`, summing all `amount_minor` into `totalBudget` and all `spent_minor` into `totalSpent` | Higher Income targets artificially inflate `Total Budget` and `Remaining`, masking overspending on Expenses |
| 2 | Unbudgeted expenses are excluded from `Total Spent` & `Remaining` | `getBudgetSummary` only sums `spentByCategory` keys present in `period.budgets` (`line 305`) | Users can overspend massively in categories without a budget row while `Total Spent` and `Remaining` appear healthy |
| 3 | Savings category rows double-count internal transfers | `spentByCategory` (`lines 288-294`) accumulates every transaction regardless of `isPrimarySavingsContribution(tx)` (`metadata.transfer_leg === "mirror"`) | Internal bank-to-savings transfers report 200% of actual savings at category level and inflate legacy `totals.spent_minor` |
| 4 | Months without `BudgetPeriod` return zero spending/income/savings | Lines `248-254` exit early when `!period` with empty summaries, zero totals, and `currency_code: null` | Any month with transactions before budgets are configured shows completely blank metrics |
| 5 | Legacy transaction aliases & category/tx type handling gaps | `Transaction.findAll` filters literal `["expense", "income", "savings"]` without normalizing `"deposit"` / `"withdrawal"` (`TRANSACTION_TYPE_NORMALIZATION_MAP`) | Legacy imported/seeded alias rows silently vanish from monthly summaries |
| 6 | Non-atomic writes & unvalidated duplicates | `putBudgetMonth` loops `Category.findOne` + `BudgetPeriod.findOrCreate` + `Budget.upsert` outside a DB transaction; `budget.validation.js` allows duplicate `category_id`; inactive categories allowed | Partial multi-row failures leave orphaned periods or half-applied budgets; duplicate rows silently overwrite earlier items |
| 7 | Sequential FX lookups | `for (const cat of period.budgets)` loops over currency entries calling `await getOrFetchRate(...)` without per-request memoization | Redundant DB/HTTP Frankfurter calls across categories sharing the same currency & date |

## Goals / Non-Goals

**Goals:**
- Compute financially independent, type-segregated monthly aggregations (`expense`, `income`, `savings`) on `GET /api/v1/budgets/month/:yyyyMm/summary`.
- Capture unbudgeted activity cleanly without distorting planned category rows, exclude transfer mirror legs at every level, and aggregate months even when no `BudgetPeriod` exists.
- Deliver a forward-compatible structured API contract (`sections`, `unbudgeted`, enriched `summaries`) alongside a financially corrected backward-compatible `totals` mapping so existing v1 UI continues working smoothly until Phase 2.
- Enforce transactional atomicity (`sequelize.transaction`), ownership, duplicate rejection, and active-category guards on budget mutations.
- Preserve existing transactions and account balances in all budget create/update/clone/copy/delete paths.

**Non-Goals:**
- Liquid Glass v2 UI components, tabs, cards, SVG charts, mobile dock, or theme updates (Phase 2).
- Historical MoM comparison data (`previousMonth`), daily/cumulative Spending Pace time series (`dailySeries`), category transaction drill-down lists, or insight rules engine (Phase 3 — documented in Sections 14–15 below for roadmap continuity).
- Destructive database migrations or altering historical transactions/accounts.

## Decisions

### 3. Proposed Accounting Definitions

All calculations normalize `tx.type` via `TRANSACTION_TYPE_NORMALIZATION_MAP` and convert each transaction's `amount_base_minor` from `tx.base_currency` to the period/resolved summary `currency_code` using cached FX rates and currency `minor_unit` scales.

- **Primary Contribution Filter (`savings`)**: A `savings` transaction contributes to category and section totals **only if** `isPrimarySavingsContribution(tx)` returns `true` (`metadata?.transfer_leg !== "mirror"`).
- **Planned Budget (`planned_minor`)**: For a given type $T \in \{\text{expense}, \text{income}, \text{savings}\}$, $\sum_{b \in \text{budgets}(T)} \text{amount\_minor}(b)$.
- **Budgeted Actual (`budgeted_actual_minor`)**: For type $T$, sum of normalized transaction amounts whose `category_id` has a row in `period.budgets` of category type $T$.
- **Unbudgeted Actual (`unbudgeted_actual_minor`)**: For type $T$, sum of normalized transaction amounts of type $T$ whose `category_id` does **not** have a budget row in `period.budgets`.
- **Section Total Actual (`actual_minor`)**: `budgeted_actual_minor + unbudgeted_actual_minor` (all actual transactions of type $T$ in the reporting month).
- **Expense Remaining (`sections.expense.remaining_minor`)**: `planned_minor - actual_minor` (deducting both budgeted and unbudgeted expenses; negative when total expenses exceed total expense budgets).
- **Income & Savings Remaining-to-Target (`sections.income.remaining_minor`, `sections.savings.remaining_minor`)**: `planned_minor - actual_minor` (positive = still needed to hit target; `<= 0` = target met or exceeded; kept strictly separate from `sections.expense`).
- **Utilization Percent (`utilization_percent`)**:
  - When `planned_minor > 0`: `Number(((actual_minor / planned_minor) * 100).toFixed(2))` (unbounded, e.g., `118.42` when over budget).
  - When `planned_minor === 0`: `0` (matching mockup `rate(actual, budget)` so unbudgeted/zero-planned categories avoid division by zero; note: category rows with `planned_minor === 0 && actual_minor > 0` can display `100%` or `"No plan"` in UI).
- **Unbudgeted Expense Breakdown (`unbudgeted.expense_categories`)**: Aggregated list of `{ category_id, category: { category_id, name, type, icon_key }, actual_minor, transaction_count }` for unbudgeted expense categories with `actual_minor > 0`, sorted descending by `actual_minor`. Never injected into `summaries[]` planned budget rows.

### 4. Current vs Proposed API Response (`GET /api/v1/budgets/month/:yyyyMm/summary`)

#### Current Response (Simplified Observed Shape)
```json
{
  "summaries": [
    {
      "budget_id": 1,
      "category_id": 5,
      "category": { "category_id": 5, "name": "Groceries", "type": "expense" },
      "amount_minor": 50000,
      "spent_minor": 23000,
      "remaining_minor": 27000
    },
    {
      "budget_id": 2,
      "category_id": 8,
      "category": { "category_id": 8, "name": "Emergency Fund", "type": "savings" },
      "amount_minor": 30000,
      "spent_minor": 30000,
      "remaining_minor": 0
    }
  ],
  "totals": {
    "budget_minor": 80000,
    "spent_minor": 53000,
    "savings_minor": 15000,
    "remaining_minor": 27000,
    "currency_code": "USD"
  },
  "yyyy_mm": 202607
}
```
*(When no `BudgetPeriod` exists: `summaries: []`, all `totals.* = 0`, `currency_code: null`.)*

#### Proposed Phase 1 Response
```json
{
  "yyyy_mm": 202607,
  "currency_code": "USD",
  "has_budget_period": true,
  "sections": {
    "expense": {
      "planned_minor": 50000,
      "actual_minor": 35000,
      "budgeted_actual_minor": 23000,
      "unbudgeted_actual_minor": 12000,
      "remaining_minor": 15000,
      "utilization_percent": 70,
      "planned_category_count": 1,
      "unbudgeted_category_count": 1
    },
    "income": {
      "planned_minor": 100000,
      "actual_minor": 85000,
      "budgeted_actual_minor": 85000,
      "unbudgeted_actual_minor": 0,
      "remaining_minor": 15000,
      "utilization_percent": 85,
      "planned_category_count": 1,
      "unbudgeted_category_count": 0
    },
    "savings": {
      "planned_minor": 30000,
      "actual_minor": 15000,
      "budgeted_actual_minor": 15000,
      "unbudgeted_actual_minor": 0,
      "remaining_minor": 15000,
      "utilization_percent": 50,
      "planned_category_count": 1,
      "unbudgeted_category_count": 0
    }
  },
  "unbudgeted": {
    "expense_minor": 12000,
    "expense_categories": [
      {
        "category_id": 9,
        "category": { "category_id": 9, "name": "Dining", "type": "expense", "icon_key": "utensils" },
        "actual_minor": 12000,
        "transaction_count": 2
      }
    ]
  },
  "summaries": [
    {
      "budget_id": 1,
      "category_id": 5,
      "category": { "category_id": 5, "name": "Groceries", "type": "expense", "icon_key": "shopping-cart" },
      "category_type": "expense",
      "amount_minor": 50000,
      "actual_minor": 23000,
      "spent_minor": 23000,
      "remaining_minor": 27000,
      "utilization_percent": 46
    },
    {
      "budget_id": 2,
      "category_id": 8,
      "category": { "category_id": 8, "name": "Emergency Fund", "type": "savings", "icon_key": "piggy-bank" },
      "category_type": "savings",
      "amount_minor": 30000,
      "actual_minor": 15000,
      "spent_minor": 15000,
      "remaining_minor": 15000,
      "utilization_percent": 50
    }
  ],
  "totals": {
    "budget_minor": 50000,
    "spent_minor": 35000,
    "unbudgeted_spent_minor": 12000,
    "savings_minor": 15000,
    "remaining_minor": 15000,
    "currency_code": "USD"
  }
}
```

### 5. Backward-Compatibility Strategy

- **No breaking structural removals**: Existing v1 consumers (`useBudgetSummary.ts`, `useBudgetDerivedData.ts`, `BudgetMetricsGrid.tsx`, `BudgetChartsSection.tsx`, `BudgetCategoryTable.tsx`, `budgetClone.ts`) continue reading `summary.summaries`, `summary.totals.*`, and `summary.yyyy_mm` with zero TypeScript or runtime failures.
- **Financially accurate legacy `totals` mapping**:
  - `totals.budget_minor` -> `sections.expense.planned_minor` (planned Expense budget only, eliminating Income/Savings inflation).
  - `totals.spent_minor` -> `sections.expense.actual_minor` (total Expense actuals including unbudgeted expenses).
  - `totals.remaining_minor` -> `sections.expense.remaining_minor` (`expense.planned_minor - expense.actual_minor`).
  - `totals.savings_minor` -> `sections.savings.actual_minor` (primary savings contributions only, including both budgeted & unbudgeted primary savings).
  - `totals.unbudgeted_spent_minor` -> `sections.expense.unbudgeted_actual_minor` (additive convenience field).
  - `totals.currency_code` -> resolved currency code (non-null whenever user has `BudgetPeriod`, `User.base_currency`, or at least one `Account`/`Transaction` currency).
- **`summaries` row compatibility**: Every budgeted row retains `budget_id`, `category_id`, `category`, `amount_minor`, `spent_minor` (equal to canonical `actual_minor`), and `remaining_minor` (`amount_minor - actual_minor`), plus additive `category_type`, `actual_minor`, `utilization_percent`. Because `summaries` keeps all budgeted categories of types `expense`, `income`, and `savings`, `BudgetChartsSection` and `mapSummaryToCloneRows` in `budgetClone.ts` keep functioning across all 3 types without mixing their section totals.

### 6. Atomic Write Design (`putBudgetMonth` & `deleteBudgetCategory`)

- **Option Chosen**: Wrap the entire `putBudgetMonth` and `deleteBudgetCategory` mutation lifecycle inside `sequelize.transaction(async (dbTransaction) => { ... })`.
  - **Alternatives Considered**: Relying solely on individual `Budget.upsert` calls (rejected because `BudgetPeriod.findOrCreate` + row `3/5` failure leaves partial allocations or orphan period committed).
- **`putBudgetMonth` Execution Flow**:
  1. Validate `userId` and `yyyyMm`; validate payload via `validatePutBudget` (unique `category_id` check).
  2. Resolve user's base currency (inside transaction or prior read; wait: `resolveBaseCurrencyForBudget(userId)` can read safely or take `{ transaction }`).
  3. Inside `sequelize.transaction`:
     - Batch-fetch all referenced categories in ONE query: `Category.findAll({ where: { category_id: { [Op.in]: categoryIds }, [Op.or]: [{ user_id: null }, { user_id: userId }] }, transaction })`.
     - Verify every requested `category_id` was found (`404 Category not found` otherwise) and every category has `is_active === true` (`400 Category is inactive` otherwise).
     - `const [period] = await BudgetPeriod.findOrCreate({ where: { user_id: userId, yyyy_mm: yyyyMm }, defaults: { currency_code: baseCurrency }, transaction })` (handling unique violation retry cleanly if concurrent requests race on period creation).
     - Perform upserts on `Budget` within `transaction` (`Budget.bulkCreate(rows, { updateOnDuplicate: ["amount_minor", "updated_at"], transaction })` or transactional `upsert` loop, noting unit test mock ergonomics—using `Budget.upsert(..., { transaction })` or checking existing mock patterns; note `Budget.upsert` per row in a transaction is fast for <= 50 categories and clean to mock/test, whereas batch `Category.findAll` removes N+1 category reads).
- **`deleteBudgetCategory` Execution Flow**:
  1. Inside `sequelize.transaction`: locate `BudgetPeriod` (`user_id`, `yyyy_mm`) -> `404` if missing; destroy `Budget` (`budget_period_id`, `category_id`) -> `404` if `deleted === 0`. Never deletes `BudgetPeriod` or touches `Transaction`/`Account`.
- **`import.service.js` Compatibility**: `commitBudgets` builds unique deduplicated `[category_id, amount_minor]` pairs per month via `Map`, so every payload it passes to `putBudgetMonth` already contains unique `category_id` items and gains atomic all-or-nothing month persistence automatically.
- **Audit Logging Fault Isolation**: Wrap non-critical `createLog` calls in budget reads (`getBudgetSummary`, `getBudgetMonth`) in safe non-throwing try/catch (and only execute after `userId != null` validation) so transient logging errors never break read responses.

### 7. FX & Reporting-Period Decisions (Ambiguity Analysis)

#### Ambiguity A: Reporting Period Boundaries (`accounting_date` vs `timestamp` and Timezone)
- **Current implementation**: `parseYyyyMm(yyyyMm)` constructs UTC boundaries `[Date.UTC(year, month - 1, 1, 0, 0, 0, 0), Date.UTC(year, month, 0, 23, 59, 59, 999)]` and `budget.service.js` queries `COALESCE(accounting_date, timestamp) BETWEEN startDate AND endDate` (`transaction.service.js` uses the same `COALESCE(accounting_date, timestamp)` UTC day bounds).
- **Possible interpretations**: (1) Keep UTC calendar month bounds across `COALESCE(accounting_date, timestamp)` for exact parity with `transaction.service.js`; (2) Offset month boundaries by user-supplied or server-local timezone.
- **Financial consequences**: Diverging from `transaction.service.js` would cause transactions recorded on the 1st/last day of a month (and amortized slices stored as `YYYY-MM-01`) to appear in month $M$ on `/transactions` while landing in month $M-1$ or $M+1$ on `/budgets`.
- **Recommended treatment**: Preserve exact `COALESCE(accounting_date, timestamp)` UTC month parity with `transaction.service.js` (`YYYY-MM-01T00:00:00.000Z` through last-day `23:59:59.999Z`). Ensure `DATEONLY` `accounting_date` comparison casts/bounds cleanly against PostgreSQL `COALESCE`.
- **PO approval required?**: No — matches existing `transaction.service.js` behavior documented in `20260621000000-add-transaction-accounting-date.cjs`.

#### Ambiguity B: FX Rate Reference Date & Rate Unavailability (`BUDGET_FX_AS_OF`)
- **Current implementation**: `backend/src/constants/constants.js` defaults `BUDGET_FX_AS_OF` to `"period_end"` (with `"transaction_date"` opt-in via env var), and `getOrFetchRate(from, to, asOfDate)` caches rates in `fx_rates` or fetches from Frankfurter (`502` on HTTP error). `budget.service.js` looks up FX per category × currency without memoization.
- **Possible interpretations**: (1) Preserve `BUDGET_FX_AS_OF` policy (`"period_end"` clamped cleanly to today for future/current months? Currently `asOfDate` uses `endDate.toISOString().slice(0, 10)` which for future months could send a future date to Frankfurter unless capped or cached!); (2) Always use transaction-snapshot `fx_rate_id` / `amount_base_minor` as-is even if `period.currency_code !== tx.base_currency`; (3) Memoize per `(fromCurrency, toCurrency, asOfDate)` within the request.
- **Financial consequences**: Using a future `period_end` date against Frankfurter returns the latest available rate or errors depending on date; re-querying `getOrFetchRate` per category repeats identical lookups and can partially convert some categories before hitting an upstream failure. If `tx.base_currency === targetCurrency`, NO FX lookup is needed (`amount_base_minor` applies 1:1).
- **Recommended treatment**:
  - When `tx.base_currency === targetCurrency`, use `tx.amount_base_minor` directly (zero FX call).
  - When `tx.base_currency !== targetCurrency`, preserve `BUDGET_FX_AS_OF` policy (`"period_end"` vs `"transaction_date"`), clamping future `period_end` dates cleanly to today's UTC date (`min(periodEndDate, todayUtcDate)`) when resolving `"period_end"`, and memoize `(fromCurrency, toCurrency, asOfDate)` inside the request via an in-memory `Map` so each pair resolves once per summary request. Also cache `Currency` `minor_unit` lookups once per request.
- **PO approval required?**: Optional confirm on future-month `period_end` clamping (recommended because Frankfurter rejects future dates > today in some endpoints; clamping to `today` prevents spurious `502` when viewing current/future budgets with foreign transactions).

#### Ambiguity C: Currency Resolution When `BudgetPeriod` Does Not Exist
- **Current implementation**: Early return at line `248-254` forces `currency_code: null` whenever `!period`.
- **Possible interpretations**: (1) Keep `currency_code: null` when `!period`; (2) Resolve `User.base_currency` -> first active `Account.currency_code` (or first transaction's `base_currency`) -> `null` only when user has no configured currency, no accounts, and no month transactions.
- **Financial consequences**: Without resolving base currency when `!period`, actual expenses/income/savings in an unbudgeted month cannot be formatted or converted across accounts. Note: existing unit test `returns empty summary when no budget period exists` asserted `currency_code: null` specifically because no user/account mocks were set up!
- **Recommended treatment**: Resolve target currency using `User.base_currency` -> `Account` currency -> month transaction `base_currency` -> `null`. Only return `currency_code: null` when all four are absent (so a brand-new user with no accounts/base currency still receives `currency_code: null`, while any user with a currency/account/transactions gets full unbudgeted metrics in their currency).
- **PO approval required?**: No (natural completion of "aggregate actuals even when no BudgetPeriod exists").

#### Ambiguity D: Unbudgeted Income and Savings Treatment
- **Current implementation**: Mockup focuses primarily on "unbudgeted expenses" (`outsideExpense`), while `budget.service.js` currently drops all unbudgeted transactions (`expense`, `income`, and `savings`).
- **Possible interpretations**: (1) Count unbudgeted spending in `sections.expense`, while ignoring unbudgeted income and unbudgeted primary savings; (2) Count ALL normalized actuals of each type in `sections.<type>.actual_minor`, while breaking down `budgeted_actual_minor` vs `unbudgeted_actual_minor` separately on every section.
- **Financial consequences**: Ignoring unbudgeted savings causes `totals.savings_minor` to drop real savings transfers whenever the user didn't pre-create a savings budget target for that category (Notice `budget.service.js` lines `295-298` ALREADY accumulated `savingsByCurrency` across ALL primary savings transactions in the month!). Ignoring unbudgeted income understates actual monthly income whenever a category like `Bonuses` or `Interest` lacks a planned target.
- **Recommended treatment**: Include all normalized transactions per type in `sections.<type>.actual_minor` (`budgeted_actual_minor + unbudgeted_actual_minor`) symmetrically for `expense`, `income`, and `savings`, while giving `expense` explicit `unbudgeted.expense_categories` breakdown and leaving `summaries[]` strictly for planned budgeted categories. Keep section totals strictly isolated from one another (`expense` never offsets `income` or `savings`).
- **PO approval required?**: Recommended to confirm during proposal review; Phase 1 exposes both `budgeted_actual_minor` and `actual_minor` so either view is trivial for Phase 2 UI.

#### Ambiguity E: Utilization Thresholds & Inactive Categories on Existing Budgets
- **Current implementation**: Backend returns raw amounts without threshold labels; `design/budget page/pocketpal-budgets-liquid-glass-v2.html` lines `1311-1312` defines `expense` statuses `< 85%` (`On track`), `>= 85% && <= 100%` (`Near limit`), `> 100%` (`Over budget`), and `income`/`savings` `< 100%` (`In progress`), `>= 100%` (`Target met`). Meanwhile `putBudgetMonth` currently accepts `is_active = false` categories.
- **Possible interpretations**: Reject inactive categories on new/updated budget allocations (`400`) while continuing to render historical budgets whose category was later disabled (so prior-month history does not vanish).
- **Financial consequences**: Blocking inactive categories in `putBudgetMonth` stops broken future allocations; still loading `Budget.category` on historical `GET` preserves past monthly reporting integrity. Wait: what if `category` soft-disable (`is_active = false`) happens mid-month? Users can still view/delete the budget row (`DELETE` works by `category_id` without requiring `is_active = true`), and `Clone`/`Copy` won't clone disabled categories without surfacing validation feedback.
- **Recommended treatment**: Reject `is_active = false` categories in `putBudgetMonth` (`400`); allow `DELETE` and historical `GET` reads for any existing `Budget` row owned by the user. Keep threshold status labeling in UI/Phase 2 while backend supplies exact `utilization_percent` (and Phase 3 Insights consumes those same `85%` / `100%` rules if computed server-side). Also preserve `amount_minor >= 0` in `putBudgetSchema` unless PO explicitly asks to enforce `> 0`.
- **PO approval required?**: Confirm whether `amount_minor === 0` remains permitted in API (`min(0)`) vs strictly positive (`min(1)`), and confirm rejecting `is_active = false` on `PUT`.

### 8. Ownership & Validation Requirements

- Every endpoint operates exclusively under `req.user.user_id` (`verifyJWT`). No endpoint reads or accepts `user_id` from request body or query params.
- `putBudgetMonth` checks every `category_id` against `Category` with `[Op.or]: [{ user_id: null }, { user_id: userId }]`; unauthorized user-private categories return `404 Category not found` (preventing cross-user probing).
- `validatePutBudget` enforces:
  - `categoryBudgets` required array, `min(1)`, items with integer `category_id > 0` and integer `amount_minor >= 0`.
  - Unique `category_id` enforcement (Joi `.unique("category_id")` or explicit custom check -> `400` `"Duplicate category_id in categoryBudgets"`).
- `deleteBudgetCategory` scopes `BudgetPeriod` lookup to `user_id` and `yyyy_mm`, deletes only that `budget_period_id` + `category_id` row, and never touches `Transaction` or `Account`.
- Controller validates `:categoryId` param (`Number.isInteger` && `> 0`) cleanly or via Joi param schema.

### 9. Exact Affected Files (Phase 1 Scope Only)

**Backend Implementation & Tests (to modify during Phase 1 `apply`)**:
- `backend/src/validators/budget.validation.js` — Add duplicate `category_id` validation (`categoryBudgets`) and optional `categoryIdParamSchema`.
- `backend/src/services/budget.service.js` — Transactional `putBudgetMonth` & `deleteBudgetCategory`, batched `Category` ownership + active check, decoupled `expense`/`income`/`savings` section aggregation, unbudgeted expense breakdown, normalized type aliases, primary-only savings check on category rows, empty-period transaction aggregation with user base-currency resolution, memoized FX lookups + `Currency` caching, safe non-blocking read audit logging.
- `backend/src/controllers/budget.controller.js` — Optional clean validation alignment (e.g. strict `categoryId` param validation) while preserving route contracts.
- `backend/tests/budgets.test.js` — Update broken legacy assertions and add comprehensive Phase 1 regression tests.

**Inspected Compatibility Files (Verify only; minimal/zero changes unless types added)**:
- `backend/src/services/import.service.js` (`commitBudgets` consumer of `putBudgetMonth`)
- `frontend/src/features/budgets/types.ts` (optional additive TypeScript fields matching new `sections` / `unbudgeted` keys; no UI behavior edits in Phase 1).

### 10. Regression Test Strategy

All automated tests run strictly in isolated unit/mock mode via `backend/tests/helpers/testEnv.js` (never production data):
1. **Validation tests**: `validateYyyyMmParam`, `validatePutBudget` rejecting empty arrays, negative amounts, non-integer amounts, and duplicate `category_id` entries.
2. **Independent section aggregation**: Verify mixed `expense`, `income`, and `savings` budgets produce isolated `sections.expense`, `sections.income`, and `sections.savings` totals without cross-type contamination.
3. **Unbudgeted expense handling**: Verify unbudgeted expenses increase `sections.expense.actual_minor`, `sections.expense.unbudgeted_actual_minor`, and decrease `sections.expense.remaining_minor`, while appearing in `unbudgeted.expense_categories` and never altering budgeted category rows or `summaries[]`.
4. **Savings transfer mirror exclusion**: Verify internal transfer pair (`primary` + `mirror`) increments BOTH category row `actual_minor`/`spent_minor` and `sections.savings.actual_minor` exactly once (`primary` only), while allocate & external transfers count once each.
5. **Empty-period behavior**: Verify month with no `BudgetPeriod` aggregates actual expenses, income, and primary savings in resolved `User.base_currency` / account currency, while brand-new user with no currency/accounts/tx returns `currency_code: null` and zero totals.
6. **Type normalization**: Verify `"deposit"` -> `"income"` and `"withdrawal"` -> `"expense"` rows aggregate accurately.
7. **FX conversion & memoization**: Verify multi-currency conversion respects `minor_unit` differences (e.g., `JPY` 0 vs `USD` 2), skips FX lookup when `tx.base_currency === targetCurrency`, and invokes `FXRate` lookup at most once per unique `(from, to, asOfDate)` pair.
8. **Reporting period (`accounting_date`) verification**: Verify query predicate passes UTC month bounds on `COALESCE(accounting_date, timestamp)`.
9. **Atomic write & authorization**: Verify `putBudgetMonth` executes inside `sequelize.transaction`, rolls back if any category is missing, owned by another user (`404`), or inactive (`400`), and verifies `deleteBudgetCategory` uses transaction and returns `404` when absent without touching transactions/accounts.
10. **Non-blocking audit logs & import compatibility**: Verify `getBudgetSummary` still succeeds if audit logging rejects, and run full backend test suite (`npm --prefix backend test`) + ESLint + frontend `tsc --noEmit` / `npm --prefix frontend run build` compatibility check.

### 11. Risks / Trade-offs

- **Existing test assertions encode buggy behavior** -> Update `backend/tests/budgets.test.js` explicitly to assert corrected independent totals (`totals.budget_minor = 50000`, `totals.spent_minor = 23000`, `savings.actual_minor = 15000`, mirror excluded at category level) and verify existing frontend code adapts cleanly.
- **External Frankfurter API failure on uncached FX rates** -> Memoizing per request cuts calls significantly, and using `tx.amount_base_minor` directly whenever `tx.base_currency === periodCurrency` avoids unnecessary FX calls altogether; if uncached foreign conversion fails (`502`), behavior remains explicit rather than silently corrupting cross-currency sums.
- **Concurrent `BudgetPeriod.findOrCreate` race on first write to a month** -> Inside `sequelize.transaction`, handle PostgreSQL unique constraint collision (`SequelizeUniqueConstraintError` on `(user_id, yyyy_mm)`) by re-reading the created `BudgetPeriod` or running find-or-create cleanly inside retry/savepoint so concurrent first-time requests don't failspuriously.
- **Mocking `sequelize.transaction` in unit tests** -> Use `sequelize.transaction` cleanly in `budget.service.js` and mock `sequelize.transaction` in `budgets.test.js` consistently with existing `tests/transactions.test.js` patterns.

### 12. Phase 1 Acceptance Criteria

1. `GET /api/v1/budgets/month/:yyyyMm/summary` returns independent `sections.expense`, `sections.income`, and `sections.savings` totals with zero cross-type mixing.
2. Unbudgeted expenses are included in `sections.expense.actual_minor` and deducted from `sections.expense.remaining_minor`, exposed via `unbudgeted_actual_minor` & `unbudgeted.expense_categories`, without contaminating budgeted category rows.
3. Internal transfer mirror legs (`metadata.transfer_leg === "mirror"`) are excluded from both category `actual_minor`/`spent_minor` and `sections.savings.actual_minor`.
4. Months without a `BudgetPeriod` row aggregate actual transactions cleanly using resolved base currency instead of returning empty zeros.
5. `totals.*` (`budget_minor`, `spent_minor`, `savings_minor`, `remaining_minor`, `currency_code`) and `summaries[]` preserve backward-compatible field names while reflecting accurate expense & savings semantics.
6. `PUT /api/v1/budgets/month/:yyyyMm` rejects duplicate `category_id` (`400`), inactive categories (`400`), unauthorized categories (`404`), and rolls back atomically on partial failure.
7. `DELETE /api/v1/budgets/month/:yyyyMm/category/:categoryId` executes inside a transaction, enforces ownership, and leaves historical transactions and account balances intact.
8. Read-path audit logging failures do not cause `getBudgetSummary` or `getBudgetMonth` to fail.
9. All backend unit tests (`npm --prefix backend test`), backend lint (`npm --prefix backend run lint`), and frontend typecheck/build (`npm --prefix frontend run build`) pass after implementation.

### 13. Explicit Exclusions (Phases 2 & 3 Scope)

Explicitly out of scope for Phase 1 implementation:
- Any React component, Tailwind/CSS Glass surface, layout, hero card, inspector, bottom sheet, or modal changes (`BudgetsPage.tsx`, `BudgetMetricsGrid.tsx`, `BudgetChartsSection.tsx`, `BudgetCategoryTable.tsx`, `CreateBudgetModal.tsx`).
- Interactive daily vs cumulative Spending Pace chart (`dailySeries`) and SVG curve endpoints.
- Prior-month historical comparison (`previousMonth` expense delta / MoM footer).
- Category insights generation (`Things worth a look` banners & deep filters).
- Category/unbudgeted transaction drill-down list in summary payloads.

### 14. Budgets v2 Mockup-to-API Data Mapping

Derived directly from `design/budget page/pocketpal-budgets-liquid-glass-v2.html` (DOM & script lines `1275-1435`):

| UI Element | Mockup Source | Category Types | Required Formula / Rule | Phase 1 API Source | Phase Status |
| --- | --- | --- | --- | --- | --- |
| Hero Card: Expense budget remaining & utilization bar | `renderOverview` (`#overview .hero-card`, lines `1318-1324`) | `expense` | `remaining = expense.planned - expense.actual` (all budgeted + unbudgeted expenses); `used% = rate(expense.actual, expense.planned)`; warning `>=85%`, over `>100%`; clickable unbudgeted annotation when `unbudgeted > 0` | `sections.expense.remaining_minor`, `sections.expense.planned_minor`, `sections.expense.actual_minor`, `sections.expense.unbudgeted_actual_minor`, `sections.expense.utilization_percent` | **Covered in Phase 1** (API data ready) / **Phase 2 UI** |
| Overview Card 2: Expense budget | `renderOverview` (line `1325`) | `expense` | Sum of planned `expense` category budgets & count of planned expense categories | `sections.expense.planned_minor`, `sections.expense.planned_category_count` | **Covered in Phase 1** (API data ready) / **Phase 2 UI** |
| Overview Card 3: Total expenses | `renderOverview` (line `1326`) | `expense` | Total actual expense transactions across budgeted + unbudgeted expense categories | `sections.expense.actual_minor` (`totals.spent_minor`) | **Covered in Phase 1** (API data ready) / **Phase 2 UI** |
| Overview Card 4: Savings target & saved foot | `renderOverview` (line `1327`) | `savings` | Planned savings target vs actual primary savings contributed (never deducted from expenses) | `sections.savings.planned_minor`, `sections.savings.actual_minor` | **Covered in Phase 1** (API data ready) / **Phase 2 UI** |
| Analytics Panel 1: Budget vs actual / Target vs actual | `renderBar` (`#bar-chart`, lines `1332-1336`) | `expense` \| `income` \| `savings` | Switchable per type; sorts top categories by `planned` or `utilization%`; bar fill uses `actual / planned`, distinct colors for `near` (`>=85%`), `over` (`>100%`), `savings` | `summaries[]` filtered by `category_type` (`amount_minor`, `actual_minor`, `utilization_percent`) | **Covered in Phase 1** (API data ready) / **Phase 2 UI** |
| Analytics Panel 2: Spending pace / Income progress / Savings progress | `renderPace` (`#pace-chart`, lines `1337-1346`) | `expense` \| `income` \| `savings` | Daily or cumulative actual series vs even linear daily/monthly plan curve across days `1..N` of selected month (`expense` includes unbudgeted) | **Not in Phase 1 `/summary`** (requires per-day buckets) | **Phase 3 Backend Extension + UI** |
| Analytics Panel 3: Budget allocation donut & top-5 + Others | `renderAllocation`, `allocationData` (lines `1347-1353`) | `expense` \| `income` \| `savings` | Top 5 planned budgets descending + aggregated `Others` remainder vs `sections.<type>.planned_minor` | `summaries[]` filtered by `category_type` + `sections.<type>.planned_minor` | **Covered in Phase 1** (API data ready) / **Phase 2 UI** |
| Analytics Panel 4: Things worth a look + MoM footer | `renderInsights` (`#insight-list`, lines `1354-1362`) | `expense` | Counts categories `over` (`>100%`), `near` (`85%–100%`), `unbudgeted` expense total, and `% expense change` vs prior month (`yyyyMm - 1`) | Category `utilization_percent` & `unbudgeted` covered in Phase 1; prior-month MoM total is **not** in single-month Phase 1 `/summary` | **Phase 2 UI (health counts) / Phase 3 Backend Extension (MoM & server insights)** |
| Category Table / iPhone Feed / iPad Inspector | `renderTable`, `renderInspector` (lines `1363-1377`) | `all` \| `expense` \| `income` \| `savings` | Search, sort (`category`, `planned`, `actual`, `remaining`, `utilization`), status filters (`on`, `near`, `over`, `met`), row remaining (`budget - actual`), row actions (`detail`, `edit`, `clone`, `delete`) | `summaries[]` (`category_id`, `category`, `category_type`, `amount_minor`, `actual_minor`, `remaining_minor`, `utilization_percent`); existing `PUT` / `DELETE` endpoints | **Covered in Phase 1** (API data ready) / **Phase 2 UI** |
| Unbudgeted Spending Sheet | `openUnbudgeted`, `renderUnbudgeted` (lines `1430-1431`) | `expense` | Total unbudgeted expense + unbudgeted category/transaction activity list | `sections.expense.unbudgeted_actual_minor` & `unbudgeted.expense_categories` in Phase 1; transaction list in Phase 3 | **Summary in Phase 1 / Drill-down in Phase 3** |
| Category Detail Sheet + Sample Activity List | `renderDetail` (lines `1425-1429`) | `expense` \| `income` \| `savings` | Selected category metrics + sorted recent transactions for that category & month (or link to Transactions page) | Category metrics in `summaries[]`; transaction drill-down via `/transactions` query or Phase 3 endpoint | **Metrics in Phase 1 / Drill-down in Phase 3** |
| Create / Edit / Clone / Copy Month / Delete Modals | `renderForm`, `renderCopy`, `confirmDelete` (lines `1408-1432`) | `expense` \| `income` \| `savings` | Multi-row batch create (up to 12/batch), duplicate-category prevention, edit target without altering txns, clone single row, copy month with `skip`/`replace` policy, delete retaining historical txns | Existing `PUT /budgets/month/:yyyyMm`, `GET /budgets/month/:yyyyMm`, `DELETE /budgets/month/:yyyyMm/category/:categoryId` | **Covered in Phase 1** (hardened atomically) / **Phase 2 UI** |

### 15. Phase 2 and Phase 3 Data Dependencies

- **Ready Immediately for Phase 2 (Liquid Glass v2 Core UI)**:
  - Overview hero card & 3 secondary KPI cards (`sections.expense`, `sections.savings`).
  - Budget vs actual bar chart & Budget allocation donut across `expense`, `income`, and `savings`.
  - Category budgets table, responsive tablet inspector, mobile feed cards, client-side health status classification (`85%` / `>100%`), sorting, searching, and atomic Create/Edit/Clone/Copy/Delete flows.
  - Unbudgeted spending summary banner and unbudgeted category totals (`unbudgeted.expense_categories`).
- **Required Phase 3 Backend Additions / Reuse Decisions**:
  1. **Spending Pace Time Series (`dailySeries`)**: Add either an additive query flag (e.g. `GET /api/v1/budgets/month/:yyyyMm/summary?include_daily=true`) or dedicated endpoint `GET /api/v1/budgets/month/:yyyyMm/analytics` returning day-indexed (`1..daysInMonth`) normalized actual totals per type (`expense`, `income`, `savings`) using effective `COALESCE(accounting_date, timestamp)` in period currency (keeping `GET .../summary` fast by default).
  2. **Historical MoM Expense Comparison**: Expose `previous_month` actual expense total (`actual_minor`, `currency_code`, `yyyy_mm`) via the analytics endpoint/query flag or a secondary Phase 3 call to prior `yyyyMm` summary so `Things worth a look` computes accurate MoM deltas without bloating Phase 1 summary reads.
  3. **Category & Unbudgeted Transaction Drill-Down**: Reuse `GET /api/v1/transactions?category_id=...&date_from=...&date_to=...` (extending `GET /transactions` to support multi-`category_id` or `unbudgeted_for_month` filter if needed in Phase 3) so the Detail Sheet and Unbudgeted Sheet render live paginated transactions matching budget month boundaries without overloading `/budgets/month/:yyyyMm/summary`.
