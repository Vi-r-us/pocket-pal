import assert from "node:assert/strict"
import { describe, it } from "node:test"
import {
  buildPeriodClonePayload,
  mapSummaryToCloneRows,
} from "@/features/budgets/budgetClone"
import {
  deriveBudgetTotals,
  normalizeCategoryType,
  toCurrency,
  toMinorNumber,
} from "@/features/budgets/utils"

describe("budget utils and clone payload helpers", () => {
  it("parses minor numbers, normalizes category types, and formats currency", () => {
    assert.equal(toMinorNumber("1250"), 1250)
    assert.equal(toMinorNumber("not-a-number"), 0)
    assert.equal(normalizeCategoryType("savings"), "savings")
    assert.equal(normalizeCategoryType("unknown"), "expense")
    assert.match(toCurrency(15000, "USD"), /150/)
  })

  it("maps summary rows and filters out zero-budget entries", () => {
    const rows = mapSummaryToCloneRows([
      {
        category_id: 1,
        amount_minor: "25000",
        category_type: "expense",
        category: { name: "  Groceries ", type: "expense" },
      },
      {
        category_id: 2,
        amount_minor: 0,
        category_type: "income",
        category: { name: "Salary", type: "income" },
      },
    ])

    assert.deepEqual(rows, [
      {
        category_id: 1,
        category_name: "Groceries",
        category_type: "expense",
        amount_minor: 25000,
      },
    ])
  })

  it("applies skip vs overwrite strategies when building clone payloads", () => {
    const sourceRows = [
      { category_id: 1, category_name: "Food", category_type: "expense" as const, amount_minor: 10000 },
      { category_id: 2, category_name: "Rent", category_type: "expense" as const, amount_minor: 50000 },
    ]

    assert.deepEqual(buildPeriodClonePayload(sourceRows, [1], "skip"), [
      { category_id: 2, amount_minor: 50000 },
    ])
    assert.deepEqual(buildPeriodClonePayload(sourceRows, [1], "overwrite"), [
      { category_id: 1, amount_minor: 10000 },
      { category_id: 2, amount_minor: 50000 },
    ])
  })

  it("derives independent expense and savings totals with negative remaining and legacy fallback", () => {
    const fromSections = deriveBudgetTotals({
      yyyy_mm: 202607,
      currency_code: "USD",
      has_budget_period: false,
      sections: {
        expense: {
          planned_minor: 50000,
          actual_minor: 62000,
          budgeted_actual_minor: 50000,
          unbudgeted_actual_minor: 12000,
          remaining_minor: -12000,
          utilization_percent: 124,
          planned_category_count: 1,
          unbudgeted_category_count: 1,
        },
        income: {
          planned_minor: 100000,
          actual_minor: 90000,
          budgeted_actual_minor: 90000,
          unbudgeted_actual_minor: 0,
          remaining_minor: 10000,
          utilization_percent: 90,
          planned_category_count: 1,
          unbudgeted_category_count: 0,
        },
        savings: {
          planned_minor: 20000,
          actual_minor: 15000,
          budgeted_actual_minor: 15000,
          unbudgeted_actual_minor: 0,
          remaining_minor: 5000,
          utilization_percent: 75,
          planned_category_count: 1,
          unbudgeted_category_count: 0,
        },
      },
      summaries: [],
      totals: {
        budget_minor: 50000,
        spent_minor: 62000,
        unbudgeted_spent_minor: 12000,
        savings_minor: 15000,
        remaining_minor: -12000,
        currency_code: "USD",
      },
    })

    assert.deepEqual(fromSections, {
      budget: 50000,
      spent: 62000,
      unbudgeted: 12000,
      savings: 15000,
      savingsPlanned: 20000,
      remaining: -12000,
      utilizationPercent: 124,
      expensePlannedCount: 1,
    })

    const fromNull = deriveBudgetTotals(null)
    assert.deepEqual(fromNull, {
      budget: 0,
      spent: 0,
      unbudgeted: 0,
      savings: 0,
      savingsPlanned: 0,
      remaining: 0,
      utilizationPercent: 0,
      expensePlannedCount: 0,
    })
  })
})
