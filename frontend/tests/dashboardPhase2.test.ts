import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { BALANCE_PRIVACY_MASK } from "@/features/accounts/utils/portfolio"
import { parseTransactionsUrlFilters } from "@/features/budgets/utils"
import {
  buildDashboardAttentionSignals,
  buildTransactionDrilldownUrl,
  deriveDashboardBudgetHealth,
  deriveDashboardGoalsOverview,
  deriveVerifiedPositionHeroTrend,
  getPreviousMonthEndIso,
  sliceBalanceHistoryForRange,
  sliceCashFlowSeries,
} from "@/features/dashboard/utils/dashboardDerivers"
import {
  buildSeriesSparklinePaths,
  formatIsoCalendarDate,
  formatSignedPercentText,
  stepChartCursorIndex,
} from "@/features/dashboard/utils/dashboardPresentation"
import type { BudgetSummaryData } from "@/features/budgets/types"
import type {
  DashboardBalanceHistorySummary,
  MonthlyAnalyticsSeriesPoint,
} from "@/types/dashboard"
import type { GoalListItem } from "@/types/goal"

const makeBalanceHistory = (
  overrides: Partial<DashboardBalanceHistorySummary> = {},
): DashboardBalanceHistorySummary => ({
  currencyCode: "INR",
  range: "1y",
  asOfDate: "2026-12-10",
  historyStatus: "ok",
  isReconciled: true,
  driftMinor: 0,
  points: [
    {
      date: "2026-05-15",
      balance_minor: 80000,
      assets_balance_minor: 80000,
      credit_card_debt_minor: 0,
      daily_delta_minor: 0,
      tx_count: 1,
    },
    {
      date: "2026-10-31",
      balance_minor: 100000,
      assets_balance_minor: 110000,
      credit_card_debt_minor: 10000,
      daily_delta_minor: 5000,
      tx_count: 2,
    },
    {
      date: "2026-11-28",
      balance_minor: 120000,
      assets_balance_minor: 130000,
      credit_card_debt_minor: 10000,
      daily_delta_minor: 20000,
      tx_count: 3,
    },
    {
      date: "2026-12-10",
      balance_minor: 150000,
      assets_balance_minor: 155000,
      credit_card_debt_minor: 5000,
      daily_delta_minor: 30000,
      tx_count: 2,
    },
  ],
  startBalanceMinor: 80000,
  endBalanceMinor: 150000,
  netChangeMinor: 70000,
  highBalanceMinor: 150000,
  lowBalanceMinor: 80000,
  ...overrides,
})

const makeCashFlowPoint = (yyyyMm: number): MonthlyAnalyticsSeriesPoint => ({
  yyyy_mm: yyyyMm,
  label: String(yyyyMm),
  period_start: "2026-01-01",
  period_end: "2026-01-31",
  is_incomplete: false,
  income_minor: yyyyMm,
  expense_minor: Math.floor(yyyyMm / 2),
  savings_minor: 1000,
  surplus_minor: yyyyMm - Math.floor(yyyyMm / 2),
  transaction_count: 2,
  currencies_present: ["INR"],
})

describe("Dashboard v3 Phase 2 — Presentation & Chart Data Helpers", () => {
  it("computes previous calendar month end ISO strings safely across year and leap boundaries", () => {
    assert.equal(getPreviousMonthEndIso(202612), "2026-11-30")
    assert.equal(getPreviousMonthEndIso(202601), "2025-12-31")
    assert.equal(getPreviousMonthEndIso(202403), "2024-02-29")
    assert.equal(getPreviousMonthEndIso(202503), "2025-02-28")
  })

  it("derives verified hero trend only when historyStatus is ok and baseline exists", () => {
    const history = makeBalanceHistory()
    const trend = deriveVerifiedPositionHeroTrend(history, "2026-11-30")
    assert.ok(trend)
    assert.equal(trend.previousDate, "2026-11-28")
    assert.equal(trend.previousBalanceMinor, 120000)
    assert.equal(trend.deltaMinor, 30000)
    assert.equal(trend.direction, "up")
    assert.equal(trend.percentChange, 25)
    assert.deepEqual(trend.sparklinePoints, [80000, 100000, 120000, 150000])

    assert.equal(
      deriveVerifiedPositionHeroTrend(
        makeBalanceHistory({ historyStatus: "partial_drift" }),
        "2026-11-30",
      ),
      null,
    )
    assert.equal(
      deriveVerifiedPositionHeroTrend(
        makeBalanceHistory({ historyStatus: "flat_opening_only" }),
        "2026-11-30",
      ),
      null,
    )
    assert.equal(
      deriveVerifiedPositionHeroTrend(
        makeBalanceHistory({ points: [history.points[0]] }),
        "2026-11-30",
      ),
      null,
    )
    assert.equal(
      deriveVerifiedPositionHeroTrend(history, "2026-01-31"),
      null,
    )
  })

  it("avoids misleading percentage changes when baseline balance is zero or negative", () => {
    const zeroBaseline = makeBalanceHistory({
      points: [
        {
          date: "2026-11-30",
          balance_minor: 0,
          assets_balance_minor: 0,
          credit_card_debt_minor: 0,
          daily_delta_minor: 0,
          tx_count: 1,
        },
        {
          date: "2026-12-10",
          balance_minor: 50000,
          assets_balance_minor: 50000,
          credit_card_debt_minor: 0,
          daily_delta_minor: 50000,
          tx_count: 1,
        },
      ],
    })
    const trend = deriveVerifiedPositionHeroTrend(zeroBaseline, "2026-11-30")
    assert.ok(trend)
    assert.equal(trend.deltaMinor, 50000)
    assert.equal(trend.percentChange, null)
  })

  it("slices 12-month cash flow and balance history locally without mutation or synthetic points", () => {
    const series = Array.from({ length: 12 }, (_, idx) =>
      makeCashFlowPoint(202601 + idx),
    )
    const sliced3 = sliceCashFlowSeries(series, 3)
    const sliced6 = sliceCashFlowSeries(series, 6)
    const sliced12 = sliceCashFlowSeries(series, 12)

    assert.equal(sliced3.length, 3)
    assert.equal(sliced3[0].yyyy_mm, 202610)
    assert.equal(sliced6.length, 6)
    assert.equal(sliced6[0].yyyy_mm, 202607)
    assert.equal(sliced12.length, 12)
    assert.equal(series.length, 12)

    const history = makeBalanceHistory()
    const hist3 = sliceBalanceHistoryForRange(history, 3)
    assert.equal(hist3.range, "3m")
    assert.equal(hist3.points.length, 3)
    assert.equal(hist3.startBalanceMinor, 100000)
    assert.equal(hist3.endBalanceMinor, 150000)
    assert.equal(hist3.netChangeMinor, 50000)
    assert.equal(hist3.highBalanceMinor, 150000)
    assert.equal(hist3.lowBalanceMinor, 100000)

    const emptySliced = sliceBalanceHistoryForRange(
      makeBalanceHistory({ points: [] }),
      3,
    )
    assert.equal(emptySliced.points.length, 0)
    assert.equal(emptySliced.netChangeMinor, 0)
  })

  it("derives sorted watchCategories for BudgetHealthCard top categories", () => {
    const summary: BudgetSummaryData = {
      yyyy_mm: 202612,
      currency_code: "INR",
      has_budget_period: true,
      sections: {
        expense: {
          planned_minor: 50000,
          actual_minor: 45000,
          budgeted_actual_minor: 45000,
          unbudgeted_actual_minor: 0,
          remaining_minor: 5000,
          utilization_percent: 90,
          planned_category_count: 4,
          unbudgeted_category_count: 0,
        },
        income: {
          planned_minor: 0,
          actual_minor: 0,
          budgeted_actual_minor: 0,
          unbudgeted_actual_minor: 0,
          remaining_minor: 0,
          utilization_percent: 0,
          planned_category_count: 0,
          unbudgeted_category_count: 0,
        },
        savings: {
          planned_minor: 0,
          actual_minor: 0,
          budgeted_actual_minor: 0,
          unbudgeted_actual_minor: 0,
          remaining_minor: 0,
          utilization_percent: 0,
          planned_category_count: 0,
          unbudgeted_category_count: 0,
        },
      },
      summaries: [
        {
          budget_id: 1,
          category_id: 11,
          category_type: "expense",
          amount_minor: 10000,
          actual_minor: 5000,
          spent_minor: 5000,
          remaining_minor: 5000,
          category: { category_id: 11, name: "Utilities", type: "expense" },
        },
        {
          budget_id: 2,
          category_id: 12,
          category_type: "expense",
          amount_minor: 10000,
          actual_minor: 12500,
          spent_minor: 12500,
          remaining_minor: -2500,
          category: { category_id: 12, name: "Dining", type: "expense" },
        },
        {
          budget_id: 3,
          category_id: 13,
          category_type: "expense",
          amount_minor: 20000,
          actual_minor: 18000,
          spent_minor: 18000,
          remaining_minor: 2000,
          category: { category_id: 13, name: "Groceries", type: "expense" },
        },
        {
          budget_id: 4,
          category_id: 14,
          category_type: "expense",
          amount_minor: 10000,
          actual_minor: 6000,
          spent_minor: 6000,
          remaining_minor: 4000,
          category: { category_id: 14, name: "Transport", type: "expense" },
        },
      ],
      totals: {
        budget_minor: 50000,
        spent_minor: 45000,
        unbudgeted_spent_minor: 0,
        savings_minor: 0,
        remaining_minor: 5000,
        currency_code: "INR",
      },
    }

    const result = deriveDashboardBudgetHealth({
      summary,
      dashboardScopedCurrency: "INR",
    })

    assert.equal(result.watchCategories.length, 3)
    assert.deepEqual(
      result.watchCategories.map((c) => [c.categoryName, c.health]),
      [
        ["Dining", "over"],
        ["Groceries", "near"],
        ["Transport", "on"],
      ],
    )
  })

  it("builds valid Transactions deep-link URLs compatible with parseTransactionsUrlFilters", () => {
    const expenseCatUrl = buildTransactionDrilldownUrl({
      yyyyMm: 202612,
      type: "expense",
      categoryId: 42,
    })
    const parsedCat = parseTransactionsUrlFilters(expenseCatUrl.split("?")[1] || "")
    assert.equal(parsedCat.initialFilters.type, "expense")
    assert.equal(parsedCat.initialFilters.category_id, "42")
    assert.deepEqual(parsedCat.initialPeriod, { mode: "month", yyyyMm: 202612 })

    const transferTxUrl = buildTransactionDrilldownUrl({
      yyyyMm: 202612,
      type: "transfer",
      transactionId: 909,
    })
    const parsedTransfer = parseTransactionsUrlFilters(
      transferTxUrl.split("?")[1] || "",
    )
    assert.equal(parsedTransfer.initialFilters.type, "all")
    assert.equal(parsedTransfer.initialTransactionId, 909)
  })

  it("generates sparkline SVG paths safely and enforces privacy masking on percentages", () => {
    assert.equal(buildSeriesSparklinePaths([]), null)
    assert.equal(buildSeriesSparklinePaths([100]), null)

    const flat = buildSeriesSparklinePaths([500, 500, 500], 100, 40, 4)
    assert.ok(flat)
    assert.equal(flat.linePath.includes("NaN"), false)
    assert.ok(flat.areaPath.endsWith("Z"))

    const rising = buildSeriesSparklinePaths([100, 200, 400], 100, 40, 4)
    assert.ok(rising)
    assert.ok(rising.linePath.startsWith("M4 "))

    assert.equal(formatIsoCalendarDate("2026-12-05"), "Dec 5, 2026")
    assert.equal(
      formatSignedPercentText(12.4, "up", true),
      BALANCE_PRIVACY_MASK,
    )
    assert.equal(formatSignedPercentText(12.4, "up", false), "+12.4%")
    assert.equal(formatSignedPercentText(-4.5, "down", false), "\u22124.5%")
  })

  it("steps keyboard chart cursor indices safely across bounds", () => {
    assert.equal(stepChartCursorIndex(null, 0, "next"), null)
    assert.equal(stepChartCursorIndex(null, 6, "next"), 0)
    assert.equal(stepChartCursorIndex(null, 6, "prev"), 5)
    assert.equal(stepChartCursorIndex(2, 6, "next"), 3)
    assert.equal(stepChartCursorIndex(5, 6, "next"), 5)
    assert.equal(stepChartCursorIndex(0, 6, "prev"), 0)
    assert.equal(stepChartCursorIndex(3, 6, "first"), 0)
    assert.equal(stepChartCursorIndex(1, 6, "last"), 5)
  })

  it("prioritizes attention signals deterministically and enforces privacy masking on metrics", () => {
    const signalsMasked = buildDashboardAttentionSignals({
      position: null,
      activity: null,
      budgetHealth: {
        yyyyMm: 202612,
        currencyCode: "INR",
        currencyMismatchWithDashboardScope: false,
        hasBudgetPeriod: true,
        plannedMinor: 10000,
        actualMinor: 14000,
        remainingMinor: -4000,
        utilizationPercent: 140,
        plannedCategoryCount: 1,
        unbudgetedActualMinor: 0,
        unbudgetedCategoryCount: 0,
        overspentCategoriesCount: 1,
        nearLimitCategoriesCount: 0,
        topOverspentCategoryName: "Dining",
        topOverspentExcessMinor: 4000,
        watchCategories: [],
        insights: [],
      },
      creditObligations: {
        currencyCode: "INR",
        availableCurrencies: ["INR"],
        multiCurrencyScopeActive: false,
        asOfDate: "2026-12-10",
        activeCardsCount: 1,
        totalCardOutstandingMinor: 50000,
        billedDueMinor: 50000,
        unbilledOutstandingMinor: 0,
        cardOverpaymentMinor: 0,
        minimumDueRemainingMinor: 5000,
        openStatementsCount: 1,
        hasOverdue: true,
        overdueCount: 1,
        upcomingDue: null,
        liquidFundingBalanceMinor: 200000,
        coverageDeltaMinor: 150000,
        hasCoverageGap: false,
        hasDiscrepancy: false,
        insights: [],
      },
      goalsOverview: null,
      privacyMaskActive: true,
    })

    assert.equal(signalsMasked[0].domain, "billing")
    assert.equal(signalsMasked[0].metricText, BALANCE_PRIVACY_MASK)
    assert.equal(signalsMasked[1].domain, "budgets")
    assert.equal(signalsMasked[1].metricText, BALANCE_PRIVACY_MASK)
  })

  it("keeps multi-currency goals separated into distinct non-mixed buckets", () => {
    const baseGoal = (overrides: Partial<GoalListItem>): GoalListItem => ({
      public_id: "11111111-1111-4111-8111-111111111111",
      name: "Goal",
      target_amount_minor: 100000,
      target_currency: "INR",
      category_id: 10,
      category: null,
      start_date: "2026-01-01",
      end_date: "2026-12-31",
      priority: "medium",
      monthly_plan_minor: 10000,
      icon_key: "Target",
      status: "active",
      progress_minor: 25000,
      allocated_minor: 25000,
      transferred_minor: 0,
      on_time_progress_minor: 25000,
      post_deadline_minor: 0,
      remaining_minor: 75000,
      completion_percent: 25,
      required_monthly_minor: 10000,
      months_remaining: 1,
      estimated_months_to_goal: 8,
      estimated_completion_date: "2027-08-01",
      is_completed: false,
      is_overdue: false,
      health_status: "on_track",
      attribution_warning: null,
      created_at: "2026-01-01T00:00:00.000Z",
      updated_at: "2026-12-10T00:00:00.000Z",
      ...overrides,
    })

    const overview = deriveDashboardGoalsOverview({
      goals: [
        baseGoal({
          public_id: "11111111-1111-4111-8111-111111111111",
          name: "Emergency",
          target_currency: "INR",
          progress_minor: 25000,
          target_amount_minor: 100000,
        }),
        baseGoal({
          public_id: "22222222-2222-4222-8222-222222222222",
          name: "Travel USD",
          target_currency: "USD",
          progress_minor: 5000,
          target_amount_minor: 20000,
        }),
      ],
      scopedCurrencyCode: "INR",
    })

    assert.equal(overview.isMonthIndependent, true)
    assert.equal(overview.isMultiCurrency, true)
    assert.equal(overview.scopedCurrency, "INR")
    assert.equal(overview.scopedSavedMinor, 25000)
    assert.equal(overview.otherCurrencyBuckets.length, 1)
    assert.equal(overview.otherCurrencyBuckets[0].currency, "USD")
    assert.equal(overview.otherCurrencyBuckets[0].savedMinor, 5000)
  })
})
