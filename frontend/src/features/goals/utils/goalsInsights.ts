import { formatMinorCurrency } from "@/features/transactions/utils/presentation"
import type { GoalListItem, GoalPaceSeries } from "@/types/goal"
import {
  formatGoalDateLabel,
  getGoalFundabilityState,
} from "./goalsPresentation"

export type GoalSmartInsightSeverity =
  | "warning"
  | "attention"
  | "info"
  | "positive"

export type GoalSmartInsightCode =
  | "attribution_warning"
  | "overdue"
  | "plan_shortfall"
  | "behind_schedule"
  | "not_started"
  | "ahead_of_pace"
  | "completed_milestone"
  | "all_good"

export type GoalSmartInsightActionKind =
  | "open_detail_overview"
  | "open_detail_plan"
  | "add_savings"
  | "open_planner"
  | "create_goal"
  | "focus_pace"

export type GoalSmartInsight = {
  id: string
  code: GoalSmartInsightCode
  severity: GoalSmartInsightSeverity
  goalPublicId: string | null
  goalName: string | null
  badgeLabel: string
  title: string
  description: string
  metricLabel: string | null
  actionLabel: string | null
  actionKind: GoalSmartInsightActionKind | null
}

type RankedInsightCandidate = {
  priority: number
  tieBreak: number
  insight: GoalSmartInsight
}

/**
 * Derive explainable deterministic goal insights sharing Phase 1 health classification rules.
 * Guarantees <= 1 insight per goal, zero negative warnings on completed/archived goals, and
 * deterministic priority sorting without AI calls or ledger side effects.
 */
export const deriveGoalSmartInsights = ({
  goals,
  focusPace,
  maxItems = 3,
}: {
  goals: readonly GoalListItem[]
  focusPace?: GoalPaceSeries | null
  maxItems?: number
}): GoalSmartInsight[] => {
  const activeGoals = goals.filter((goal) => goal.status === "active")

  if (goals.length === 0) {
    return [
      {
        id: "empty-goals",
        code: "all_good",
        severity: "info",
        goalPublicId: null,
        goalName: null,
        badgeLabel: "Get started",
        title: "No savings goals yet",
        description:
          "Create your first savings goal to unlock pace tracking, contribution mix, and monthly planning estimates.",
        metricLabel: null,
        actionLabel: "New goal",
        actionKind: "create_goal",
      },
    ]
  }

  if (activeGoals.length === 0) {
    return [
      {
        id: "no-active-goals",
        code: "all_good",
        severity: "info",
        goalPublicId: null,
        goalName: null,
        badgeLabel: "Archived only",
        title: "All existing goals are archived",
        description:
          "Restore an archived goal or start a new one to resume monthly pace tracking and planning.",
        metricLabel: null,
        actionLabel: "New goal",
        actionKind: "create_goal",
      },
    ]
  }

  const candidates: RankedInsightCandidate[] = []

  for (const goal of activeGoals) {
    const fundability = getGoalFundabilityState(goal)

    // 1. Category attribution integrity warning
    if (goal.attribution_warning) {
      candidates.push({
        priority: 1,
        tieBreak: 0,
        insight: {
          id: `insight-${goal.public_id}-attribution`,
          code: "attribution_warning",
          severity: "warning",
          goalPublicId: goal.public_id,
          goalName: goal.name,
          badgeLabel: "Attribution",
          title: `${goal.name} has a category warning`,
          description: goal.attribution_warning.message,
          metricLabel: null,
          actionLabel: "Inspect goal",
          actionKind: "open_detail_overview",
        },
      })
      continue
    }

    // 2. Completed goals only emit positive milestone messages (never deficit warnings)
    if (goal.is_completed) {
      candidates.push({
        priority: 7,
        tieBreak: -goal.progress_minor,
        insight: {
          id: `insight-${goal.public_id}-completed`,
          code: "completed_milestone",
          severity: "positive",
          goalPublicId: goal.public_id,
          goalName: goal.name,
          badgeLabel: "Completed",
          title: `${goal.name} reached its target`,
          description:
            "Target funded from recorded eligible savings. Keep it active as a milestone or archive cleanly anytime.",
          metricLabel: formatMinorCurrency(goal.progress_minor, goal.target_currency),
          actionLabel: "See milestone",
          actionKind: "open_detail_overview",
        },
      })
      continue
    }

    // 3. Overdue goal with remaining balance
    if (goal.is_overdue) {
      candidates.push({
        priority: 2,
        tieBreak: -goal.remaining_minor,
        insight: {
          id: `insight-${goal.public_id}-overdue`,
          code: "overdue",
          severity: "warning",
          goalPublicId: goal.public_id,
          goalName: goal.name,
          badgeLabel: "Overdue",
          title: `${goal.name} passed its target date`,
          description: `Deadline passed on ${formatGoalDateLabel(goal.end_date)} with ${formatMinorCurrency(goal.remaining_minor, goal.target_currency)} left to reach your target.`,
          metricLabel: `${formatMinorCurrency(goal.remaining_minor, goal.target_currency)} remaining`,
          actionLabel: "Adjust monthly plan",
          actionKind: "open_detail_plan",
        },
      })
      continue
    }

    // 4. Saved monthly plan is below required monthly pace (matches Phase 1 needs_attention rule)
    if (
      goal.monthly_plan_minor != null &&
      goal.required_monthly_minor != null &&
      goal.monthly_plan_minor < goal.required_monthly_minor
    ) {
      const gap = goal.required_monthly_minor - goal.monthly_plan_minor
      candidates.push({
        priority: 3,
        tieBreak: -gap,
        insight: {
          id: `insight-${goal.public_id}-shortfall`,
          code: "plan_shortfall",
          severity: "warning",
          goalPublicId: goal.public_id,
          goalName: goal.name,
          badgeLabel: "Plan shortfall",
          title: `${goal.name} may miss its deadline`,
          description: `Your saved monthly plan is ${formatMinorCurrency(gap, goal.target_currency)}/mo short of the ${formatMinorCurrency(goal.required_monthly_minor, goal.target_currency)}/mo pace needed.`,
          metricLabel: `${formatMinorCurrency(gap, goal.target_currency)}/mo gap`,
          actionLabel: "Try in What-If planner",
          actionKind: "open_planner",
        },
      })
      continue
    }

    // 5. Phase 1 needs_attention without a lower explicit plan (trailing straight-line pace)
    if (goal.health_status === "needs_attention") {
      candidates.push({
        priority: 4,
        tieBreak: goal.months_remaining ?? 999,
        insight: {
          id: `insight-${goal.public_id}-behind`,
          code: "behind_schedule",
          severity: "attention",
          goalPublicId: goal.public_id,
          goalName: goal.name,
          badgeLabel: "Needs attention",
          title: `${goal.name} needs a boost`,
          description:
            goal.required_monthly_minor != null && goal.end_date
              ? `Contributions trail straight-line pace; ${formatMinorCurrency(goal.required_monthly_minor, goal.target_currency)}/mo keeps ${formatGoalDateLabel(goal.end_date)} on track.`
              : "Contributions are trailing expected pace toward your target.",
          metricLabel:
            goal.required_monthly_minor != null
              ? `${formatMinorCurrency(goal.required_monthly_minor, goal.target_currency)}/mo needed`
              : null,
          actionLabel: "Open What-If planner",
          actionKind: "open_planner",
        },
      })
      continue
    }

    // 6. Not started yet
    if (goal.health_status === "not_started" || goal.progress_minor === 0) {
      candidates.push({
        priority: 5,
        tieBreak: goal.priority === "high" ? 0 : goal.priority === "medium" ? 1 : 2,
        insight: {
          id: `insight-${goal.public_id}-not-started`,
          code: "not_started",
          severity: "info",
          goalPublicId: goal.public_id,
          goalName: goal.name,
          badgeLabel: "Not started",
          title: `${goal.name} is ready to begin`,
          description:
            "Record your first qualifying savings entry to begin building cumulative momentum.",
          metricLabel: formatMinorCurrency(goal.target_amount_minor, goal.target_currency),
          actionLabel: fundability.canFund ? "Add savings" : "Inspect goal",
          actionKind: fundability.canFund ? "add_savings" : "open_detail_overview",
        },
      })
      continue
    }

    // 7. Ahead of straight-line pace (from analytics pace variance if matching, else steady on-track timed goal)
    if (
      focusPace &&
      focusPace.goal_public_id === goal.public_id &&
      focusPace.variance_minor !== null &&
      focusPace.variance_minor > 0
    ) {
      candidates.push({
        priority: 6,
        tieBreak: -focusPace.variance_minor,
        insight: {
          id: `insight-${goal.public_id}-ahead`,
          code: "ahead_of_pace",
          severity: "positive",
          goalPublicId: goal.public_id,
          goalName: goal.name,
          badgeLabel: "Ahead of pace",
          title: `${goal.name} is ahead of target pace`,
          description: `Cumulative savings exceed the even-pace benchmark by ${formatMinorCurrency(focusPace.variance_minor, goal.target_currency)}.`,
          metricLabel: `+${formatMinorCurrency(focusPace.variance_minor, goal.target_currency)}`,
          actionLabel: "View pace",
          actionKind: "focus_pace",
        },
      })
    }
  }

  candidates.sort((left, right) => {
    const priorityDiff = left.priority - right.priority
    if (priorityDiff !== 0) return priorityDiff
    return left.tieBreak - right.tieBreak
  })

  if (candidates.length === 0) {
    return [
      {
        id: "insight-looking-good",
        code: "all_good",
        severity: "positive",
        goalPublicId: null,
        goalName: null,
        badgeLabel: "All clear",
        title: "Looking good",
        description:
          "All active goals are tracking steadily without plan shortfalls or overdue warnings.",
        metricLabel: null,
        actionLabel: null,
        actionKind: null,
      },
    ]
  }

  return candidates.slice(0, maxItems).map((entry) => entry.insight)
}
