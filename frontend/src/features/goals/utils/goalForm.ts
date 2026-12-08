import {
  isAllowedGoalIconKey,
  type GoalIconKey,
} from "@/constants/goalIconAllowlist"
import {
  formatMinorToDecimalInput,
  parseDecimalToAccountMinor,
  SUPPORTED_CURRENCY_CATALOG,
} from "@/features/accounts/utils/portfolio"
import { isValidIsoDate } from "@/features/transactions/utils/periodAndFilters"
import { getCurrencyMinorExponent } from "@/features/transactions/utils/presentation"
import { sanitizeDecimalAmountInput } from "@/features/transactions/utils/transactionForm"
import type {
  CreateGoalPayload,
  GoalListItem,
  GoalPriority,
  UpdateGoalPayload,
} from "@/types/goal"
import { getTodayIsoDate } from "./goalsPresentation"

export const MAX_GOAL_AMOUNT_MINOR = 999_999_999_999_999

export type GoalFormMode = "create" | "edit"

export type GoalFormState = {
  name: string
  targetAmountInput: string
  targetCurrency: string
  startDate: string
  endDate: string
  priority: GoalPriority
  monthlyPlanInput: string
  iconKey: GoalIconKey | null
}

export type GoalFormErrors = {
  name?: string
  targetAmount?: string
  targetCurrency?: string
  startDate?: string
  endDate?: string
  monthlyPlan?: string
  iconKey?: string
}

export { sanitizeDecimalAmountInput }

export const buildGoalCurrencyOptions = (
  extraCurrencies: readonly (string | null | undefined)[] = [],
) => {
  const existingCodes = new Set(SUPPORTED_CURRENCY_CATALOG.map((c) => c.code))
  const extra = extraCurrencies
    .map((code) => code?.trim().toUpperCase() ?? "")
    .filter((code) => /^[A-Z]{3}$/.test(code) && !existingCodes.has(code))
  const uniqueExtra = Array.from(new Set(extra)).sort()

  return [
    ...SUPPORTED_CURRENCY_CATALOG,
    ...uniqueExtra.map((code) => ({
      code,
      name: "Custom currency",
      symbol: code,
      minor_unit: getCurrencyMinorExponent(code),
    })),
  ]
}

export const buildInitialGoalFormState = (
  mode: GoalFormMode,
  goal: GoalListItem | null,
  preferredCurrency = "INR",
): GoalFormState => {
  if (mode === "edit" && goal) {
    const currency = goal.target_currency.trim().toUpperCase() || "INR"
    const minorUnit = getCurrencyMinorExponent(currency)
    return {
      name: goal.name,
      targetAmountInput: formatMinorToDecimalInput(goal.target_amount_minor, minorUnit),
      targetCurrency: currency,
      startDate: goal.start_date,
      endDate: goal.end_date ?? "",
      priority: goal.priority,
      monthlyPlanInput:
        goal.monthly_plan_minor !== null
          ? formatMinorToDecimalInput(goal.monthly_plan_minor, minorUnit)
          : "",
      iconKey:
        goal.icon_key && isAllowedGoalIconKey(goal.icon_key)
          ? goal.icon_key
          : null,
    }
  }

  const normalizedDefault = (preferredCurrency || "INR").trim().toUpperCase()
  return {
    name: "",
    targetAmountInput: "",
    targetCurrency: /^[A-Z]{3}$/.test(normalizedDefault) ? normalizedDefault : "INR",
    startDate: getTodayIsoDate(),
    endDate: "",
    priority: "medium",
    monthlyPlanInput: "",
    iconKey: "Target",
  }
}

export const validateGoalForm = (
  form: GoalFormState,
  mode: GoalFormMode,
): GoalFormErrors => {
  const errors: GoalFormErrors = {}
  const trimmedName = form.name.trim()

  if (!trimmedName) {
    errors.name = "Goal name is required."
  } else if (trimmedName.length > 80) {
    errors.name = "Goal name must be at most 80 characters."
  }

  const normalizedCurrency = form.targetCurrency.trim().toUpperCase()
  if (!/^[A-Z]{3}$/.test(normalizedCurrency)) {
    errors.targetCurrency = "Select a valid 3-letter currency code."
  }

  const minorUnit = getCurrencyMinorExponent(normalizedCurrency || "INR")
  const targetMinor = parseDecimalToAccountMinor(form.targetAmountInput, minorUnit)
  if (!form.targetAmountInput.trim()) {
    errors.targetAmount = "Target amount is required."
  } else if (targetMinor === null || targetMinor < 1) {
    errors.targetAmount = "Enter a valid target amount greater than 0."
  } else if (targetMinor > MAX_GOAL_AMOUNT_MINOR) {
    errors.targetAmount = "Target amount exceeds the maximum allowed limit."
  }

  const trimmedStart = form.startDate.trim()
  if (mode === "create") {
    if (!trimmedStart || !isValidIsoDate(trimmedStart)) {
      errors.startDate = "Enter a valid start date."
    }
  }

  const trimmedEnd = form.endDate.trim()
  if (trimmedEnd) {
    if (!isValidIsoDate(trimmedEnd)) {
      errors.endDate = "Enter a valid target date."
    } else if (trimmedStart && isValidIsoDate(trimmedStart) && trimmedEnd <= trimmedStart) {
      errors.endDate = "Target date must be strictly after the start date."
    }
  }

  const trimmedMonthly = form.monthlyPlanInput.trim()
  if (trimmedMonthly !== "") {
    const monthlyMinor = parseDecimalToAccountMinor(trimmedMonthly, minorUnit)
    if (monthlyMinor === null || monthlyMinor < 0) {
      errors.monthlyPlan = "Monthly savings plan must be 0 or greater."
    } else if (monthlyMinor > MAX_GOAL_AMOUNT_MINOR) {
      errors.monthlyPlan = "Monthly savings plan exceeds the supported maximum."
    }
  }

  if (!isAllowedGoalIconKey(form.iconKey)) {
    errors.iconKey = "Selected icon is not in the approved goal allowlist."
  }

  return errors
}

export const buildCreateGoalPayload = (form: GoalFormState): CreateGoalPayload => {
  const currency = form.targetCurrency.trim().toUpperCase()
  const minorUnit = getCurrencyMinorExponent(currency)
  const targetMinor = parseDecimalToAccountMinor(form.targetAmountInput, minorUnit) ?? 1
  const trimmedMonthly = form.monthlyPlanInput.trim()
  const monthlyPlanMinor =
    trimmedMonthly === ""
      ? null
      : (parseDecimalToAccountMinor(trimmedMonthly, minorUnit) ?? 0)

  return {
    name: form.name.trim(),
    target_amount_minor: targetMinor,
    target_currency: currency,
    start_date: form.startDate.trim(),
    end_date: form.endDate.trim() || null,
    priority: form.priority,
    monthly_plan_minor: monthlyPlanMinor,
    icon_key: form.iconKey,
  }
}

export const buildUpdateGoalPayload = (form: GoalFormState): UpdateGoalPayload => {
  const currency = form.targetCurrency.trim().toUpperCase()
  const minorUnit = getCurrencyMinorExponent(currency)
  const targetMinor = parseDecimalToAccountMinor(form.targetAmountInput, minorUnit) ?? 1
  const trimmedMonthly = form.monthlyPlanInput.trim()
  const monthlyPlanMinor =
    trimmedMonthly === ""
      ? null
      : (parseDecimalToAccountMinor(trimmedMonthly, minorUnit) ?? 0)

  return {
    name: form.name.trim(),
    target_amount_minor: targetMinor,
    target_currency: currency,
    end_date: form.endDate.trim() || null,
    priority: form.priority,
    monthly_plan_minor: monthlyPlanMinor,
    icon_key: form.iconKey,
  }
}

export const isGoalFormDirty = (
  initial: GoalFormState,
  current: GoalFormState,
): boolean => {
  return (
    initial.name.trim() !== current.name.trim() ||
    initial.targetAmountInput.trim() !== current.targetAmountInput.trim() ||
    initial.targetCurrency.trim().toUpperCase() !==
      current.targetCurrency.trim().toUpperCase() ||
    initial.startDate.trim() !== current.startDate.trim() ||
    initial.endDate.trim() !== current.endDate.trim() ||
    initial.priority !== current.priority ||
    initial.monthlyPlanInput.trim() !== current.monthlyPlanInput.trim() ||
    initial.iconKey !== current.iconKey
  )
}
