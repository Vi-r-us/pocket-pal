import assert from "node:assert/strict"
import { describe, it } from "node:test"
import type {
  BudgetComparisonData,
  BudgetInsightItem,
  BudgetPaceSeries,
} from "@/features/budgets/types"
import {
  buildBudgetInsightCopy,
  buildTransactionsFilterUrl,
  formatComparisonSummary,
  formatPaceCompactAxis,
  formatPaceFooterSummary,
  parseTransactionsUrlFilters,
} from "@/features/budgets/utils"
import { DEFAULT_ADVANCED_FILTERS, DEFAULT_PERIOD_FILTER } from "@/types/transaction"

describe("budgets v2 Phase 3 analytics, insights, comparison & deep-link helpers", () => {
  it("formats compact pace axis labels across currencies and decimal exponents", () => {
    assert.equal(formatPaceCompactAxis(0, "USD"), "0")
    assert.equal(formatPaceCompactAxis(250000, "USD"), "2.5K")
    assert.equal(formatPaceCompactAxis(5000, "JPY"), "5K")
  })

  it("summarizes pace footer accurately for cumulative and daily modes across past and active months", () => {
    const sampleSeries: BudgetPaceSeries = {
      planned_minor: 300000,
      actual_minor: 180000,
      daily_target_minor: 10000,
      future_attributed_minor: 0,
      has_activity_or_plan: true,
      days: [
        {
          day: 1,
          date: "2026-07-01",
          is_elapsed: true,
          actual_daily_minor: 25000,
          actual_cumulative_minor: 25000,
          planned_daily_minor: 10000,
          planned_cumulative_minor: 10000,
        },
        {
          day: 2,
          date: "2026-07-02",
          is_elapsed: true,
          actual_daily_minor: 15000,
          actual_cumulative_minor: 40000,
          planned_daily_minor: 10000,
          planned_cumulative_minor: 20000,
        },
        {
          day: 3,
          date: "2026-07-03",
          is_elapsed: false,
          actual_daily_minor: null,
          actual_cumulative_minor: null,
          planned_daily_minor: 10000,
          planned_cumulative_minor: 30000,
        },
      ],
    }

    assert.deepEqual(
      formatPaceFooterSummary(sampleSeries, "cumulative", "current"),
      {
        actualLabel: "Current actual",
        actualMinor: 180000,
        planLabel: "Plan",
        planMinor: 300000,
      },
    )
    assert.deepEqual(
      formatPaceFooterSummary(sampleSeries, "cumulative", "past"),
      {
        actualLabel: "Monthly actual",
        actualMinor: 180000,
        planLabel: "Plan",
        planMinor: 300000,
      },
    )
    assert.deepEqual(
      formatPaceFooterSummary(sampleSeries, "daily", "current"),
      {
        actualLabel: "Latest elapsed day",
        actualMinor: 15000,
        planLabel: "Even daily target",
        planMinor: 10000,
      },
    )
  })

  it("builds calm, deterministic Budget Insights copy with honest actionable state", () => {
    const overInsight: BudgetInsightItem = {
      code: "over_budget",
      severity: "over",
      count: 1,
      top_category_id: 14,
      top_category_name: "Dining",
      amount_minor: 50000,
      utilization_percent: 120,
      action: { kind: "filter_categories", category_type: "expense", health_filter: "over" },
    }
    const overCopy = buildBudgetInsightCopy(overInsight, "USD")
    assert.equal(overCopy.title, "1 category over budget")
    assert.match(overCopy.description, /Dining \(\+\$500\)/)
    assert.equal(overCopy.isActionable, true)

    const nearInsight: BudgetInsightItem = {
      code: "near_limit",
      severity: "warn",
      count: 2,
      top_category_id: 9,
      top_category_name: "Utilities",
      amount_minor: 1000,
      utilization_percent: 90,
      action: { kind: "filter_categories", category_type: "expense", health_filter: "near" },
    }
    const nearCopy = buildBudgetInsightCopy(nearInsight, "USD")
    assert.equal(nearCopy.title, "2 categories near the limit")
    assert.match(nearCopy.description, /Utilities \(90% used\) is at 85%–100%/)
    assert.equal(nearCopy.isActionable, true)

    const unbudgetedInsight: BudgetInsightItem = {
      code: "unbudgeted_expense",
      severity: "warn",
      count: 2,
      top_category_id: 55,
      top_category_name: "Coffee",
      amount_minor: 7500,
      utilization_percent: null,
      action: { kind: "open_unbudgeted" },
    }
    const unbudgetedCopy = buildBudgetInsightCopy(unbudgetedInsight, "USD")
    assert.match(unbudgetedCopy.title, /75\.00 unbudgeted spending/)
    assert.match(unbudgetedCopy.description, /2 unbudgeted categories/)
    assert.equal(unbudgetedCopy.isActionable, true)

    const emptyHealthy: BudgetInsightItem = {
      code: "healthy",
      severity: "ok",
      count: 0,
      top_category_id: null,
      top_category_name: null,
      amount_minor: null,
      utilization_percent: null,
      has_planned_expense_budgets: false,
      action: { kind: "filter_categories", category_type: "expense", health_filter: "all" },
    }
    assert.equal(buildBudgetInsightCopy(emptyHealthy, "USD").isActionable, false)

    const activeHealthy: BudgetInsightItem = {
      ...emptyHealthy,
      count: 3,
      has_planned_expense_budgets: true,
    }
    assert.equal(buildBudgetInsightCopy(activeHealthy, "USD").isActionable, true)
  })

  it("formats previous-month comparison labels cleanly with elapsed-day policy and null baseline guards", () => {
    const elapsedComparison: BudgetComparisonData = {
      previous_yyyy_mm: 202606,
      comparison_mode: "elapsed_same_days",
      currency_code: "USD",
      current_window: { from: "2026-07-01", to: "2026-07-12", days: 12 },
      previous_window: { from: "2026-06-01", to: "2026-06-12", days: 12 },
      current_actual_minor: 55000,
      previous_actual_minor: 50000,
      delta_minor: 5000,
      percent_change: 10,
    }
    const elapsedText = formatComparisonSummary(elapsedComparison, "July 2026")
    assert.match(elapsedText, /\+10% vs June 2026 \(12-day pace\) · not a forecast/)

    const zeroPriorComparison: BudgetComparisonData = {
      ...elapsedComparison,
      comparison_mode: "full_month",
      previous_actual_minor: 0,
      delta_minor: 55000,
      percent_change: null,
    }
    const zeroPriorText = formatComparisonSummary(zeroPriorComparison, "July 2026")
    assert.equal(zeroPriorText, "No June 2026 expenses recorded for comparison · not a forecast")

    const futureComparison: BudgetComparisonData = {
      ...elapsedComparison,
      comparison_mode: "none",
      previous_actual_minor: null,
      delta_minor: null,
      percent_change: null,
    }
    assert.equal(
      formatComparisonSummary(futureComparison, "December 2026"),
      "Based on December 2026 activity · not a forecast",
    )
  })

  it("round-trips Budgets -> Transactions URL filter parameters and rejects invalid inputs", () => {
    const url = buildTransactionsFilterUrl({
      categoryId: 14,
      categoryType: "expense",
      yyyyMm: 202606,
      transactionId: 501,
    })
    assert.ok(url.startsWith("/transactions?"))
    const parsed = parseTransactionsUrlFilters(url.slice("/transactions".length))
    assert.equal(parsed.hasInitialFilters, true)
    assert.equal(parsed.initialFilters.category_id, "14")
    assert.equal(parsed.initialFilters.type, "expense")
    assert.deepEqual(parsed.initialPeriod, { mode: "month", yyyyMm: 202606 })
    assert.equal(parsed.initialTransactionId, 501)

    // No query params preserves exact defaults cleanly
    const clean = parseTransactionsUrlFilters("")
    assert.equal(clean.hasInitialFilters, false)
    assert.deepEqual(clean.initialFilters, DEFAULT_ADVANCED_FILTERS)
    assert.deepEqual(clean.initialPeriod, DEFAULT_PERIOD_FILTER)
    assert.equal(clean.initialTransactionId, null)

    // Invalid params ignored safely
    const invalid = parseTransactionsUrlFilters(
      "?account_id=-1&category_id=abc&type=hacked&yyyy_mm=202613&date_from=2026-06-20&date_to=2026-06-01&transaction_id=-5",
    )
    assert.equal(invalid.hasInitialFilters, false)
    assert.deepEqual(invalid.initialFilters, DEFAULT_ADVANCED_FILTERS)
    assert.deepEqual(invalid.initialPeriod, DEFAULT_PERIOD_FILTER)
    assert.equal(invalid.initialTransactionId, null)

    // Account deep link hydrates account_id cleanly for View in Transactions
    const fromAccount = parseTransactionsUrlFilters("?account_id=7")
    assert.equal(fromAccount.hasInitialFilters, true)
    assert.equal(fromAccount.initialFilters.account_id, "7")
    assert.deepEqual(fromAccount.initialPeriod, DEFAULT_PERIOD_FILTER)
  })
})
