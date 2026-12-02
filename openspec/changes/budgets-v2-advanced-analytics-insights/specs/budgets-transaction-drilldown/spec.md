# Spec Delta

## Purpose

Enables server-paginated, ownership-verified, FX-normalized transaction drill-down for individual category budgets and unbudgeted monthly expenses inside responsive Liquid Glass detail sheets, plus direct deep-linking to the Transactions page.

## ADDED Requirements

### Requirement: Category budget transaction drill-down enforces ownership, accounting-date bounds, and pagination
`GET /api/v1/budgets/month/:yyyyMm/category/:categoryId/transactions` SHALL return server-paginated transactions belonging to the authenticated user for the validated category and UTC `COALESCE(accounting_date, timestamp)` month bounds, using Phase 1 FX conversion and primary-only savings rules.

#### Scenario: Category transactions reconcile with budgeted category actuals
- **WHEN** an authenticated user requests page 1 (`limit = 10`) for a budgeted expense, income, or savings category with transactions in `YYYYMM`
- **THEN** the response includes category/budget metadata, sorted transactions with effective date, account info, original minor amount/currency, and summary-currency converted amount whose unpaginated total matches the category's Phase 1 `actual_minor`

#### Scenario: Internal savings mirror legs are omitted from savings category drill-down
- **WHEN** a savings category includes an internal transfer pair (`primary` + `mirror`) in `YYYYMM`
- **THEN** the drill-down lists only the primary savings transaction and omits the `metadata.transfer_leg = "mirror"` transaction

#### Scenario: Foreign or unknown category ID returns 404 without data leakage
- **WHEN** a user requests transactions for another user's private `categoryId` or a nonexistent `categoryId`
- **THEN** the endpoint rejects the request with `404` without revealing foreign records or categories

### Requirement: Unbudgeted spending drill-down lists unbudgeted monthly expenses accurately
`GET /api/v1/budgets/month/:yyyyMm/unbudgeted/transactions` SHALL return server-paginated normalized expense transactions in categories without a monthly budget in `YYYYMM`, matching Phase 1 `unbudgeted.expense_minor` and `unbudgeted.expense_categories`.

#### Scenario: Deleted or unbudgeted category expenses appear in unbudgeted drill-down
- **WHEN** a month has `12000` spent in an unbudgeted expense category alongside budgeted expense categories
- **THEN** the unbudgeted endpoint returns `unbudgeted_total_minor = 12000`, category breakdown metadata, and paginated transactions solely from unbudgeted expense categories

### Requirement: Responsive category detail and unbudgeted sheets support edit, clone, delete, pagination, and deep linking
The `BudgetCategoryDetailSheet` and `UnbudgetedSpendingSheet` SHALL adapt across desktop (`Dialog` / wide side `Sheet`), iPad (`Sheet`), and iPhone (bottom `Sheet`), integrating Edit/Clone/Delete actions, loading/empty/error states, pagination, and a filtered link to `TransactionsPage`.

#### Scenario: Opening category details from table row, horizontal bar, allocation slice, or iPad inspector
- **WHEN** a user clicks a table row, `BudgetVsActualCard` category bar, `CategoryBreakdownChartCard` category slice, or `Open category details` in `BudgetCategoryInspector`
- **THEN** `BudgetCategoryDetailSheet` opens with remaining/to-target summary, planned/actual/progress metrics, Edit/Clone/Delete actions, and paginated category transactions fetched for that month and category

#### Scenario: Clicking View in Transactions navigates with active category and month filters
- **WHEN** a user clicks `View in Transactions` inside `BudgetCategoryDetailSheet`
- **THEN** the app navigates to `/transactions` with URL query parameters (`category_id`, `type`, `date_from`, `date_to`) that pre-populate `TransactionsPage` filters without altering default `/transactions` behavior when parameters are omitted
