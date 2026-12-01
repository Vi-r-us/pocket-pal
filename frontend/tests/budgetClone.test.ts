import assert from "node:assert/strict"
import { describe, it } from "node:test"
import {
  buildPeriodClonePayload,
  mapSummaryToCloneRows,
} from "@/features/budgets/budgetClone"
import {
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
})
