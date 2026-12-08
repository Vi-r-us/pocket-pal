import type { GoalIconKey } from "@/constants/goalIconAllowlist"
import type { ApiEnvelope } from "@/types/api"
import type { LedgerCategoryType, SavingsMode } from "@/types/transaction"

export type GoalPriority = "high" | "medium" | "low"

export type GoalLifecycleStatus = "active" | "archived"

export type GoalHealthStatus =
  | "completed"
  | "on_track"
  | "needs_attention"
  | "not_started"
  | "archived"

export type GoalAttributionWarningCode =
  | "missing_category"
  | "shared_category"
  | "system_category"
  | "foreign_category"

export type GoalAttributionWarning = {
  code: GoalAttributionWarningCode
  message: string
}

export type GoalCategorySummary = {
  category_id: number
  name: string
  type: LedgerCategoryType
  icon_key: string | null
  is_active: boolean
}

export type GoalContributingTransaction = {
  transaction_id: number
  account_id: number | null
  account_name: string | null
  amount_minor: number | null
  currency: string | null
  amount_base_minor: number | null
  base_currency: string | null
  amount_in_target_minor: number
  savings_mode: SavingsMode
  transfer_destination: "internal" | "external" | null
  timestamp: string
  accounting_date: string | null
  effective_date: string
  description: string
}

export type GoalListItem = {
  public_id: string
  name: string
  target_amount_minor: number
  target_currency: string
  category_id: number | null
  category: GoalCategorySummary | null
  start_date: string
  end_date: string | null
  priority: GoalPriority
  monthly_plan_minor: number | null
  icon_key: GoalIconKey | string | null
  status: GoalLifecycleStatus
  progress_minor: number
  allocated_minor: number
  transferred_minor: number
  on_time_progress_minor: number
  post_deadline_minor: number
  remaining_minor: number
  completion_percent: number
  required_monthly_minor: number | null
  months_remaining: number | null
  estimated_months_to_goal: number | null
  estimated_completion_date: string | null
  is_completed: boolean
  is_overdue: boolean
  health_status: GoalHealthStatus
  attribution_warning: GoalAttributionWarning | null
  created_at: string
  updated_at: string
}

export type GoalDetail = GoalListItem & {
  contributing_transactions: GoalContributingTransaction[]
}

export type CreateGoalPayload = {
  name: string
  target_amount_minor: number
  target_currency: string
  start_date: string
  end_date?: string | null
  category_id?: number
  priority?: GoalPriority
  monthly_plan_minor?: number | null
  icon_key?: GoalIconKey | null
}

export type UpdateGoalPayload = {
  name?: string
  target_amount_minor?: number
  target_currency?: string
  end_date?: string | null
  priority?: GoalPriority
  monthly_plan_minor?: number | null
  icon_key?: GoalIconKey | null
  status?: GoalLifecycleStatus
}

export type GoalReportingScope =
  | "single_currency"
  | "filtered_currency"
  | "fx_converted"

export type GoalAnalyticsQueryParams = {
  goal_id?: string | null
  months?: 6 | 12
  currency?: string | null
  currency_only?: boolean
}

export type GoalPacePoint = {
  month_key: string
  label: string
  cutoff_date: string
  is_current_period: boolean
  actual_saved_minor: number
  even_target_pace_minor: number | null
}

export type GoalPaceSeries = {
  goal_public_id: string
  goal_name: string
  goal_status: GoalLifecycleStatus
  target_currency: string
  target_amount_minor: number
  start_date: string
  end_date: string | null
  actual_saved_minor: number
  future_attributed_minor: number
  total_goal_progress_minor: number
  even_target_pace_minor: number | null
  variance_minor: number | null
  reconstruction_note: string
  points: GoalPacePoint[]
}

export type GoalContributionMonthPoint = {
  month_key: string
  label: string
  is_incomplete: boolean
  allocated_minor: number
  transferred_minor: number
  unclassified_minor: number
  total_minor: number
}

export type GoalContributionsSummary = {
  months: 6 | 12
  reporting_currency: string
  reporting_scope: GoalReportingScope
  currency_only: boolean
  included_currencies: string[]
  series: GoalContributionMonthPoint[]
  totals: {
    allocated_minor: number
    transferred_minor: number
    unclassified_minor: number
    total_minor: number
  }
}

export type GoalFundingMix = {
  window_months: 6 | 12
  reporting_currency: string
  reporting_scope: GoalReportingScope
  total_minor: number
  allocated_minor: number
  transferred_minor: number
  unclassified_minor: number
  allocated_percent: number
  transferred_percent: number
  unclassified_percent: number
}

export type GoalAnalyticsData = {
  generated_at: string
  focus_goal_id: string | null
  available_currencies: string[]
  pace: GoalPaceSeries | null
  contributions: GoalContributionsSummary
  funding_mix: GoalFundingMix
}

export type ApiSuccess<T> = ApiEnvelope<T>
