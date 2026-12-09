import { AlertTriangle, ArrowRight, PlusCircle } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { formatMinorCurrency } from "@/features/transactions/utils/presentation"
import type { GoalListItem } from "@/types/goal"
import type { GoalsWorkspaceSummary } from "../utils/goalsSummary"
import {
  formatGoalDateLabel,
  getGoalFundabilityState,
} from "../utils/goalsPresentation"

type GoalsAttentionBannerProps = {
  summary: GoalsWorkspaceSummary
  onInspectGoal: (goal: GoalListItem) => void
  onAddSavings: (goal: GoalListItem) => void
  onFilterAttention: () => void
}

const getAttentionMessage = (goal: GoalListItem): string => {
  if (goal.attribution_warning) {
    return goal.attribution_warning.message
  }
  if (goal.is_overdue) {
    return `Target date passed on ${formatGoalDateLabel(goal.end_date)} with ${formatMinorCurrency(goal.remaining_minor, goal.target_currency)} remaining.`
  }
  if (
    goal.monthly_plan_minor != null &&
    goal.required_monthly_minor != null &&
    goal.monthly_plan_minor < goal.required_monthly_minor
  ) {
    const gap = goal.required_monthly_minor - goal.monthly_plan_minor
    return `Your monthly plan is ${formatMinorCurrency(gap, goal.target_currency)}/mo below the ${formatMinorCurrency(goal.required_monthly_minor, goal.target_currency)}/mo pace required.`
  }
  if (goal.required_monthly_minor != null && goal.end_date) {
    return `Contributions are trailing schedule; ${formatMinorCurrency(goal.required_monthly_minor, goal.target_currency)}/mo is needed to hit ${formatGoalDateLabel(goal.end_date)}.`
  }
  return "Review contribution pace or goal details."
}

const getAttentionBadgeLabel = (goal: GoalListItem): string => {
  if (goal.attribution_warning) return "Category attribution"
  if (goal.is_overdue) return "Overdue"
  return "Needs attention"
}

export const GoalsAttentionBanner = ({
  summary,
  onInspectGoal,
  onAddSavings,
  onFilterAttention,
}: GoalsAttentionBannerProps) => {
  const focusGoal = summary.topAttentionGoal
  if (!focusGoal) return null

  const totalFlagged = summary.attentionGoals.length
  const fundability = getGoalFundabilityState(focusGoal)

  return (
    <section
      aria-label="Goal focus notice"
      className="flex flex-col gap-3 rounded-[19px] border border-[color-mix(in_srgb,var(--warning)_42%,var(--stroke))] bg-[color-mix(in_srgb,var(--warning-wash)_70%,var(--card))] px-4 py-3.5 md:flex-row md:items-center md:justify-between md:px-5"
    >
      <div className="flex min-w-0 items-start gap-3">
        <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-[11px] border border-[color-mix(in_srgb,var(--warning)_40%,transparent)] bg-warning-wash text-warning">
          <AlertTriangle className="size-4" aria-hidden />
        </span>

        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Badge
              variant="outline"
              className="rounded-full border-[color-mix(in_srgb,var(--warning)_40%,transparent)] bg-warning-wash px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.05em] text-warning"
            >
              {getAttentionBadgeLabel(focusGoal)}
            </Badge>
            <h2 className="truncate text-sm font-bold tracking-[-0.02em] text-foreground">
              {focusGoal.name}
            </h2>
            {totalFlagged > 1 ? (
              <button
                type="button"
                onClick={onFilterAttention}
                className="cursor-pointer text-[11px] font-semibold text-warning underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                1 of {totalFlagged} needing attention
              </button>
            ) : null}
          </div>
          <p className="text-xs leading-relaxed text-soft">
            {getAttentionMessage(focusGoal)}
          </p>
        </div>
      </div>

      <div className="flex shrink-0 flex-wrap items-center gap-2">
        {fundability.canFund && !focusGoal.is_completed ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onAddSavings(focusGoal)}
            className="h-9 rounded-[11px] border-stroke-strong bg-card px-3 text-xs font-semibold text-foreground hover:bg-hover"
          >
            <PlusCircle className="mr-1.5 size-3.5 text-v3-accent" aria-hidden />
            Add savings
          </Button>
        ) : null}
        <Button
          type="button"
          size="sm"
          onClick={() => onInspectGoal(focusGoal)}
          className="h-9 rounded-[11px] bg-raised px-3.5 text-xs font-semibold text-foreground shadow-sm hover:bg-hover"
        >
          Inspect goal
          <ArrowRight className="ml-1.5 size-3.5" aria-hidden />
        </Button>
      </div>
    </section>
  )
}
