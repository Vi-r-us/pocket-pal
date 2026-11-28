---
trigger: model_decision
description: Apply when changing PocketPal transactions, accounts, balances, savings, amortization, budgets, goals, currencies, FX rates, accounting dates, or financial database operations.
---

# PocketPal Financial Integrity

Follow the Financial Integrity contract in `AGENTS.md` and verify every invariant before editing financial logic:

1. Trace the full financial data flow end-to-end (controllers, services, utilities like `accountBalance.js` / `savingsTransaction.js` / `amortizationTransaction.js` / `fx.service.js`, models, API responses, and frontend consumers).
2. Preserve existing sign, balance, and transfer conventions.
3. Verify amount precision, rounding, and currency/FX handling.
4. Check create, edit, delete, transfer, amortization, and related record side effects atomically (`sequelize.transaction(...)`).
5. Verify `accounting_date` attribution and timezone behavior.
6. Enforce ownership scoping (`req.user.user_id`) so users can only access or mutate their own financial records.
7. Add or update regression tests covering affected financial invariants, and check migration compatibility and rollback safety.
8. Never execute destructive operations against real or production financial data without explicit approval.

Do not replace existing financial business rules based on assumptions; inspect the implementation and clarify any unclear invariant before changing it.
