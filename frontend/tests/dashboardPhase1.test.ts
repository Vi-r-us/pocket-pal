import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { BALANCE_PRIVACY_MASK } from "@/features/accounts/utils/portfolio"
import { dashboardQueryKeys } from "@/features/dashboard/api/dashboardApi"
import {
  invalidateAllDashboardDependencies,
  mapCashFlowMonthsToHistoryRange,
  resolveAuthUserBaseCurrency,
} from "@/features/dashboard/hooks/useDashboardData"
import {
  buildDashboardAttentionSignals,
  deriveDashboardBalanceHistory,
  deriveDashboardBudgetHealth,
  deriveDashboardCreditCardObligations,
  deriveDashboardExpenseBreakdown,
  deriveDashboardFinancialPosition,
  deriveDashboardGoalsOverview,
  deriveDashboardMonthlyActivity,
  deriveDashboardRecentActivity,
  formatComparisonWindowLabel,
  formatDashboardAmountOrMask,
  resolveDashboardCurrencyScope,
} from "@/features/dashboard/utils/dashboardDerivers"
import type { BudgetAnalyticsData, BudgetSummaryData } from "@/features/budgets/types"
import type {
  AccountListItem,
  BalanceHistoryAnalyticsData,
  BillingOverviewData,
} from "@/types/account"
import type { MonthlyTransactionAnalyticsData } from "@/types/dashboard"
import type { GoalListItem } from "@/types/goal"
import type { TransactionsListData } from "@/types/transaction"

const makeAccount = (overrides: Partial<AccountListItem> = {}): AccountListItem => ({
  account_id: overrides.account_id ?? 1,
  name: overrides.name ?? "Main Bank",
  type: overrides.type ?? "bank",
  currency_code: overrides.currency_code ?? "INR",
  opening_balance_minor: overrides.opening_balance_minor ?? 0,
  balance_minor: overrides.balance_minor ?? 100000,
  credit_limit_minor: overrides.credit_limit_minor ?? null,
  institution_name: overrides.institution_name ?? null,
  account_number_last4: overrides.account_number_last4 ?? null,
  is_active: overrides.is_active ?? true,
  include_in_net_worth: overrides.include_in_net_worth ?? true,
  display_order: overrides.display_order ?? 1,
  notes: overrides.notes ?? null,
  created_at: "2026-01-01T00:00:00.000Z",
  updated_at: "2026-12-10T00:00:00.000Z",
  ...overrides,
})

const makeGoal = (overrides: Partial<GoalListItem> = {}): GoalListItem => ({
  public_id: overrides.public_id ?? "11111111-1111-4111-8111-111111111111",
  name: overrides.name ?? "Emergency Fund",
  target_amount_minor: overrides.target_amount_minor ?? 500000,
  target_currency: overrides.target_currency ?? "INR",
  category_id: overrides.category_id ?? 21,
  category: overrides.category ?? null,
  start_date: overrides.start_date ?? "2026-01-01",
  end_date: overrides.end_date === undefined ? "2026-12-31" : overrides.end_date,
  priority: overrides.priority ?? "high",
  monthly_plan_minor: overrides.monthly_plan_minor ?? 50000,
  icon_key: overrides.icon_key ?? "ShieldCheck",
  status: overrides.status ?? "active",
  progress_minor: overrides.progress_minor ?? 200000,
  allocated_minor: overrides.allocated_minor ?? 150000,
  transferred_minor: overrides.transferred_minor ?? 50000,
  on_time_progress_minor: overrides.on_time_progress_minor ?? 200000,
  post_deadline_minor: overrides.post_deadline_minor ?? 0,
  remaining_minor: overrides.remaining_minor ?? 300000,
  completion_percent: overrides.completion_percent ?? 40,
  required_monthly_minor: overrides.required_monthly_minor ?? 100000,
  months_remaining: overrides.months_remaining ?? 1,
  estimated_months_to_goal: overrides.estimated_months_to_goal ?? 6,
  estimated_completion_date: overrides.estimated_completion_date ?? "2027-06-01",
  is_completed: overrides.is_completed ?? false,
  is_overdue: overrides.is_overdue ?? false,
  health_status: overrides.health_status ?? "on_track",
  attribution_warning: overrides.attribution_warning ?? null,
  created_at: "2026-01-01T00:00:00.000Z",
  updated_at: "2026-12-10T00:00:00.000Z",
})

describe("Dashboard v3 Phase 1 — Financial Data Foundation & Purity Tests", () => {
  it("resolves currency scope safely without mixing currencies and handles empty accounts", () => {
    const emptyScope = resolveDashboardCurrencyScope({
      accounts: [],
      displayCurrency: null,
      userBaseCurrency: "USD",
    })
    assert.equal(emptyScope.scopedCurrencyCode, "USD")
    assert.equal(emptyScope.multiCurrencyScopeActive, false)

    const emptyPosition = deriveDashboardFinancialPosition({
      accounts: [],
      currencyScope: emptyScope,
      asOfDate: "2026-12-10",
    })
    assert.equal(emptyPosition.trackedNetPositionMinor, 0)
    assert.equal(emptyPosition.activeIncludedAccountsCount, 0)

    const multiScope = resolveDashboardCurrencyScope({
      accounts: [
        makeAccount({ account_id: 1, currency_code: "INR", balance_minor: 500000 }),
        makeAccount({ account_id: 2, currency_code: "USD", balance_minor: 20000 }),
      ],
      displayCurrency: "EUR", // unavailable in active accounts -> falls back cleanly
      userBaseCurrency: "INR",
    })
    assert.equal(multiScope.scopedCurrencyCode, "INR")
    assert.equal(multiScope.multiCurrencyScopeActive, true)
    assert.deepEqual(multiScope.excludedCurrencies, ["USD"])
  })

  it("derives tracked position honoring include_in_net_worth, inactive flags, overdrafts, and card overpayments", () => {
    const accounts: AccountListItem[] = [
      makeAccount({ account_id: 1, type: "bank", balance_minor: 500000 }),
      makeAccount({ account_id: 2, type: "cash", balance_minor: -10000 }), // overdrawn reduces assets
      makeAccount({ account_id: 3, type: "savings", balance_minor: 250000 }),
      makeAccount({
        account_id: 4,
        type: "savings",
        balance_minor: 900000,
        include_in_net_worth: false, // must stay excluded
      }),
      makeAccount({
        account_id: 5,
        type: "bank",
        balance_minor: 800000,
        is_active: false, // inactive must stay excluded
      }),
      makeAccount({
        account_id: 6,
        type: "credit_card",
        balance_minor: -120000,
        credit_limit_minor: 500000,
        outstanding_debt_minor: 120000,
        overpayment_credit_minor: 0,
        available_credit_minor: 380000,
      }),
      makeAccount({
        account_id: 7,
        type: "credit_card",
        balance_minor: 15000, // card overpayment must NOT inflate cashAvailableMinor
        credit_limit_minor: 300000,
        outstanding_debt_minor: 0,
        overpayment_credit_minor: 15000,
        available_credit_minor: 315000,
      }),
      makeAccount({
        account_id: 8,
        type: "bank",
        currency_code: "USD",
        balance_minor: 999999, // other currency excluded
      }),
    ]

    const scope = resolveDashboardCurrencyScope({
      accounts,
      displayCurrency: "INR",
      userBaseCurrency: "INR",
    })
    const pos = deriveDashboardFinancialPosition({
      accounts,
      currencyScope: scope,
      asOfDate: "2026-12-10",
    })

    assert.equal(pos.bankAndCashMinor, 490000) // 500000 - 10000
    assert.equal(pos.savingsAccountsMinor, 250000)
    assert.equal(pos.cashAvailableMinor, 740000) // card overpayment & credit limits excluded
    assert.equal(pos.trackedAssetsMinor, 740000)
    assert.equal(pos.creditOwedMinor, 120000)
    assert.equal(pos.cardOverpaymentMinor, 15000)
    assert.equal(pos.trackedNetPositionMinor, 635000) // 740000 - 120000 + 15000
    assert.equal(pos.excludedFromNetWorthCount, 1)
    assert.equal(pos.inactiveAccountsCount, 1)
    assert.equal(pos.hasOverdrawnAsset, true)
    assert.equal(pos.hasCardOverpayment, true)
  })

  it("derives monthly activity with fair UTC labels, favorability rules, and category tail aggregation", () => {
    const monthlyPayload: MonthlyTransactionAnalyticsData = {
      currency_code: "INR",
      minor_unit: 2,
      anchor_yyyy_mm: 202612,
      months: 6,
      as_of_date: "2026-12-10",
      month_status: "current",
      reporting_basis: "attributed_date",
      series: [
        {
          yyyy_mm: 202612,
          label: "Dec 26",
          period_start: "2026-12-01",
          period_end: "2026-12-31",
          is_incomplete: true,
          income_minor: 600000,
          expense_minor: 200000,
          savings_minor: 150000,
          surplus_minor: 400000,
          transaction_count: 8,
          currencies_present: ["INR"],
        },
      ],
      selected_month: {
        yyyy_mm: 202612,
        period_start: "2026-12-01",
        period_end: "2026-12-31",
        is_incomplete: true,
        income_minor: 600000,
        expense_minor: 200000,
        savings_minor: 150000,
        surplus_minor: 400000,
        comparison_mode: "elapsed_same_days",
        previous_yyyy_mm: 202611,
        comparison_windows: {
          current: { from: "2026-12-01", to: "2026-12-10", days: 10 },
          previous: { from: "2026-11-01", to: "2026-11-10", days: 10 },
        },
        comparisons: {
          income: {
            current_minor: 600000,
            previous_minor: 500000,
            delta_minor: 100000,
            percent_change: 20,
            direction: "up",
            favorable: true,
          },
          expense: {
            current_minor: 200000,
            previous_minor: 250000,
            delta_minor: -50000,
            percent_change: -20,
            direction: "down",
            favorable: true,
          },
          savings: {
            current_minor: 150000,
            previous_minor: 0,
            delta_minor: 150000,
            percent_change: null,
            direction: "up",
            favorable: true,
          },
          surplus: {
            current_minor: 400000,
            previous_minor: -20000,
            delta_minor: 420000,
            percent_change: null,
            direction: "up",
            favorable: true,
          },
        },
      },
      expense_categories: {
        currency_code: "INR",
        total_expense_minor: 200000,
        positive_categories_total_minor: 220000,
        net_refund_offset_minor: -20000,
        items: [
          { category_id: 1, category_name: "Rent", icon_key: "home", amount_minor: 100000, share_percent: 45.5, transaction_count: 1 },
          { category_id: 2, category_name: "Food", icon_key: "utensils", amount_minor: 50000, share_percent: 22.7, transaction_count: 4 },
          { category_id: 3, category_name: "Transport", icon_key: "car", amount_minor: 30000, share_percent: 13.6, transaction_count: 3 },
          { category_id: 4, category_name: "Bills", icon_key: "zap", amount_minor: 20000, share_percent: 9.1, transaction_count: 2 },
          { category_id: 5, category_name: "Shopping", icon_key: "bag", amount_minor: 12000, share_percent: 5.5, transaction_count: 2 },
          { category_id: 6, category_name: "Gifts", icon_key: "gift", amount_minor: 8000, share_percent: 3.6, transaction_count: 1 },
        ],
      },
    }

    assert.equal(formatComparisonWindowLabel(monthlyPayload.selected_month), "vs Nov 1–10")
    const activity = deriveDashboardMonthlyActivity(monthlyPayload)
    assert.equal(activity.expense.favorable, true)
    assert.equal(activity.savings.percentChange, null)
    assert.equal(activity.surplus.percentChange, null)

    const breakdown = deriveDashboardExpenseBreakdown(monthlyPayload.expense_categories, 5)
    assert.equal(breakdown.hasOtherBucket, true)
    assert.equal(breakdown.items.length, 5)
    assert.equal(breakdown.items[4].label, "Other")
    assert.equal(breakdown.items[4].amountMinor, 20000) // 12000 + 8000
    const positiveSum = breakdown.items.reduce((sum, item) => sum + item.amountMinor, 0)
    assert.equal(positiveSum + breakdown.netRefundOffsetMinor, monthlyPayload.selected_month.expense_minor)
  })

  it("derives per-card billed vs unbilled debt, budget health, historical status, and month-independent goals", () => {
    const accounts: AccountListItem[] = [
      makeAccount({
        account_id: 10,
        type: "credit_card",
        balance_minor: -18500,
        outstanding_debt_minor: 18500,
        overpayment_credit_minor: 0,
      }),
      makeAccount({
        account_id: 11,
        type: "credit_card",
        balance_minor: 3000, // overpayment on Card B must NOT cancel unbilled debt on Card A!
        outstanding_debt_minor: 0,
        overpayment_credit_minor: 3000,
      }),
    ]
    const overdueStatement = {
      statement_id: 101,
      user_id: 7,
      account_id: 10,
      account_name: "Sapphire Card",
      currency_code: "INR",
      period_start: "2026-11-01",
      period_end: "2026-11-30",
      statement_date: "2026-12-01",
      due_date: "2026-12-08",
      billed_amount_minor: 12000,
      minimum_due_minor: 1500,
      paid_amount_minor: 0,
      remaining_amount_minor: 12000,
      over_allocated_minor: 0,
      minimum_due_remaining_minor: 1500,
      minimum_satisfied: false,
      status: "overdue" as const,
      days_until_due: -2,
      is_paid: false,
      is_overdue: true,
      is_due_today: false,
      is_due_soon: false,
      ledger_cycle_purchases_minor: 12000,
      ledger_cycle_refunds_minor: 0,
      ledger_cycle_net_minor: 12000,
      ledger_cycle_tx_count: 2,
      discrepancy_minor: 0,
      reconciliation_status: "reconciled" as const,
      discrepancy_direction: "matched" as const,
      discrepancy_reasons: [],
      discrepancy_explanation: "",
      allocation_count: 0,
      source: "manual",
      notes: null,
    }
    const billingOverview: BillingOverviewData = {
      as_of_date: "2026-12-10",
      currency_code: "INR",
      available_currencies: ["INR"],
      multi_currency_scope_active: false,
      upcoming_due: overdueStatement,
      open_statements: [overdueStatement],
      open_statements_count: 1,
      total_unpaid_billed_minor: 12000,
      total_minimum_due_remaining_minor: 1500,
      liquid_funding_balance_minor: 8000,
      coverage_delta_minor: -4000,
      funding_accounts_count: 1,
      insights: [],
    }

    const cardObligations = deriveDashboardCreditCardObligations({
      accounts,
      billingOverview,
      scopedCurrencyCode: "INR",
    })
    assert.equal(cardObligations.totalCardOutstandingMinor, 18500)
    assert.equal(cardObligations.billedDueMinor, 12000)
    assert.equal(cardObligations.unbilledOutstandingMinor, 6500)
    assert.equal(cardObligations.cardOverpaymentMinor, 3000)
    assert.equal(cardObligations.hasOverdue, true)
    assert.equal(cardObligations.hasCoverageGap, true)

    const budgetSummary: BudgetSummaryData = {
      yyyy_mm: 202612,
      currency_code: "USD", // mismatch with INR dashboard scope must be flagged
      has_budget_period: true,
      sections: {
        expense: {
          planned_minor: 100000,
          actual_minor: 115000,
          budgeted_actual_minor: 95000,
          unbudgeted_actual_minor: 20000,
          remaining_minor: -15000,
          utilization_percent: 115,
          planned_category_count: 1,
          unbudgeted_category_count: 1,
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
          category_id: 10,
          category: { category_id: 10, name: "Dining", type: "expense" },
          category_type: "expense",
          amount_minor: 50000,
          actual_minor: 75000,
          spent_minor: 75000,
          remaining_minor: -25000,
          utilization_percent: 150,
        },
      ],
      totals: {
        budget_minor: 100000,
        spent_minor: 115000,
        unbudgeted_spent_minor: 20000,
        savings_minor: 0,
        remaining_minor: -15000,
        currency_code: "USD",
      },
    }
    const budgetAnalytics: BudgetAnalyticsData = {
      yyyy_mm: 202612,
      month_status: "current",
      days_in_month: 31,
      cutoff_day: 10,
      cutoff_date: "2026-12-10",
      currency_code: "USD",
      insights: [],
      pace: {
        expense: { planned_minor: 100000, actual_minor: 115000, daily_target_minor: 3226, future_attributed_minor: 0, has_activity_or_plan: true, days: [] },
        income: { planned_minor: 0, actual_minor: 0, daily_target_minor: 0, future_attributed_minor: 0, has_activity_or_plan: false, days: [] },
        savings: { planned_minor: 0, actual_minor: 0, daily_target_minor: 0, future_attributed_minor: 0, has_activity_or_plan: false, days: [] },
      },
      comparison: {
        previous_yyyy_mm: 202611,
        comparison_mode: "elapsed_same_days",
        currency_code: "USD",
        current_window: null,
        previous_window: null,
        current_actual_minor: 115000,
        previous_actual_minor: 90000,
        delta_minor: 25000,
        percent_change: 27.8,
      },
    }
    const budgetHealth = deriveDashboardBudgetHealth({
      summary: budgetSummary,
      analytics: budgetAnalytics,
      dashboardScopedCurrency: "INR",
    })
    assert.equal(budgetHealth.currencyMismatchWithDashboardScope, true)
    assert.equal(budgetHealth.overspentCategoriesCount, 1)
    assert.equal(budgetHealth.topOverspentCategoryName, "Dining")

    const goalsOverview = deriveDashboardGoalsOverview({
      goals: [
        makeGoal({ public_id: "g-comp", is_completed: true, completion_percent: 100, priority: "low" }),
        makeGoal({ public_id: "g-att", health_status: "needs_attention", priority: "high", is_completed: false }),
        makeGoal({ public_id: "g-arch", status: "archived", target_currency: "USD" }),
      ],
      scopedCurrencyCode: "INR",
    })
    assert.equal(goalsOverview.isMonthIndependent, true)
    assert.equal(goalsOverview.activeCount, 2)
    assert.equal(goalsOverview.archivedCount, 1)
    assert.equal(goalsOverview.featuredGoals[0].public_id, "g-att")

    const balHistInput: BalanceHistoryAnalyticsData = {
      scope: "portfolio",
      account_id: null,
      currency_code: "INR",
      available_currencies: ["INR"],
      range: "6m",
      as_of_date: "2026-12-10",
      history_status: "partial_drift",
      is_reconciled_to_current_balance: false,
      drift_minor: 1200,
      points: [],
      summary: {
        start_balance_minor: 500000,
        end_balance_minor: 635000,
        net_change_minor: 135000,
        high_balance_minor: 650000,
        low_balance_minor: 450000,
      },
    }
    const hist = deriveDashboardBalanceHistory(balHistInput)
    assert.equal(hist.historyStatus, "partial_drift")
    assert.equal(hist.driftMinor, 1200)

    const maskedSignals = buildDashboardAttentionSignals({
      position: null,
      activity: null,
      budgetHealth,
      creditObligations: cardObligations,
      goalsOverview,
      privacyMaskActive: true,
    })
    assert.equal(maskedSignals.length, 3)
    assert.equal(maskedSignals[0].id, "billing-overdue")
    assert.equal(maskedSignals[0].metricText, BALANCE_PRIVACY_MASK)
    assert.equal(formatDashboardAmountOrMask(12000, "INR", true), BALANCE_PRIVACY_MASK)
  })

  it("maps recent activity safely, supports query key prefixes across mutations, and resolves auth/range helpers", async () => {
    const recentResponse: TransactionsListData = {
      items: [
        {
          transaction_id: 501,
          amount_minor: 45000,
          currency: "INR",
          type: "savings",
          source: "transfer",
          description: "Vault Deposit",
          notes: null,
          metadata: { savings_mode: "transfer", transfer_leg: "primary" },
          timestamp: "2026-12-09T10:00:00.000Z",
          accounting_date: "2026-12-10",
          account: { account_id: 1, name: "Bank", type: "bank", currency_code: "INR" },
          category: { category_id: 9, group_id: 3, name: "Goal", type: "savings", icon_key: "piggy-bank", group: null },
        },
      ],
      page: 1,
      limit: 5,
      total: 1,
      totalPages: 1,
    }
    const recent = deriveDashboardRecentActivity({
      yyyyMm: 202612,
      periodStart: "2026-12-01",
      periodEnd: "2026-12-31",
      response: recentResponse,
    })
    assert.equal(recent.items[0].effectiveDate, "2026-12-10")
    assert.equal(recent.items[0].isTransferPrimary, true)

    assert.equal(mapCashFlowMonthsToHistoryRange(3), "3m")
    assert.equal(mapCashFlowMonthsToHistoryRange(6), "6m")
    assert.equal(mapCashFlowMonthsToHistoryRange(12), "1y")
    assert.equal(resolveAuthUserBaseCurrency({ base_currency: " usd " }), "USD")
    assert.equal(resolveAuthUserBaseCurrency(null), null)

    // Verify all query keys start under canonical domain prefixes for cross-page invalidation
    assert.equal(dashboardQueryKeys.accountsPortfolio()[0], "accounts")
    assert.equal(dashboardQueryKeys.accountsBillingOverview("INR")[0], "accounts")
    assert.equal(dashboardQueryKeys.accountsBalanceHistory("INR", "6m", "2026-12-10")[0], "accounts")
    assert.equal(dashboardQueryKeys.transactionsMonthlyAnalytics(202612, 6, "INR")[0], "transactions")
    assert.equal(dashboardQueryKeys.transactionsRecent(202612, 5)[0], "transactions")
    assert.equal(dashboardQueryKeys.budgetsSummary(202612)[0], "budgets")
    assert.equal(dashboardQueryKeys.budgetsAnalytics(202612)[0], "budgets")
    assert.equal(dashboardQueryKeys.goalsList()[0], "goals")

    const invalidatedKeys: string[] = []
    await invalidateAllDashboardDependencies({
      invalidateQueries: async ({ queryKey }: { queryKey: readonly unknown[] }) => {
        invalidatedKeys.push(String(queryKey[0]))
      },
    } as never)
    assert.deepEqual(invalidatedKeys.sort(), ["accounts", "budgets", "goals", "transactions"])
  })
})
