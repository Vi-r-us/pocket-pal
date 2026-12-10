import {
  BALANCE_PRIVACY_MASK,
  getAccountMinorExponent,
  toMinorNumber,
} from "@/features/accounts/utils/portfolio"
import {
  compareAttentionUrgency,
  deriveGoalWorkspaceSummary,
} from "@/features/goals/utils/goalsSummary"
import { formatMinorCurrency } from "@/features/transactions/utils/presentation"
import { yyyyMmToDateRange } from "@/lib/month"
import type { BudgetAnalyticsData, BudgetSummaryData } from "@/features/budgets/types"
import type {
  AccountListItem,
  BalanceHistoryAnalyticsData,
  BillingOverviewData,
} from "@/types/account"
import type {
  DashboardActivityMetric,
  DashboardAttentionSignal,
  DashboardBalanceHistorySummary,
  DashboardBudgetHealthSummary,
  DashboardBudgetWatchCategory,
  DashboardCashFlowRange,
  DashboardCreditCardObligationsSummary,
  DashboardCurrencyScope,
  DashboardExpenseBreakdownItem,
  DashboardExpenseBreakdownSummary,
  DashboardFinancialPositionSummary,
  DashboardGoalsOverviewSummary,
  DashboardMonthlyActivitySummary,
  DashboardPositionHeroTrend,
  DashboardRecentActivitySummary,
  DashboardRecentTransactionItem,
  MonthlyAnalyticsComparisonMetric,
  MonthlyAnalyticsSeriesPoint,
  MonthlyTransactionAnalyticsData,
} from "@/types/dashboard"
import type { GoalListItem } from "@/types/goal"
import type { TransactionsListData } from "@/types/transaction"

const DEFAULT_EXPENSE_PALETTE = [
  "var(--chart-1)",
  "var(--chart-2)",
  "var(--chart-3)",
  "var(--chart-4)",
  "var(--chart-5)",
] as const

const SHORT_MONTH_NAMES = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const

const normalizeCurrencyCode = (code?: string | null): string =>
  (code ?? "").trim().toUpperCase()

const formatUtcDateShort = (dateOnly?: string | null): string => {
  if (!dateOnly) return ""
  const match = String(dateOnly).trim().match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (!match) return String(dateOnly)
  const monthIdx = Number(match[2]) - 1
  const day = Number(match[3])
  return `${SHORT_MONTH_NAMES[monthIdx] ?? match[2]} ${day}`
}

const formatYyyyMmShort = (yyyyMm: number): string => {
  const str = String(yyyyMm)
  if (!/^\d{6}$/.test(str)) return str
  const monthIdx = Number(str.slice(4, 6)) - 1
  return SHORT_MONTH_NAMES[monthIdx] ?? str
}

export const formatComparisonWindowLabel = (
  analytics: MonthlyTransactionAnalyticsData["selected_month"],
): string | null => {
  if (analytics.comparison_mode === "none") {
    return null
  }
  const prevWindow = analytics.comparison_windows?.previous
  if (analytics.comparison_mode === "elapsed_same_days" && prevWindow) {
    const startMatch = prevWindow.from.match(/^(\d{4})-(\d{2})-(\d{2})/)
    const endMatch = prevWindow.to.match(/^(\d{4})-(\d{2})-(\d{2})/)
    if (startMatch && endMatch) {
      const monthName =
        SHORT_MONTH_NAMES[Number(startMatch[2]) - 1] ?? startMatch[2]
      return `vs ${monthName} ${Number(startMatch[3])}–${Number(endMatch[3])}`
    }
  }
  return `vs ${formatYyyyMmShort(analytics.previous_yyyy_mm)}`
}

export const formatDashboardAmountOrMask = (
  minor: number | string,
  currencyCode: string,
  privacyMaskActive: boolean,
): string => {
  if (privacyMaskActive) return BALANCE_PRIVACY_MASK
  return formatMinorCurrency(toMinorNumber(minor), currencyCode || "INR")
}

export const resolveDashboardCurrencyScope = ({
  accounts,
  displayCurrency,
  userBaseCurrency,
}: {
  accounts: readonly AccountListItem[]
  displayCurrency?: string | null
  userBaseCurrency?: string | null
}): DashboardCurrencyScope => {
  const activeAccounts = accounts.filter((account) => account.is_active !== false)
  const currencySource = activeAccounts.length > 0 ? activeAccounts : accounts

  const availableCurrencies = [
    ...new Set(
      currencySource
        .map((account) => normalizeCurrencyCode(account.currency_code))
        .filter(Boolean),
    ),
  ].sort()

  const preferred = normalizeCurrencyCode(displayCurrency)
  const base = normalizeCurrencyCode(userBaseCurrency)

  let scopedCurrencyCode = preferred || base || "INR"
  if (availableCurrencies.length > 0) {
    if (preferred && availableCurrencies.includes(preferred)) {
      scopedCurrencyCode = preferred
    } else if (base && availableCurrencies.includes(base)) {
      scopedCurrencyCode = base
    } else {
      scopedCurrencyCode = availableCurrencies[0]
    }
  } else if (base && !preferred) {
    scopedCurrencyCode = base
  }

  const excludedCurrencies = availableCurrencies.filter(
    (code) => code !== scopedCurrencyCode,
  )

  return {
    scopedCurrencyCode,
    scopedMinorUnit: getAccountMinorExponent(scopedCurrencyCode),
    availableCurrencies,
    multiCurrencyScopeActive: availableCurrencies.length > 1,
    excludedCurrencies,
  }
}

export const deriveDashboardFinancialPosition = ({
  accounts,
  currencyScope,
  asOfDate,
}: {
  accounts: readonly AccountListItem[]
  currencyScope: DashboardCurrencyScope
  asOfDate: string
}): DashboardFinancialPositionSummary => {
  const scopedAccounts = accounts.filter(
    (account) => normalizeCurrencyCode(account.currency_code) === currencyScope.scopedCurrencyCode,
  )

  let inactiveAccountsCount = 0
  let excludedFromNetWorthCount = 0
  let activeIncludedAccountsCount = 0
  let trackedAssetsMinor = 0
  let bankAndCashMinor = 0
  let savingsAccountsMinor = 0
  let otherAssetsMinor = 0
  let creditOwedMinor = 0
  let cardOverpaymentMinor = 0
  let hasOverdrawnAsset = false
  let hasCardOverpayment = false

  for (const account of scopedAccounts) {
    if (account.is_active === false) {
      inactiveAccountsCount += 1
      continue
    }
    if (account.include_in_net_worth === false) {
      excludedFromNetWorthCount += 1
      continue
    }

    activeIncludedAccountsCount += 1
    const balanceMinor = toMinorNumber(account.balance_minor)
    const accountType = String(account.type || "").toLowerCase()

    if (accountType === "credit_card") {
      const outstanding =
        account.outstanding_debt_minor != null
          ? Math.max(0, toMinorNumber(account.outstanding_debt_minor))
          : Math.max(0, -balanceMinor)
      const overpayment =
        account.overpayment_credit_minor != null
          ? Math.max(0, toMinorNumber(account.overpayment_credit_minor))
          : Math.max(0, balanceMinor)

      creditOwedMinor += outstanding
      cardOverpaymentMinor += overpayment
      if (overpayment > 0) {
        hasCardOverpayment = true
      }
      continue
    }

    trackedAssetsMinor += balanceMinor
    if (balanceMinor < 0) {
      hasOverdrawnAsset = true
    }

    if (accountType === "bank" || accountType === "cash") {
      bankAndCashMinor += balanceMinor
    } else if (accountType === "savings") {
      savingsAccountsMinor += balanceMinor
    } else {
      otherAssetsMinor += balanceMinor
    }
  }

  const cashAvailableMinor = bankAndCashMinor + savingsAccountsMinor
  const trackedNetPositionMinor =
    trackedAssetsMinor - creditOwedMinor + cardOverpaymentMinor

  return {
    scopedCurrencyCode: currencyScope.scopedCurrencyCode,
    scopedMinorUnit: currencyScope.scopedMinorUnit,
    availableCurrencies: currencyScope.availableCurrencies,
    multiCurrencyScopeActive: currencyScope.multiCurrencyScopeActive,
    excludedCurrencies: currencyScope.excludedCurrencies,
    asOfDate,
    trackedNetPositionMinor,
    trackedAssetsMinor,
    bankAndCashMinor,
    savingsAccountsMinor,
    otherAssetsMinor,
    cashAvailableMinor,
    creditOwedMinor,
    cardOverpaymentMinor,
    activeIncludedAccountsCount,
    excludedFromNetWorthCount,
    inactiveAccountsCount,
    hasOverdrawnAsset,
    hasCardOverpayment,
  }
}

const buildActivityMetric = ({
  key,
  label,
  amountMinor,
  currencyCode,
  comparison,
  comparisonMode,
  comparisonLabel,
}: {
  key: DashboardActivityMetric["key"]
  label: string
  amountMinor: number
  currencyCode: string
  comparison: MonthlyAnalyticsComparisonMetric
  comparisonMode: DashboardMonthlyActivitySummary["comparisonMode"]
  comparisonLabel: string | null
}): DashboardActivityMetric => ({
  key,
  label,
  amountMinor,
  currencyCode,
  previousMinor: comparison.previous_minor,
  deltaMinor: comparison.delta_minor,
  percentChange: comparison.percent_change,
  direction: comparison.direction,
  favorable: comparison.favorable,
  comparisonMode,
  comparisonLabel,
})

export const deriveDashboardMonthlyActivity = (
  analytics: MonthlyTransactionAnalyticsData,
): DashboardMonthlyActivitySummary => {
  const { selected_month: month, currency_code: currencyCode } = analytics
  const comparisonWindowLabel = formatComparisonWindowLabel(month)

  return {
    yyyyMm: month.yyyy_mm,
    currencyCode,
    periodStart: month.period_start,
    periodEnd: month.period_end,
    isIncomplete: month.is_incomplete,
    comparisonMode: month.comparison_mode,
    comparisonWindowLabel,
    income: buildActivityMetric({
      key: "income",
      label: "Income",
      amountMinor: toMinorNumber(month.income_minor),
      currencyCode,
      comparison: month.comparisons.income,
      comparisonMode: month.comparison_mode,
      comparisonLabel: comparisonWindowLabel,
    }),
    expense: buildActivityMetric({
      key: "expense",
      label: "Spending",
      amountMinor: toMinorNumber(month.expense_minor),
      currencyCode,
      comparison: month.comparisons.expense,
      comparisonMode: month.comparison_mode,
      comparisonLabel: comparisonWindowLabel,
    }),
    savings: buildActivityMetric({
      key: "savings",
      label: "Saved",
      amountMinor: toMinorNumber(month.savings_minor),
      currencyCode,
      comparison: month.comparisons.savings,
      comparisonMode: month.comparison_mode,
      comparisonLabel: comparisonWindowLabel,
    }),
    surplus: buildActivityMetric({
      key: "surplus",
      label: "Surplus",
      amountMinor: toMinorNumber(month.surplus_minor),
      currencyCode,
      comparison: month.comparisons.surplus,
      comparisonMode: month.comparison_mode,
      comparisonLabel: comparisonWindowLabel,
    }),
  }
}

export const deriveDashboardBalanceHistory = (
  data: BalanceHistoryAnalyticsData,
): DashboardBalanceHistorySummary => ({
  currencyCode: data.currency_code || "INR",
  range: data.range,
  asOfDate: data.as_of_date,
  historyStatus: data.history_status,
  isReconciled: data.is_reconciled_to_current_balance,
  driftMinor: toMinorNumber(data.drift_minor),
  points: data.points ?? [],
  startBalanceMinor: toMinorNumber(data.summary?.start_balance_minor ?? 0),
  endBalanceMinor: toMinorNumber(data.summary?.end_balance_minor ?? 0),
  netChangeMinor: toMinorNumber(data.summary?.net_change_minor ?? 0),
  highBalanceMinor: toMinorNumber(data.summary?.high_balance_minor ?? 0),
  lowBalanceMinor: toMinorNumber(data.summary?.low_balance_minor ?? 0),
})

export const deriveDashboardExpenseBreakdown = (
  expenseCategories: MonthlyTransactionAnalyticsData["expense_categories"],
  maxVisibleCategories = 5,
): DashboardExpenseBreakdownSummary => {
  const currencyCode = expenseCategories.currency_code
  const totalExpenseMinor = toMinorNumber(expenseCategories.total_expense_minor)
  const netRefundOffsetMinor = toMinorNumber(
    expenseCategories.net_refund_offset_minor,
  )

  const sanitizedPositive = (expenseCategories.items ?? [])
    .map((item) => ({
      ...item,
      amountMinor: Math.max(0, toMinorNumber(item.amount_minor)),
    }))
    .filter((item) => item.amountMinor > 0)
    .sort((left, right) => right.amountMinor - left.amountMinor)

  const positiveTotalMinor = sanitizedPositive.reduce(
    (sum, item) => sum + item.amountMinor,
    0,
  )

  const clampedMax = Math.max(1, maxVisibleCategories)
  const needsOther = sanitizedPositive.length > clampedMax
  const headCount = needsOther ? clampedMax - 1 : sanitizedPositive.length
  const head = sanitizedPositive.slice(0, headCount)
  const tail = sanitizedPositive.slice(headCount)

  const items: DashboardExpenseBreakdownItem[] = head.map((item, idx) => ({
    categoryId: item.category_id,
    key:
      item.category_id != null
        ? `cat_${item.category_id}`
        : "cat_uncategorized",
    label: item.category_name || "Uncategorized",
    iconKey: item.icon_key ?? null,
    amountMinor: item.amountMinor,
    sharePercent:
      positiveTotalMinor > 0
        ? Math.round((item.amountMinor / positiveTotalMinor) * 1000) / 10
        : 0,
    transactionCount: item.transaction_count,
    isOtherBucket: false,
    colorVar: DEFAULT_EXPENSE_PALETTE[idx % DEFAULT_EXPENSE_PALETTE.length],
  }))

  if (needsOther && tail.length > 0) {
    const otherAmount = tail.reduce((sum, item) => sum + item.amountMinor, 0)
    const otherTxCount = tail.reduce(
      (sum, item) => sum + item.transaction_count,
      0,
    )
    items.push({
      categoryId: null,
      key: "cat_other",
      label: "Other",
      iconKey: null,
      amountMinor: otherAmount,
      sharePercent:
        positiveTotalMinor > 0
          ? Math.round((otherAmount / positiveTotalMinor) * 1000) / 10
          : 0,
      transactionCount: otherTxCount,
      isOtherBucket: true,
      colorVar:
        DEFAULT_EXPENSE_PALETTE[head.length % DEFAULT_EXPENSE_PALETTE.length],
    })
  }

  return {
    currencyCode,
    totalExpenseMinor,
    positiveTotalMinor,
    netRefundOffsetMinor,
    hasOtherBucket: needsOther && tail.length > 0,
    items,
  }
}

export const deriveDashboardBudgetHealth = ({
  summary,
  analytics,
  dashboardScopedCurrency,
}: {
  summary: BudgetSummaryData
  analytics?: BudgetAnalyticsData | null
  dashboardScopedCurrency: string
}): DashboardBudgetHealthSummary => {
  const expenseSection = summary.sections?.expense
  const plannedMinor = toMinorNumber(
    expenseSection?.planned_minor ?? summary.totals?.budget_minor ?? 0,
  )
  const actualMinor = toMinorNumber(
    expenseSection?.actual_minor ?? summary.totals?.spent_minor ?? 0,
  )
  const remainingMinor = toMinorNumber(
    expenseSection?.remaining_minor ??
      summary.totals?.remaining_minor ??
      plannedMinor - actualMinor,
  )
  const utilizationPercent =
    expenseSection?.utilization_percent ??
    (plannedMinor > 0 ? Number(((actualMinor / plannedMinor) * 100).toFixed(2)) : 0)

  const expenseSummaries = (summary.summaries ?? []).filter(
    (item) =>
      String(item.category_type ?? item.category?.type ?? "expense").toLowerCase() ===
      "expense",
  )

  const overspentRows = expenseSummaries
    .map((item) => {
      const planned = toMinorNumber(item.amount_minor)
      const actual = toMinorNumber(item.actual_minor ?? item.spent_minor)
      return {
        name: item.category?.name || "Category",
        excess: actual - planned,
        planned,
        actual,
      }
    })
    .filter((row) => row.planned > 0 && row.actual > row.planned)
    .sort((left, right) => right.excess - left.excess)

  const nearLimitRows = expenseSummaries.filter((item) => {
    const planned = toMinorNumber(item.amount_minor)
    const actual = toMinorNumber(item.actual_minor ?? item.spent_minor)
    if (planned <= 0) return false
    const pct = (actual / planned) * 100
    return pct >= 85 && actual <= planned
  })

  const watchCategories: DashboardBudgetWatchCategory[] = expenseSummaries
    .map((item) => {
      const plannedMinor = toMinorNumber(item.amount_minor)
      const actualMinor = toMinorNumber(item.actual_minor ?? item.spent_minor)
      const utilizationPercent =
        plannedMinor > 0
          ? Number(((actualMinor / plannedMinor) * 100).toFixed(1))
          : 0
      const health: DashboardBudgetWatchCategory["health"] =
        plannedMinor > 0 && actualMinor > plannedMinor
          ? "over"
          : plannedMinor > 0 && utilizationPercent >= 85
            ? "near"
            : "on"
      return {
        categoryId: Number(item.category_id ?? item.category?.category_id ?? 0),
        categoryName: item.category?.name || "Category",
        utilizationPercent,
        plannedMinor,
        actualMinor,
        health,
      }
    })
    .filter((row) => row.plannedMinor > 0 && row.categoryId > 0)
    .sort((left, right) => {
      if (right.utilizationPercent !== left.utilizationPercent) {
        return right.utilizationPercent - left.utilizationPercent
      }
      return right.actualMinor - left.actualMinor
    })
    .slice(0, 3)

  const currencyCode = normalizeCurrencyCode(
    summary.currency_code ?? summary.totals?.currency_code,
  ) || null

  return {
    yyyyMm: summary.yyyy_mm,
    currencyCode,
    currencyMismatchWithDashboardScope:
      Boolean(currencyCode) &&
      normalizeCurrencyCode(dashboardScopedCurrency) !== currencyCode,
    hasBudgetPeriod: Boolean(summary.has_budget_period),
    plannedMinor,
    actualMinor,
    remainingMinor,
    utilizationPercent,
    plannedCategoryCount:
      expenseSection?.planned_category_count ?? expenseSummaries.length,
    unbudgetedActualMinor: toMinorNumber(
      expenseSection?.unbudgeted_actual_minor ??
        summary.totals?.unbudgeted_spent_minor ??
        0,
    ),
    unbudgetedCategoryCount:
      expenseSection?.unbudgeted_category_count ??
      summary.unbudgeted?.expense_categories?.length ??
      0,
    overspentCategoriesCount: overspentRows.length,
    nearLimitCategoriesCount: nearLimitRows.length,
    topOverspentCategoryName: overspentRows[0]?.name ?? null,
    topOverspentExcessMinor: overspentRows[0]?.excess ?? null,
    watchCategories,
    insights: analytics?.insights ?? [],
  }
}

export const deriveDashboardCreditCardObligations = ({
  accounts,
  billingOverview,
  scopedCurrencyCode,
}: {
  accounts: readonly AccountListItem[]
  billingOverview: BillingOverviewData
  scopedCurrencyCode: string
}): DashboardCreditCardObligationsSummary => {
  const effectiveCurrency =
    normalizeCurrencyCode(billingOverview.currency_code) ||
    normalizeCurrencyCode(scopedCurrencyCode) ||
    null

  const activeCardsInScope = accounts.filter(
    (account) =>
      account.is_active !== false &&
      String(account.type || "").toLowerCase() === "credit_card" &&
      (!effectiveCurrency ||
        normalizeCurrencyCode(account.currency_code) === effectiveCurrency),
  )

  const openBilledByAccount = new Map<number, number>()
  let overdueCount = 0
  for (const stmt of billingOverview.open_statements ?? []) {
    const accountId = Number(stmt.account_id)
    const remaining = Math.max(0, toMinorNumber(stmt.remaining_amount_minor))
    openBilledByAccount.set(
      accountId,
      (openBilledByAccount.get(accountId) ?? 0) + remaining,
    )
    if (stmt.is_overdue || stmt.status === "overdue") {
      overdueCount += 1
    }
  }

  let totalCardOutstandingMinor = 0
  let cardOverpaymentMinor = 0
  let unbilledOutstandingMinor = 0

  for (const card of activeCardsInScope) {
    const balance = toMinorNumber(card.balance_minor)
    const debt =
      card.outstanding_debt_minor != null
        ? Math.max(0, toMinorNumber(card.outstanding_debt_minor))
        : Math.max(0, -balance)
    const overpayment =
      card.overpayment_credit_minor != null
        ? Math.max(0, toMinorNumber(card.overpayment_credit_minor))
        : Math.max(0, balance)

    totalCardOutstandingMinor += debt
    cardOverpaymentMinor += overpayment
    const cardOpenBilled = openBilledByAccount.get(card.account_id) ?? 0
    unbilledOutstandingMinor += Math.max(0, debt - cardOpenBilled)
  }

  const billedDueMinor = Math.max(
    0,
    toMinorNumber(billingOverview.total_unpaid_billed_minor),
  )
  const coverageDeltaMinor = toMinorNumber(billingOverview.coverage_delta_minor)

  return {
    currencyCode: effectiveCurrency,
    availableCurrencies: billingOverview.available_currencies ?? [],
    multiCurrencyScopeActive: Boolean(billingOverview.multi_currency_scope_active),
    asOfDate: billingOverview.as_of_date,
    activeCardsCount: activeCardsInScope.length,
    totalCardOutstandingMinor,
    billedDueMinor,
    unbilledOutstandingMinor,
    cardOverpaymentMinor,
    minimumDueRemainingMinor: Math.max(
      0,
      toMinorNumber(billingOverview.total_minimum_due_remaining_minor),
    ),
    openStatementsCount: billingOverview.open_statements_count ?? 0,
    hasOverdue: overdueCount > 0 || Boolean(billingOverview.upcoming_due?.is_overdue),
    overdueCount,
    upcomingDue: billingOverview.upcoming_due ?? null,
    liquidFundingBalanceMinor: toMinorNumber(
      billingOverview.liquid_funding_balance_minor,
    ),
    coverageDeltaMinor,
    hasCoverageGap: billedDueMinor > 0 && coverageDeltaMinor < 0,
    hasDiscrepancy: (billingOverview.insights ?? []).some(
      (item) => item.id === "statement_discrepancy",
    ),
    insights: billingOverview.insights ?? [],
  }
}

export const deriveDashboardGoalsOverview = ({
  goals,
  scopedCurrencyCode,
}: {
  goals: readonly GoalListItem[]
  scopedCurrencyCode: string
}): DashboardGoalsOverviewSummary => {
  const summary = deriveGoalWorkspaceSummary(
    goals,
    scopedCurrencyCode,
    scopedCurrencyCode,
  )

  const activeGoals = goals.filter((goal) => goal.status === "active")
  const inProgressSorted = activeGoals
    .filter((goal) => !goal.is_completed)
    .sort(compareAttentionUrgency)
  const completedSorted = activeGoals.filter((goal) => goal.is_completed)
  const featuredGoals = [...inProgressSorted, ...completedSorted].slice(0, 3)

  return {
    totalGoalsCount: summary.totalGoalsCount,
    activeCount: summary.activeCount,
    inProgressCount: Math.max(0, summary.activeCount - summary.completedCount),
    completedCount: summary.completedCount,
    archivedCount: summary.archivedCount,
    needsAttentionCount: summary.needsAttentionCount,
    overdueCount: summary.overdueCount,
    attributionWarningCount: summary.attributionWarningCount,
    isMultiCurrency: summary.isMultiCurrency,
    currencies: summary.currencies,
    scopedCurrency: summary.scopedCurrency,
    scopedSavedMinor: summary.scopedMetrics.savedMinor,
    scopedTargetMinor: summary.scopedMetrics.targetMinor,
    scopedRemainingMinor: summary.scopedMetrics.remainingMinor,
    scopedWeightedProgressPercent: summary.scopedMetrics.weightedProgressPercent,
    otherCurrencyBuckets: summary.otherCurrencyBuckets,
    featuredGoals,
    isMonthIndependent: true,
  }
}

export const deriveDashboardRecentActivity = ({
  yyyyMm,
  periodStart,
  periodEnd,
  response,
}: {
  yyyyMm: number
  periodStart: string
  periodEnd: string
  response: TransactionsListData
}): DashboardRecentActivitySummary => {
  const items: DashboardRecentTransactionItem[] = (response.items ?? []).map(
    (tx) => {
      const effectiveDate = tx.accounting_date || tx.timestamp.slice(0, 10)
      const meta =
        tx.metadata && typeof tx.metadata === "object"
          ? (tx.metadata as Record<string, unknown>)
          : null
      const isTransferPrimary =
        tx.type === "transfer" || meta?.savings_mode === "transfer"

      return {
        transactionId: tx.transaction_id,
        description:
          tx.description ||
          tx.category?.name ||
          tx.account?.name ||
          "Transaction",
        type: tx.type,
        amountMinor: toMinorNumber(tx.amount_minor),
        currency: normalizeCurrencyCode(
          tx.currency || tx.account?.currency_code,
        ) || "INR",
        timestamp: tx.timestamp,
        accountingDate: tx.accounting_date,
        effectiveDate,
        accountId: tx.account?.account_id ?? null,
        accountName: tx.account?.name || "Account",
        categoryId: tx.category?.category_id ?? null,
        categoryName: tx.category?.name || "Uncategorized",
        categoryIconKey: tx.category?.icon_key ?? null,
        isTransferPrimary,
      }
    },
  )

  return {
    yyyyMm,
    periodStart,
    periodEnd,
    totalInPeriod: response.total ?? items.length,
    items,
  }
}

export const buildDashboardAttentionSignals = ({
  position,
  activity,
  budgetHealth,
  creditObligations,
  goalsOverview,
  privacyMaskActive,
}: {
  position: DashboardFinancialPositionSummary | null
  activity: DashboardMonthlyActivitySummary | null
  budgetHealth: DashboardBudgetHealthSummary | null
  creditObligations: DashboardCreditCardObligationsSummary | null
  goalsOverview: DashboardGoalsOverviewSummary | null
  privacyMaskActive: boolean
}): DashboardAttentionSignal[] => {
  const signals: DashboardAttentionSignal[] = []
  const pushSignal = (signal: DashboardAttentionSignal) => {
    if (signals.length < 3) {
      signals.push(signal)
    }
  }

  // 1. Overdue credit-card statements take top priority
  if (creditObligations?.hasOverdue) {
    const overdueAmt = formatDashboardAmountOrMask(
      creditObligations.upcomingDue?.remaining_amount_minor ??
        creditObligations.billedDueMinor,
      creditObligations.currencyCode || "INR",
      privacyMaskActive,
    )
    pushSignal({
      id: "billing-overdue",
      severity: "critical",
      domain: "billing",
      title: "Credit card payment overdue",
      detail: `${creditObligations.upcomingDue?.account_name || "Credit card"} statement passed ${formatUtcDateShort(creditObligations.upcomingDue?.due_date) || "its due date"}.`,
      actionLabel: "Review cards",
      route: "/accounts",
      metricText: overdueAmt,
    })
  } else if (
    creditObligations?.upcomingDue &&
    (creditObligations.upcomingDue.is_due_today ||
      creditObligations.upcomingDue.is_due_soon)
  ) {
    const dueAmt = formatDashboardAmountOrMask(
      creditObligations.upcomingDue.remaining_amount_minor,
      creditObligations.currencyCode || "INR",
      privacyMaskActive,
    )
    const days = creditObligations.upcomingDue.days_until_due
    const timingLabel = creditObligations.upcomingDue.is_due_today
      ? "due today"
      : `due in ${days} day${days === 1 ? "" : "s"}`
    pushSignal({
      id: "billing-due-soon",
      severity: "warning",
      domain: "billing",
      title: `${creditObligations.upcomingDue.account_name || "Card"} bill ${timingLabel}`,
      detail: creditObligations.hasCoverageGap
        ? "Unpaid statement dues currently exceed liquid bank and savings cash."
        : `Scheduled due date is ${formatUtcDateShort(creditObligations.upcomingDue.due_date)}.`,
      actionLabel: "View obligations",
      route: "/accounts",
      metricText: dueAmt,
    })
  } else if (creditObligations?.hasCoverageGap) {
    const gapAmt = formatDashboardAmountOrMask(
      Math.abs(creditObligations.coverageDeltaMinor),
      creditObligations.currencyCode || "INR",
      privacyMaskActive,
    )
    pushSignal({
      id: "billing-coverage-gap",
      severity: "warning",
      domain: "billing",
      title: "Statement dues exceed liquid cash",
      detail:
        "Active bank and savings cash in scope covers only part of unpaid billed statements.",
      actionLabel: "Inspect accounts",
      route: "/accounts",
      metricText: gapAmt,
    })
  }

  // 2. Budget overruns or near-limit pressure
  if (budgetHealth && budgetHealth.overspentCategoriesCount > 0) {
    const overAmt =
      budgetHealth.topOverspentExcessMinor != null
        ? formatDashboardAmountOrMask(
            budgetHealth.topOverspentExcessMinor,
            budgetHealth.currencyCode || "INR",
            privacyMaskActive,
          )
        : null
    pushSignal({
      id: "budget-overspent",
      severity: "warning",
      domain: "budgets",
      title: `${budgetHealth.overspentCategoriesCount} budget categor${budgetHealth.overspentCategoriesCount === 1 ? "y" : "ies"} over limit`,
      detail: budgetHealth.topOverspentCategoryName
        ? `${budgetHealth.topOverspentCategoryName} is leading overspend this month.`
        : "Actual expenses exceeded one or more monthly category targets.",
      actionLabel: "Open budgets",
      route: "/budgets",
      metricText: overAmt,
    })
  } else if (
    budgetHealth &&
    budgetHealth.hasBudgetPeriod &&
    budgetHealth.plannedMinor > 0 &&
    budgetHealth.actualMinor > budgetHealth.plannedMinor
  ) {
    const overAmt = formatDashboardAmountOrMask(
      budgetHealth.actualMinor - budgetHealth.plannedMinor,
      budgetHealth.currencyCode || "INR",
      privacyMaskActive,
    )
    pushSignal({
      id: "budget-total-over",
      severity: "warning",
      domain: "budgets",
      title: "Monthly expense plan exceeded",
      detail: "Attributed monthly expenses are above total planned category budgets.",
      actionLabel: "Review budgets",
      route: "/budgets",
      metricText: overAmt,
    })
  } else if (budgetHealth && budgetHealth.nearLimitCategoriesCount > 0) {
    pushSignal({
      id: "budget-near-limit",
      severity: "info",
      domain: "budgets",
      title: `${budgetHealth.nearLimitCategoriesCount} budget categor${budgetHealth.nearLimitCategoriesCount === 1 ? "y is" : "ies are"} near limit`,
      detail: "At least 85% of planned spending is already used in the active period.",
      actionLabel: "Check pacing",
      route: "/budgets",
      metricText: `${Math.round(budgetHealth.utilizationPercent)}%`,
    })
  }

  // 3. Goals needing attention or attribution review
  if (
    goalsOverview &&
    (goalsOverview.attributionWarningCount > 0 ||
      goalsOverview.overdueCount > 0 ||
      goalsOverview.needsAttentionCount > 0)
  ) {
    const topGoal = goalsOverview.featuredGoals[0] ?? null
    const countLabel =
      goalsOverview.needsAttentionCount ||
      goalsOverview.overdueCount ||
      goalsOverview.attributionWarningCount
    pushSignal({
      id: "goals-attention",
      severity:
        goalsOverview.attributionWarningCount > 0 ||
        goalsOverview.overdueCount > 0
          ? "warning"
          : "info",
      domain: "goals",
      title:
        goalsOverview.attributionWarningCount > 0
          ? "Goal category attribution needs review"
          : `${countLabel} savings goal${countLabel === 1 ? "" : "s"} need attention`,
      detail: topGoal
        ? `${topGoal.name} may require a schedule or monthly contribution review.`
        : "Review target timelines and monthly savings plans.",
      actionLabel: "Review goals",
      route: "/goals",
      metricText: topGoal
        ? `${Math.min(100, Math.round(topGoal.completion_percent))}%`
        : null,
    })
  }

  // 4. Negative monthly surplus (deficits) when capacity remains
  if (
    signals.length < 3 &&
    activity &&
    activity.surplus.amountMinor < 0 &&
    (activity.income.amountMinor > 0 || activity.expense.amountMinor > 0)
  ) {
    const deficitAmt = formatDashboardAmountOrMask(
      Math.abs(activity.surplus.amountMinor),
      activity.currencyCode,
      privacyMaskActive,
    )
    pushSignal({
      id: "cashflow-deficit",
      severity: "warning",
      domain: "cashflow",
      title: "Spending exceeded income in this month",
      detail:
        "Net cash flow is negative for the selected period based on attributed dates.",
      actionLabel: "Inspect activity",
      route: "/transactions",
      metricText: deficitAmt,
    })
  }

  // 5. Unbudgeted expenses when budgets exist
  if (
    signals.length < 3 &&
    budgetHealth &&
    budgetHealth.plannedCategoryCount > 0 &&
    budgetHealth.unbudgetedActualMinor > 0
  ) {
    const unbudgetedAmt = formatDashboardAmountOrMask(
      budgetHealth.unbudgetedActualMinor,
      budgetHealth.currencyCode || "INR",
      privacyMaskActive,
    )
    pushSignal({
      id: "budget-unbudgeted",
      severity: "info",
      domain: "budgets",
      title: "Unbudgeted category spending detected",
      detail: `${budgetHealth.unbudgetedCategoryCount} active expense categor${budgetHealth.unbudgetedCategoryCount === 1 ? "y has" : "ies have"} no monthly budget limit.`,
      actionLabel: "Assign limits",
      route: "/budgets",
      metricText: unbudgetedAmt,
    })
  }

  // 6. Honest empty-account setup prompt OR calm healthy status
  if (
    signals.length === 0 &&
    position &&
    position.activeIncludedAccountsCount === 0 &&
    position.excludedFromNetWorthCount === 0 &&
    position.inactiveAccountsCount === 0
  ) {
    pushSignal({
      id: "setup-accounts",
      severity: "info",
      domain: "setup",
      title: "Connect or add your first account",
      detail:
        "Track bank, cash, savings, and credit-card balances to populate financial position and cash-flow insights.",
      actionLabel: "Add account",
      route: "/accounts",
      metricText: null,
    })
  } else if (signals.length === 0 && (position || activity || budgetHealth || goalsOverview)) {
    pushSignal({
      id: "all-clear",
      severity: "positive",
      domain: "cashflow",
      title: "Core financial checks look steady",
      detail:
        "No overdue card bills, budget overruns, or urgent goal shortfalls were detected for this scope.",
      actionLabel: "View budgets",
      route: "/budgets",
      metricText: null,
    })
  }

  return signals
}

export const getPreviousMonthEndIso = (yyyyMm: number): string => {
  const year = Math.floor(yyyyMm / 100)
  const monthIndex = (yyyyMm % 100) - 1
  if (!Number.isInteger(year) || !Number.isInteger(monthIndex) || monthIndex < 0 || monthIndex > 11) {
    return new Date().toISOString().slice(0, 10)
  }
  return new Date(Date.UTC(year, monthIndex, 0)).toISOString().slice(0, 10)
}

export const deriveVerifiedPositionHeroTrend = (
  history: DashboardBalanceHistorySummary | null,
  previousMonthEndStr: string,
): DashboardPositionHeroTrend | null => {
  if (!history || history.historyStatus !== "ok" || history.points.length < 2) {
    return null
  }

  const sortedPoints = [...history.points].sort((left, right) =>
    left.date.localeCompare(right.date),
  )

  let previousPoint: (typeof sortedPoints)[number] | null = null
  for (let i = sortedPoints.length - 1; i >= 0; i -= 1) {
    if (sortedPoints[i].date <= previousMonthEndStr) {
      previousPoint = sortedPoints[i]
      break
    }
  }

  if (!previousPoint) {
    return null
  }

  const latestPoint = sortedPoints[sortedPoints.length - 1]
  const previousBalanceMinor = toMinorNumber(previousPoint.balance_minor)
  const currentBalanceMinor = toMinorNumber(latestPoint.balance_minor)
  const deltaMinor = currentBalanceMinor - previousBalanceMinor
  const direction: DashboardPositionHeroTrend["direction"] =
    deltaMinor > 0 ? "up" : deltaMinor < 0 ? "down" : "flat"
  const percentChange =
    previousBalanceMinor > 0
      ? Number(((deltaMinor / previousBalanceMinor) * 100).toFixed(1))
      : null

  return {
    deltaMinor,
    percentChange,
    direction,
    previousDate: previousPoint.date,
    previousBalanceMinor,
    sparklinePoints: sortedPoints
      .slice(-30)
      .map((point) => toMinorNumber(point.balance_minor)),
  }
}

export const sliceCashFlowSeries = (
  series: readonly MonthlyAnalyticsSeriesPoint[],
  range: DashboardCashFlowRange,
): MonthlyAnalyticsSeriesPoint[] => {
  if (series.length <= range) {
    return [...series]
  }
  return series.slice(-range)
}

const subtractCalendarMonthsClampedIso = (
  isoDate: string,
  monthsBack: number,
): string => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim())
  if (!match) return isoDate
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const totalMonths = year * 12 + (month - 1) - monthsBack
  const targetYear = Math.floor(totalMonths / 12)
  const targetMonthIndex = ((totalMonths % 12) + 12) % 12
  const maxDay = new Date(Date.UTC(targetYear, targetMonthIndex + 1, 0)).getUTCDate()
  const targetDay = Math.min(day, maxDay)
  return `${targetYear}-${String(targetMonthIndex + 1).padStart(2, "0")}-${String(targetDay).padStart(2, "0")}`
}

export const sliceBalanceHistoryForRange = (
  history: DashboardBalanceHistorySummary,
  range: DashboardCashFlowRange,
): DashboardBalanceHistorySummary => {
  const mappedRange = range === 3 ? "3m" : range === 12 ? "1y" : "6m"
  const anchorDate =
    history.asOfDate ||
    history.points[history.points.length - 1]?.date ||
    new Date().toISOString().slice(0, 10)
  const cutoffIso =
    range === 12
      ? ""
      : subtractCalendarMonthsClampedIso(anchorDate, range)
  const filteredPoints =
    history.points.length === 0
      ? []
      : range === 12
        ? [...history.points]
        : history.points.filter((point) => point.date >= cutoffIso)

  if (filteredPoints.length === 0) {
    return {
      ...history,
      range: mappedRange,
      points: [],
      startBalanceMinor: 0,
      endBalanceMinor: 0,
      netChangeMinor: 0,
      highBalanceMinor: 0,
      lowBalanceMinor: 0,
    }
  }

  const startBalanceMinor = toMinorNumber(filteredPoints[0].balance_minor)
  const endBalanceMinor = toMinorNumber(
    filteredPoints[filteredPoints.length - 1].balance_minor,
  )
  let highBalanceMinor = startBalanceMinor
  let lowBalanceMinor = startBalanceMinor
  for (const point of filteredPoints) {
    const val = toMinorNumber(point.balance_minor)
    if (val > highBalanceMinor) highBalanceMinor = val
    if (val < lowBalanceMinor) lowBalanceMinor = val
  }

  return {
    ...history,
    range: mappedRange,
    points: filteredPoints,
    startBalanceMinor,
    endBalanceMinor,
    netChangeMinor: endBalanceMinor - startBalanceMinor,
    highBalanceMinor,
    lowBalanceMinor,
  }
}

export const buildTransactionDrilldownUrl = ({
  yyyyMm,
  type,
  categoryId,
  transactionId,
}: {
  yyyyMm: number
  type?: string | null
  categoryId?: number | null
  transactionId?: number | null
}): string => {
  const params = new URLSearchParams()
  const normalizedType = String(type ?? "").trim().toLowerCase()
  if (
    normalizedType === "income" ||
    normalizedType === "expense" ||
    normalizedType === "savings"
  ) {
    params.set("type", normalizedType)
  }
  if (categoryId != null && Number.isInteger(categoryId) && categoryId > 0) {
    params.set("category_id", String(categoryId))
  }
  const range = yyyyMmToDateRange(yyyyMm)
  if (range.date_from && range.date_to) {
    params.set("yyyy_mm", String(yyyyMm))
    params.set("date_from", range.date_from)
    params.set("date_to", range.date_to)
  }
  if (transactionId != null && Number.isInteger(transactionId) && transactionId > 0) {
    params.set("transaction_id", String(transactionId))
  }
  const qs = params.toString()
  return qs ? `/transactions?${qs}` : "/transactions"
}
