# Tasks

## 1. Group A — Billing models, migrations and API foundations

- [x] 1.1 Verify prerequisite Phase 2 migration (`20261203000000-add-credit-card-repayments-and-idempotency.cjs`) status on target PostgreSQL databases and add the Phase 3 migration (`credit_card_statements` + `credit_card_statement_allocations` tables, constraints, indexes, reversible `down`); verify structural migration checks pass in `backend/tests/migrations.test.js`.
- [x] 1.2 Add Sequelize models `creditCardStatement.model.js` and `creditCardStatementAllocation.model.js`, register associations in `backend/src/models/index.js`, `account.model.js`, and `transaction.model.js`, and verify model initialization and constraint validations via unit tests.
- [x] 1.3 Add Joi validators (`backend/src/validators/creditCardBilling.validation.js` and extended `account.validation.js`) enforcing date ordering (`period_start <= period_end <= statement_date <= due_date`), non-negative integer minor amounts, `minimum_due_minor <= billed_amount_minor`, and strict single-currency analytics params; verify boundary validation tests pass.
- [x] 1.4 Wire authenticated Phase 3 routes and controller handlers under `/api/v1/accounts` (`statements`, `statements/preview-check`, `statements/:statementId`, `billing-overview`, `analytics/spending-vs-repayment`, `analytics/balance-history`, and extended `credit-summary`/`repayments`); verify route auth and 400/404/409 handling tests pass.

## 2. Group B — Statement lifecycle and repayment allocation

- [x] 2.1 Implement pure billing calculation helpers in `backend/src/utils/creditCardBilling.js` (per-statement paid/remaining/minimum-remaining/status derivation, `COALESCE(accounting_date, DATE(timestamp))` cycle reconciliation discrepancy checks, clamped unbilled activity, and deterministic insights); verify pure unit tests cover Nov–Dec split, refunds, fees, and overpayment credit.
- [x] 2.2 Implement `backend/src/services/creditCardBilling.service.js` for balance-neutral statement CRUD, row-locked overlap prevention (`409`), safe edit guard (`billed_amount_minor >= allocated`), and atomic statement deletion leaving ledger balances/transactions untouched; verify service unit tests pass with bit-identical `accounts.balance_minor`.
- [x] 2.3 Integrate `allocateRepaymentToStatements` into `backend/src/services/creditCard.service.js` (`auto_oldest` default, optional `statement` target, `unallocated` mode under `LOCK.UPDATE`) and atomic allocation cleanup into `backend/src/services/transaction.service.js` (`deleteTransaction` and `bulkDeleteTransactions`); verify multi-statement carry-forward, partial/minimum due, excess unbilled reduction, and repayment reversal tests pass.
- [x] 2.4 Extend `fetchCreditCardSummary` in `backend/src/services/account.service.js` and add `getPortfolioBillingOverview` for currency-scoped upcoming dues, planned cash commitments (`bank`/`savings` vs open statements), and deterministic insights; verify multi-currency isolation tests pass without mixing raw minor units.

## 3. Group C — Credit Card Center, upcoming dues and statement UI

- [x] 3.1 Extend TypeScript types (`frontend/src/types/account.ts`), billing API client (`frontend/src/features/accounts/api/billing.ts`), and pure formatting/allocation-preview helpers (`frontend/src/features/accounts/utils/billing.ts`); verify `npm run typecheck` and pure billing helper tests pass.
- [x] 3.2 Build `UpcomingDuesRibbon.tsx` and `BillingInsightsStrip.tsx` matching `design/account page/pocketpal-accounts-liquid-glass-v2.html` (`#due-ribbon`, deterministic insight badges, Privacy Mode masking, `View bill` and `Pay card` CTAs) and mount in `AccountsPage.tsx`; verify unit/component rendering and hidden empty states.
- [x] 3.3 Upgrade `CreditCardCenter.tsx` with the `.credit-bill-panel` (latest statement status, remaining/billed/paid/minimum/due-date rows, cycle discrepancy indicator, `Statement history` and `Record statement` buttons) and `.credit-commitment` planned commitments strip (strictly non-mutating); verify component tests and both statement-present and zero-statement states.
- [x] 3.4 Build `AccountBillsTab.tsx`, `RecordStatementSheet.tsx` (with live cycle ledger comparison preview that permits mismatches transparently), and `StatementDetailSheet.tsx` (with linked allocations, discrepancy note, `Pay statement`, `Edit`, `Delete`), and add conditional `Bills` tab to `AccountInspectorSheet.tsx` for `credit_card` accounts only; verify drawer workflows and `non-card omits Bills` tests.
- [x] 3.5 Upgrade `PayCardSheet.tsx` with statement-aware presets (`Statement due`, `Minimum due`, `Total debt`, `Custom`), disabled-preset helper copy, and live post-payment statement allocation preview; verify `PayCardSheet` preset and submission tests pass.

## 4. Group D — Spending/cash-movement analytics and balance history

- [x] 4.1 Implement `backend/src/services/accountAnalytics.service.js` to compute currency-scoped monthly `Spending ≠ repayment` buckets (`purchases_minor`, `refunds_minor`, `net_spending_minor`, `repayments_minor`, `variance_minor`) and ledger-reconstructed Balance History series (`1m`, `3m`, `6m`, `1y`, `all`) from `opening_balance_minor` + `getBalanceDeltaFromTransaction` (with drift detection and zero fabricated points); verify backend analytics unit tests cover Nov–Dec split, same-month netting, and multi-currency scoping.
- [x] 4.2 Add `frontend/src/features/accounts/api/analytics.ts` and build `MonthlyCardFlowSection.tsx` (`#monthly-flow` with `3M`/`6M`/`12M` window toggle, dual-bar monthly comparison, selected-month detail card, and `Explore in Transactions` navigation) reusing PocketPal chart/Liquid Glass tokens; verify component tests and privacy masking pass.
- [x] 4.3 Build `BalanceHistoryCard.tsx` (`#history-panel` with Portfolio vs individual account switcher, currency switcher for multi-currency portfolios, `1M`/`3M`/`6M`/`1Y`/`All` range buttons, Recharts chart via `ChartContainer`/`ChartTooltip`, interactive point readout, and honest partial/drift/empty history messaging) and integrate analytics section into `AccountsPage.tsx`; verify component tests, `typecheck`, and `npm run build` pass.

## 5. Group E — Financial regression tests, responsive QA and verification

- [x] 5.1 Run full Phase 3 financial regression scenarios across backend tests covering Nov–Dec billing cycles, same-month purchase+repayment, multi-statement carry-forward, partial & minimum-due satisfaction, overpayments, purchase edit/delete discrepancy updates, repayment deletion allocation reversal, and Phase 1/2/Budgets non-regression; verify `npm test` and `npm run lint` pass with zero failures/warnings.
- [x] 5.2 Verify end-to-end live database migration + authenticated runtime QA (after Product Owner migration approval and Phase 2 migration verification) across Desktop, iPad, and iPhone viewports in both `Midnight Emerald` (Dark) and `Frosted Pearl` (Light) themes with Privacy Mode enabled and disabled; verify `frontend` `npm run typecheck`, `npm test`, and `npm run build` pass cleanly.

## Workflow follow-up

- Obtain Product Owner approval on this OpenSpec Phase 3 proposal (`accounts-v2-phase3-billing-analytics`) and the Phase 2/Phase 3 PostgreSQL schema migrations before modifying application code or running migrations.
- Confirm Phase 2 migration `20261203000000-add-credit-card-repayments-and-idempotency.cjs` is applied on target Postgres databases before applying Phase 3's billing migration.
- Complete implementation via `openspec-apply-change`, run regression verification (`openspec-verify-change`), and archive completed OpenSpec changes (`accounts-v2-phase1-foundation`, `accounts-v2-phase2-credit-card-engine`, `accounts-v2-phase3-billing-analytics`) after Product Owner acceptance.
