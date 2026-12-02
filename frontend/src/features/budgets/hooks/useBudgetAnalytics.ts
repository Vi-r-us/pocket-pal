import { useQuery, useQueryClient } from "@tanstack/react-query"
import { api } from "@/lib/api"
import type { ApiEnvelope } from "@/types/api"
import type {
  BudgetAnalyticsData,
  BudgetCategoryTransactionsData,
  BudgetUnbudgetedTransactionsData,
} from "../types"

export const budgetQueryKeys = {
  all: ["budgets"] as const,
  analytics: (yyyyMm: number) => ["budgets", "analytics", yyyyMm] as const,
  categoryTransactions: (
    yyyyMm: number,
    categoryId: number,
    page: number,
    limit: number,
  ) => ["budgets", "categoryTransactions", yyyyMm, categoryId, page, limit] as const,
  unbudgetedTransactions: (yyyyMm: number, page: number, limit: number) =>
    ["budgets", "unbudgetedTransactions", yyyyMm, page, limit] as const,
}

export const useInvalidateBudgetQueries = () => {
  const queryClient = useQueryClient()
  return () => queryClient.invalidateQueries({ queryKey: budgetQueryKeys.all })
}

export const useBudgetAnalytics = (yyyyMm: number, refreshKey: number) => {
  return useQuery({
    queryKey: [...budgetQueryKeys.analytics(yyyyMm), refreshKey] as const,
    queryFn: async ({ signal }) => {
      const response = await api.get<ApiEnvelope<BudgetAnalyticsData>>(
        `/budgets/month/${yyyyMm}/analytics`,
        { signal },
      )
      return response.data
    },
    staleTime: 60 * 1000,
    retry: 1,
  })
}

export const useBudgetCategoryTransactions = ({
  yyyyMm,
  categoryId,
  page,
  limit,
  refreshKey,
  enabled,
}: {
  yyyyMm: number
  categoryId: number | null
  page: number
  limit: number
  refreshKey: number
  enabled: boolean
}) => {
  return useQuery({
    queryKey: [
      ...budgetQueryKeys.categoryTransactions(
        yyyyMm,
        categoryId ?? 0,
        page,
        limit,
      ),
      refreshKey,
    ] as const,
    queryFn: async ({ signal }) => {
      const response = await api.get<
        ApiEnvelope<BudgetCategoryTransactionsData>
      >(`/budgets/month/${yyyyMm}/category/${categoryId}/transactions`, {
        params: { page, limit, sort_order: "desc" },
        signal,
      })
      return response.data
    },
    enabled: Boolean(enabled && categoryId != null && categoryId > 0),
    staleTime: 30 * 1000,
    retry: 1,
  })
}

export const useBudgetUnbudgetedTransactions = ({
  yyyyMm,
  page,
  limit,
  refreshKey,
  enabled,
}: {
  yyyyMm: number
  page: number
  limit: number
  refreshKey: number
  enabled: boolean
}) => {
  return useQuery({
    queryKey: [
      ...budgetQueryKeys.unbudgetedTransactions(yyyyMm, page, limit),
      refreshKey,
    ] as const,
    queryFn: async ({ signal }) => {
      const response = await api.get<
        ApiEnvelope<BudgetUnbudgetedTransactionsData>
      >(`/budgets/month/${yyyyMm}/unbudgeted/transactions`, {
        params: { page, limit, sort_order: "desc" },
        signal,
      })
      return response.data
    },
    enabled: Boolean(enabled),
    staleTime: 30 * 1000,
    retry: 1,
  })
}
