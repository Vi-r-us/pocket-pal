import { useCallback, useMemo } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { getInlineErrorMessage } from "@/lib/errors/normalize"
import { getCurrentYyyyMm, yyyyMmToDateRange } from "@/lib/month"
import { useAuthStore } from "@/stores/useAuthStore"
import { usePrefsStore } from "@/stores/usePrefsStore"
import type { BalanceHistoryRange } from "@/types/account"
import type {
  DashboardCashFlowRange,
  DashboardOverviewViewModel,
  DashboardSectionState,
} from "@/types/dashboard"
import {
  dashboardQueryKeys,
  fetchDashboardAccounts,
  fetchDashboardBalanceHistory,
  fetchDashboardBillingOverview,
  fetchDashboardBudgetAnalytics,
  fetchDashboardBudgetSummary,
  fetchDashboardGoals,
  fetchMonthlyTransactionAnalytics,
  fetchRecentNonMirrorTransactions,
} from "../api/dashboardApi"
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
  deriveVerifiedPositionHeroTrend,
  getPreviousMonthEndIso,
  resolveDashboardCurrencyScope,
  sliceBalanceHistoryForRange,
  sliceCashFlowSeries,
} from "../utils/dashboardDerivers"

export const mapCashFlowMonthsToHistoryRange = (
  months: DashboardCashFlowRange,
): BalanceHistoryRange => {
  if (months === 3) return "3m"
  if (months === 12) return "1y"
  return "6m"
}

export const resolveAuthUserBaseCurrency = (
  user: Record<string, unknown> | null,
): string | null => {
  const raw = user?.base_currency
  return typeof raw === "string" && raw.trim()
    ? raw.trim().toUpperCase()
    : null
}

function buildSectionState<T>({
  isLoading,
  isFetching,
  isError,
  error,
  fallbackError,
  data,
  isEmpty,
  refetch,
}: {
  isLoading: boolean
  isFetching: boolean
  isError: boolean
  error: unknown
  fallbackError: string
  data: T | null
  isEmpty: (value: T) => boolean
  refetch: () => void
}): DashboardSectionState<T> {
  if (isLoading && !data) {
    return { status: "loading", data: null, error: null, isFetching, refetch }
  }
  if (isError) {
    return {
      status: "error",
      data: null,
      error: getInlineErrorMessage(error, fallbackError),
      isFetching,
      refetch,
    }
  }
  if (!data || isEmpty(data)) {
    return { status: "empty", data, error: null, isFetching, refetch }
  }
  return { status: "ready", data, error: null, isFetching, refetch }
}

export const invalidateAllDashboardDependencies = async (
  queryClient: ReturnType<typeof useQueryClient>,
) => {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: ["accounts"] }),
    queryClient.invalidateQueries({ queryKey: ["transactions"] }),
    queryClient.invalidateQueries({ queryKey: ["budgets"] }),
    queryClient.invalidateQueries({ queryKey: ["goals"] }),
  ])
}

export const useDashboardData = ({
  selectedYyyyMm: explicitYyyyMm,
  cashFlowMonths = 6,
  recentLimit = 5,
}: {
  selectedYyyyMm?: number
  cashFlowMonths?: DashboardCashFlowRange
  recentLimit?: number
} = {}): DashboardOverviewViewModel & { refetchAll: () => Promise<void> } => {
  const queryClient = useQueryClient()
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated)
  const authUser = useAuthStore((state) => state.user)
  const displayCurrency = usePrefsStore((state) => state.displayCurrency)
  const hideAccountBalances = usePrefsStore((state) => state.hideAccountBalances)

  const selectedYyyyMm = explicitYyyyMm ?? getCurrentYyyyMm()
  const userBaseCurrency = resolveAuthUserBaseCurrency(authUser)
  const { date_from: periodStart, date_to: periodEnd } = useMemo(
    () => yyyyMmToDateRange(selectedYyyyMm),
    [selectedYyyyMm],
  )
  const todayUtc = new Date().toISOString().slice(0, 10)
  const asOfDate = periodEnd && periodEnd < todayUtc ? periodEnd : todayUtc
  const fetchedHistoryRange: BalanceHistoryRange = "1y"
  const fetchedCashFlowMonths: DashboardCashFlowRange = 12
  const previousMonthEndStr = useMemo(
    () => getPreviousMonthEndIso(selectedYyyyMm),
    [selectedYyyyMm],
  )

  const accountsQuery = useQuery({
    queryKey: dashboardQueryKeys.accountsPortfolio(),
    queryFn: ({ signal }) => fetchDashboardAccounts({ signal }),
    enabled: isAuthenticated,
  })

  const accounts = useMemo(
    () => accountsQuery.data ?? [],
    [accountsQuery.data],
  )

  const currencyScope = useMemo(
    () =>
      resolveDashboardCurrencyScope({
        accounts,
        displayCurrency,
        userBaseCurrency,
      }),
    [accounts, displayCurrency, userBaseCurrency],
  )

  const hasAnyCreditCards = useMemo(
    () =>
      accounts.some(
        (account) => String(account.type || "").toLowerCase() === "credit_card",
      ),
    [accounts],
  )

  const hasAnyActiveNetWorthAccounts = useMemo(
    () =>
      accounts.some(
        (account) =>
          account.is_active !== false && account.include_in_net_worth !== false,
      ),
    [accounts],
  )

  const billingOverviewQuery = useQuery({
    queryKey: dashboardQueryKeys.accountsBillingOverview(
      currencyScope.scopedCurrencyCode,
    ),
    queryFn: ({ signal }) =>
      fetchDashboardBillingOverview(currencyScope.scopedCurrencyCode, {
        signal,
      }),
    enabled: isAuthenticated && accountsQuery.isSuccess && hasAnyCreditCards,
  })

  const balanceHistoryQuery = useQuery({
    queryKey: dashboardQueryKeys.accountsBalanceHistory(
      currencyScope.scopedCurrencyCode,
      fetchedHistoryRange,
      asOfDate,
    ),
    queryFn: ({ signal }) =>
      fetchDashboardBalanceHistory({
        scope: "portfolio",
        currencyCode: currencyScope.scopedCurrencyCode,
        range: fetchedHistoryRange,
        includeInactive: false,
        netWorthOnly: true,
        asOf: asOfDate,
        signal,
      }),
    enabled:
      isAuthenticated &&
      accountsQuery.isSuccess &&
      hasAnyActiveNetWorthAccounts,
  })

  const monthlyAnalyticsQuery = useQuery({
    queryKey: dashboardQueryKeys.transactionsMonthlyAnalytics(
      selectedYyyyMm,
      fetchedCashFlowMonths,
      currencyScope.scopedCurrencyCode,
    ),
    queryFn: ({ signal }) =>
      fetchMonthlyTransactionAnalytics({
        endYyyyMm: selectedYyyyMm,
        months: fetchedCashFlowMonths,
        currencyCode: currencyScope.scopedCurrencyCode,
        signal,
      }),
    enabled: isAuthenticated && accountsQuery.isFetched,
  })

  const recentTransactionsQuery = useQuery({
    queryKey: dashboardQueryKeys.transactionsRecent(selectedYyyyMm, recentLimit),
    queryFn: ({ signal }) =>
      fetchRecentNonMirrorTransactions({
        dateFrom: periodStart,
        dateTo: periodEnd,
        limit: recentLimit,
        signal,
      }),
    enabled: isAuthenticated && Boolean(periodStart && periodEnd),
  })

  const budgetSummaryQuery = useQuery({
    queryKey: dashboardQueryKeys.budgetsSummary(selectedYyyyMm),
    queryFn: ({ signal }) =>
      fetchDashboardBudgetSummary(selectedYyyyMm, { signal }),
    enabled: isAuthenticated,
  })

  const budgetAnalyticsQuery = useQuery({
    queryKey: dashboardQueryKeys.budgetsAnalytics(selectedYyyyMm),
    queryFn: ({ signal }) =>
      fetchDashboardBudgetAnalytics(selectedYyyyMm, { signal }),
    enabled: isAuthenticated,
  })

  const goalsQuery = useQuery({
    queryKey: dashboardQueryKeys.goalsList(),
    queryFn: ({ signal }) => fetchDashboardGoals({ signal }),
    enabled: isAuthenticated,
  })

  const positionData = useMemo(
    () =>
      accountsQuery.data
        ? deriveDashboardFinancialPosition({
            accounts,
            currencyScope,
            asOfDate: todayUtc,
          })
        : null,
    [accounts, accountsQuery.data, currencyScope, todayUtc],
  )

  const position = useMemo(
    () =>
      buildSectionState({
        isLoading: accountsQuery.isLoading,
        isFetching: accountsQuery.isFetching,
        isError: accountsQuery.isError,
        error: accountsQuery.error,
        fallbackError: "Could not load account balances",
        data: positionData,
        isEmpty: (value) => value.activeIncludedAccountsCount === 0,
        refetch: () => void accountsQuery.refetch(),
      }),
    [accountsQuery, positionData],
  )

  const activityData = useMemo(
    () =>
      monthlyAnalyticsQuery.data
        ? deriveDashboardMonthlyActivity(monthlyAnalyticsQuery.data)
        : null,
    [monthlyAnalyticsQuery.data],
  )

  const activity = useMemo(
    () =>
      buildSectionState({
        isLoading: monthlyAnalyticsQuery.isLoading,
        isFetching: monthlyAnalyticsQuery.isFetching,
        isError: monthlyAnalyticsQuery.isError,
        error: monthlyAnalyticsQuery.error,
        fallbackError: "Could not load monthly financial activity",
        data: activityData,
        isEmpty: (value) =>
          value.income.amountMinor === 0 &&
          value.expense.amountMinor === 0 &&
          value.savings.amountMinor === 0,
        refetch: () => void monthlyAnalyticsQuery.refetch(),
      }),
    [activityData, monthlyAnalyticsQuery],
  )

  const cashFlowData = useMemo(() => {
    if (!monthlyAnalyticsQuery.data) return null
    return {
      currencyCode: monthlyAnalyticsQuery.data.currency_code,
      minorUnit: monthlyAnalyticsQuery.data.minor_unit,
      months: cashFlowMonths,
      series: sliceCashFlowSeries(monthlyAnalyticsQuery.data.series, cashFlowMonths),
    }
  }, [cashFlowMonths, monthlyAnalyticsQuery.data])

  const cashFlow = useMemo(
    () =>
      buildSectionState({
        isLoading: monthlyAnalyticsQuery.isLoading,
        isFetching: monthlyAnalyticsQuery.isFetching,
        isError: monthlyAnalyticsQuery.isError,
        error: monthlyAnalyticsQuery.error,
        fallbackError: "Could not load cash-flow history",
        data: cashFlowData,
        isEmpty: (value) =>
          value.series.every((point) => point.transaction_count === 0),
        refetch: () => void monthlyAnalyticsQuery.refetch(),
      }),
    [cashFlowData, monthlyAnalyticsQuery],
  )

  const balanceHistoryFullData = useMemo(
    () =>
      balanceHistoryQuery.data
        ? deriveDashboardBalanceHistory(balanceHistoryQuery.data)
        : null,
    [balanceHistoryQuery.data],
  )

  const positionHeroTrend = useMemo(
    () =>
      deriveVerifiedPositionHeroTrend(
        balanceHistoryFullData,
        previousMonthEndStr,
      ),
    [balanceHistoryFullData, previousMonthEndStr],
  )

  const balanceHistoryData = useMemo(
    () =>
      balanceHistoryFullData
        ? sliceBalanceHistoryForRange(balanceHistoryFullData, cashFlowMonths)
        : null,
    [balanceHistoryFullData, cashFlowMonths],
  )

  const balanceHistory = useMemo(
    () =>
      buildSectionState({
        isLoading: accountsQuery.isLoading || (hasAnyActiveNetWorthAccounts && balanceHistoryQuery.isLoading),
        isFetching: balanceHistoryQuery.isFetching,
        isError: accountsQuery.isError || balanceHistoryQuery.isError,
        error: accountsQuery.error || balanceHistoryQuery.error,
        fallbackError: "Could not load historical balance series",
        data: balanceHistoryData,
        isEmpty: (value) =>
          value.points.length === 0 || value.historyStatus === "empty_accounts",
        refetch: () => void balanceHistoryQuery.refetch(),
      }),
    [
      accountsQuery.error,
      accountsQuery.isError,
      accountsQuery.isLoading,
      balanceHistoryData,
      balanceHistoryQuery,
      hasAnyActiveNetWorthAccounts,
    ],
  )

  const expenseBreakdownData = useMemo(
    () =>
      monthlyAnalyticsQuery.data
        ? deriveDashboardExpenseBreakdown(
            monthlyAnalyticsQuery.data.expense_categories,
            5,
          )
        : null,
    [monthlyAnalyticsQuery.data],
  )

  const expenseBreakdown = useMemo(
    () =>
      buildSectionState({
        isLoading: monthlyAnalyticsQuery.isLoading,
        isFetching: monthlyAnalyticsQuery.isFetching,
        isError: monthlyAnalyticsQuery.isError,
        error: monthlyAnalyticsQuery.error,
        fallbackError: "Could not load category spending breakdown",
        data: expenseBreakdownData,
        isEmpty: (value) =>
          value.items.length === 0 || value.positiveTotalMinor <= 0,
        refetch: () => void monthlyAnalyticsQuery.refetch(),
      }),
    [expenseBreakdownData, monthlyAnalyticsQuery],
  )

  const budgetHealthData = useMemo(
    () =>
      budgetSummaryQuery.data
        ? deriveDashboardBudgetHealth({
            summary: budgetSummaryQuery.data,
            analytics: budgetAnalyticsQuery.data ?? null,
            dashboardScopedCurrency: currencyScope.scopedCurrencyCode,
          })
        : null,
    [
      budgetAnalyticsQuery.data,
      budgetSummaryQuery.data,
      currencyScope.scopedCurrencyCode,
    ],
  )

  const budgetHealth = useMemo(
    () =>
      buildSectionState({
        isLoading: budgetSummaryQuery.isLoading,
        isFetching:
          budgetSummaryQuery.isFetching || budgetAnalyticsQuery.isFetching,
        isError: budgetSummaryQuery.isError,
        error: budgetSummaryQuery.error,
        fallbackError: "Could not load monthly budget health",
        data: budgetHealthData,
        isEmpty: (value) =>
          !value.hasBudgetPeriod &&
          value.plannedMinor === 0 &&
          value.actualMinor === 0,
        refetch: () => {
          void budgetSummaryQuery.refetch()
          void budgetAnalyticsQuery.refetch()
        },
      }),
    [budgetAnalyticsQuery, budgetHealthData, budgetSummaryQuery],
  )

  const creditObligationsData = useMemo(() => {
    if (!accountsQuery.data) return null
    if (!hasAnyCreditCards) {
      return {
        currencyCode: currencyScope.scopedCurrencyCode,
        availableCurrencies: currencyScope.availableCurrencies,
        multiCurrencyScopeActive: currencyScope.multiCurrencyScopeActive,
        asOfDate: todayUtc,
        activeCardsCount: 0,
        totalCardOutstandingMinor: 0,
        billedDueMinor: 0,
        unbilledOutstandingMinor: 0,
        cardOverpaymentMinor: 0,
        minimumDueRemainingMinor: 0,
        openStatementsCount: 0,
        hasOverdue: false,
        overdueCount: 0,
        upcomingDue: null,
        liquidFundingBalanceMinor: positionData?.cashAvailableMinor ?? 0,
        coverageDeltaMinor: positionData?.cashAvailableMinor ?? 0,
        hasCoverageGap: false,
        hasDiscrepancy: false,
        insights: [],
      }
    }
    if (!billingOverviewQuery.data) return null
    return deriveDashboardCreditCardObligations({
      accounts,
      billingOverview: billingOverviewQuery.data,
      scopedCurrencyCode: currencyScope.scopedCurrencyCode,
    })
  }, [
    accounts,
    accountsQuery.data,
    billingOverviewQuery.data,
    currencyScope.availableCurrencies,
    currencyScope.multiCurrencyScopeActive,
    currencyScope.scopedCurrencyCode,
    hasAnyCreditCards,
    positionData?.cashAvailableMinor,
    todayUtc,
  ])

  const creditObligations = useMemo(
    () =>
      buildSectionState({
        isLoading:
          accountsQuery.isLoading ||
          (hasAnyCreditCards && billingOverviewQuery.isLoading),
        isFetching: billingOverviewQuery.isFetching,
        isError: accountsQuery.isError || billingOverviewQuery.isError,
        error: accountsQuery.error || billingOverviewQuery.error,
        fallbackError: "Could not load credit-card billing obligations",
        data: creditObligationsData,
        isEmpty: (value) => value.activeCardsCount === 0,
        refetch: () => void billingOverviewQuery.refetch(),
      }),
    [
      accountsQuery.error,
      accountsQuery.isError,
      accountsQuery.isLoading,
      billingOverviewQuery,
      creditObligationsData,
      hasAnyCreditCards,
    ],
  )

  const goalsOverviewData = useMemo(
    () =>
      goalsQuery.data
        ? deriveDashboardGoalsOverview({
            goals: goalsQuery.data,
            scopedCurrencyCode: currencyScope.scopedCurrencyCode,
          })
        : null,
    [currencyScope.scopedCurrencyCode, goalsQuery.data],
  )

  const goalsOverview = useMemo(
    () =>
      buildSectionState({
        isLoading: goalsQuery.isLoading,
        isFetching: goalsQuery.isFetching,
        isError: goalsQuery.isError,
        error: goalsQuery.error,
        fallbackError: "Could not load savings goals summary",
        data: goalsOverviewData,
        isEmpty: (value) => value.activeCount === 0,
        refetch: () => void goalsQuery.refetch(),
      }),
    [goalsOverviewData, goalsQuery],
  )

  const recentActivityData = useMemo(
    () =>
      recentTransactionsQuery.data
        ? deriveDashboardRecentActivity({
            yyyyMm: selectedYyyyMm,
            periodStart,
            periodEnd,
            response: recentTransactionsQuery.data,
          })
        : null,
    [periodEnd, periodStart, recentTransactionsQuery.data, selectedYyyyMm],
  )

  const recentActivity = useMemo(
    () =>
      buildSectionState({
        isLoading: recentTransactionsQuery.isLoading,
        isFetching: recentTransactionsQuery.isFetching,
        isError: recentTransactionsQuery.isError,
        error: recentTransactionsQuery.error,
        fallbackError: "Could not load recent transactions",
        data: recentActivityData,
        isEmpty: (value) => value.items.length === 0,
        refetch: () => void recentTransactionsQuery.refetch(),
      }),
    [recentActivityData, recentTransactionsQuery],
  )

  const attentionSignals = useMemo(
    () =>
      buildDashboardAttentionSignals({
        position: position.status === "ready" || position.status === "empty" ? positionData : null,
        activity: activity.status === "ready" || activity.status === "empty" ? activityData : null,
        budgetHealth:
          budgetHealth.status === "ready" || budgetHealth.status === "empty"
            ? budgetHealthData
            : null,
        creditObligations:
          creditObligations.status === "ready" || creditObligations.status === "empty"
            ? creditObligationsData
            : null,
        goalsOverview:
          goalsOverview.status === "ready" || goalsOverview.status === "empty"
            ? goalsOverviewData
            : null,
        privacyMaskActive: hideAccountBalances,
      }),
    [
      activity.status,
      activityData,
      budgetHealth.status,
      budgetHealthData,
      creditObligations.status,
      creditObligationsData,
      goalsOverview.status,
      goalsOverviewData,
      hideAccountBalances,
      position.status,
      positionData,
    ],
  )

  const refetchAll = useCallback(
    () => invalidateAllDashboardDependencies(queryClient),
    [queryClient],
  )

  return {
    selectedYyyyMm,
    cashFlowMonths,
    privacyMaskActive: hideAccountBalances,
    currencyScope,
    position,
    positionHeroTrend,
    activity,
    cashFlow,
    balanceHistory,
    expenseBreakdown,
    budgetHealth,
    creditObligations,
    goalsOverview,
    recentActivity,
    attentionSignals,
    refetchAll,
  }
}
