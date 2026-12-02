export type BudgetCategoryType = "income" | "expense" | "savings"

export type BudgetCategoryFilterType = BudgetCategoryType | "all"

export type BudgetChartSortOption = "planned" | "utilization"

export type BudgetSortOption =
  | "category"
  | "utilization"
  | "planned"
  | "actual"
  | "remaining"

export type BudgetHealthKey = "on" | "near" | "over" | "met" | "progress"

export type BudgetHealthFilter = "all" | "attention" | "near" | "over" | "met"

export type BudgetActiveFilterChipKey = "type" | "health" | "search"

export type BudgetActiveFilterChip = {
  key: BudgetActiveFilterChipKey
  label: string
  valueLabel: string
}

export type BudgetCloneRow = {
  category_id: number
  category_name: string
  category_type: BudgetCategoryType
  amount_minor: number
}

export type BudgetFormRow = {
  rowId: string
  categoryId: string
  amountMajor: string
}

export type CloneConflictStrategy = "overwrite" | "skip"

export type BudgetSectionSummary = {
  planned_minor: number | string
  actual_minor: number | string
  budgeted_actual_minor: number | string
  unbudgeted_actual_minor: number | string
  remaining_minor: number | string
  utilization_percent: number
  planned_category_count: number
  unbudgeted_category_count: number
}

export type BudgetUnbudgetedCategory = {
  category_id: number
  category: {
    category_id: number
    name: string
    type: string
    icon_key?: string | null
  }
  actual_minor: number | string
  transaction_count: number
}

export type BudgetSummaryData = {
  yyyy_mm: number
  currency_code?: string | null
  has_budget_period?: boolean
  sections?: {
    expense: BudgetSectionSummary
    income: BudgetSectionSummary
    savings: BudgetSectionSummary
  }
  unbudgeted?: {
    expense_minor: number | string
    expense_categories: BudgetUnbudgetedCategory[]
  }
  summaries: Array<{
    budget_id: number
    category_id: number
    category: {
      category_id: number
      name: string
      type: string
      icon_key?: string | null
    } | null
    category_type?: string | null
    amount_minor: number | string
    actual_minor?: number | string
    spent_minor: number | string
    remaining_minor: number | string
    utilization_percent?: number
  }>
  totals: {
    budget_minor: number | string
    spent_minor: number | string
    unbudgeted_spent_minor?: number | string
    savings_minor: number | string
    remaining_minor: number | string
    currency_code: string | null
  }
}

export type BudgetVsActualDataPoint = {
  category_id: number
  category: string
  category_type: BudgetCategoryType
  icon_key?: string | null
  budget_minor: number
  actual_minor: number
  progress_percent: number
  progress_percent_for_bar: number
  health: BudgetHealthKey
  health_label: string
}

export type BudgetCategoryTableRow = {
  category_id: number
  category_name: string
  category_type: BudgetCategoryType
  icon_key?: string | null
  budget_minor: number
  spent_minor: number
  actual_minor: number
  remaining_minor: number
  progress_percent: number
  progress_percent_for_bar: number
  health: BudgetHealthKey
  health_label: string
}

export type BudgetSummaryWithType = BudgetSummaryData["summaries"][number] & {
  normalized_type: BudgetCategoryType
}

export type BudgetMonthStatus = "past" | "current" | "future"

export type BudgetPaceMode = "cumulative" | "daily"

export type BudgetPaceDayPoint = {
  day: number
  date: string
  is_elapsed: boolean
  actual_daily_minor: number | null
  actual_cumulative_minor: number | null
  planned_daily_minor: number
  planned_cumulative_minor: number
}

export type BudgetPaceSeries = {
  planned_minor: number
  actual_minor: number
  daily_target_minor: number
  future_attributed_minor: number
  has_activity_or_plan: boolean
  days: BudgetPaceDayPoint[]
}

export type BudgetInsightCode =
  | "over_budget"
  | "near_limit"
  | "unbudgeted_expense"
  | "healthy"

export type BudgetInsightSeverity = "over" | "warn" | "ok"

export type BudgetInsightAction =
  | {
      kind: "filter_categories"
      category_type: BudgetCategoryType
      health_filter: BudgetHealthFilter
    }
  | {
      kind: "open_unbudgeted"
    }

export type BudgetInsightItem = {
  code: BudgetInsightCode
  severity: BudgetInsightSeverity
  count: number
  top_category_id: number | null
  top_category_name: string | null
  amount_minor: number | null
  utilization_percent: number | null
  has_planned_expense_budgets?: boolean
  action: BudgetInsightAction
}

export type BudgetComparisonWindow = {
  from: string
  to: string
  days: number
}

export type BudgetComparisonData = {
  previous_yyyy_mm: number
  comparison_mode: "full_month" | "elapsed_same_days" | "none"
  currency_code: string | null
  current_window: BudgetComparisonWindow | null
  previous_window: BudgetComparisonWindow | null
  current_actual_minor: number
  previous_actual_minor: number | null
  delta_minor: number | null
  percent_change: number | null
}

export type BudgetAnalyticsData = {
  yyyy_mm: number
  currency_code: string | null
  month_status: BudgetMonthStatus
  days_in_month: number
  cutoff_day: number
  cutoff_date: string | null
  pace: Record<BudgetCategoryType, BudgetPaceSeries>
  insights: BudgetInsightItem[]
  comparison: BudgetComparisonData
}

export type BudgetTransactionDrilldownItem = {
  transaction_id: number
  description: string
  effective_date: string | null
  timestamp: string | null
  accounting_date: string | null
  type: BudgetCategoryType
  source: string
  category_id: number
  category_name: string
  category_icon_key?: string | null
  account_id: number | null
  account_name: string | null
  account_currency_code: string | null
  original_amount_minor: number
  original_currency: string | null
  base_amount_minor: number
  base_currency: string | null
  converted_amount_minor: number
  summary_currency: string | null
  context: {
    amortization?: {
      index: number
      count: number
    }
    savings_mode?: string
  } | null
}

export type BudgetPaginationMeta = {
  page: number
  limit: number
  total: number
  totalPages: number
}

export type BudgetCategoryTransactionsData = {
  yyyy_mm: number
  currency_code: string | null
  category: {
    category_id: number
    name: string
    type: BudgetCategoryType
    icon_key?: string | null
  }
  budget: {
    budget_id: number
    planned_minor: number
    actual_minor: number
    remaining_minor: number
    utilization_percent: number
  } | null
  reconciliation: {
    matched_total_minor: number
    transaction_count: number
  }
  items: BudgetTransactionDrilldownItem[]
  pagination: BudgetPaginationMeta
}

export type BudgetUnbudgetedTransactionsData = {
  yyyy_mm: number
  currency_code: string | null
  unbudgeted_total_minor: number
  expense_categories: BudgetUnbudgetedCategory[]
  reconciliation: {
    matched_total_minor: number
    transaction_count: number
  }
  items: BudgetTransactionDrilldownItem[]
  pagination: BudgetPaginationMeta
}
