import {
  formatYyyyMmLabel,
  inputValueToYyyyMm,
  yyyyMmToDateRange,
} from "@/lib/month"
import {
  DEFAULT_ADVANCED_FILTERS,
  DEFAULT_PERIOD_FILTER,
  type AdvancedFilterState,
  type TransactionPeriodFilter,
} from "@/types/transaction"
import type {
  BudgetActiveFilterChip,
  BudgetCategoryFilterType,
  BudgetCategoryTableRow,
  BudgetCategoryType,
  BudgetComparisonData,
  BudgetFormRow,
  BudgetHealthFilter,
  BudgetHealthKey,
  BudgetInsightItem,
  BudgetMonthStatus,
  BudgetPaceMode,
  BudgetPaceSeries,
  BudgetSortOption,
  BudgetSummaryData,
} from "./types"

const currencyFormatterCache = new Map<string, Intl.NumberFormat>()

export const compactAxisFormatter = new Intl.NumberFormat("en-IN", {
  notation: "compact",
  maximumFractionDigits: 1,
})

const getCurrencyFormatter = (currency: string, maximumFractionDigits = 2) => {
  const normalizedCurrency = currency?.trim().toUpperCase() || "USD"
  const cacheKey = `${normalizedCurrency}:${maximumFractionDigits}`
  const cached = currencyFormatterCache.get(cacheKey)
  if (cached) return cached

  try {
    const formatter = new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: normalizedCurrency,
      maximumFractionDigits,
    })
    currencyFormatterCache.set(cacheKey, formatter)
    return formatter
  } catch {
    const fallback = new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: "USD",
      maximumFractionDigits,
    })
    currencyFormatterCache.set(cacheKey, fallback)
    return fallback
  }
}

export const toMinorNumber = (value: number | string) => {
  if (typeof value === "number") return value
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : 0
}

export const deriveBudgetTotals = (summary: BudgetSummaryData | null) => {
  const expensePlanned = toMinorNumber(
    summary?.sections?.expense.planned_minor ?? summary?.totals.budget_minor ?? 0,
  )
  const expenseActual = toMinorNumber(
    summary?.sections?.expense.actual_minor ?? summary?.totals.spent_minor ?? 0,
  )
  const expenseRemaining = toMinorNumber(
    summary?.sections?.expense.remaining_minor ??
    summary?.totals.remaining_minor ??
    0,
  )
  const expenseUnbudgeted = toMinorNumber(
    summary?.sections?.expense.unbudgeted_actual_minor ??
    summary?.totals.unbudgeted_spent_minor ??
    0,
  )
  const expenseUtilization =
    summary?.sections?.expense.utilization_percent ??
    (expensePlanned > 0 ? (expenseActual / expensePlanned) * 100 : 0)

  const expensePlannedCount =
    summary?.sections?.expense.planned_category_count ??
    (summary?.summaries ?? []).filter(
      (item) => normalizeCategoryType(item.category_type ?? item.category?.type) === "expense",
    ).length

  const savingsPlanned = toMinorNumber(
    summary?.sections?.savings.planned_minor ??
    (summary?.summaries ?? [])
      .filter(
        (item) =>
          normalizeCategoryType(item.category_type ?? item.category?.type) ===
          "savings",
      )
      .reduce((acc, item) => acc + Math.max(0, toMinorNumber(item.amount_minor)), 0),
  )

  const savingsActual = toMinorNumber(
    summary?.sections?.savings.actual_minor ?? summary?.totals.savings_minor ?? 0,
  )

  return {
    budget: expensePlanned,
    spent: expenseActual,
    unbudgeted: expenseUnbudgeted,
    savings: savingsActual,
    savingsPlanned,
    remaining: expenseRemaining,
    utilizationPercent: Number.isFinite(expenseUtilization) ? expenseUtilization : 0,
    expensePlannedCount,
  }
}

export const toCurrency = (minor: number | string, currency: string) => {
  return getCurrencyFormatter(currency, 2).format(toMinorNumber(minor) / 100)
}

export const toCompactCurrency = (minor: number | string, currency: string) => {
  const numeric = toMinorNumber(minor)
  const hasCents = Math.abs(numeric % 100) !== 0
  return getCurrencyFormatter(currency, hasCents ? 2 : 0).format(numeric / 100)
}

export const normalizeCategoryType = (
  value: string | null | undefined,
): BudgetCategoryType => {
  if (value === "income" || value === "savings") {
    return value
  }
  return "expense"
}

export const formatProgressLabel = (progressPercent: number) => {
  if (!Number.isFinite(progressPercent)) return "0%"
  const rounded = progressPercent.toFixed(1)
  return `${rounded.endsWith(".0") ? rounded.slice(0, -2) : rounded}%`
}

export const capitalizeType = (type: string) =>
  type.charAt(0).toUpperCase() + type.slice(1)

export const getActualLabelForType = (type: BudgetCategoryType) => {
  if (type === "income") return "Received"
  if (type === "savings") return "Saved"
  return "Spent"
}

export const getDifferenceLabelForType = (type: BudgetCategoryType) =>
  type === "expense" ? "Remaining" : "To target"

export const classifyBudgetHealth = (
  type: BudgetCategoryType,
  budgetMinor: number,
  actualMinor: number,
  utilizationPercent: number,
): { key: BudgetHealthKey; label: string } => {
  if (type === "expense") {
    if (budgetMinor <= 0) {
      return actualMinor > 0
        ? { key: "over", label: "Over budget" }
        : { key: "on", label: "On track" }
    }
    if (utilizationPercent > 100) {
      return { key: "over", label: "Over budget" }
    }
    if (utilizationPercent >= 85) {
      return { key: "near", label: "Near limit" }
    }
    return { key: "on", label: "On track" }
  }

  if (budgetMinor > 0 && utilizationPercent >= 100) {
    return { key: "met", label: "Target met" }
  }
  return { key: "progress", label: "In progress" }
}

export const matchesBudgetHealthFilter = (
  row: Pick<BudgetCategoryTableRow, "health">,
  healthFilter: BudgetHealthFilter,
): boolean => {
  if (healthFilter === "all") return true
  if (healthFilter === "attention") {
    return row.health === "near" || row.health === "over"
  }
  return row.health === healthFilter
}

export const compareBudgetRows = (
  left: BudgetCategoryTableRow,
  right: BudgetCategoryTableRow,
  sortBy: BudgetSortOption,
): number => {
  if (sortBy === "utilization") {
    return (
      right.progress_percent - left.progress_percent ||
      left.category_name.localeCompare(right.category_name)
    )
  }
  if (sortBy === "planned") {
    return (
      right.budget_minor - left.budget_minor ||
      left.category_name.localeCompare(right.category_name)
    )
  }
  if (sortBy === "actual") {
    return (
      right.actual_minor - left.actual_minor ||
      left.category_name.localeCompare(right.category_name)
    )
  }
  if (sortBy === "remaining") {
    return (
      left.remaining_minor - right.remaining_minor ||
      left.category_name.localeCompare(right.category_name)
    )
  }
  return left.category_name.localeCompare(right.category_name)
}

export const BUDGET_HEALTH_FILTER_LABELS: Record<BudgetHealthFilter, string> = {
  all: "All categories",
  attention: "Needs attention",
  near: "Near limit",
  over: "Over budget",
  met: "Target met",
}

export const BUDGET_SORT_LABELS: Record<BudgetSortOption, string> = {
  category: "Category A–Z",
  utilization: "Highest usage",
  planned: "Largest allocation",
  actual: "Most activity",
  remaining: "Lowest remaining",
}

export const getBudgetAppliedFilterCount = (
  healthFilter: BudgetHealthFilter,
  sortBy: BudgetSortOption,
): number => (healthFilter !== "all" ? 1 : 0) + (sortBy !== "category" ? 1 : 0)

export const buildBudgetFilterChips = ({
  typeFilter,
  healthFilter,
  searchQuery,
}: {
  typeFilter: BudgetCategoryFilterType
  healthFilter: BudgetHealthFilter
  searchQuery: string
}): BudgetActiveFilterChip[] => {
  const chips: BudgetActiveFilterChip[] = []
  if (typeFilter !== "all") {
    chips.push({
      key: "type",
      label: "Type",
      valueLabel: capitalizeType(typeFilter),
    })
  }
  if (healthFilter !== "all") {
    chips.push({
      key: "health",
      label: "Health",
      valueLabel: BUDGET_HEALTH_FILTER_LABELS[healthFilter],
    })
  }
  const trimmedSearch = searchQuery.trim()
  if (trimmedSearch) {
    chips.push({
      key: "search",
      label: "Search",
      valueLabel: trimmedSearch,
    })
  }
  return chips
}

export const parseMajorAmountToMinor = (rawAmount: string): number | null => {
  const normalized = rawAmount.trim().replace(/,/g, "")
  if (!normalized) return null
  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) return null
  const parsed = Number(normalized)
  if (!Number.isFinite(parsed) || parsed < 0) return null
  return Math.round(parsed * 100)
}

export const validateBudgetFormRows = ({
  rows,
  monthInput,
  mode,
  existingCategoryIds = [],
  sourceCategoryIds = [],
}: {
  rows: BudgetFormRow[]
  monthInput: string
  mode: "create" | "edit"
  existingCategoryIds?: number[]
  sourceCategoryIds?: number[]
}): {
  error: string
  categoryBudgets: Array<{ category_id: number; amount_minor: number }>
  yyyyMm: number | null
} => {
  const yyyyMm = inputValueToYyyyMm(monthInput)
  if (!yyyyMm) {
    return { error: "Select a valid month", categoryBudgets: [], yyyyMm: null }
  }

  const categoryBudgets: Array<{ category_id: number; amount_minor: number }> = []
  const seenIds = new Set<number>()

  for (const row of rows) {
    if (!row.categoryId && !row.amountMajor.trim()) continue
    if (!row.categoryId) {
      return {
        error: "Select a category for every budget row",
        categoryBudgets: [],
        yyyyMm,
      }
    }

    const categoryId = Number(row.categoryId)
    if (!Number.isInteger(categoryId) || categoryId <= 0) {
      return { error: "Selected category is invalid", categoryBudgets: [], yyyyMm }
    }
    if (seenIds.has(categoryId)) {
      return {
        error: "Each category can appear only once per month",
        categoryBudgets: [],
        yyyyMm,
      }
    }
    seenIds.add(categoryId)

    if (
      mode === "create" &&
      existingCategoryIds.includes(categoryId) &&
      !sourceCategoryIds.includes(categoryId)
    ) {
      return {
        error:
          "One or more selected categories already have a budget in this month. Edit them instead.",
        categoryBudgets: [],
        yyyyMm,
      }
    }

    const amountMinor = parseMajorAmountToMinor(row.amountMajor)
    if (amountMinor === null) {
      return {
        error: "Enter a valid non-negative amount (up to 2 decimals)",
        categoryBudgets: [],
        yyyyMm,
      }
    }

    categoryBudgets.push({ category_id: categoryId, amount_minor: amountMinor })
  }

  if (categoryBudgets.length === 0) {
    return {
      error: "Add at least one category budget row",
      categoryBudgets: [],
      yyyyMm,
    }
  }

  return { error: "", categoryBudgets, yyyyMm }
}

export const getCurrencyMinorDivisor = (currency: string | null | undefined) => {
  const normalized = currency?.trim().toUpperCase()
  if (!normalized) return 100
  try {
    const digits = new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: normalized,
    }).resolvedOptions().maximumFractionDigits
    return Math.pow(10, typeof digits === "number" && digits >= 0 ? digits : 2)
  } catch {
    return 100
  }
}

export const formatPaceCompactAxis = (
  minor: number,
  currencyCode: string | null,
): string => {
  const divisor = getCurrencyMinorDivisor(currencyCode)
  const major = (Number.isFinite(minor) ? minor : 0) / divisor
  if (major === 0) return "0"
  return compactAxisFormatter.format(major)
}

export const formatPaceFooterSummary = (
  paceSeries: BudgetPaceSeries,
  paceMode: BudgetPaceMode,
  monthStatus: BudgetMonthStatus,
): {
  actualLabel: string
  actualMinor: number
  planLabel: string
  planMinor: number
} => {
  if (paceMode === "daily") {
    const plottedDays = paceSeries.days.filter(
      (day) => typeof day.actual_daily_minor === "number",
    )
    const latestDay = plottedDays.at(-1) ?? paceSeries.days.at(-1)
    const latestValue =
      typeof latestDay?.actual_daily_minor === "number"
        ? latestDay.actual_daily_minor
        : 0
    return {
      actualLabel:
        monthStatus === "current" ? "Latest elapsed day" : "Final day actual",
      actualMinor: latestValue,
      planLabel: "Even daily target",
      planMinor: paceSeries.daily_target_minor,
    }
  }

  return {
    actualLabel:
      monthStatus === "current" ? "Current actual" : "Monthly actual",
    actualMinor: paceSeries.actual_minor,
    planLabel: "Plan",
    planMinor: paceSeries.planned_minor,
  }
}

export const buildBudgetInsightCopy = (
  insight: BudgetInsightItem,
  currencyCode: string | null,
): { title: string; description: string; isActionable: boolean } => {
  if (insight.code === "over_budget") {
    const categoryLabel = insight.top_category_name || "A category"
    const countLabel =
      insight.count === 1
        ? "1 category over budget"
        : `${insight.count} categories over budget`
    const overAmountText =
      currencyCode && insight.amount_minor != null && insight.amount_minor > 0
        ? ` (+${toCompactCurrency(insight.amount_minor, currencyCode)})`
        : ""
    return {
      title: countLabel,
      description: `${categoryLabel}${overAmountText} has passed its planned monthly limit.`,
      isActionable: true,
    }
  }

  if (insight.code === "near_limit") {
    const categoryLabel = insight.top_category_name || "A category"
    const countLabel =
      insight.count === 1
        ? "1 category near the limit"
        : `${insight.count} categories near the limit`
    const pctText =
      insight.utilization_percent != null
        ? ` (${formatProgressLabel(insight.utilization_percent)} used)`
        : ""
    return {
      title: countLabel,
      description: `${categoryLabel}${pctText} is at 85%–100% of its monthly limit.`,
      isActionable: true,
    }
  }

  if (insight.code === "unbudgeted_expense") {
    const amountText = currencyCode
      ? toCurrency(insight.amount_minor ?? 0, currencyCode)
      : formatProgressLabel(0)
    const catCountText =
      insight.count === 1 ? "1 unbudgeted category" : `${insight.count} unbudgeted categories`
    return {
      title: `${amountText} unbudgeted spending`,
      description: `Expenses across ${catCountText} still count toward total expenses.`,
      isActionable: true,
    }
  }

  if (insight.has_planned_expense_budgets) {
    return {
      title: "Your budget limits look healthy",
      description: "No expense categories have reached the warning threshold.",
      isActionable: true,
    }
  }

  return {
    title: "No expense limits exceeded",
    description: "Add expense category budgets to track spending thresholds here.",
    isActionable: false,
  }
}

export const formatComparisonSummary = (
  comparison: BudgetComparisonData | null | undefined,
  monthLabel: string,
): string => {
  if (!comparison || comparison.comparison_mode === "none") {
    return `Based on ${monthLabel} activity · not a forecast`
  }

  const prevLabel = formatYyyyMmLabel(comparison.previous_yyyy_mm)

  if (comparison.percent_change === null) {
    if (
      (comparison.previous_actual_minor ?? 0) === 0 &&
      comparison.current_actual_minor === 0
    ) {
      return `No expenses recorded in ${monthLabel} or ${prevLabel}`
    }
    return `No ${prevLabel} expenses recorded for comparison · not a forecast`
  }

  const sign = comparison.percent_change > 0 ? "+" : ""
  const rounded = comparison.percent_change.toFixed(1)
  const cleanPct = rounded.endsWith(".0") ? rounded.slice(0, -2) : rounded

  if (comparison.comparison_mode === "elapsed_same_days") {
    const daysCount = comparison.current_window?.days ?? 1
    return `${sign}${cleanPct}% vs ${prevLabel} (${daysCount}-day pace) · not a forecast`
  }

  return `${sign}${cleanPct}% expense change from ${prevLabel} · not a forecast`
}

export const buildTransactionsFilterUrl = ({
  categoryId,
  categoryType,
  yyyyMm,
  transactionId,
}: {
  categoryId?: number
  categoryType?: BudgetCategoryType
  yyyyMm: number
  transactionId?: number
}): string => {
  const params = new URLSearchParams()
  if (categoryId != null && Number.isInteger(categoryId) && categoryId > 0) {
    params.set("category_id", String(categoryId))
  }
  if (categoryType) {
    params.set("type", categoryType)
  }
  const range = yyyyMmToDateRange(yyyyMm)
  if (range.date_from && range.date_to) {
    params.set("yyyy_mm", String(yyyyMm))
    params.set("date_from", range.date_from)
    params.set("date_to", range.date_to)
  }
  if (transactionId != null && Number.isInteger(transactionId) && transactionId > 0) {
    params.set("transaction_id", String(transactionId))
  }
  const qs = params.toString()
  return qs ? `/transactions?${qs}` : "/transactions"
}

export const parseTransactionsUrlFilters = (
  search: string,
): {
  hasInitialFilters: boolean
  initialFilters: AdvancedFilterState
  initialPeriod: TransactionPeriodFilter
  initialTransactionId: number | null
} => {
  const params = new URLSearchParams(search)
  const rawAccountId = params.get("account_id")?.trim() ?? ""
  const rawCategoryId = params.get("category_id")?.trim() ?? ""
  const rawType = params.get("type")?.trim().toLowerCase() ?? ""
  const rawYyyyMm = params.get("yyyy_mm")?.trim() ?? ""
  const rawDateFrom = params.get("date_from")?.trim() ?? ""
  const rawDateTo = params.get("date_to")?.trim() ?? ""
  const rawTxId = params.get("transaction_id")?.trim() ?? ""

  const validAccountId =
    /^\d+$/.test(rawAccountId) && Number(rawAccountId) > 0 ? rawAccountId : ""
  const validCategoryId = /^\d+$/.test(rawCategoryId) && Number(rawCategoryId) > 0 ? rawCategoryId : ""
  const validType =
    rawType === "expense" || rawType === "income" || rawType === "savings"
      ? rawType
      : "all"

  let initialPeriod: TransactionPeriodFilter = DEFAULT_PERIOD_FILTER
  if (/^(20\d{2})(0[1-9]|1[0-2])$/.test(rawYyyyMm)) {
    initialPeriod = { mode: "month", yyyyMm: Number(rawYyyyMm) }
  } else if (
    /^\d{4}-\d{2}-\d{2}$/.test(rawDateFrom) &&
    /^\d{4}-\d{2}-\d{2}$/.test(rawDateTo) &&
    rawDateFrom <= rawDateTo
  ) {
    initialPeriod = { mode: "custom", dateFrom: rawDateFrom, dateTo: rawDateTo }
  }

  const initialTransactionId =
    /^\d+$/.test(rawTxId) && Number(rawTxId) > 0 ? Number(rawTxId) : null

  const initialFilters: AdvancedFilterState = {
    ...DEFAULT_ADVANCED_FILTERS,
    account_id: validAccountId,
    category_id: validCategoryId,
    type: validType,
  }

  const hasInitialFilters =
    Boolean(validAccountId) ||
    Boolean(validCategoryId) ||
    validType !== "all" ||
    initialPeriod.mode !== "all" ||
    initialTransactionId !== null

  return {
    hasInitialFilters,
    initialFilters,
    initialPeriod,
    initialTransactionId,
  }
}
