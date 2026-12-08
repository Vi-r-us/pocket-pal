import {
  formatMinorToDecimalInput,
  parseDecimalToAccountMinor,
} from "@/features/accounts/utils/portfolio"
import { getCurrencyMinorExponent } from "@/features/transactions/utils/presentation"
import type { GoalListItem } from "@/types/goal"
import { MAX_GOAL_AMOUNT_MINOR } from "./goalForm"

export const MAX_PROJECTED_MONTHS = 1200

export type PlannerBounds = {
  currencyCode: string
  minorUnit: number
  scale: number
  minMajor: number
  maxMajor: number
  stepMajor: number
  defaultMonthlyMinor: number
}

export type PlannerDeadlineStatus =
  | "completed"
  | "on_pace"
  | "behind_pace"
  | "overdue"
  | "flexible"

export type GoalSimulationResult = {
  status: "completed" | "unscheduled" | "projected"
  simulatedMonthlyMinor: number
  monthsToGoal: number | null
  estimatedFinishIso: string | null
  estimatedFinishLabel: string
  deadlineStatus: PlannerDeadlineStatus
  deadlineComparisonLabel: string
}

const DEFAULT_CURRENCY_MAX_FLOOR_MAJOR: Record<string, number> = {
  INR: 50_000,
  JPY: 500_000,
  KRW: 5_000_000,
}

const ceilNiceMajor = (rawValue: number): number => {
  if (!Number.isFinite(rawValue) || rawValue <= 0) return 100
  const magnitude = 10 ** Math.floor(Math.log10(rawValue))
  const normalized = rawValue / magnitude
  if (normalized <= 1) return 1 * magnitude
  if (normalized <= 2) return 2 * magnitude
  if (normalized <= 5) return 5 * magnitude
  return 10 * magnitude
}

export const deriveGoalPlannerBounds = (goal: GoalListItem): PlannerBounds => {
  const currencyCode = (goal.target_currency || "INR").trim().toUpperCase()
  const minorUnit = getCurrencyMinorExponent(currencyCode)
  const scale = 10 ** minorUnit

  const remainingMajor = Math.max(0, goal.remaining_minor) / scale
  const requiredMajor =
    goal.required_monthly_minor != null && goal.required_monthly_minor > 0
      ? goal.required_monthly_minor / scale
      : 0
  const plannedMajor =
    goal.monthly_plan_minor != null && goal.monthly_plan_minor > 0
      ? goal.monthly_plan_minor / scale
      : 0

  const defaultFloor = DEFAULT_CURRENCY_MAX_FLOOR_MAJOR[currencyCode] ?? 2_000
  const rawAnchor = Math.max(
    plannedMajor * 2,
    requiredMajor * 2,
    remainingMajor > 0 ? remainingMajor / 4 : 0,
    defaultFloor * 0.5,
  )

  const cappedRemainingAnchor =
    remainingMajor > 0 ? Math.min(remainingMajor * 1.1, rawAnchor * 2) : rawAnchor
  const maxMajor = Math.max(
    ceilNiceMajor(Math.max(rawAnchor, plannedMajor * 1.25, requiredMajor * 1.25, cappedRemainingAnchor)),
    defaultFloor / 4,
  )

  const rawStep = maxMajor / 50
  const stepMajor = Math.max(1 / scale, ceilNiceMajor(rawStep))

  let defaultMonthlyMinor = 0
  if (goal.monthly_plan_minor != null && goal.monthly_plan_minor >= 0) {
    defaultMonthlyMinor = goal.monthly_plan_minor
  } else if (goal.required_monthly_minor != null && goal.required_monthly_minor > 0) {
    defaultMonthlyMinor = goal.required_monthly_minor
  } else if (goal.remaining_minor > 0) {
    const sixth = Math.ceil(goal.remaining_minor / 6)
    const roundedMajor = Math.round(sixth / scale / stepMajor) * stepMajor
    defaultMonthlyMinor = Math.max(Math.round(stepMajor * scale), Math.round(roundedMajor * scale))
  }

  return {
    currencyCode,
    minorUnit,
    scale,
    minMajor: 0,
    maxMajor,
    stepMajor,
    defaultMonthlyMinor,
  }
}

export const addUtcMonths = (isoDate: string, monthsToAdd: number): string | null => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim())
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const zeroBased = month - 1 + monthsToAdd
  const targetYear = year + Math.floor(zeroBased / 12)
  const targetMonth = ((zeroBased % 12) + 12) % 12
  const daysInTargetMonth = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate()
  const clampedDay = Math.min(day, daysInTargetMonth)
  const result = new Date(Date.UTC(targetYear, targetMonth, clampedDay))
  if (Number.isNaN(result.getTime())) return null
  return result.toISOString().slice(0, 10)
}

export const formatPlannerMonthLabel = (isoDate: string | null): string => {
  if (!isoDate) return "No estimate"
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim())
  if (!match) return isoDate
  const dt = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])))
  return dt.toLocaleDateString("en-IN", {
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  })
}

export const simulateGoalCompletion = ({
  goal,
  simulatedMonthlyMinor,
  todayIso,
}: {
  goal: Pick<
    GoalListItem,
    "remaining_minor" | "is_completed" | "end_date" | "is_overdue" | "target_currency"
  >
  simulatedMonthlyMinor: number
  todayIso: string
}): GoalSimulationResult => {
  const remaining = Math.max(0, Math.trunc(goal.remaining_minor))
  const safeMonthly =
    Number.isFinite(simulatedMonthlyMinor) && simulatedMonthlyMinor > 0
      ? Math.trunc(simulatedMonthlyMinor)
      : 0

  if (goal.is_completed || remaining === 0) {
    return {
      status: "completed",
      simulatedMonthlyMinor: safeMonthly,
      monthsToGoal: 0,
      estimatedFinishIso: null,
      estimatedFinishLabel: "Completed",
      deadlineStatus: "completed",
      deadlineComparisonLabel: "Target reached",
    }
  }

  if (safeMonthly <= 0) {
    const overdue = Boolean(goal.is_overdue || (goal.end_date && todayIso > goal.end_date))
    return {
      status: "unscheduled",
      simulatedMonthlyMinor: 0,
      monthsToGoal: null,
      estimatedFinishIso: null,
      estimatedFinishLabel: "No estimate",
      deadlineStatus: goal.end_date ? (overdue ? "overdue" : "behind_pace") : "flexible",
      deadlineComparisonLabel: goal.end_date
        ? overdue
          ? "Overdue · enter amount"
          : "Enter monthly amount"
        : "Flexible timeline",
    }
  }

  const rawMonths = Math.ceil(remaining / safeMonthly)
  if (!Number.isFinite(rawMonths) || rawMonths > MAX_PROJECTED_MONTHS) {
    return {
      status: "projected",
      simulatedMonthlyMinor: safeMonthly,
      monthsToGoal: rawMonths,
      estimatedFinishIso: null,
      estimatedFinishLabel: "> 100 years",
      deadlineStatus: goal.end_date
        ? goal.is_overdue || todayIso > goal.end_date
          ? "overdue"
          : "behind_pace"
        : "flexible",
      deadlineComparisonLabel: goal.end_date
        ? goal.is_overdue || todayIso > goal.end_date
          ? "Past deadline"
          : "Behind target pace"
        : "Long-horizon projection",
    }
  }

  const estimatedFinishIso = addUtcMonths(todayIso, rawMonths)
  const estimatedFinishLabel = formatPlannerMonthLabel(estimatedFinishIso)

  let deadlineStatus: PlannerDeadlineStatus = "flexible"
  let deadlineComparisonLabel = "Flexible deadline"

  if (goal.end_date) {
    if (goal.is_overdue || todayIso > goal.end_date) {
      deadlineStatus = "overdue"
      deadlineComparisonLabel = "Target date passed"
    } else if (estimatedFinishIso && estimatedFinishIso <= goal.end_date) {
      deadlineStatus = "on_pace"
      deadlineComparisonLabel = "On pace for deadline"
    } else {
      deadlineStatus = "behind_pace"
      deadlineComparisonLabel = "Finishes after deadline"
    }
  }

  return {
    status: "projected",
    simulatedMonthlyMinor: safeMonthly,
    monthsToGoal: rawMonths,
    estimatedFinishIso,
    estimatedFinishLabel,
    deadlineStatus,
    deadlineComparisonLabel,
  }
}

export const formatPlannerMinorToInput = (
  minor: number,
  currencyCode: string,
): string => {
  const minorUnit = getCurrencyMinorExponent(currencyCode)
  return formatMinorToDecimalInput(Math.max(0, Math.trunc(minor)), minorUnit)
}

export const parsePlannerInputToMinor = (
  rawInput: string,
  currencyCode: string,
): { minor: number | null; error: string } => {
  const trimmed = rawInput.trim()
  if (!trimmed) {
    return { minor: null, error: "Enter an amount of 0 or greater to simulate." }
  }
  const minorUnit = getCurrencyMinorExponent(currencyCode)
  const parsed = parseDecimalToAccountMinor(trimmed, minorUnit)
  if (parsed === null || parsed < 0) {
    return { minor: null, error: "Monthly amount must be 0 or greater." }
  }
  if (parsed > MAX_GOAL_AMOUNT_MINOR) {
    return { minor: null, error: "Monthly amount exceeds the supported limit." }
  }
  return { minor: parsed, error: "" }
}
