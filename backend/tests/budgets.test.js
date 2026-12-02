import "./helpers/testEnv.js";
import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import { Op } from "sequelize";
import { sequelize } from "../src/db/sequelize.js";
import {
  Account,
  Budget,
  BudgetPeriod,
  Category,
  Currency,
  FXRate,
  Log,
  Transaction,
  User,
} from "../src/models/index.js";
import {
  deleteBudgetCategory,
  getBudgetMonth,
  getBudgetSummary,
  putBudgetMonth,
} from "../src/services/budget.service.js";
import {
  deleteBudgetCategory as deleteBudgetCategoryController,
  getBudgetMonth as getBudgetMonthController,
  getBudgetSummary as getBudgetSummaryController,
  putBudgetMonth as putBudgetMonthController,
} from "../src/controllers/budget.controller.js";
import {
  validateCategoryIdParam,
  validatePutBudget,
  validateYyyyMmParam,
} from "../src/validators/budget.validation.js";
import {
  buildAllocateMetadata,
  buildExternalTransferMetadata,
  buildMirrorTransferMetadata,
  buildPrimaryTransferMetadata,
} from "../src/utils/savingsTransaction.js";

function invokeController(controller, req) {
  return new Promise((resolve, reject) => {
    const res = {
      statusCode: null,
      body: null,
      status(code) {
        this.statusCode = code;
        return this;
      },
      json(payload) {
        this.body = payload;
        resolve(this);
        return this;
      },
    };
    Promise.resolve(
      controller(req, res, (err) => {
        if (err) reject(err);
      })
    ).catch(reject);
  });
}

describe("budget Phase 1 financial foundation & write integrity", () => {
  afterEach(() => {
    mock.restoreAll();
  });

  it("validates YYYYMM, categoryId, positive amounts, non-integers, and duplicate category_id payloads", () => {
    assert.equal(validateYyyyMmParam("202607").error, undefined);
    assert.ok(validateYyyyMmParam("202613").error);
    assert.ok(validateYyyyMmParam("20267").error);

    assert.equal(validateCategoryIdParam("12").error, undefined);
    assert.equal(validateCategoryIdParam("12").value, 12);
    assert.ok(validateCategoryIdParam("0").error);
    assert.ok(validateCategoryIdParam("-5").error);
    assert.ok(validateCategoryIdParam("1.5").error);
    assert.ok(validateCategoryIdParam("abc").error);

    assert.equal(
      validatePutBudget({
        categoryBudgets: [
          { category_id: 1, amount_minor: 50000 },
          { category_id: 2, amount_minor: 0 },
        ],
      }).error,
      undefined
    );
    assert.ok(validatePutBudget({ categoryBudgets: [] }).error);
    assert.ok(validatePutBudget({ categoryBudgets: [{ category_id: 1, amount_minor: -1 }] }).error);
    assert.ok(validatePutBudget({ categoryBudgets: [{ category_id: 1, amount_minor: 12.5 }] }).error);

    const dup = validatePutBudget({
      categoryBudgets: [
        { category_id: 4, amount_minor: 10000 },
        { category_id: 4, amount_minor: 20000 },
      ],
    });
    assert.ok(dup.error);
    assert.match(dup.error.message, /Duplicate category_id/);
  });

  it("handles completely empty months with no BudgetPeriod, currency, accounts, or transactions", async () => {
    mock.method(Log, "create", async () => ({}));
    mock.method(BudgetPeriod, "findOne", async () => null);
    mock.method(Transaction, "findAll", async () => []);
    mock.method(User, "findByPk", async () => ({ user_id: 1, base_currency: null }));
    mock.method(Account, "findOne", async () => null);

    const summary = await getBudgetSummary(1, 202607);
    assert.equal(summary.yyyy_mm, 202607);
    assert.equal(summary.has_budget_period, false);
    assert.equal(summary.currency_code, null);
    assert.deepEqual(summary.summaries, []);
    assert.deepEqual(summary.unbudgeted, { expense_minor: 0, expense_categories: [] });
    assert.deepEqual(summary.sections.expense, {
      planned_minor: 0,
      actual_minor: 0,
      budgeted_actual_minor: 0,
      unbudgeted_actual_minor: 0,
      remaining_minor: 0,
      utilization_percent: 0,
      planned_category_count: 0,
      unbudgeted_category_count: 0,
    });
    assert.deepEqual(summary.totals, {
      budget_minor: 0,
      spent_minor: 0,
      unbudgeted_spent_minor: 0,
      savings_minor: 0,
      remaining_minor: 0,
      currency_code: null,
    });
  });

  it("aggregates actual expenses, income, and primary savings when no BudgetPeriod exists", async () => {
    mock.method(Log, "create", async () => ({}));
    mock.method(BudgetPeriod, "findOne", async () => null);
    mock.method(User, "findByPk", async () => ({ user_id: 1, base_currency: "INR" }));
    mock.method(Currency, "findByPk", async (code) => ({ code, minor_unit: 2 }));
    mock.method(Category, "findAll", async () => [
      { category_id: 9, name: "Dining", type: "expense", icon_key: "utensils" },
      { category_id: 10, name: "Misc", type: "expense", icon_key: "wallet" },
    ]);
    mock.method(Transaction, "findAll", async () => [
      { category_id: 9, base_currency: "INR", amount_base_minor: 12000, type: "expense", metadata: null },
      { category_id: 10, base_currency: "INR", amount_base_minor: 6000, type: "withdrawal", metadata: null },
      { category_id: 11, base_currency: "INR", amount_base_minor: 50000, type: "deposit", metadata: null },
      {
        category_id: 12,
        base_currency: "INR",
        amount_base_minor: 10000,
        type: "savings",
        metadata: buildPrimaryTransferMetadata({ transferGroupId: "g1", destinationAccountId: 2 }),
      },
      {
        category_id: 12,
        base_currency: "INR",
        amount_base_minor: 10000,
        type: "savings",
        metadata: buildMirrorTransferMetadata({ transferGroupId: "g1", primaryTransactionId: 5 }),
      },
    ]);

    const summary = await getBudgetSummary(1, 202607);
    assert.equal(summary.has_budget_period, false);
    assert.equal(summary.currency_code, "INR");
    assert.deepEqual(summary.summaries, []);
    assert.equal(summary.sections.expense.planned_minor, 0);
    assert.equal(summary.sections.expense.actual_minor, 18000);
    assert.equal(summary.sections.expense.unbudgeted_actual_minor, 18000);
    assert.equal(summary.sections.expense.remaining_minor, -18000);
    assert.equal(summary.sections.income.actual_minor, 50000);
    assert.equal(summary.sections.savings.actual_minor, 10000);
    assert.equal(summary.unbudgeted.expense_minor, 18000);
    assert.equal(summary.unbudgeted.expense_categories.length, 2);
    assert.equal(summary.unbudgeted.expense_categories[0].category.name, "Dining");
    assert.equal(summary.unbudgeted.expense_categories[0].actual_minor, 12000);
    assert.equal(summary.totals.budget_minor, 0);
    assert.equal(summary.totals.spent_minor, 18000);
    assert.equal(summary.totals.unbudgeted_spent_minor, 18000);
    assert.equal(summary.totals.savings_minor, 10000);
    assert.equal(summary.totals.remaining_minor, -18000);
  });

  it("keeps expense, income, and savings sections independent and reconciles unbudgeted + FX + mirror exclusion", async () => {
    mock.method(Log, "create", async () => ({}));
    mock.method(BudgetPeriod, "findOne", async () => ({
      budget_period_id: 10,
      currency_code: "USD",
      budgets: [
        {
          budget_id: 1,
          category_id: 5,
          amount_minor: 50000,
          category: { category_id: 5, name: "Groceries", type: "expense", icon_key: "shopping-cart" },
        },
        {
          budget_id: 2,
          category_id: 6,
          amount_minor: 0,
          category: { category_id: 6, name: "Zero Cap", type: "expense", icon_key: "wallet" },
        },
        {
          budget_id: 3,
          category_id: 7,
          amount_minor: 100000,
          category: { category_id: 7, name: "Salary", type: "income", icon_key: "briefcase" },
        },
        {
          budget_id: 4,
          category_id: 8,
          amount_minor: 30000,
          category: { category_id: 8, name: "Emergency Fund", type: "savings", icon_key: "piggy-bank" },
        },
      ],
    }));
    mock.method(Currency, "findByPk", async (code) => ({
      code,
      minor_unit: code === "JPY" ? 0 : 2,
    }));
    const fxCalls = [];
    mock.method(FXRate, "findOne", async ({ where }) => {
      fxCalls.push(`${where.base_currency}->${where.target_currency}@${where.as_of_date}`);
      if (where.base_currency === "EUR" && where.target_currency === "USD") {
        return { fx_rate_id: 2, rate: 1.1 };
      }
      if (where.base_currency === "JPY" && where.target_currency === "USD") {
        return { fx_rate_id: 3, rate: 0.007 };
      }
      return { fx_rate_id: 1, rate: 1 };
    });
    mock.method(Category, "findAll", async () => [
      { category_id: 9, name: "Dining Out", type: "expense", icon_key: "utensils" },
    ]);

    let capturedWhere = null;
    mock.method(Transaction, "findAll", async ({ where }) => {
      capturedWhere = where;
      return [
        { category_id: 5, base_currency: "USD", amount_base_minor: 12000, type: "expense", metadata: null },
        { category_id: 5, base_currency: "EUR", amount_base_minor: 10000, type: "expense", metadata: null },
        // Zero-budgeted category still receives actuals and negative remaining
        { category_id: 6, base_currency: "JPY", amount_base_minor: 10000, type: "expense", metadata: null }, // 10000 JPY * 0.007 * 100 = 7000 USD cents
        // Unbudgeted expense in EUR (should reuse memoized EUR->USD rate without extra FX call)
        { category_id: 9, base_currency: "EUR", amount_base_minor: 10000, type: "expense", metadata: null }, // 11000 USD cents
        // Income via legacy alias
        { category_id: 7, base_currency: "USD", amount_base_minor: 85000, type: "deposit", metadata: null },
        // Savings: primary + mirror (excluded) + allocate + external transfer
        {
          category_id: 8,
          base_currency: "USD",
          amount_base_minor: 15000,
          type: "savings",
          metadata: buildPrimaryTransferMetadata({ transferGroupId: "g1", destinationAccountId: 2 }),
        },
        {
          category_id: 8,
          base_currency: "USD",
          amount_base_minor: 15000,
          type: "savings",
          metadata: buildMirrorTransferMetadata({ transferGroupId: "g1", primaryTransactionId: 1 }),
        },
        {
          category_id: 8,
          base_currency: "USD",
          amount_base_minor: 5000,
          type: "savings",
          metadata: buildAllocateMetadata(),
        },
        {
          category_id: 8,
          base_currency: "USD",
          amount_base_minor: 2000,
          type: "savings",
          metadata: buildExternalTransferMetadata(),
        },
      ];
    });

    const result = await getBudgetSummary(1, 202607);

    // Verify reporting period query includes COALESCE(accounting_date, timestamp) and UTC month boundaries
    assert.ok(Array.isArray(capturedWhere[Op.and]));
    const dateCond = capturedWhere[Op.and][0];
    assert.deepEqual(dateCond.attribute.args.map((c) => c.col), ["accounting_date", "timestamp"]);
    const [startBound, endBound] = dateCond.logic[Op.between];
    assert.equal(startBound.toISOString(), "2026-07-01T00:00:00.000Z");
    assert.equal(endBound.toISOString(), "2026-07-31T23:59:59.999Z");

    // FX memoization: EUR->USD and JPY->USD looked up once each despite EUR used in budgeted + unbudgeted
    assert.deepEqual(fxCalls.sort(), ["EUR->USD@2026-07-31", "JPY->USD@2026-07-31"]);

    // Category rows
    const groceries = result.summaries.find((s) => s.category_id === 5);
    assert.equal(groceries.actual_minor, 23000);
    assert.equal(groceries.spent_minor, 23000);
    assert.equal(groceries.remaining_minor, 27000);
    assert.equal(groceries.utilization_percent, 46);

    const zeroCap = result.summaries.find((s) => s.category_id === 6);
    assert.equal(zeroCap.actual_minor, 7000);
    assert.equal(zeroCap.remaining_minor, -7000);
    assert.equal(zeroCap.utilization_percent, 0);

    const salary = result.summaries.find((s) => s.category_id === 7);
    assert.equal(salary.actual_minor, 85000);
    assert.equal(salary.remaining_minor, 15000);
    assert.equal(salary.utilization_percent, 85);

    const emergency = result.summaries.find((s) => s.category_id === 8);
    // Mirror leg excluded at category level: 15000 + 5000 + 2000 = 22000 (not 37000)
    assert.equal(emergency.actual_minor, 22000);
    assert.equal(emergency.spent_minor, 22000);
    assert.equal(emergency.remaining_minor, 8000);

    // Independent sections
    assert.deepEqual(result.sections.expense, {
      planned_minor: 50000,
      actual_minor: 41000, // 23000 + 7000 budgeted + 11000 unbudgeted
      budgeted_actual_minor: 30000,
      unbudgeted_actual_minor: 11000,
      remaining_minor: 9000,
      utilization_percent: 82,
      planned_category_count: 2,
      unbudgeted_category_count: 1,
    });
    assert.deepEqual(result.sections.income, {
      planned_minor: 100000,
      actual_minor: 85000,
      budgeted_actual_minor: 85000,
      unbudgeted_actual_minor: 0,
      remaining_minor: 15000,
      utilization_percent: 85,
      planned_category_count: 1,
      unbudgeted_category_count: 0,
    });
    assert.deepEqual(result.sections.savings, {
      planned_minor: 30000,
      actual_minor: 22000,
      budgeted_actual_minor: 22000,
      unbudgeted_actual_minor: 0,
      remaining_minor: 8000,
      utilization_percent: 73.33,
      planned_category_count: 1,
      unbudgeted_category_count: 0,
    });

    // Backward-compatible legacy totals
    assert.deepEqual(result.totals, {
      budget_minor: 50000,
      spent_minor: 41000,
      unbudgeted_spent_minor: 11000,
      savings_minor: 22000,
      remaining_minor: 9000,
      currency_code: "USD",
    });
  });

  it("does not fail budget reads when audit logging fails", async () => {
    mock.method(Log, "create", async () => {
      throw new Error("DB log table unavailable");
    });
    mock.method(BudgetPeriod, "findOne", async () => null);
    mock.method(Transaction, "findAll", async () => []);
    mock.method(User, "findByPk", async () => ({ user_id: 1, base_currency: "USD" }));
    mock.method(Currency, "findByPk", async (code) => ({ code, minor_unit: 2 }));

    const result = await getBudgetSummary(1, 202607);
    assert.equal(result.currency_code, "USD");
    assert.equal(result.yyyy_mm, 202607);
  });

  it("executes putBudgetMonth atomically inside sequelize.transaction, batches category checks, and logs after commit", async () => {
    const events = [];
    const txSentinel = { id: "tx-put-1" };
    let transactionIncrement = 0;

    mock.method(sequelize, "transaction", async (cb) => {
      events.push("tx:start");
      const res = await cb(txSentinel);
      events.push("tx:commit");
      return res;
    });
    mock.method(User, "findByPk", async () => ({ user_id: 5, base_currency: "USD" }));
    mock.method(Currency, "findByPk", async (code) => ({ code, minor_unit: 2 }));
    mock.method(Category, "findAll", async ({ transaction }) => {
      assert.equal(transaction, txSentinel);
      events.push("category:findAll");
      return [
        { category_id: 1, name: "Groceries", type: "expense", is_active: true },
        { category_id: 2, name: "Salary", type: "income", is_active: true },
      ];
    });
    mock.method(BudgetPeriod, "findOrCreate", async ({ transaction }) => {
      assert.equal(transaction, txSentinel);
      events.push("period:findOrCreate");
      return [{ budget_period_id: 99, currency_code: "USD", yyyy_mm: 202607 }, true];
    });
    mock.method(Budget, "upsert", async (row, { transaction }) => {
      assert.equal(transaction, txSentinel);
      events.push(`budget:upsert:${row.category_id}:${row.amount_minor}`);
      return [row, true];
    });
    mock.method(Log, "create", async (entry) => {
      events.push(`log:${entry.action}`);
      return entry;
    });
    // Ensure getBudgetMonth return call does not fail or touch Transaction/Account
    mock.method(BudgetPeriod, "findOne", async () => ({
      yyyy_mm: 202607,
      currency_code: "USD",
      budgets: [],
    }));
    mock.method(Transaction, "findAll", async () => {
      transactionIncrement += 1;
      return [];
    });

    const res = await putBudgetMonth(5, 202607, {
      categoryBudgets: [
        { category_id: 1, amount_minor: 30000 },
        { category_id: 2, amount_minor: 90000 },
      ],
    });
    assert.equal(res.currency_code, "USD");
    assert.equal(transactionIncrement, 0);
    assert.deepEqual(events, [
      "tx:start",
      "category:findAll",
      "period:findOrCreate",
      "budget:upsert:1:30000",
      "budget:upsert:2:90000",
      "tx:commit",
      "log:budget_set_success",
    ]);
  });

  it("rolls back putBudgetMonth on partial failure, unauthorized category, inactive category, or duplicate category_id", async () => {
    let rolledBack = false;
    mock.method(sequelize, "transaction", async (cb) => {
      try {
        return await cb({ id: "tx-fail" });
      } catch (err) {
        rolledBack = true;
        throw err;
      }
    });
    mock.method(User, "findByPk", async () => ({ user_id: 5, base_currency: "USD" }));
    mock.method(Currency, "findByPk", async (code) => ({ code, minor_unit: 2 }));
    mock.method(Log, "create", async () => ({}));

    // Duplicate check rejects before DB mutation
    await assert.rejects(
      () =>
        putBudgetMonth(5, 202607, {
          categoryBudgets: [
            { category_id: 1, amount_minor: 1000 },
            { category_id: 1, amount_minor: 2000 },
          ],
        }),
      { statusCode: 400, message: "Duplicate category_id in categoryBudgets" }
    );

    // Cross-user / missing category rejects with 404 and rolls back
    mock.method(Category, "findAll", async () => [
      { category_id: 1, name: "Groceries", type: "expense", is_active: true },
    ]);
    await assert.rejects(
      () =>
        putBudgetMonth(5, 202607, {
          categoryBudgets: [
            { category_id: 1, amount_minor: 1000 },
            { category_id: 999, amount_minor: 2000 },
          ],
        }),
      { statusCode: 404, message: "Category 999 not found" }
    );
    assert.equal(rolledBack, true);

    // Inactive category rejects with 400 and rolls back
    rolledBack = false;
    mock.method(Category, "findAll", async () => [
      { category_id: 1, name: "Old Utility", type: "expense", is_active: false },
    ]);
    await assert.rejects(
      () =>
        putBudgetMonth(5, 202607, {
          categoryBudgets: [{ category_id: 1, amount_minor: 1000 }],
        }),
      { statusCode: 400 }
    );
    assert.equal(rolledBack, true);

    // Partial persistence failure mid-batch triggers rollback
    rolledBack = false;
    mock.method(Category, "findAll", async () => [
      { category_id: 1, name: "Groceries", type: "expense", is_active: true },
      { category_id: 2, name: "Rent", type: "expense", is_active: true },
    ]);
    mock.method(BudgetPeriod, "findOrCreate", async () => [{ budget_period_id: 10 }, true]);
    let upsertCalls = 0;
    mock.method(Budget, "upsert", async () => {
      upsertCalls += 1;
      if (upsertCalls === 2) throw new Error("Simulated write failure");
      return [{}, true];
    });
    await assert.rejects(
      () =>
        putBudgetMonth(5, 202607, {
          categoryBudgets: [
            { category_id: 1, amount_minor: 1000 },
            { category_id: 2, amount_minor: 2000 },
          ],
        }),
      { statusCode: 500 }
    );
    assert.equal(rolledBack, true);
  });

  it("deletes category budgets inside transaction, enforces ownership, and preserves transactions", async () => {
    const txSentinel = { id: "tx-del" };
    let txCalls = 0;
    mock.method(sequelize, "transaction", async (cb) => {
      txCalls += 1;
      return cb(txSentinel);
    });
    mock.method(Log, "create", async () => ({}));

    // Missing period for user -> 404
    mock.method(BudgetPeriod, "findOne", async () => null);
    await assert.rejects(() => deleteBudgetCategory(42, 202607, 5), {
      statusCode: 404,
      message: "No budget period found for this month",
    });

    // Successful deletescoped to period & category without touching Transaction
    let periodQueryWhere = null;
    mock.method(BudgetPeriod, "findOne", async ({ where }) => {
      periodQueryWhere = where;
      return { budget_period_id: 77, currency_code: "USD", yyyy_mm: 202607, budgets: [] };
    });
    let destroyedWhere = null;
    mock.method(Budget, "destroy", async ({ where, transaction }) => {
      assert.equal(transaction, txSentinel);
      destroyedWhere = where;
      return 1;
    });
    const txDestroy = mock.method(Transaction, "destroy", async () => 0);

    const remaining = await deleteBudgetCategory(42, 202607, 5);
    assert.equal(txCalls, 2);
    assert.deepEqual(periodQueryWhere, { user_id: 42, yyyy_mm: 202607 });
    assert.deepEqual(destroyedWhere, { budget_period_id: 77, category_id: 5 });
    assert.equal(txDestroy.mock.callCount(), 0);
    assert.equal(remaining.yyyy_mm, 202607);
  });

  it("enforces controller validation and passes req.user.user_id across all budget endpoints", async () => {
    await assert.rejects(
      () =>
        invokeController(deleteBudgetCategoryController, {
          user: { user_id: 7 },
          params: { yyyyMm: "202607", categoryId: "1.5" },
        }),
      { statusCode: 400 }
    );

    await assert.rejects(
      () =>
        invokeController(putBudgetMonthController, {
          user: { user_id: 7 },
          params: { yyyyMm: "202607" },
          body: {
            categoryBudgets: [
              { category_id: 1, amount_minor: 500 },
              { category_id: 1, amount_minor: 600 },
            ],
          },
        }),
      { statusCode: 400 }
    );

    mock.method(Log, "create", async () => ({}));
    mock.method(BudgetPeriod, "findOne", async ({ where }) => {
      assert.equal(where.user_id, 7);
      return null;
    });
    mock.method(Transaction, "findAll", async ({ where }) => {
      assert.equal(where.user_id, 7);
      return [];
    });
    mock.method(User, "findByPk", async (id) => {
      assert.equal(id, 7);
      return { user_id: 7, base_currency: "USD" };
    });
    mock.method(Currency, "findByPk", async (code) => ({ code, minor_unit: 2 }));

    const getRes = await invokeController(getBudgetMonthController, {
      user: { user_id: 7 },
      params: { yyyyMm: "202607" },
    });
    assert.equal(getRes.statusCode, 200);
    assert.equal(getRes.body.data.yyyy_mm, 202607);

    const summaryRes = await invokeController(getBudgetSummaryController, {
      user: { user_id: 7 },
      params: { yyyyMm: "202607" },
    });
    assert.equal(summaryRes.statusCode, 200);
    assert.equal(summaryRes.body.data.currency_code, "USD");
    assert.ok(summaryRes.body.data.sections);
  });
});
