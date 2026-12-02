import assert from "node:assert/strict"
import { describe, it } from "node:test"
import type { BudgetCategoryTableRow } from "@/features/budgets/types"
import {
  buildBudgetFilterChips,
  classifyBudgetHealth,
  compareBudgetRows,
  deriveBudgetTotals,
  formatProgressLabel,
  getActualLabelForType,
  getBudgetAppliedFilterCount,
  getDifferenceLabelForType,
  matchesBudgetHealthFilter,
  parseMajorAmountToMinor,
  validateBudgetFormRows,
} from "@/features/budgets/utils"

function makeRow(
  overrides: Partial<BudgetCategoryTableRow>,
): BudgetCategoryTableRow {
  const categoryType = overrides.category_type ?? "expense"
  const budgetMinor = overrides.budget_minor ?? 10000
  const actualMinor = overrides.actual_minor ?? 5000
  const utilization =
    overrides.progress_percent ??
    (budgetMinor > 0 ? Number(((actualMinor / budgetMinor) * 100).toFixed(2)) : 0)
  const health = classifyBudgetHealth(
    categoryType,
    budgetMinor,
    actualMinor,
    utilization,
  )
  return {
    category_id: overrides.category_id ?? 1,
    category_name: overrides.category_name ?? "Groceries",
    category_type: categoryType,
    icon_key: overrides.icon_key ?? null,
    budget_minor: budgetMinor,
    spent_minor: actualMinor,
    actual_minor: actualMinor,
    remaining_minor: overrides.remaining_minor ?? budgetMinor - actualMinor,
    progress_percent: utilization,
    progress_percent_for_bar: Math.min(100, Math.max(0, utilization)),
    health: overrides.health ?? health.key,
    health_label: overrides.health_label ?? health.label,
  }
}

describe("budgets v2 Phase 2 presentation, filtering, health, and validation helpers", () => {
  it("classifies Expense vs Income/Savings health thresholds accurately without mixing semantics", () => {
    assert.deepEqual(classifyBudgetHealth("expense", 10000, 8400, 84), {
      key: "on",
      label: "On track",
    })
    assert.deepEqual(classifyBudgetHealth("expense", 10000, 8500, 85), {
      key: "near",
      label: "Near limit",
    })
    assert.deepEqual(classifyBudgetHealth("expense", 10000, 10000, 100), {
      key: "near",
      label: "Near limit",
    })
    assert.deepEqual(classifyBudgetHealth("expense", 10000, 10500, 105), {
      key: "over",
      label: "Over budget",
    })
    // Zero-budget expense with spend flags as Over budget without division-by-zero
    assert.deepEqual(classifyBudgetHealth("expense", 0, 2500, 0), {
      key: "over",
      label: "Over budget",
    })
    // Income & Savings >=100% is Target met, never Over budget
    assert.deepEqual(classifyBudgetHealth("income", 50000, 60000, 120), {
      key: "met",
      label: "Target met",
    })
    assert.deepEqual(classifyBudgetHealth("savings", 30000, 29000, 96.7), {
      key: "progress",
      label: "In progress",
    })
  })

  it("formats unclamped percentages and type-specific terminology", () => {
    assert.equal(formatProgressLabel(125.43), "125.4%")
    assert.equal(formatProgressLabel(100), "100%")
    assert.equal(formatProgressLabel(Number.NaN), "0%")

    assert.equal(getActualLabelForType("expense"), "Spent")
    assert.equal(getActualLabelForType("income"), "Received")
    assert.equal(getActualLabelForType("savings"), "Saved")
    assert.equal(getDifferenceLabelForType("expense"), "Remaining")
    assert.equal(getDifferenceLabelForType("income"), "To target")
    assert.equal(getDifferenceLabelForType("savings"), "To target")
  })

  it("filters by health, sorts across all 5 modes, and counts applied filters cleanly", () => {
    const groc = makeRow({
      category_id: 1,
      category_name: "Groceries",
      category_type: "expense",
      budget_minor: 50000,
      actual_minor: 55000,
    })
    const dining = makeRow({
      category_id: 2,
      category_name: "Dining",
      category_type: "expense",
      budget_minor: 20000,
      actual_minor: 18000,
    })
    const salary = makeRow({
      category_id: 3,
      category_name: "Salary",
      category_type: "income",
      budget_minor: 100000,
      actual_minor: 105000,
    })

    assert.equal(matchesBudgetHealthFilter(groc, "attention"), true)
    assert.equal(matchesBudgetHealthFilter(dining, "attention"), true)
    assert.equal(matchesBudgetHealthFilter(salary, "attention"), false)
    assert.equal(matchesBudgetHealthFilter(salary, "met"), true)

    assert.deepEqual(
      [groc, dining, salary].sort((a, b) => compareBudgetRows(a, b, "category")).map((r) => r.category_name),
      ["Dining", "Groceries", "Salary"],
    )
    assert.deepEqual(
      [groc, dining, salary].sort((a, b) => compareBudgetRows(a, b, "utilization")).map((r) => r.category_name),
      ["Groceries", "Salary", "Dining"],
    )
    assert.deepEqual(
      [groc, dining, salary].sort((a, b) => compareBudgetRows(a, b, "remaining")).map((r) => r.category_name),
      ["Groceries", "Salary", "Dining"],
    )

    assert.equal(getBudgetAppliedFilterCount("all", "category"), 0)
    assert.equal(getBudgetAppliedFilterCount("attention", "category"), 1)
    assert.equal(getBudgetAppliedFilterCount("over", "utilization"), 2)

    const chips = buildBudgetFilterChips({
      typeFilter: "expense",
      healthFilter: "attention",
      searchQuery: "  groc ",
    })
    assert.deepEqual(chips, [
      { key: "type", label: "Type", valueLabel: "Expense" },
      { key: "health", label: "Health", valueLabel: "Needs attention" },
      { key: "search", label: "Search", valueLabel: "groc" },
    ])
  })

  it("extracts full Phase 1 KPI overview fields including utilization and savings targets", () => {
    const kpis = deriveBudgetTotals({
      yyyy_mm: 202607,
      currency_code: "INR",
      has_budget_period: true,
      sections: {
        expense: {
          planned_minor: 80000,
          actual_minor: 92000,
          budgeted_actual_minor: 82000,
          unbudgeted_actual_minor: 10000,
          remaining_minor: -12000,
          utilization_percent: 115,
          planned_category_count: 4,
          unbudgeted_category_count: 1,
        },
        income: {
          planned_minor: 150000,
          actual_minor: 150000,
          budgeted_actual_minor: 150000,
          unbudgeted_actual_minor: 0,
          remaining_minor: 0,
          utilization_percent: 100,
          planned_category_count: 1,
          unbudgeted_category_count: 0,
        },
        savings: {
          planned_minor: 30000,
          actual_minor: 20000,
          budgeted_actual_minor: 20000,
          unbudgeted_actual_minor: 0,
          remaining_minor: 10000,
          utilization_percent: 66.67,
          planned_category_count: 2,
          unbudgeted_category_count: 0,
        },
      },
      summaries: [],
      totals: {
        budget_minor: 80000,
        spent_minor: 92000,
        unbudgeted_spent_minor: 10000,
        savings_minor: 20000,
        remaining_minor: -12000,
        currency_code: "INR",
      },
    })

    assert.deepEqual(kpis, {
      budget: 80000,
      spent: 92000,
      unbudgeted: 10000,
      savings: 20000,
      savingsPlanned: 30000,
      remaining: -12000,
      utilizationPercent: 115,
      expensePlannedCount: 4,
    })
  })

  it("validates budget form rows, duplicate categories, existing allocations, and currency precision", () => {
    assert.equal(parseMajorAmountToMinor("1,250.50"), 125050)
    assert.equal(parseMajorAmountToMinor("0"), 0)
    assert.equal(parseMajorAmountToMinor("-5"), null)
    assert.equal(parseMajorAmountToMinor("12.345"), null)

    const dup = validateBudgetFormRows({
      rows: [
        { rowId: "1", categoryId: "5", amountMajor: "100" },
        { rowId: "2", categoryId: "5", amountMajor: "200" },
      ],
      monthInput: "2026-07",
      mode: "create",
    })
    assert.match(dup.error, /only once/)

    const existingConflict = validateBudgetFormRows({
      rows: [{ rowId: "1", categoryId: "8", amountMajor: "300" }],
      monthInput: "2026-07",
      mode: "create",
      existingCategoryIds: [8],
    })
    assert.match(existingConflict.error, /already have a budget/)

    const editOk = validateBudgetFormRows({
      rows: [{ rowId: "1", categoryId: "8", amountMajor: "450.25" }],
      monthInput: "2026-07",
      mode: "edit",
      existingCategoryIds: [8],
      sourceCategoryIds: [8],
    })
    assert.equal(editOk.error, "")
    assert.equal(editOk.yyyyMm, 202607)
    assert.deepEqual(editOk.categoryBudgets, [
      { category_id: 8, amount_minor: 45025 },
    ])
  })
})
