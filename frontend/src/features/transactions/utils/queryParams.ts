import { yyyyMmToDateRange } from "@/lib/month"
import type {
  AdvancedFilterState,
  TransactionPeriodFilter,
  TransactionsQueryParams,
} from "@/types/transaction"

const toIntegerOrNull = (value: string) => {
  const normalized = value.trim()
  if (!normalized) return null
  if (!/^-?\d+$/.test(normalized)) return null
  const parsed = Number(normalized)
  return Number.isFinite(parsed) ? parsed : null
}

type BuildTransactionQueryParamsArgs = {
  appliedFilters: AdvancedFilterState
  searchQuery: string
  period: TransactionPeriodFilter
  pagination?: Pick<
    TransactionsQueryParams,
    "page" | "limit" | "sort_by" | "sort_order"
  >
}

export const buildTransactionQueryParams = ({
  appliedFilters,
  searchQuery,
  period,
  pagination,
}: BuildTransactionQueryParamsArgs): TransactionsQueryParams => {
  const params: TransactionsQueryParams = { ...pagination }

  if (appliedFilters.type !== "all") {
    params.type = appliedFilters.type
  }

  if (searchQuery) {
    params.q = searchQuery
  }

  if (appliedFilters.source !== "all") {
    params.source = appliedFilters.source
  }

  if (appliedFilters.account_id) {
    const accountId = toIntegerOrNull(appliedFilters.account_id)
    if (accountId !== null) {
      params.account_id = accountId
    }
  }

  if (appliedFilters.category_id) {
    const categoryId = toIntegerOrNull(appliedFilters.category_id)
    if (categoryId !== null) {
      params.category_id = categoryId
    }
  }

  if (appliedFilters.amount_min) {
    const amountMin = toIntegerOrNull(appliedFilters.amount_min)
    if (amountMin !== null) {
      params.amount_min = amountMin
    }
  }

  if (appliedFilters.amount_max) {
    const amountMax = toIntegerOrNull(appliedFilters.amount_max)
    if (amountMax !== null) {
      params.amount_max = amountMax
    }
  }

  if (period.mode === "month") {
    const { date_from, date_to } = yyyyMmToDateRange(period.yyyyMm)
    if (date_from) params.date_from = date_from
    if (date_to) params.date_to = date_to
  } else if (period.mode === "custom") {
    if (period.dateFrom) params.date_from = period.dateFrom
    if (period.dateTo) params.date_to = period.dateTo
  }

  return params
}
