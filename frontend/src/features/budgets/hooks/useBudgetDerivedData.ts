import { useMemo } from "react"
import type { CategoryBreakdownDatum } from "@/components/charts"
import {
  BUDGET_BAR_SERIES_COLORS,
  BUDGET_CATEGORY_TYPES,
  BUDGET_TYPE_PALETTES,
} from "../constants"
import type {
  BudgetCategoryFilterType,
  BudgetCategoryTableRow,
  BudgetCategoryType,
  BudgetChartSortOption,
  BudgetHealthFilter,
  BudgetSortOption,
  BudgetSummaryData,
  BudgetSummaryWithType,
  BudgetVsActualDataPoint,
} from "../types"
import {
  buildBudgetFilterChips,
  capitalizeType,
  classifyBudgetHealth,
  compareBudgetRows,
  deriveBudgetTotals,
  getBudgetAppliedFilterCount,
  matchesBudgetHealthFilter,
  normalizeCategoryType,
  toMinorNumber,
} from "../utils"

type UseBudgetDerivedDataArgs = {
  summary: BudgetSummaryData | null
  analyticsType: BudgetCategoryType
  chartSort: BudgetChartSortOption
  categoryTypeFilter: BudgetCategoryFilterType
  healthFilter: BudgetHealthFilter
  sortBy: BudgetSortOption
  searchQuery: string
  tablePage: number
  tableLimit: number
  mobileVisibleCount: number
  isMobileTableView: boolean
}

export const useBudgetDerivedData = ({
  summary,
  analyticsType,
  chartSort,
  categoryTypeFilter,
  healthFilter,
  sortBy,
  searchQuery,
  tablePage,
  tableLimit,
  mobileVisibleCount,
  isMobileTableView,
}: UseBudgetDerivedDataArgs) => {
  const currencyCode =
    (summary?.currency_code ?? summary?.totals.currency_code)?.trim().toUpperCase() || null

  const budgetSummariesWithType = useMemo<BudgetSummaryWithType[]>(
    () =>
      (summary?.summaries ?? []).map((item) => ({
        ...item,
        normalized_type: normalizeCategoryType(
          item.category_type ?? item.category?.type,
        ),
      })),
    [summary?.summaries],
  )

  const breakdownCountsByType = useMemo(
    () =>
      BUDGET_CATEGORY_TYPES.reduce(
        (acc, type) => {
          acc[type] = budgetSummariesWithType.filter(
            (item) => item.normalized_type === type,
          ).length
          return acc
        },
        { expense: 0, income: 0, savings: 0 } as Record<BudgetCategoryType, number>,
      ),
    [budgetSummariesWithType],
  )

  const activeAnalyticsTypePlanned = useMemo(() => {
    const fromSection = summary?.sections?.[analyticsType]?.planned_minor
    if (fromSection !== undefined) {
      return Math.max(0, toMinorNumber(fromSection))
    }
    return budgetSummariesWithType
      .filter((item) => item.normalized_type === analyticsType)
      .reduce((acc, item) => acc + Math.max(0, toMinorNumber(item.amount_minor)), 0)
  }, [analyticsType, budgetSummariesWithType, summary?.sections])

  const activeBudgetTypeSummaries = useMemo(
    () =>
      budgetSummariesWithType
        .filter(
          (item) =>
            item.normalized_type === analyticsType &&
            Math.max(0, toMinorNumber(item.amount_minor)) > 0,
        )
        .sort(
          (left, right) =>
            Math.max(0, toMinorNumber(right.amount_minor)) -
            Math.max(0, toMinorNumber(left.amount_minor)),
        ),
    [analyticsType, budgetSummariesWithType],
  )

  const budgetBreakdownPalette = BUDGET_TYPE_PALETTES[analyticsType]

  const budgetBreakdownData = useMemo(() => {
    const topFive = activeBudgetTypeSummaries.slice(0, 5)
    const othersTotal = activeBudgetTypeSummaries
      .slice(5)
      .reduce(
        (sum, item) => sum + Math.max(0, toMinorNumber(item.amount_minor)),
        0,
      )

    const chartRows: CategoryBreakdownDatum[] = topFive.map((item, index) => ({
      key: `${analyticsType}-${item.category_id}`,
      label: item.category?.name?.trim() || "Uncategorized",
      value: Math.max(0, toMinorNumber(item.amount_minor)),
      colorVar: budgetBreakdownPalette[index],
    }))

    if (othersTotal > 0) {
      chartRows.push({
        key: `${analyticsType}-others`,
        label: "Others",
        value: othersTotal,
        colorVar: budgetBreakdownPalette[5],
      })
    }

    return chartRows
  }, [activeBudgetTypeSummaries, analyticsType, budgetBreakdownPalette])

  const budgetVsActualRows = useMemo<BudgetVsActualDataPoint[]>(() => {
    const rows = budgetSummariesWithType
      .filter((item) => item.normalized_type === analyticsType)
      .map((item) => {
        const budgetMinor = Math.max(0, toMinorNumber(item.amount_minor))
        const actualMinor = Math.max(
          0,
          toMinorNumber(item.actual_minor ?? item.spent_minor),
        )
        const progressPercent =
          budgetMinor > 0
            ? Number(((actualMinor / budgetMinor) * 100).toFixed(2))
            : 0
        const health = classifyBudgetHealth(
          analyticsType,
          budgetMinor,
          actualMinor,
          progressPercent,
        )
        return {
          category_id: item.category_id,
          category: item.category?.name?.trim() || "Uncategorized",
          category_type: analyticsType,
          icon_key: item.category?.icon_key ?? null,
          budget_minor: budgetMinor,
          actual_minor: actualMinor,
          progress_percent: progressPercent,
          progress_percent_for_bar: Math.min(100, Math.max(0, progressPercent)),
          health: health.key,
          health_label: health.label,
        }
      })
      .filter((item) => item.budget_minor > 0 || item.actual_minor > 0)

    const sorted = [...rows].sort((left, right) => {
      if (chartSort === "utilization") {
        return (
          right.progress_percent - left.progress_percent ||
          left.category.localeCompare(right.category)
        )
      }
      return (
        right.budget_minor - left.budget_minor ||
        left.category.localeCompare(right.category)
      )
    })

    const maxBars = isMobileTableView ? 5 : 6
    return sorted.slice(0, maxBars)
  }, [analyticsType, budgetSummariesWithType, chartSort, isMobileTableView])

  const allCategoryTableRows = useMemo<BudgetCategoryTableRow[]>(
    () =>
      budgetSummariesWithType
        .map((item) => {
          const budgetMinor = Math.max(0, toMinorNumber(item.amount_minor))
          const actualMinor = Math.max(
            0,
            toMinorNumber(item.actual_minor ?? item.spent_minor),
          )
          const remainingMinorValue = toMinorNumber(item.remaining_minor)
          const progressPercent =
            typeof item.utilization_percent === "number" &&
            Number.isFinite(item.utilization_percent)
              ? item.utilization_percent
              : budgetMinor > 0
                ? Number(((actualMinor / budgetMinor) * 100).toFixed(2))
                : 0
          const health = classifyBudgetHealth(
            item.normalized_type,
            budgetMinor,
            actualMinor,
            progressPercent,
          )

          return {
            category_id: item.category_id,
            category_name: item.category?.name?.trim() || "Uncategorized",
            category_type: item.normalized_type,
            icon_key: item.category?.icon_key ?? null,
            budget_minor: budgetMinor,
            spent_minor: actualMinor,
            actual_minor: actualMinor,
            remaining_minor: remainingMinorValue,
            progress_percent: progressPercent,
            progress_percent_for_bar:
              budgetMinor > 0
                ? Math.min(100, Math.max(0, progressPercent))
                : actualMinor > 0
                  ? 100
                  : 0,
            health: health.key,
            health_label: health.label,
          }
        })
        .filter((item) => item.budget_minor > 0 || item.actual_minor > 0),
    [budgetSummariesWithType],
  )

  const filteredCategoryTableRows = useMemo(() => {
    const normalizedSearch = searchQuery.trim().toLowerCase()
    return allCategoryTableRows
      .filter((row) => {
        if (categoryTypeFilter !== "all" && row.category_type !== categoryTypeFilter) {
          return false
        }
        if (
          normalizedSearch &&
          !row.category_name.toLowerCase().includes(normalizedSearch)
        ) {
          return false
        }
        return matchesBudgetHealthFilter(row, healthFilter)
      })
      .sort((left, right) => compareBudgetRows(left, right, sortBy))
  }, [
    allCategoryTableRows,
    categoryTypeFilter,
    healthFilter,
    searchQuery,
    sortBy,
  ])

  const totalFilteredRows = filteredCategoryTableRows.length
  const tableTotalPages =
    totalFilteredRows === 0 ? 1 : Math.ceil(totalFilteredRows / tableLimit)
  const safeTablePage = Math.min(Math.max(tablePage, 1), tableTotalPages)
  const paginatedCategoryTableRows = useMemo(
    () =>
      filteredCategoryTableRows.slice(
        (safeTablePage - 1) * tableLimit,
        (safeTablePage - 1) * tableLimit + tableLimit,
      ),
    [filteredCategoryTableRows, safeTablePage, tableLimit],
  )

  const mobileCategoryRows = useMemo(
    () => filteredCategoryTableRows.slice(0, mobileVisibleCount),
    [filteredCategoryTableRows, mobileVisibleCount],
  )

  const appliedFilterCount = getBudgetAppliedFilterCount(healthFilter, sortBy)
  const activeFilterChips = useMemo(
    () =>
      buildBudgetFilterChips({
        typeFilter: categoryTypeFilter,
        healthFilter,
        searchQuery,
      }),
    [categoryTypeFilter, healthFilter, searchQuery],
  )

  const totals = useMemo(() => deriveBudgetTotals(summary), [summary])

  return {
    currencyCode,
    totals,
    breakdownCountsByType,
    activeAnalyticsTypePlanned,
    budgetBreakdownData,
    budgetBreakdownPalette,
    analyticsTypeLabel: capitalizeType(analyticsType),
    barSeriesColors: BUDGET_BAR_SERIES_COLORS[analyticsType],
    budgetVsActualRows,
    allCategoryTableRows,
    filteredCategoryTableRows,
    paginatedCategoryTableRows,
    mobileCategoryRows,
    totalFilteredRows,
    tableTotalPages,
    safeTablePage,
    appliedFilterCount,
    activeFilterChips,
    hasBudgetBreakdownRows: budgetBreakdownData.length > 0,
  }
}
