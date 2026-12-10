import type { ApiEnvelope } from '@/types/api'
import type { AccountType } from '@/types/account'

export type LedgerCategoryType = "income" | "expense" | "savings"

export type TransactionType = LedgerCategoryType | "transfer" | "refund"

export type SavingsMode = "allocate" | "transfer"

export type TransactionSource = "manual" | "recurring" | "transfer" | "external"
export type TransactionTypeFilter = "all" | TransactionType
export type TransactionSourceFilter = "all" | TransactionSource

export type TransactionPeriodMode = "all" | "month" | "custom"

export type TransactionPeriodFilter =
  | { mode: "all" }
  | { mode: "month"; yyyyMm: number }
  | { mode: "custom"; dateFrom: string; dateTo: string }

export const DEFAULT_PERIOD_FILTER: TransactionPeriodFilter = {
  mode: "all",
}

export type AdvancedFilterState = {
  type: TransactionTypeFilter
  source: TransactionSourceFilter
  account_id: string
  category_id: string
  amount_min: string
  amount_max: string
}

export const DEFAULT_ADVANCED_FILTERS: AdvancedFilterState = {
  type: "all",
  source: "all",
  account_id: "",
  category_id: "",
  amount_min: "",
  amount_max: "",
}

export type TransactionAccount = {
  account_id: number
  name: string
  type?: AccountType
  currency_code: string
}

export type TransactionCategoryGroup = {
  group_id: number
  name: string
  type: LedgerCategoryType
  icon_key: string | null
}

export type TransactionCategory = {
  category_id: number
  group_id: number
  name: string
  type: LedgerCategoryType
  icon_key: string | null
  group: TransactionCategoryGroup | null
}

export type AmortizationMeta = {
  group_id: string
  index: number
  count: number
  total_minor: number
  start_month: string
}

export const getAmortizationMeta = (
  metadata: Record<string, unknown> | null | undefined,
): AmortizationMeta | null => {
  if (!metadata || typeof metadata.amortization !== "object" || metadata.amortization === null) return null
  const amortization = metadata.amortization as Record<string, unknown>
  const count = Number(amortization.count)
  if (!Number.isFinite(count) || count < 2) return null
  return {
    group_id: String(amortization.group_id ?? ""),
    index: Number(amortization.index) || 0,
    count,
    total_minor: Number(amortization.total_minor) || 0,
    start_month: String(amortization.start_month ?? ""),
  }
}

export type TransactionListItem = {
  transaction_id: number
  amount_minor: number | string
  currency: string
  type: TransactionType
  source: TransactionSource
  description: string | null
  notes?: string | null
  metadata: Record<string, unknown> | null
  timestamp: string
  accounting_date: string | null
  account: TransactionAccount | null
  category: TransactionCategory | null
}

export type TransactionsListData = {
  items: TransactionListItem[]
  page: number
  limit: number
  total: number
  totalPages: number
}

export type TransactionSummaryBucket = {
  currency_code: string
  income_minor: number
  expense_minor: number
  savings_minor: number
  net_cash_flow_minor: number
  transaction_count: number
}

export type TransactionSummaryData = {
  totals: {
    income_minor: number
    expense_minor: number
    savings_minor: number
    net_cash_flow_minor: number
    transaction_count: number
    currency_code: string | null
  }
  currency_breakdown: TransactionSummaryBucket[]
}

export type TransactionsQueryParams = {
  q?: string
  type?: TransactionType
  source?: TransactionSource
  account_id?: number
  category_id?: number
  amount_min?: number
  amount_max?: number
  date_from?: string
  date_to?: string
  page?: number
  limit?: number
  exclude_mirrors?: boolean
  sort_by?: "timestamp" | "amount_minor" | "effective_date"
  sort_order?: "asc" | "desc"
}

export type AccountFilterOption = {
  account_id: number
  name: string
  currency_code?: string
  type?: AccountType
  is_active?: boolean
}

export type CategoryFilterOption = {
  category_id: number
  group_id: number | null
  name: string
  type: LedgerCategoryType
  icon_key?: string | null
  group?: {
    group_id: number
    name: string
    type: LedgerCategoryType
    icon_key?: string | null
  } | null
  is_active?: boolean
}

export type ApiSuccess<T> = ApiEnvelope<T>

export type TransactionBulkFilterPayload = Omit<
  TransactionsQueryParams,
  "page" | "limit" | "sort_by" | "sort_order"
>

export type TransactionSelectionScope =
  | {
      kind: "ids"
      ids: number[]
    }
  | {
      kind: "all_matching"
      expectedTotal: number
      excludedIds: number[]
    }

export type TransactionBulkApiScope =
  | {
      mode: "ids"
      transaction_ids: number[]
    }
  | {
      mode: "filter"
      filters: TransactionBulkFilterPayload
      exclude_ids: number[]
      expected_total?: number
    }

export type BulkPreviewData = {
  matched_count: number
  effective_delete_count: number
  linked_extra_count: number
  distinct_types: TransactionType[]
  has_mixed_types: boolean
  has_internal_transfer: boolean
  has_mirror_leg: boolean
  has_amortized_slice: boolean
  can_bulk_recategorize: boolean
  recategorize_block_reason: "mixed_types" | "linked_transactions" | null
  common_category_id: number | null
}

export type BulkCategoryUpdateData = {
  updated_count: number
  category_id: number
  transaction_type: TransactionType
}

export type BulkDeleteData = {
  requested_count: number
  deleted_count: number
  linked_extra_count: number
  affected_account_ids: number[]
}
