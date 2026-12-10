import type {
  BalanceHistoryPoint,
  BalanceHistoryRange,
  BillingInsightItem,
  CreditCardStatement,
} from "@/types/account"
import type { BudgetInsightItem } from "@/features/budgets/types"
import type { GoalListItem } from "@/types/goal"
import type { CurrencyGoalBucket } from "@/features/goals/utils/goalsSummary"
import type { TransactionType } from "@/types/transaction"

export type DashboardCashFlowRange = 3 | 6 | 12

export type DashboardComparisonMode = "elapsed_same_days" | "full_month" | "none"

export type DashboardMonthStatus = "past" | "current" | "future"

export type MonthlyAnalyticsSeriesPoint = {
  yyyy_mm: number
  label: string
  period_start: string
  period_end: string
  is_incomplete: boolean
  income_minor: number
  expense_minor: number
  savings_minor: number
  surplus_minor: number
  transaction_count: number
  currencies_present: string[]
}

export type MonthlyAnalyticsComparisonMetric = {
  current_minor: number
  previous_minor: number | null
  delta_minor: number | null
  percent_change: number | null
  direction: "up" | "down" | "flat" | null
  favorable: boolean | null
}

export type MonthlyAnalyticsExpenseCategoryItem = {
  category_id: number | null
  category_name: string
  icon_key: string | null
  amount_minor: number
  share_percent: number
  transaction_count: number
}

export type MonthlyTransactionAnalyticsData = {
  currency_code: string
  minor_unit: number
  anchor_yyyy_mm: number
  months: DashboardCashFlowRange
  as_of_date: string
  month_status: DashboardMonthStatus
  reporting_basis: "attributed_date"
  series: MonthlyAnalyticsSeriesPoint[]
  selected_month: {
    yyyy_mm: number
    period_start: string
    period_end: string
    is_incomplete: boolean
    income_minor: number
    expense_minor: number
    savings_minor: number
    surplus_minor: number
    comparison_mode: DashboardComparisonMode
    previous_yyyy_mm: number
    comparison_windows: {
      current: { from: string; to: string; days: number } | null
      previous: { from: string; to: string; days: number } | null
    }
    comparisons: {
      income: MonthlyAnalyticsComparisonMetric
      expense: MonthlyAnalyticsComparisonMetric
      savings: MonthlyAnalyticsComparisonMetric
      surplus: MonthlyAnalyticsComparisonMetric
    }
  }
  expense_categories: {
    currency_code: string
    total_expense_minor: number
    positive_categories_total_minor: number
    net_refund_offset_minor: number
    items: MonthlyAnalyticsExpenseCategoryItem[]
  }
}

export type DashboardSectionStatus = "loading" | "ready" | "empty" | "error"

export type DashboardSectionState<T> = {
  status: DashboardSectionStatus
  data: T | null
  error: string | null
  isFetching: boolean
  refetch: () => void
}

export type DashboardCurrencyScope = {
  scopedCurrencyCode: string
  scopedMinorUnit: number
  availableCurrencies: string[]
  multiCurrencyScopeActive: boolean
  excludedCurrencies: string[]
}

export type DashboardFinancialPositionSummary = {
  scopedCurrencyCode: string
  scopedMinorUnit: number
  availableCurrencies: string[]
  multiCurrencyScopeActive: boolean
  excludedCurrencies: string[]
  asOfDate: string
  trackedNetPositionMinor: number
  trackedAssetsMinor: number
  bankAndCashMinor: number
  savingsAccountsMinor: number
  otherAssetsMinor: number
  cashAvailableMinor: number
  creditOwedMinor: number
  cardOverpaymentMinor: number
  activeIncludedAccountsCount: number
  excludedFromNetWorthCount: number
  inactiveAccountsCount: number
  hasOverdrawnAsset: boolean
  hasCardOverpayment: boolean
}

export type DashboardActivityMetric = {
  key: "income" | "expense" | "savings" | "surplus"
  label: string
  amountMinor: number
  currencyCode: string
  previousMinor: number | null
  deltaMinor: number | null
  percentChange: number | null
  direction: "up" | "down" | "flat" | null
  favorable: boolean | null
  comparisonMode: DashboardComparisonMode
  comparisonLabel: string | null
}

export type DashboardMonthlyActivitySummary = {
  yyyyMm: number
  currencyCode: string
  periodStart: string
  periodEnd: string
  isIncomplete: boolean
  comparisonMode: DashboardComparisonMode
  comparisonWindowLabel: string | null
  income: DashboardActivityMetric
  expense: DashboardActivityMetric
  savings: DashboardActivityMetric
  surplus: DashboardActivityMetric
}

export type DashboardPositionHeroTrend = {
  deltaMinor: number
  percentChange: number | null
  direction: "up" | "down" | "flat"
  previousDate: string
  previousBalanceMinor: number
  sparklinePoints: number[]
}

export type DashboardBalanceHistorySummary = {
  currencyCode: string
  range: BalanceHistoryRange
  asOfDate: string
  historyStatus: "ok" | "partial_drift" | "flat_opening_only" | "empty_accounts"
  isReconciled: boolean
  driftMinor: number
  points: BalanceHistoryPoint[]
  startBalanceMinor: number
  endBalanceMinor: number
  netChangeMinor: number
  highBalanceMinor: number
  lowBalanceMinor: number
}

export type DashboardExpenseBreakdownItem = {
  categoryId: number | null
  key: string
  label: string
  iconKey: string | null
  amountMinor: number
  sharePercent: number
  transactionCount: number
  isOtherBucket: boolean
  colorVar: string
}

export type DashboardExpenseBreakdownSummary = {
  currencyCode: string
  totalExpenseMinor: number
  positiveTotalMinor: number
  netRefundOffsetMinor: number
  hasOtherBucket: boolean
  items: DashboardExpenseBreakdownItem[]
}

export type DashboardBudgetWatchCategory = {
  categoryId: number
  categoryName: string
  utilizationPercent: number
  plannedMinor: number
  actualMinor: number
  health: "over" | "near" | "on"
}

export type DashboardBudgetHealthSummary = {
  yyyyMm: number
  currencyCode: string | null
  currencyMismatchWithDashboardScope: boolean
  hasBudgetPeriod: boolean
  plannedMinor: number
  actualMinor: number
  remainingMinor: number
  utilizationPercent: number
  plannedCategoryCount: number
  unbudgetedActualMinor: number
  unbudgetedCategoryCount: number
  overspentCategoriesCount: number
  nearLimitCategoriesCount: number
  topOverspentCategoryName: string | null
  topOverspentExcessMinor: number | null
  watchCategories: DashboardBudgetWatchCategory[]
  insights: BudgetInsightItem[]
}

export type DashboardCreditCardObligationsSummary = {
  currencyCode: string | null
  availableCurrencies: string[]
  multiCurrencyScopeActive: boolean
  asOfDate: string
  activeCardsCount: number
  totalCardOutstandingMinor: number
  billedDueMinor: number
  unbilledOutstandingMinor: number
  cardOverpaymentMinor: number
  minimumDueRemainingMinor: number
  openStatementsCount: number
  hasOverdue: boolean
  overdueCount: number
  upcomingDue: CreditCardStatement | null
  liquidFundingBalanceMinor: number
  coverageDeltaMinor: number
  hasCoverageGap: boolean
  hasDiscrepancy: boolean
  insights: BillingInsightItem[]
}

export type DashboardGoalsOverviewSummary = {
  totalGoalsCount: number
  activeCount: number
  inProgressCount: number
  completedCount: number
  archivedCount: number
  needsAttentionCount: number
  overdueCount: number
  attributionWarningCount: number
  isMultiCurrency: boolean
  currencies: string[]
  scopedCurrency: string
  scopedSavedMinor: number
  scopedTargetMinor: number
  scopedRemainingMinor: number
  scopedWeightedProgressPercent: number
  otherCurrencyBuckets: CurrencyGoalBucket[]
  featuredGoals: GoalListItem[]
  isMonthIndependent: true
}

export type DashboardRecentTransactionItem = {
  transactionId: number
  description: string
  type: TransactionType
  amountMinor: number
  currency: string
  timestamp: string
  accountingDate: string | null
  effectiveDate: string
  accountId: number | null
  accountName: string
  categoryId: number | null
  categoryName: string
  categoryIconKey: string | null
  isTransferPrimary: boolean
}

export type DashboardRecentActivitySummary = {
  yyyyMm: number
  periodStart: string
  periodEnd: string
  totalInPeriod: number
  items: DashboardRecentTransactionItem[]
}

export type DashboardAttentionSeverity = "critical" | "warning" | "info" | "positive"

export type DashboardAttentionDomain =
  | "billing"
  | "budgets"
  | "goals"
  | "cashflow"
  | "setup"

export type DashboardAttentionSignal = {
  id: string
  severity: DashboardAttentionSeverity
  domain: DashboardAttentionDomain
  title: string
  detail: string
  actionLabel: string
  route: "/accounts" | "/budgets" | "/goals" | "/transactions"
  metricText: string | null
}

export type DashboardOverviewViewModel = {
  selectedYyyyMm: number
  cashFlowMonths: DashboardCashFlowRange
  privacyMaskActive: boolean
  currencyScope: DashboardCurrencyScope
  position: DashboardSectionState<DashboardFinancialPositionSummary>
  positionHeroTrend: DashboardPositionHeroTrend | null
  activity: DashboardSectionState<DashboardMonthlyActivitySummary>
  cashFlow: DashboardSectionState<{
    currencyCode: string
    minorUnit: number
    months: DashboardCashFlowRange
    series: MonthlyAnalyticsSeriesPoint[]
  }>
  balanceHistory: DashboardSectionState<DashboardBalanceHistorySummary>
  expenseBreakdown: DashboardSectionState<DashboardExpenseBreakdownSummary>
  budgetHealth: DashboardSectionState<DashboardBudgetHealthSummary>
  creditObligations: DashboardSectionState<DashboardCreditCardObligationsSummary>
  goalsOverview: DashboardSectionState<DashboardGoalsOverviewSummary>
  recentActivity: DashboardSectionState<DashboardRecentActivitySummary>
  attentionSignals: DashboardAttentionSignal[]
}
