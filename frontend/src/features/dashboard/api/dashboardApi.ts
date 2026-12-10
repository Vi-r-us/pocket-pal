import { api } from "@/lib/api"
import { goalsQueryKeys, fetchGoals } from "@/features/goals/api/goalsApi"
import { fetchBalanceHistoryAnalytics } from "@/features/accounts/api/analytics"
import { fetchPortfolioBillingOverview } from "@/features/accounts/api/billing"
import type { BudgetAnalyticsData, BudgetSummaryData } from "@/features/budgets/types"
import type { AccountListItem, BalanceHistoryRange } from "@/types/account"
import type { ApiEnvelope } from "@/types/api"
import type {
  DashboardCashFlowRange,
  MonthlyTransactionAnalyticsData,
} from "@/types/dashboard"
import type { TransactionsListData } from "@/types/transaction"

export const dashboardQueryKeys = {
  accountsPortfolio: () => ["accounts", "portfolio"] as const,
  accountsBillingOverview: (currencyCode: string | null) =>
    ["accounts", "billing-overview", currencyCode ?? ""] as const,
  accountsBalanceHistory: (
    currencyCode: string | null,
    range: BalanceHistoryRange,
    asOfDate: string | null,
  ) =>
    [
      "accounts",
      "analytics",
      "balance-history",
      "portfolio",
      null,
      currencyCode ?? "",
      range,
      asOfDate ?? "",
      true,
    ] as const,
  transactionsMonthlyAnalytics: (
    endYyyyMm: number,
    months: DashboardCashFlowRange,
    currencyCode: string | null,
  ) =>
    [
      "transactions",
      "analytics",
      "monthly",
      endYyyyMm,
      months,
      currencyCode ?? "",
    ] as const,
  transactionsRecent: (yyyyMm: number, limit: number) =>
    [
      "transactions",
      "recent",
      {
        yyyyMm,
        limit,
        excludeMirrors: true,
        sortBy: "effective_date",
      },
    ] as const,
  budgetsSummary: (yyyyMm: number) => ["budgets", "summary", yyyyMm] as const,
  budgetsAnalytics: (yyyyMm: number) => ["budgets", "analytics", yyyyMm] as const,
  goalsList: () => goalsQueryKeys.list(),
}

export const fetchDashboardAccounts = async (options?: {
  signal?: AbortSignal
}): Promise<AccountListItem[]> => {
  const response = await api.get<ApiEnvelope<AccountListItem[]>>("/accounts", {
    signal: options?.signal,
  })
  return Array.isArray(response.data) ? response.data : []
}

export const fetchDashboardBillingOverview = fetchPortfolioBillingOverview

export const fetchDashboardBalanceHistory = fetchBalanceHistoryAnalytics

export const fetchMonthlyTransactionAnalytics = async ({
  endYyyyMm,
  months = 6,
  currencyCode,
  signal,
}: {
  endYyyyMm: number
  months?: DashboardCashFlowRange
  currencyCode?: string | null
  signal?: AbortSignal
}): Promise<MonthlyTransactionAnalyticsData> => {
  const response = await api.get<ApiEnvelope<MonthlyTransactionAnalyticsData>>(
    "/transactions/analytics/monthly",
    {
      params: {
        end_yyyy_mm: endYyyyMm,
        months,
        ...(currencyCode ? { currency_code: currencyCode } : {}),
      },
      signal,
    },
  )
  return response.data
}

export const fetchRecentNonMirrorTransactions = async ({
  dateFrom,
  dateTo,
  limit = 5,
  signal,
}: {
  dateFrom: string
  dateTo: string
  limit?: number
  signal?: AbortSignal
}): Promise<TransactionsListData> => {
  const response = await api.get<ApiEnvelope<TransactionsListData>>(
    "/transactions",
    {
      params: {
        date_from: dateFrom,
        date_to: dateTo,
        page: 1,
        limit,
        exclude_mirrors: true,
        sort_by: "effective_date",
        sort_order: "desc",
      },
      signal,
    },
  )
  return response.data
}

export const fetchDashboardBudgetSummary = async (
  yyyyMm: number,
  options?: { signal?: AbortSignal },
): Promise<BudgetSummaryData> => {
  const response = await api.get<ApiEnvelope<BudgetSummaryData>>(
    `/budgets/month/${yyyyMm}/summary`,
    { signal: options?.signal },
  )
  return response.data
}

export const fetchDashboardBudgetAnalytics = async (
  yyyyMm: number,
  options?: { signal?: AbortSignal },
): Promise<BudgetAnalyticsData> => {
  const response = await api.get<ApiEnvelope<BudgetAnalyticsData>>(
    `/budgets/month/${yyyyMm}/analytics`,
    { signal: options?.signal },
  )
  return response.data
}

export const fetchDashboardGoals = fetchGoals
