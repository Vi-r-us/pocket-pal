# Tasks

## 1. Group A — Financial aggregation and API correctness

- [x] 1.1 Refactor `getBudgetSummary` transaction querying and type normalization in `backend/src/services/budget.service.js` to normalize `tx.type` via `TRANSACTION_TYPE_NORMALIZATION_MAP`, enforce `COALESCE(accounting_date, timestamp)` UTC month filtering, include transactions even when no `BudgetPeriod` exists using `resolveBaseCurrencyForBudget`, and exclude `metadata.transfer_leg === "mirror"` contributions in both category and section totals; verify via unit tests covering empty-period actuals, `deposit`/`withdrawal` aliases, and savings mirror exclusion.
- [x] 1.2 Implement memoized per-request FX conversion and currency `minor_unit` caching in `backend/src/services/budget.service.js` so identical `(base_currency, targetCurrency, asOfDate)` lookups run once per summary request (bypassing FX calls when currencies match and clamping future `"period_end"` lookup dates to today UTC); verify via mock FX call-count assertions in `backend/tests/budgets.test.js`.
- [x] 1.3 Compute independent `sections` (`expense`, `income`, `savings`) and `unbudgeted.expense_categories` aggregation alongside backward-compatible `summaries[]` (including `category_type`, `actual_minor`, `spent_minor`, `remaining_minor`, `utilization_percent`) and corrected `totals.*` (`budget_minor` = expense planned, `spent_minor` = total expenses including unbudgeted, `remaining_minor` = expense remaining, `savings_minor` = primary savings actuals) in `backend/src/services/budget.service.js`; verify all section totals and legacy compatibility mappings via unit tests in `backend/tests/budgets.test.js`.
- [x] 1.4 Isolate non-critical `createLog` calls in `getBudgetSummary` and `getBudgetMonth` behind `userId` guard and safe non-throwing error handling in `backend/src/services/budget.service.js`, and optionally extend additive TypeScript interfaces in `frontend/src/features/budgets/types.ts` without modifying UI components; verify via fault-injection log-failure tests and `npm --prefix frontend run build`.

## 2. Group B — Data integrity and security

- [x] 2.1 Update `backend/src/validators/budget.validation.js` (and `backend/src/controllers/budget.controller.js` parameter checks if needed) to reject duplicate `category_id` values inside `categoryBudgets`, empty arrays, negative or non-integer `amount_minor`, and invalid `:yyyyMm` / `:categoryId` parameters with HTTP `400`; verify with validator and controller unit assertions in `backend/tests/budgets.test.js`.
- [x] 2.2 Refactor `putBudgetMonth` and `deleteBudgetCategory` in `backend/src/services/budget.service.js` to execute inside `sequelize.transaction(...)`, batch-validate category ownership (`user_id IS NULL OR user_id = userId`, returning `404` on foreign/missing categories) and active status (`is_active = true`, returning `400` on inactive categories), handle concurrent `BudgetPeriod` creation cleanly, and verify no `Transaction` or `Account` rows are mutated; confirm `backend/src/services/import.service.js` (`commitBudgets`) remains compatible and add rollback/ownership tests in `backend/tests/budgets.test.js`.

## 3. Group C — Regression tests and verification

- [x] 3.1 Run the full isolated backend unit test suite (`npm --prefix backend test`) and backend linter (`npm --prefix backend run lint`) after all Group A and Group B changes and confirm zero failures or warnings.
- [x] 3.2 Run frontend typecheck and production build (`npm --prefix frontend run build`) plus `tests/budgets.test.js` scenario checklist against existing Phase 1 acceptance criteria (independent Expense/Income/Savings totals, unbudgeted expenses, mirror exclusion, empty-period summary, atomic rollback, and v1 consumer compatibility) to confirm zero regressions.

## Workflow follow-up

- Obtain product-owner approval on this Phase 1 specification and design (including any optional confirmation on `amount_minor = 0` allowance and symmetrical unbudgeted `income`/`savings` actuals) before running `openspec-apply-change`.
- Proceed to Budgets v2 Phase 2 (`Liquid Glass v2 UI`) and Phase 3 (`Spending Pace`, `MoM comparison`, and transaction drill-down) only after Phase 1 foundation is verified and archived.
