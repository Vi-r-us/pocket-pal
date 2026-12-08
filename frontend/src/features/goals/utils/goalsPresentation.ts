import { formatMinorCurrency } from "@/features/transactions/utils/presentation"
import type {
  GoalContributingTransaction,
  GoalListItem,
  GoalPriority,
} from "@/types/goal"

const ISO_DATE_ONLY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/

export const GOAL_PRIORITY_LABELS: Record<GoalPriority, string> = {
  high: "High",
  medium: "Medium",
  low: "Low",
}

export const getTodayIsoDate = (): string => {
  const now = new Date()
  const year = String(now.getFullYear())
  const month = String(now.getMonth() + 1).padStart(2, "0")
  const day = String(now.getDate()).padStart(2, "0")
  return `${year}-${month}-${day}`
}

export const formatGoalDateLabel = (
  isoDate: string | null | undefined,
  emptyFallback = "Flexible timeline",
): string => {
  if (!isoDate) return emptyFallback
  const match = ISO_DATE_ONLY_PATTERN.exec(isoDate.trim())
  if (!match) return isoDate
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const utcDate = new Date(Date.UTC(year, month - 1, day))
  return utcDate.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  })
}

export const formatGoalPercent = (percent: number | null | undefined): string => {
  if (percent == null || !Number.isFinite(percent)) return "0%"
  const clamped = Math.max(0, percent)
  if (Number.isInteger(clamped)) return `${clamped}%`
  return `${clamped.toFixed(1)}%`
}

export const getGoalProgressBarWidth = (percent: number | null | undefined): number => {
  if (percent == null || !Number.isFinite(percent)) return 0
  return Math.min(100, Math.max(0, percent))
}

export const getGoalHealthBadgeLabel = (
  goal: Pick<GoalListItem, "health_status" | "is_overdue">,
): string => {
  if (goal.health_status === "archived") return "Archived"
  if (goal.health_status === "completed") return "Completed"
  if (goal.is_overdue) return "Overdue"
  if (goal.health_status === "needs_attention") return "Needs attention"
  if (goal.health_status === "not_started") return "Not started"
  return "On track"
}

export const getGoalFundabilityState = (
  goal: Pick<GoalListItem, "status" | "category_id" | "category">,
): { canFund: boolean; reason: string | null } => {
  if (goal.status === "archived") {
    return {
      canFund: false,
      reason: "Restore this archived goal before recording new savings toward it.",
    }
  }

  if (goal.category_id === null) {
    return {
      canFund: false,
      reason:
        "This legacy goal has no linked savings category, so direct Add savings is unavailable.",
    }
  }

  if (goal.category && goal.category.is_active === false) {
    return {
      canFund: false,
      reason:
        "The linked savings category is deactivated. Reactivate it in Settings -> Categories before funding this goal.",
    }
  }

  return { canFund: true, reason: null }
}

export const sortContributingTransactionsDesc = (
  items: readonly GoalContributingTransaction[],
): GoalContributingTransaction[] => {
  return [...items].sort((left, right) => {
    const leftTs = Date.parse(left.timestamp)
    const rightTs = Date.parse(right.timestamp)
    const tsDiff =
      (Number.isFinite(rightTs) ? rightTs : 0) - (Number.isFinite(leftTs) ? leftTs : 0)
    if (tsDiff !== 0) return tsDiff

    const dateCompare = right.effective_date.localeCompare(left.effective_date)
    if (dateCompare !== 0) return dateCompare

    return right.transaction_id - left.transaction_id
  })
}

export const formatGoalContributionMethodLabel = (
  item: Pick<GoalContributingTransaction, "savings_mode" | "transfer_destination">,
): string => {
  if (item.savings_mode === "transfer") {
    if (item.transfer_destination === "external") return "Transfer · External"
    if (item.transfer_destination === "internal") return "Transfer · Internal"
    return "Transfer"
  }
  return "Allocated"
}

export const buildGoalTransactionsUrl = (
  goal: Pick<GoalListItem, "category_id">,
  transactionId?: number | null,
): string | null => {
  if (goal.category_id == null) return null
  const params = new URLSearchParams({
    type: "savings",
    category_id: String(goal.category_id),
  })
  if (transactionId && transactionId > 0) {
    params.set("transaction_id", String(transactionId))
  }
  return `/transactions?${params.toString()}`
}

export const getGoalPaceSummaryText = (goal: GoalListItem): string => {
  if (goal.status === "archived") {
    return "Goal is archived; ledger history stays intact."
  }
  if (goal.is_completed) {
    return "Target met. Further contributions remain reflected in goal totals."
  }
  if (goal.is_overdue) {
    return `Target date passed (${formatGoalDateLabel(goal.end_date)}). ${formatMinorCurrency(goal.remaining_minor, goal.target_currency)} remains to finish.`
  }
  if (goal.end_date && goal.required_monthly_minor != null) {
    const monthsText =
      goal.months_remaining != null
        ? `${goal.months_remaining} month${goal.months_remaining === 1 ? "" : "s"} remaining`
        : "until deadline"
    if (goal.monthly_plan_minor != null && goal.monthly_plan_minor > 0) {
      if (goal.monthly_plan_minor >= goal.required_monthly_minor) {
        return `Your saved plan (${formatMinorCurrency(goal.monthly_plan_minor, goal.target_currency)}/mo) meets the ${formatMinorCurrency(goal.required_monthly_minor, goal.target_currency)}/mo pace (${monthsText}).`
      }
      const gap = goal.required_monthly_minor - goal.monthly_plan_minor
      return `Your saved plan is ${formatMinorCurrency(gap, goal.target_currency)}/mo below the ${formatMinorCurrency(goal.required_monthly_minor, goal.target_currency)}/mo pace needed (${monthsText}).`
    }
    return `Requires ${formatMinorCurrency(goal.required_monthly_minor, goal.target_currency)}/mo across ${monthsText}.`
  }
  if (goal.monthly_plan_minor != null && goal.monthly_plan_minor > 0) {
    if (goal.estimated_completion_date) {
      return `At ${formatMinorCurrency(goal.monthly_plan_minor, goal.target_currency)}/mo, target completes around ${formatGoalDateLabel(goal.estimated_completion_date)}.`
    }
    return `Planned at ${formatMinorCurrency(goal.monthly_plan_minor, goal.target_currency)}/mo.`
  }
  return "Open-ended goal without a target date or saved monthly plan."
}
