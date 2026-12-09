import type { GoalListItem, GoalPriority } from "@/types/goal"

export type CurrencyGoalBucket = {
  currency: string
  activeCount: number
  inProgressCount: number
  completedCount: number
  savedMinor: number
  targetMinor: number
  remainingMinor: number
  monthlyPlanMinor: number
  plannedGoalCount: number
  requiredMonthlyMinor: number
  timedOpenCount: number
}

export type GoalsWorkspaceSummary = {
  totalGoalsCount: number
  activeCount: number
  completedCount: number
  archivedCount: number
  needsAttentionCount: number
  overdueCount: number
  attributionWarningCount: number
  onTrackCount: number
  notStartedCount: number
  currencies: string[]
  isMultiCurrency: boolean
  scopedCurrency: string
  scopedMetrics: {
    currency: string
    goalCount: number
    savedMinor: number
    targetMinor: number
    remainingMinor: number
    weightedProgressPercent: number
    monthlyPlanMinor: number
    plannedGoalCount: number
    requiredMonthlyMinor: number
    timedOpenCount: number
  }
  otherCurrencyBuckets: CurrencyGoalBucket[]
  attentionGoals: GoalListItem[]
  topAttentionGoal: GoalListItem | null
}

const PRIORITY_URGENCY_RANK: Record<GoalPriority, number> = {
  high: 0,
  medium: 1,
  low: 2,
}

const getAttentionUrgencyScore = (goal: GoalListItem): number => {
  if (goal.attribution_warning) return 0
  if (goal.is_overdue) return 1
  if (goal.health_status === "needs_attention") return 2
  return 3
}

export const compareAttentionUrgency = (
  left: GoalListItem,
  right: GoalListItem,
): number => {
  const urgencyDiff =
    getAttentionUrgencyScore(left) - getAttentionUrgencyScore(right)
  if (urgencyDiff !== 0) return urgencyDiff

  const priorityDiff =
    PRIORITY_URGENCY_RANK[left.priority] - PRIORITY_URGENCY_RANK[right.priority]
  if (priorityDiff !== 0) return priorityDiff

  if (left.end_date && right.end_date) {
    const dateDiff = left.end_date.localeCompare(right.end_date)
    if (dateDiff !== 0) return dateDiff
  } else if (left.end_date || right.end_date) {
    return left.end_date ? -1 : 1
  }

  return left.completion_percent - right.completion_percent
}

export const deriveGoalWorkspaceSummary = (
  goals: readonly GoalListItem[],
  requestedCurrency: string | null | undefined,
  preferredCurrency = "INR",
): GoalsWorkspaceSummary => {
  const normalizedPreferred = (preferredCurrency || "INR").trim().toUpperCase()
  const activeGoals = goals.filter((goal) => goal.status === "active")
  const archivedCount = goals.length - activeGoals.length
  const completedCount = activeGoals.filter((goal) => goal.is_completed).length

  let needsAttentionCount = 0
  let overdueCount = 0
  let attributionWarningCount = 0
  let onTrackCount = 0
  let notStartedCount = 0

  const attentionGoals: GoalListItem[] = []
  const bucketMap = new Map<string, CurrencyGoalBucket>()

  for (const goal of activeGoals) {
    if (goal.is_overdue) overdueCount += 1
    if (goal.attribution_warning) attributionWarningCount += 1

    if (!goal.is_completed) {
      if (goal.health_status === "needs_attention") needsAttentionCount += 1
      else if (goal.health_status === "on_track") onTrackCount += 1
      else if (goal.health_status === "not_started") notStartedCount += 1
    }

    if (
      goal.attribution_warning !== null ||
      (!goal.is_completed &&
        (goal.is_overdue || goal.health_status === "needs_attention"))
    ) {
      attentionGoals.push(goal)
    }

    const currency = goal.target_currency.trim().toUpperCase() || normalizedPreferred
    const existing = bucketMap.get(currency) ?? {
      currency,
      activeCount: 0,
      inProgressCount: 0,
      completedCount: 0,
      savedMinor: 0,
      targetMinor: 0,
      remainingMinor: 0,
      monthlyPlanMinor: 0,
      plannedGoalCount: 0,
      requiredMonthlyMinor: 0,
      timedOpenCount: 0,
    }

    existing.activeCount += 1
    if (goal.is_completed) {
      existing.completedCount += 1
    } else {
      existing.inProgressCount += 1
    }

    existing.savedMinor += Math.max(0, goal.progress_minor)
    existing.targetMinor += Math.max(0, goal.target_amount_minor)
    existing.remainingMinor += Math.max(0, goal.remaining_minor)

    if (!goal.is_completed && goal.monthly_plan_minor != null && goal.monthly_plan_minor > 0) {
      existing.monthlyPlanMinor += goal.monthly_plan_minor
      existing.plannedGoalCount += 1
    }

    if (!goal.is_completed && goal.required_monthly_minor != null && goal.end_date != null) {
      existing.requiredMonthlyMinor += Math.max(0, goal.required_monthly_minor)
      existing.timedOpenCount += 1
    }

    bucketMap.set(currency, existing)
  }

  const sortedBuckets = Array.from(bucketMap.values()).sort((left, right) => {
    const countDiff = right.activeCount - left.activeCount
    if (countDiff !== 0) return countDiff
    if (left.currency === normalizedPreferred) return -1
    if (right.currency === normalizedPreferred) return 1
    return left.currency.localeCompare(right.currency)
  })

  const currencies = sortedBuckets.map((bucket) => bucket.currency)
  const normalizedRequested = requestedCurrency?.trim().toUpperCase() ?? ""

  const scopedCurrency =
    normalizedRequested && bucketMap.has(normalizedRequested)
      ? normalizedRequested
      : bucketMap.has(normalizedPreferred)
        ? normalizedPreferred
        : sortedBuckets[0]?.currency ?? normalizedPreferred

  const activeBucket = bucketMap.get(scopedCurrency) ?? {
    currency: scopedCurrency,
    activeCount: 0,
    inProgressCount: 0,
    completedCount: 0,
    savedMinor: 0,
    targetMinor: 0,
    remainingMinor: 0,
    monthlyPlanMinor: 0,
    plannedGoalCount: 0,
    requiredMonthlyMinor: 0,
    timedOpenCount: 0,
  }

  const weightedProgressPercent =
    activeBucket.targetMinor > 0
      ? Number(((activeBucket.savedMinor / activeBucket.targetMinor) * 100).toFixed(1))
      : activeBucket.savedMinor > 0
        ? 100
        : 0

  attentionGoals.sort(compareAttentionUrgency)

  return {
    totalGoalsCount: goals.length,
    activeCount: activeGoals.length,
    completedCount,
    archivedCount,
    needsAttentionCount,
    overdueCount,
    attributionWarningCount,
    onTrackCount,
    notStartedCount,
    currencies,
    isMultiCurrency: currencies.length > 1,
    scopedCurrency,
    scopedMetrics: {
      currency: scopedCurrency,
      goalCount: activeBucket.activeCount,
      savedMinor: activeBucket.savedMinor,
      targetMinor: activeBucket.targetMinor,
      remainingMinor: activeBucket.remainingMinor,
      weightedProgressPercent,
      monthlyPlanMinor: activeBucket.monthlyPlanMinor,
      plannedGoalCount: activeBucket.plannedGoalCount,
      requiredMonthlyMinor: activeBucket.requiredMonthlyMinor,
      timedOpenCount: activeBucket.timedOpenCount,
    },
    otherCurrencyBuckets: sortedBuckets.filter(
      (bucket) => bucket.currency !== scopedCurrency,
    ),
    attentionGoals,
    topAttentionGoal: attentionGoals[0] ?? null,
  }
}
