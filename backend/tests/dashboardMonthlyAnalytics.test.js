import "./helpers/testEnv.js";
import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import { Account, Category, Currency, FXRate, Log, Transaction, User } from "../src/models/index.js";
import { getMonthlyTransactionAnalytics } from "../src/services/transactionAnalytics.service.js";
import { getMonthlyAnalytics as getMonthlyAnalyticsController } from "../src/controllers/transaction.controller.js";
import { validateMonthlyAnalyticsQuery } from "../src/validators/transaction.validation.js";
import transactionRouter from "../src/routes/transaction.routes.js";
import { verifyJWT } from "../src/middlewares/auth.middleware.js";
import { buildAmortizationMetadata } from "../src/utils/amortizationTransaction.js";
import {
  buildAllocateMetadata,
  buildMirrorTransferMetadata,
  buildPrimaryTransferMetadata,
} from "../src/utils/savingsTransaction.js";
import {
  buildRepaymentInflowMetadata,
  buildRepaymentOutflowMetadata,
} from "../src/utils/creditCardTransaction.js";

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

describe("Dashboard v3 Phase 1 — Monthly Transaction Cash-Flow Analytics", () => {
  afterEach(() => {
    mock.restoreAll();
  });

  it("validates query params strictly and protects route with verifyJWT before /:id", () => {
    const defaults = validateMonthlyAnalyticsQuery({});
    assert.equal(defaults.error, undefined);
    assert.deepEqual(defaults.value, { months: 6 });

    const valid = validateMonthlyAnalyticsQuery({
      end_yyyy_mm: "202612",
      months: "12",
      currency_code: "inr",
    });
    assert.equal(valid.error, undefined);
    assert.deepEqual(valid.value, { end_yyyy_mm: 202612, months: 12, currency_code: "INR" });

    assert.ok(validateMonthlyAnalyticsQuery({ months: 5 }).error);
    assert.ok(validateMonthlyAnalyticsQuery({ end_yyyy_mm: 202613 }).error);
    assert.ok(validateMonthlyAnalyticsQuery({ end_yyyy_mm: 202600 }).error);
    assert.ok(validateMonthlyAnalyticsQuery({ currency_code: "RUPEE" }).error);
    assert.ok(validateMonthlyAnalyticsQuery({ unexpected: "1" }).error);

    const routeLayers = transactionRouter.stack.filter((layer) => layer.route);
    const analyticsIdx = routeLayers.findIndex((layer) => layer.route.path === "/analytics/monthly");
    const paramIdx = routeLayers.findIndex((layer) => layer.route.path === "/:id");
    assert.ok(analyticsIdx !== -1, "/analytics/monthly route should exist");
    assert.ok(paramIdx !== -1, "/:id route should exist");
    assert.ok(analyticsIdx < paramIdx, "/analytics/monthly must be registered before /:id");
    assert.ok(
      routeLayers[analyticsIdx].route.stack.some((s) => s.handle === verifyJWT),
      "/analytics/monthly must require verifyJWT"
    );
  });

  it("aggregates multi-month income, expense, primary savings, surplus, refunds, and amortized accounting dates cleanly", async () => {
    mock.method(Log, "create", async () => ({}));
    mock.method(User, "findByPk", async () => ({ user_id: 7, base_currency: "INR" }));
    mock.method(Currency, "findByPk", async (code) => ({ code, minor_unit: code === "JPY" ? 0 : 2 }));
    mock.method(Currency, "findAll", async () => [
      { code: "INR", minor_unit: 2 },
      { code: "USD", minor_unit: 2 },
    ]);
    mock.method(Category, "findAll", async () => [
      { category_id: 10, name: "Groceries", type: "expense", icon_key: "shopping-cart" },
      { category_id: 11, name: "Electronics", type: "expense", icon_key: "laptop" },
    ]);

    const transferGroup = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    const savTransferGroup = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

    const ledgerRows = [
      // Nov 2026 — early window (days <= 10 for elapsed comparison)
      {
        transaction_id: 1,
        user_id: 7,
        account_id: 1,
        category_id: 1,
        type: "deposit",
        amount_minor: 500000, // INR 5,000.00 on Nov 05
        currency: "INR",
        base_currency: "INR",
        amount_base_minor: 500000,
        metadata: null,
        timestamp: "2026-11-05T10:00:00.000Z",
        accounting_date: null,
      },
      {
        transaction_id: 2,
        user_id: 7,
        account_id: 1,
        category_id: 10,
        type: "expense",
        amount_minor: 200000, // INR 2,000.00 on Nov 08
        currency: "INR",
        base_currency: "INR",
        amount_base_minor: 200000,
        metadata: null,
        timestamp: "2026-11-08T10:00:00.000Z",
        accounting_date: null,
      },
      // Nov 2026 — late window (day 20, must count in full Nov series but NOT elapsed Nov 1..10)
      {
        transaction_id: 3,
        user_id: 7,
        account_id: 1,
        category_id: 10,
        type: "expense",
        amount_minor: 450000,
        currency: "INR",
        base_currency: "INR",
        amount_base_minor: 450000,
        metadata: null,
        timestamp: "2026-11-20T10:00:00.000Z",
        accounting_date: null,
      },
      // Nov 2026 — savings allocate counted once
      {
        transaction_id: 4,
        user_id: 7,
        account_id: 1,
        category_id: 20,
        type: "savings",
        amount_minor: 100000,
        currency: "INR",
        base_currency: "INR",
        amount_base_minor: 100000,
        metadata: buildAllocateMetadata(),
        timestamp: "2026-11-09T10:00:00.000Z",
        accounting_date: null,
      },
      // Dec 2026 (anchor month, now = 2026-12-10)
      {
        transaction_id: 10,
        user_id: 7,
        account_id: 1,
        category_id: 1,
        type: "income",
        amount_minor: 600000,
        currency: "INR",
        base_currency: "INR",
        amount_base_minor: 600000,
        metadata: null,
        timestamp: "2026-12-03T10:00:00.000Z",
        accounting_date: null,
      },
      {
        transaction_id: 11,
        user_id: 7,
        account_id: 1,
        category_id: 10,
        type: "withdrawal",
        amount_minor: 150000,
        currency: "INR",
        base_currency: "INR",
        amount_base_minor: 150000,
        metadata: null,
        timestamp: "2026-12-04T10:00:00.000Z",
        accounting_date: null,
      },
      // Uncategorized cash expense
      {
        transaction_id: 12,
        user_id: 7,
        account_id: 1,
        category_id: null,
        type: "expense",
        amount_minor: 25000,
        currency: "INR",
        base_currency: "INR",
        amount_base_minor: 25000,
        metadata: null,
        timestamp: "2026-12-05T10:00:00.000Z",
        accounting_date: null,
      },
      // Refund in Electronics exceeds any Electronics purchase -> net_refund_offset_minor = -50000
      {
        transaction_id: 13,
        user_id: 7,
        account_id: 2,
        category_id: 11,
        type: "refund",
        amount_minor: 50000,
        currency: "INR",
        base_currency: "INR",
        amount_base_minor: 50000,
        metadata: null,
        timestamp: "2026-12-06T10:00:00.000Z",
        accounting_date: null,
      },
      // Amortized purchase whose timestamp was Nov 28 but accounting_date is Dec 01 -> belongs in Dec
      {
        transaction_id: 14,
        user_id: 7,
        account_id: 2,
        category_id: 10,
        type: "expense",
        amount_minor: 30000,
        currency: "INR",
        base_currency: "INR",
        amount_base_minor: 30000,
        metadata: buildAmortizationMetadata({ groupId: "amort-1", index: 2, count: 2 }),
        timestamp: "2026-11-28T10:00:00.000Z",
        accounting_date: "2026-12-01",
      },
      // Primary + mirror savings transfer in Dec: ONLY primary counts
      {
        transaction_id: 15,
        user_id: 7,
        account_id: 1,
        category_id: 20,
        type: "savings",
        amount_minor: 150000,
        currency: "INR",
        base_currency: "INR",
        amount_base_minor: 150000,
        metadata: buildPrimaryTransferMetadata({ destinationAccountId: 3, transferGroupId: savTransferGroup }),
        timestamp: "2026-12-07T10:00:00.000Z",
        accounting_date: null,
      },
      {
        transaction_id: 16,
        user_id: 7,
        account_id: 3,
        category_id: 20,
        type: "savings",
        amount_minor: 150000,
        currency: "INR",
        base_currency: "INR",
        amount_base_minor: 150000,
        metadata: buildMirrorTransferMetadata({ primaryTransactionId: 15, transferGroupId: savTransferGroup }),
        timestamp: "2026-12-07T10:00:00.000Z",
        accounting_date: null,
      },
      // Internal credit card repayment (both transfer legs MUST be excluded from income/expense/savings)
      {
        transaction_id: 17,
        user_id: 7,
        account_id: 1,
        category_id: null,
        type: "transfer",
        amount_minor: 90000,
        currency: "INR",
        base_currency: "INR",
        amount_base_minor: 90000,
        metadata: buildRepaymentOutflowMetadata({ destinationCardId: 2, transferGroupId: transferGroup }),
        timestamp: "2026-12-08T10:00:00.000Z",
        accounting_date: null,
      },
      {
        transaction_id: 18,
        user_id: 7,
        account_id: 2,
        category_id: null,
        type: "transfer",
        amount_minor: 90000,
        currency: "INR",
        base_currency: "INR",
        amount_base_minor: 90000,
        metadata: buildRepaymentInflowMetadata({ sourceAccountId: 1, transferGroupId: transferGroup }),
        timestamp: "2026-12-08T10:00:00.000Z",
        accounting_date: null,
      },
      // Foreign-user and soft-deleted noise that must NEVER leak
      {
        transaction_id: 98,
        user_id: 99,
        account_id: 50,
        category_id: 10,
        type: "expense",
        amount_minor: 999999,
        currency: "INR",
        base_currency: "INR",
        amount_base_minor: 999999,
        metadata: null,
        timestamp: "2026-12-02T10:00:00.000Z",
        accounting_date: null,
      },
      {
        transaction_id: 99,
        user_id: 7,
        account_id: 1,
        category_id: 10,
        type: "expense",
        amount_minor: 888888,
        currency: "INR",
        base_currency: "INR",
        amount_base_minor: 888888,
        metadata: null,
        timestamp: "2026-12-02T10:00:00.000Z",
        accounting_date: null,
        deleted_at: "2026-12-09T00:00:00.000Z",
      },
    ];

    mock.method(Transaction, "findAll", async () => ledgerRows);

    const result = await getMonthlyTransactionAnalytics(
      7,
      { end_yyyy_mm: 202612, months: 3 },
      { now: new Date("2026-12-10T12:00:00.000Z") }
    );

    assert.equal(result.currency_code, "INR");
    assert.equal(result.months, 3);
    assert.equal(result.month_status, "current");
    assert.equal(result.series.length, 3);
    assert.deepEqual(
      result.series.map((s) => s.yyyy_mm),
      [202610, 202611, 202612]
    );

    // Oct empty -> zero baseline
    assert.equal(result.series[0].income_minor, 0);
    assert.equal(result.series[0].expense_minor, 0);
    assert.equal(result.series[0].is_incomplete, false);

    // Nov full month: income 500000, expense 200000 + 450000 = 650000, savings 100000, surplus -150000
    assert.equal(result.series[1].income_minor, 500000);
    assert.equal(result.series[1].expense_minor, 650000);
    assert.equal(result.series[1].savings_minor, 100000);
    assert.equal(result.series[1].surplus_minor, -150000);

    // Dec month: income 600000, expense 150000 + 25000 - 50000 + 30000 = 155000, savings 150000, surplus 445000
    assert.equal(result.series[2].is_incomplete, true);
    assert.equal(result.series[2].income_minor, 600000);
    assert.equal(result.series[2].expense_minor, 155000);
    assert.equal(result.series[2].savings_minor, 150000);
    assert.equal(result.series[2].surplus_minor, 445000);

    // Fair elapsed comparison: Dec 1..10 vs Nov 1..10 (Nov day 20 excluded!)
    assert.equal(result.selected_month.comparison_mode, "elapsed_same_days");
    assert.deepEqual(result.selected_month.comparison_windows, {
      current: { from: "2026-12-01", to: "2026-12-10", days: 10 },
      previous: { from: "2026-11-01", to: "2026-11-10", days: 10 },
    });

    const { comparisons } = result.selected_month;
    assert.equal(comparisons.income.previous_minor, 500000);
    assert.equal(comparisons.income.delta_minor, 100000);
    assert.equal(comparisons.income.percent_change, 20);
    assert.equal(comparisons.income.favorable, true);

    // Dec expense 155000 vs elapsed Nov 1..10 expense 200000 -> -45000 (-22.5%), decrease IS favorable!
    assert.equal(comparisons.expense.previous_minor, 200000);
    assert.equal(comparisons.expense.delta_minor, -45000);
    assert.equal(comparisons.expense.percent_change, -22.5);
    assert.equal(comparisons.expense.direction, "down");
    assert.equal(comparisons.expense.favorable, true);

    assert.equal(comparisons.savings.previous_minor, 100000);
    assert.equal(comparisons.savings.delta_minor, 50000);
    assert.equal(comparisons.savings.percent_change, 50);

    // Reconciled categories: Groceries (150000 + 30000 = 180000) + Uncategorized (25000) + net_refund_offset (-50000) = 155000
    assert.equal(result.expense_categories.positive_categories_total_minor, 205000);
    assert.equal(result.expense_categories.net_refund_offset_minor, -50000);
    assert.equal(
      result.expense_categories.positive_categories_total_minor + result.expense_categories.net_refund_offset_minor,
      result.selected_month.expense_minor
    );
    assert.deepEqual(
      result.expense_categories.items.map((item) => [item.category_name, item.amount_minor]),
      [
        ["Groceries", 180000],
        ["Uncategorized", 25000],
      ]
    );
  });

  it("handles past/future modes, null percent_change on zero/negative surplus baselines, historical FX conversion, and explicit 502 FX errors", async () => {
    mock.method(Log, "create", async () => ({}));
    mock.method(User, "findByPk", async () => ({ user_id: 9, base_currency: "USD" }));
    mock.method(Currency, "findByPk", async (code) => ({ code, minor_unit: code === "JPY" ? 0 : 2 }));
    mock.method(Currency, "findAll", async () => [
      { code: "USD", minor_unit: 2 },
      { code: "EUR", minor_unit: 2 },
      { code: "INR", minor_unit: 2 },
    ]);
    mock.method(Category, "findAll", async () => [{ category_id: 5, name: "Travel", type: "expense", icon_key: "plane" }]);

    const fxLookups = [];
    mock.method(FXRate, "findOne", async ({ where }) => {
      fxLookups.push(`${where.base_currency}->${where.target_currency}@${where.as_of_date}`);
      if (where.base_currency === "EUR" && where.target_currency === "USD") {
        return { fx_rate_id: 21, rate: 1.2 };
      }
      return null;
    });

    mock.method(Transaction, "findAll", async () => [
      // Past baseline month Oct 2026: net negative surplus (-5000 USD cents)
      {
        transaction_id: 201,
        user_id: 9,
        account_id: 1,
        category_id: 5,
        type: "expense",
        amount_minor: 5000,
        currency: "USD",
        base_currency: "USD",
        amount_base_minor: 5000,
        metadata: null,
        timestamp: "2026-10-15T10:00:00.000Z",
        accounting_date: null,
      },
      // Nov 2026: two EUR expenses converted to USD at 1.2 -> memoized FX lookup count should be 1!
      {
        transaction_id: 202,
        user_id: 9,
        account_id: 2,
        category_id: 5,
        type: "expense",
        amount_minor: 10000,
        currency: "EUR",
        base_currency: "EUR",
        amount_base_minor: 10000,
        metadata: null,
        timestamp: "2026-11-05T10:00:00.000Z",
        accounting_date: null,
      },
      {
        transaction_id: 203,
        user_id: 9,
        account_id: 2,
        category_id: 5,
        type: "expense",
        amount_minor: 5000,
        currency: "EUR",
        base_currency: "EUR",
        amount_base_minor: 5000,
        metadata: null,
        timestamp: "2026-11-12T10:00:00.000Z",
        accounting_date: null,
      },
    ]);

    // 1. Past anchor month -> full_month, negative surplus baseline produces null percent_change
    const pastResult = await getMonthlyTransactionAnalytics(
      9,
      { end_yyyy_mm: 202611, months: 3, currency_code: "USD" },
      { now: new Date("2026-12-10T12:00:00.000Z") }
    );
    assert.equal(pastResult.month_status, "past");
    assert.equal(pastResult.selected_month.comparison_mode, "full_month");
    assert.equal(pastResult.selected_month.expense_minor, 18000); // 150.00 EUR * 1.2 = 180.00 USD
    assert.equal(fxLookups.length, 1, "FXRate lookup should be memoized within request");
    assert.equal(pastResult.selected_month.comparisons.income.percent_change, null); // zero prior baseline
    assert.equal(pastResult.selected_month.comparisons.surplus.previous_minor, -5000);
    assert.equal(pastResult.selected_month.comparisons.surplus.percent_change, null); // negative baseline

    // 2. Future anchor month -> comparison_mode === "none"
    const futureResult = await getMonthlyTransactionAnalytics(
      9,
      { end_yyyy_mm: 202702, months: 3, currency_code: "USD" },
      { now: new Date("2026-12-10T12:00:00.000Z") }
    );
    assert.equal(futureResult.month_status, "future");
    assert.equal(futureResult.selected_month.comparison_mode, "none");
    assert.equal(futureResult.selected_month.comparisons.income.previous_minor, null);

    // 3. FX failure must throw explicitly rather than using 1:1 fallback
    mock.method(globalThis, "fetch", async () => ({
      ok: false,
      status: 503,
      statusText: "Service Unavailable",
      text: async () => "FX outage",
    }));
    mock.method(Transaction, "findAll", async () => [
      {
        transaction_id: 301,
        user_id: 9,
        account_id: 3,
        category_id: 5,
        type: "expense",
        amount_minor: 10000,
        currency: "JPY",
        base_currency: "JPY",
        amount_base_minor: 10000,
        metadata: null,
        timestamp: "2026-11-12T10:00:00.000Z",
        accounting_date: null,
      },
    ]);
    await assert.rejects(
      () =>
        getMonthlyTransactionAnalytics(
          9,
          { end_yyyy_mm: 202611, months: 3, currency_code: "USD" },
          { now: new Date("2026-12-10T12:00:00.000Z") }
        ),
      (err) => err?.statusCode === 502
    );

    // 4. Controller returns ApiResponse 200 on valid call and 400 on validation error
    mock.method(Transaction, "findAll", async () => []);
    mock.method(Account, "findOne", async () => ({ currency_code: "USD" }));
    const okRes = await invokeController(getMonthlyAnalyticsController, {
      user: { user_id: 9 },
      query: { months: "3" },
    });
    assert.equal(okRes.statusCode, 200);
    assert.equal(okRes.body.success, true);

    await assert.rejects(
      () =>
        invokeController(getMonthlyAnalyticsController, {
          user: { user_id: 9 },
          query: { months: "9" },
        }),
      (err) => err?.statusCode === 400
    );
  });
});
