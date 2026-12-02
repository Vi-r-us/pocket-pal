import "./helpers/testEnv.js";
import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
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
  getBudgetAnalytics,
  getBudgetCategoryTransactions,
  getBudgetSummary,
  getUnbudgetedBudgetTransactions,
} from "../src/services/budget.service.js";
import {
  getBudgetAnalytics as getBudgetAnalyticsController,
  getBudgetCategoryTransactions as getBudgetCategoryTransactionsController,
  getUnbudgetedBudgetTransactions as getUnbudgetedBudgetTransactionsController,
} from "../src/controllers/budget.controller.js";
import { validateBudgetTransactionsQuery } from "../src/validators/budget.validation.js";
import budgetRouter from "../src/routes/budget.routes.js";
import { verifyJWT } from "../src/middlewares/auth.middleware.js";
import { buildAmortizationMetadata } from "../src/utils/amortizationTransaction.js";
import {
  buildAllocateMetadata,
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

function getDateSqlCondition(where) {
  const andList = where?.[Symbol.for("nodejs.util.inspect.custom")] ? [] : Object.getOwnPropertySymbols(where || {});
  const opAnd = andList.find((s) => s.toString().includes("and"));
  return opAnd ? where[opAnd]?.[0] : null;
}

describe("budget Phase 3 analytics, insights, comparison & drill-down", () => {
  afterEach(() => {
    mock.restoreAll();
  });

  it("validates bounded pagination, sort_order, and rejects unknown query parameters", () => {
    const defaults = validateBudgetTransactionsQuery({});
    assert.equal(defaults.error, undefined);
    assert.deepEqual(defaults.value, { page: 1, limit: 10, sort_order: "desc" });

    const valid = validateBudgetTransactionsQuery({ page: "2", limit: "50", sort_order: "ASC" });
    assert.equal(valid.error, undefined);
    assert.deepEqual(valid.value, { page: 2, limit: 50, sort_order: "asc" });

    assert.ok(validateBudgetTransactionsQuery({ page: 0 }).error);
    assert.ok(validateBudgetTransactionsQuery({ limit: 51 }).error);
    assert.ok(validateBudgetTransactionsQuery({ sort_order: "amount_desc" }).error);
    assert.ok(validateBudgetTransactionsQuery({ unsafe: "1=1" }).error);
  });

  it("reconciles daily/cumulative pace and reference targets with Phase 1 summary across expense, income, and savings", async () => {
    mock.method(Log, "create", async () => ({}));
    mock.method(BudgetPeriod, "findOne", async () => ({
      budget_period_id: 21,
      currency_code: "USD",
      budgets: [
        {
          budget_id: 1,
          category_id: 10,
          amount_minor: 50000,
          category: { category_id: 10, name: "Groceries", type: "expense", icon_key: "shopping-cart" },
        },
        {
          budget_id: 2,
          category_id: 11,
          amount_minor: 10000,
          category: { category_id: 11, name: "Utilities", type: "expense", icon_key: "zap" },
        },
        {
          budget_id: 3,
          category_id: 12,
          amount_minor: 100000,
          category: { category_id: 12, name: "Salary", type: "income", icon_key: "briefcase" },
        },
        {
          budget_id: 4,
          category_id: 13,
          amount_minor: 30000,
          category: { category_id: 13, name: "Reserve", type: "savings", icon_key: "piggy-bank" },
        },
      ],
    }));
    mock.method(Currency, "findByPk", async (code) => ({ code, minor_unit: 2 }));
    const fxCalls = [];
    mock.method(FXRate, "findOne", async ({ where }) => {
      fxCalls.push(`${where.base_currency}->${where.target_currency}@${where.as_of_date}`);
      if (where.base_currency === "EUR" && where.target_currency === "USD") {
        return { fx_rate_id: 2, rate: 1.1 };
      }
      return { fx_rate_id: 1, rate: 1 };
    });
    mock.method(Category, "findAll", async () => [
      { category_id: 99, name: "Dining Out", type: "expense", icon_key: "utensils" },
    ]);

    const julyTransactions = [
      // Expense budgeted: Groceries over budget (55000 > 50000 -> 110%)
      {
        category_id: 10,
        base_currency: "USD",
        amount_base_minor: 44000,
        type: "expense",
        metadata: null,
        timestamp: "2026-07-02T10:00:00.000Z",
        accounting_date: null,
      },
      {
        category_id: 10,
        base_currency: "EUR",
        amount_base_minor: 10000, // 11000 USD cents
        type: "withdrawal",
        metadata: buildAmortizationMetadata({
          groupId: "g-1",
          index: 1,
          count: 3,
          totalMinor: 30000,
          startMonth: "2026-06",
        }),
        timestamp: "2026-06-28T12:00:00.000Z",
        accounting_date: "2026-07-15",
      },
      // Expense budgeted: Utilities near limit (9000 / 10000 -> 90%)
      {
        category_id: 11,
        base_currency: "USD",
        amount_base_minor: 9000,
        type: "expense",
        metadata: null,
        timestamp: "2026-07-10T09:00:00.000Z",
        accounting_date: null,
      },
      // Unbudgeted expense
      {
        category_id: 99,
        base_currency: "USD",
        amount_base_minor: 7500,
        type: "expense",
        metadata: null,
        timestamp: "2026-07-20T18:00:00.000Z",
        accounting_date: null,
      },
      // Income via legacy alias
      {
        category_id: 12,
        base_currency: "USD",
        amount_base_minor: 95000,
        type: "deposit",
        metadata: null,
        timestamp: "2026-07-01T08:00:00.000Z",
        accounting_date: null,
      },
      // Savings primary + mirror (excluded) + allocate
      {
        category_id: 13,
        base_currency: "USD",
        amount_base_minor: 15000,
        type: "savings",
        metadata: buildPrimaryTransferMetadata({ transferGroupId: "sav-1", destinationAccountId: 2 }),
        timestamp: "2026-07-05T09:00:00.000Z",
        accounting_date: null,
      },
      {
        category_id: 13,
        base_currency: "USD",
        amount_base_minor: 15000,
        type: "savings",
        metadata: buildMirrorTransferMetadata({ transferGroupId: "sav-1", primaryTransactionId: 10 }),
        timestamp: "2026-07-05T09:00:00.000Z",
        accounting_date: null,
      },
      {
        category_id: 13,
        base_currency: "USD",
        amount_base_minor: 5000,
        type: "savings",
        metadata: buildAllocateMetadata(),
        timestamp: "2026-07-25T11:00:00.000Z",
        accounting_date: null,
      },
    ];

    const junePriorExpenses = [
      {
        base_currency: "USD",
        amount_base_minor: 40000,
        type: "expense",
        timestamp: "2026-06-12T10:00:00.000Z",
        accounting_date: null,
      },
      {
        base_currency: "EUR",
        amount_base_minor: 10000, // 11000 USD cents using June FX
        type: "withdrawal",
        timestamp: "2026-06-18T10:00:00.000Z",
        accounting_date: null,
      },
    ];

    let callIndex = 0;
    mock.method(Transaction, "findAll", async () => {
      callIndex += 1;
      if (callIndex === 1) return julyTransactions;
      if (callIndex === 2) return julyTransactions;
      return junePriorExpenses;
    });

    const summary = await getBudgetSummary(1, 202607);
    const analytics = await getBudgetAnalytics(1, 202607, {
      now: new Date("2026-08-15T12:00:00.000Z"),
    });

    assert.equal(analytics.yyyy_mm, 202607);
    assert.equal(analytics.currency_code, "USD");
    assert.equal(analytics.month_status, "past");
    assert.equal(analytics.days_in_month, 31);
    assert.equal(analytics.cutoff_day, 31);

    for (const type of ["expense", "income", "savings"]) {
      const paceSeries = analytics.pace[type];
      const dailySum = paceSeries.days.reduce((sum, d) => sum + (d.actual_daily_minor ?? 0), 0);
      assert.equal(dailySum, summary.sections[type].actual_minor);
      assert.equal(paceSeries.days.at(-1).actual_cumulative_minor, summary.sections[type].actual_minor);
      assert.equal(paceSeries.days.at(-1).planned_cumulative_minor, summary.sections[type].planned_minor);
      assert.equal(paceSeries.planned_minor, summary.sections[type].planned_minor);
    }

    // Amortized accounting_date placed on July 15 rather than June 28
    assert.equal(analytics.pace.expense.days[14].actual_daily_minor, 11000);
    // Unbudgeted included on July 20
    assert.equal(analytics.pace.expense.days[19].actual_daily_minor, 7500);
    // Savings counted once on July 5 (15000, mirror excluded) and July 25 (5000)
    assert.equal(analytics.pace.savings.days[4].actual_daily_minor, 15000);
    assert.equal(analytics.pace.savings.days[24].actual_daily_minor, 5000);

    // Insights emitted deterministically in priority order
    assert.deepEqual(
      analytics.insights.map((i) => i.code),
      ["over_budget", "near_limit", "unbudgeted_expense"]
    );
    assert.equal(analytics.insights[0].top_category_name, "Groceries");
    assert.equal(analytics.insights[0].amount_minor, 5000);
    assert.equal(analytics.insights[1].top_category_name, "Utilities");
    assert.equal(analytics.insights[2].amount_minor, 7500);

    // Closed month full-month comparison: 71500 vs 51000 => +20500 (+40.2%)
    assert.equal(analytics.comparison.comparison_mode, "full_month");
    assert.equal(analytics.comparison.current_actual_minor, 71500);
    assert.equal(analytics.comparison.previous_actual_minor, 51000);
    assert.equal(analytics.comparison.delta_minor, 20500);
    assert.equal(analytics.comparison.percent_change, 40.2);

    // Memoized FX lookups per currency@date
    assert.equal(fxCalls.filter((k) => k === "EUR->USD@2026-06-30").length, 1);
  });

  it("handles active-month cutoff, elapsed-same-days comparison across Feb/Mar, healthy state, zero baseline, and future months", async () => {
    mock.method(Log, "create", async () => ({}));
    mock.method(BudgetPeriod, "findOne", async () => ({
      budget_period_id: 30,
      currency_code: "INR",
      budgets: [
        {
          budget_id: 1,
          category_id: 5,
          amount_minor: 100000,
          category: { category_id: 5, name: "Rent", type: "expense", icon_key: "home" },
        },
      ],
    }));
    mock.method(Currency, "findByPk", async (code) => ({ code, minor_unit: 2 }));

    const capturedWindows = [];
    mock.method(Transaction, "findAll", async ({ where }) => {
      const dateCond = getDateSqlCondition(where);
      if (dateCond) {
        const range = Object.getOwnPropertySymbols(dateCond.logic)
          .filter((s) => s.toString().includes("between"))
          .map((s) => dateCond.logic[s])[0];
        if (range) {
          capturedWindows.push([range[0].toISOString(), range[1].toISOString()]);
        }
      }
      if (capturedWindows.length % 2 === 1) {
        return [
          {
            category_id: 5,
            base_currency: "INR",
            amount_base_minor: 50000,
            type: "expense",
            metadata: null,
            timestamp: "2026-03-05T10:00:00.000Z",
            accounting_date: null,
          },
        ];
      }
      // Prior month (Feb 2026) has zero expenses -> percent_change must be null
      return [];
    });

    // Active month Mar 30, 2026 -> Feb only has 28 days, so elapsed_same_days clamps prevWindow to 2026-02-28
    const activeAnalytics = await getBudgetAnalytics(1, 202603, {
      now: new Date("2026-03-30T15:00:00.000Z"),
    });

    assert.equal(activeAnalytics.month_status, "current");
    assert.equal(activeAnalytics.cutoff_day, 30);
    assert.equal(activeAnalytics.pace.expense.days[29].actual_cumulative_minor, 50000);
    assert.equal(activeAnalytics.pace.expense.days[30].actual_daily_minor, null);
    assert.equal(activeAnalytics.pace.expense.days[30].actual_cumulative_minor, null);
    assert.equal(activeAnalytics.pace.expense.days[30].planned_cumulative_minor, 100000);
    assert.deepEqual(activeAnalytics.insights.map((i) => i.code), ["healthy"]);
    assert.equal(activeAnalytics.insights[0].has_planned_expense_budgets, true);

    assert.equal(activeAnalytics.comparison.comparison_mode, "elapsed_same_days");
    assert.deepEqual(activeAnalytics.comparison.current_window, {
      from: "2026-03-01",
      to: "2026-03-30",
      days: 30,
    });
    assert.deepEqual(activeAnalytics.comparison.previous_window, {
      from: "2026-02-01",
      to: "2026-02-28",
      days: 28,
    });
    assert.equal(activeAnalytics.comparison.previous_actual_minor, 0);
    assert.equal(activeAnalytics.comparison.percent_change, null);

    // Future month -> cutoff_day = 0, comparison_mode = "none", null actual plot points when empty
    capturedWindows.length = 0;
    mock.method(BudgetPeriod, "findOne", async () => null);
    mock.method(User, "findByPk", async () => ({ user_id: 1, base_currency: "INR" }));
    mock.method(Transaction, "findAll", async () => []);

    const futureAnalytics = await getBudgetAnalytics(1, 202611, {
      now: new Date("2026-03-30T15:00:00.000Z"),
    });
    assert.equal(futureAnalytics.month_status, "future");
    assert.equal(futureAnalytics.cutoff_day, 0);
    assert.equal(futureAnalytics.pace.expense.has_activity_or_plan, false);
    assert.equal(futureAnalytics.pace.expense.days[0].actual_daily_minor, null);
    assert.equal(futureAnalytics.comparison.comparison_mode, "none");
    assert.equal(futureAnalytics.comparison.percent_change, null);
  });

  it("enforces category ownership (404), mirror exclusion, safe metadata, pagination, and reconciliation in category drill-down", async () => {
    mock.method(Log, "create", async () => ({}));

    // Foreign private category -> 404 without data leakage
    mock.method(Category, "findOne", async () => ({
      category_id: 88,
      name: "Secret",
      type: "savings",
      icon_key: "lock",
      user_id: 999,
      is_system: false,
    }));
    await assert.rejects(() => getBudgetCategoryTransactions(1, 202607, 88), {
      statusCode: 404,
      message: "Category not found",
    });

    // Authorized savings category with mirror leg + allocate + FX + extra unsafe metadata key
    mock.method(Category, "findOne", async () => ({
      category_id: 13,
      name: "Emergency Reserve",
      type: "savings",
      icon_key: "piggy-bank",
      user_id: 1,
      is_system: false,
    }));
    mock.method(BudgetPeriod, "findOne", async () => ({
      budget_period_id: 21,
      currency_code: "USD",
      yyyy_mm: 202607,
    }));
    mock.method(Budget, "findOne", async () => ({
      budget_id: 4,
      category_id: 13,
      amount_minor: 30000,
    }));
    mock.method(Currency, "findByPk", async (code) => ({ code, minor_unit: 2 }));
    mock.method(Account, "findAll", async () => [
      { account_id: 2, name: "High Yield Vault", currency_code: "USD" },
    ]);
    mock.method(Transaction, "findAll", async () => [
      {
        transaction_id: 101,
        account_id: 2,
        category_id: 13,
        amount_minor: 15000,
        currency: "USD",
        base_currency: "USD",
        amount_base_minor: 15000,
        type: "savings",
        source: "transfer",
        description: "July reserve transfer",
        metadata: {
          ...buildPrimaryTransferMetadata({ transferGroupId: "sav-1", destinationAccountId: 3 }),
          secret_token: "must-never-leak",
        },
        timestamp: "2026-07-05T09:00:00.000Z",
        accounting_date: null,
      },
      {
        transaction_id: 102,
        account_id: 3,
        category_id: 13,
        amount_minor: 15000,
        currency: "USD",
        base_currency: "USD",
        amount_base_minor: 15000,
        type: "savings",
        source: "transfer",
        description: "Mirror destination leg",
        metadata: buildMirrorTransferMetadata({ transferGroupId: "sav-1", primaryTransactionId: 101 }),
        timestamp: "2026-07-05T09:00:00.000Z",
        accounting_date: null,
      },
      {
        transaction_id: 103,
        account_id: 2,
        category_id: 13,
        amount_minor: 5000,
        currency: "USD",
        base_currency: "USD",
        amount_base_minor: 5000,
        type: "savings",
        source: "manual",
        description: "Top up reserve",
        metadata: buildAllocateMetadata(),
        timestamp: "2026-07-20T12:00:00.000Z",
        accounting_date: null,
      },
    ]);

    const page1 = await getBudgetCategoryTransactions(1, 202607, 13, {
      page: 1,
      limit: 1,
      sort_order: "desc",
    });

    assert.equal(page1.reconciliation.transaction_count, 2);
    assert.equal(page1.reconciliation.matched_total_minor, 20000);
    assert.equal(page1.budget.planned_minor, 30000);
    assert.equal(page1.budget.actual_minor, 20000);
    assert.equal(page1.pagination.total, 2);
    assert.equal(page1.pagination.totalPages, 2);
    assert.equal(page1.items.length, 1);
    assert.equal(page1.items[0].transaction_id, 103);
    assert.equal(page1.items[0].account_name, "High Yield Vault");
    assert.equal(page1.items[0].context.savings_mode, "allocate");

    const page2 = await getBudgetCategoryTransactions(1, 202607, 13, {
      page: 2,
      limit: 1,
      sort_order: "desc",
    });
    assert.equal(page2.items.length, 1);
    assert.equal(page2.items[0].transaction_id, 101);
    assert.equal(page2.items[0].context.secret_token, undefined);
  });

  it("reconciles unbudgeted expense drill-down and excludes budgeted categories safely", async () => {
    mock.method(Log, "create", async () => ({}));
    mock.method(BudgetPeriod, "findOne", async () => ({
      budget_period_id: 40,
      currency_code: "INR",
      budgets: [
        { budget_id: 1, category_id: 10, category: { category_id: 10, type: "expense" } },
      ],
    }));
    mock.method(Currency, "findByPk", async (code) => ({ code, minor_unit: 2 }));
    mock.method(Category, "findAll", async () => [
      { category_id: 55, name: "Coffee", type: "expense", icon_key: "coffee" },
    ]);
    mock.method(Account, "findAll", async () => [
      { account_id: 1, name: "Main Checking", currency_code: "INR" },
    ]);
    mock.method(Transaction, "findAll", async () => [
      {
        transaction_id: 201,
        account_id: 1,
        category_id: 55,
        amount_minor: 4500,
        currency: "INR",
        base_currency: "INR",
        amount_base_minor: 4500,
        type: "expense",
        source: "manual",
        description: "Morning espresso",
        metadata: null,
        timestamp: "2026-07-08T08:30:00.000Z",
        accounting_date: null,
      },
      {
        transaction_id: 202,
        account_id: 1,
        category_id: 77,
        amount_minor: 3000,
        currency: "INR",
        base_currency: "INR",
        amount_base_minor: 3000,
        type: "withdrawal",
        source: "manual",
        description: "Misc cash spend",
        metadata: null,
        timestamp: "2026-07-12T14:00:00.000Z",
        accounting_date: null,
      },
      // Budgeted category row must be filtered out even if mock ignores NOT IN
      {
        transaction_id: 203,
        account_id: 1,
        category_id: 10,
        amount_minor: 99999,
        currency: "INR",
        base_currency: "INR",
        amount_base_minor: 99999,
        type: "expense",
        source: "manual",
        description: "Budgeted grocery trip",
        metadata: null,
        timestamp: "2026-07-02T10:00:00.000Z",
        accounting_date: null,
      },
    ]);

    const result = await getUnbudgetedBudgetTransactions(1, 202607, { page: 1, limit: 10 });
    assert.equal(result.unbudgeted_total_minor, 7500);
    assert.equal(result.reconciliation.matched_total_minor, 7500);
    assert.equal(result.reconciliation.transaction_count, 2);
    assert.equal(result.expense_categories.length, 2);
    assert.equal(result.expense_categories[0].category.name, "Coffee");
    assert.equal(result.expense_categories[1].category.name, "Uncategorized");
    assert.deepEqual(
      result.items.map((item) => item.transaction_id),
      [202, 201]
    );
  });

  it("mounts verifyJWT on Phase 3 routes and validates parameters in controllers without mutations", async () => {
    const layers = budgetRouter.stack.filter((layer) => layer.route);
    const analyticsLayer = layers.find((l) => l.route.path === "/month/:yyyyMm/analytics");
    const categoryTxLayer = layers.find(
      (l) => l.route.path === "/month/:yyyyMm/category/:categoryId/transactions"
    );
    const unbudgetedTxLayer = layers.find(
      (l) => l.route.path === "/month/:yyyyMm/unbudgeted/transactions"
    );

    assert.ok(analyticsLayer.route.stack.some((s) => s.handle === verifyJWT));
    assert.ok(categoryTxLayer.route.stack.some((s) => s.handle === verifyJWT));
    assert.ok(unbudgetedTxLayer.route.stack.some((s) => s.handle === verifyJWT));

    await assert.rejects(
      () =>
        invokeController(getBudgetAnalyticsController, {
          user: { user_id: 7 },
          params: { yyyyMm: "202613" },
        }),
      { statusCode: 400 }
    );

    await assert.rejects(
      () =>
        invokeController(getBudgetCategoryTransactionsController, {
          user: { user_id: 7 },
          params: { yyyyMm: "202607", categoryId: "0" },
          query: {},
        }),
      { statusCode: 400 }
    );

    await assert.rejects(
      () =>
        invokeController(getUnbudgetedBudgetTransactionsController, {
          user: { user_id: 7 },
          params: { yyyyMm: "202607" },
          query: { limit: "999" },
        }),
      { statusCode: 400 }
    );

    const createSpy = mock.method(Transaction, "create", async () => {
      throw new Error("Should not mutate");
    });
    mock.method(Log, "create", async () => ({}));
    mock.method(BudgetPeriod, "findOne", async ({ where }) => {
      assert.equal(where.user_id, 7);
      return null;
    });
    mock.method(Transaction, "findAll", async ({ where }) => {
      assert.equal(where.user_id, 7);
      return [];
    });
    mock.method(User, "findByPk", async () => ({ user_id: 7, base_currency: "USD" }));
    mock.method(Currency, "findByPk", async (code) => ({ code, minor_unit: 2 }));

    const analyticsRes = await invokeController(getBudgetAnalyticsController, {
      user: { user_id: 7 },
      params: { yyyyMm: "202607" },
    });
    assert.equal(analyticsRes.statusCode, 200);
    assert.equal(analyticsRes.body.data.yyyy_mm, 202607);
    assert.equal(createSpy.mock.callCount(), 0);
  });
});
