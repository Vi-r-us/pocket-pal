import { api } from "@/lib/api"
import type {
  ApiSuccess,
  BalanceHistoryAnalyticsData,
  BalanceHistoryRange,
  SpendingVsRepaymentAnalyticsData,
} from "@/types/account"

export const fetchSpendingVsRepaymentAnalytics = async ({
  currencyCode,
  months = 6,
  accountId,
}: {
  currencyCode?: string | null
  months?: 3 | 6 | 12
  accountId?: number | null
}): Promise<SpendingVsRepaymentAnalyticsData> => {
  const response = await api.get<ApiSuccess<SpendingVsRepaymentAnalyticsData>>(
    "/accounts/analytics/spending-vs-repayment",
    {
      params: {
        ...(currencyCode ? { currency_code: currencyCode } : {}),
        months,
        ...(accountId ? { account_id: accountId } : {}),
      },
    },
  )
  return response.data
}

export const fetchBalanceHistoryAnalytics = async ({
  scope = "portfolio",
  accountId,
  currencyCode,
  range = "3m",
  includeInactive = true,
}: {
  scope?: "portfolio" | "account"
  accountId?: number | null
  currencyCode?: string | null
  range?: BalanceHistoryRange
  includeInactive?: boolean
}): Promise<BalanceHistoryAnalyticsData> => {
  const response = await api.get<ApiSuccess<BalanceHistoryAnalyticsData>>(
    "/accounts/analytics/balance-history",
    {
      params: {
        scope,
        ...(scope === "account" && accountId ? { account_id: accountId } : {}),
        ...(currencyCode ? { currency_code: currencyCode } : {}),
        range,
        include_inactive: includeInactive,
      },
    },
  )
  return response.data
}
