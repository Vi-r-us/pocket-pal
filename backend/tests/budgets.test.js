import "./helpers/testEnv.js";
import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import { BudgetPeriod, Currency, FXRate, Log, Transaction } from "../src/models/index.js";
import { getBudgetSummary } from "../src/services/budget.service.js";
import { validatePutBudget, validateYyyyMmParam } from "../src/validators/budget.validation.js";
import {
  buildMirrorTransferMetadata,
  buildPrimaryTransferMetadata,
} from "../src/utils/savingsTransaction.js";

describe("budget validation and summary calculation", () => {
  afterEach(() => {
    mock.restoreAll();
  });

  it("validates YYYYMM parameters and category budget payloads", () => {
    assert.equal(validateYyyyMmParam("202607").error, undefined);
    assert.ok(validateYyyyMmParam("202613").error);
    assert.ok(validateYyyyMmParam("20267").error);

    assert.equal(
      validatePutBudget({ categoryBudgets: [{ category_id: 1, amount_minor: 50000 }] }).error,
      undefined
    );
    assert.ok(validatePutBudget({ categoryBudgets: [] }).error);
    assert.ok(validatePutBudget({ categoryBudgets: [{ category_id: 1, amount_minor: -1 }] }).error);
  });

  it("returns empty summary when no budget period exists", async () => {
    mock.method(Log, "create", async () => ({}));
    mock.method(BudgetPeriod, "findOne", async () => null);

    const summary = await getBudgetSummary(1, 202607);
    assert.deepEqual(summary, {
      summaries: [],
      totals: { budget_minor: 0, spent_minor: 0, savings_minor: 0, remaining_minor: 0, currency_code: null },
      yyyy_mm: 202607,
    });
  });

  it("aggregates spent, FX-converted transactions, and excludes mirror transfer legs from savings_minor", async () => {
    mock.method(Log, "create", async () => ({}));
    mock.method(BudgetPeriod, "findOne", async () => ({
      budget_period_id: 10,
      currency_code: "USD",
      budgets: [
        {
          budget_id: 1,
          category_id: 5,
          amount_minor: 50000,
          category: { category_id: 5, name: "Groceries", type: "expense" },
        },
        {
          budget_id: 2,
          category_id: 8,
          amount_minor: 30000,
          category: { category_id: 8, name: "Emergency Fund", type: "savings" },
        },
      ],
    }));
    mock.method(Currency, "findByPk", async (code) => ({
      code,
      minor_unit: code === "JPY" ? 0 : 2,
    }));
    mock.method(FXRate, "findOne", async ({ where }) => {
      if (where.base_currency === "EUR" && where.target_currency === "USD") {
        return { fx_rate_id: 2, rate: 1.1 };
      }
      return { fx_rate_id: 1, rate: 1 };
    });
    mock.method(Transaction, "findAll", async () => [
      { category_id: 5, base_currency: "USD", amount_base_minor: 12000, type: "expense", metadata: null },
      { category_id: 5, base_currency: "EUR", amount_base_minor: 10000, type: "expense", metadata: null },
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
    ]);

    const result = await getBudgetSummary(1, 202607);
    assert.equal(result.summaries[0].spent_minor, 23000);
    assert.equal(result.summaries[0].remaining_minor, 27000);
    assert.equal(result.totals.budget_minor, 80000);
    assert.equal(result.totals.spent_minor, 53000);
    assert.equal(result.totals.remaining_minor, 27000);
    // Mirror leg must not be double-counted in totals.savings_minor
    assert.equal(result.totals.savings_minor, 15000);
    assert.equal(result.totals.currency_code, "USD");
  });
});
