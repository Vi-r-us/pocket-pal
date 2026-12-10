import { Copy } from "lucide-react"
import { useCallback, useEffect, useMemo, useState } from "react"
import { useNavigate } from "react-router-dom"
import { toast } from "sonner"
import { MonthPickerField } from "@/components/MonthPickerField"
import { GridItem } from "@/components/layout/GridItem"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import {
  APP_HEADER_PRIMARY_ACTION_EVENT,
  type AppHeaderPrimaryActionDetail,
} from "@/constants/headerActions"
import { usePageHeaderControls } from "@/contexts/PageHeaderControlsContext"
import { useCreateSession } from "@/features/create"
import {
  buildPeriodClonePayload,
  fetchBudgetMonthCategoryIds,
  mapSummaryToCloneRows,
  putCategoryBudgets,
} from "@/features/budgets/budgetClone"
import {
  BudgetCategoryDetailSheet,
  BudgetCategoryFiltersDrawer,
  BudgetCategoryTable,
  BudgetChartsSection,
  BudgetMetricsGrid,
  BudgetMetricsLoading,
  BudgetPageAlerts,
  CloneBudgetCategoryModal,
  CloneBudgetPeriodModal,
  CreateBudgetModal,
  UnbudgetedSpendingSheet,
} from "@/features/budgets/components"
import {
  useBudgetAnalytics,
  useBudgetCategoryTransactions,
  useBudgetUnbudgetedTransactions,
  useInvalidateBudgetQueries,
} from "@/features/budgets/hooks/useBudgetAnalytics"
import { useBudgetDerivedData } from "@/features/budgets/hooks/useBudgetDerivedData"
import { useBudgetSummary } from "@/features/budgets/hooks/useBudgetSummary"
import { useResponsiveTableView } from "@/features/budgets/hooks/useResponsiveTableView"
import type {
  BudgetActiveFilterChipKey,
  BudgetCategoryFilterType,
  BudgetCategoryTableRow,
  BudgetCategoryType,
  BudgetChartSortOption,
  BudgetCloneRow,
  BudgetHealthFilter,
  BudgetInsightItem,
  BudgetPaceMode,
  BudgetSortOption,
  CloneConflictStrategy,
} from "@/features/budgets/types"
import { toCurrency } from "@/features/budgets/utils"
import { api } from "@/lib/api"
import { getInlineErrorMessage } from "@/lib/errors/normalize"
import {
  formatYyyyMmLabel,
  getCurrentYyyyMm,
  inputValueToYyyyMm,
  yyyyMmToInputValue,
} from "@/lib/month"
import type { ApiEnvelope } from "@/types/api"

export const BudgetsPage = () => {
  const navigate = useNavigate()
  const invalidateBudgetQueries = useInvalidateBudgetQueries()
  const [selectedYyyyMm, setSelectedYyyyMm] = useState(getCurrentYyyyMm)
  const [refreshKey, setRefreshKey] = useState(0)
  const { openCreate, subscribeCreateSuccess } = useCreateSession()

  useEffect(
    () =>
      subscribeCreateSuccess((outcome) => {
        if (outcome.kind !== "budget") return
        if (outcome.yyyyMm) {
          setSelectedYyyyMm(outcome.yyyyMm)
        }
        setRefreshKey((value) => value + 1)
      }),
    [subscribeCreateSuccess],
  )
  const { summary, isLoading, error: metricsError, setError: setMetricsError } =
    useBudgetSummary(selectedYyyyMm, refreshKey)

  const [analyticsType, setAnalyticsType] = useState<BudgetCategoryType>("expense")
  const [paceMode, setPaceMode] = useState<BudgetPaceMode>("cumulative")
  const [chartSort, setChartSort] = useState<BudgetChartSortOption>("planned")
  const [categoryTypeFilter, setCategoryTypeFilter] =
    useState<BudgetCategoryFilterType>("all")
  const [healthFilter, setHealthFilter] = useState<BudgetHealthFilter>("all")
  const [sortBy, setSortBy] = useState<BudgetSortOption>("category")
  const [searchQuery, setSearchQuery] = useState("")
  const [tablePage, setTablePage] = useState(1)
  const [tableLimit, setTableLimit] = useState(8)
  const [mobileVisibleCount, setMobileVisibleCount] = useState(5)
  const [selectedCategoryId, setSelectedCategoryId] = useState<number | null>(null)

  const [detailCategoryId, setDetailCategoryId] = useState<number | null>(null)
  const [isDetailSheetOpen, setIsDetailSheetOpen] = useState(false)
  const [detailPage, setDetailPage] = useState(1)

  const [isUnbudgetedSheetOpen, setIsUnbudgetedSheetOpen] = useState(false)
  const [unbudgetedPage, setUnbudgetedPage] = useState(1)

  const analyticsQuery = useBudgetAnalytics(selectedYyyyMm, refreshKey)
  const analyticsError = analyticsQuery.isError
    ? getInlineErrorMessage(analyticsQuery.error, "Could not load budget analytics")
    : ""

  const categoryTxQuery = useBudgetCategoryTransactions({
    yyyyMm: selectedYyyyMm,
    categoryId: detailCategoryId,
    page: detailPage,
    limit: 10,
    refreshKey,
    enabled: isDetailSheetOpen && detailCategoryId != null,
  })
  const categoryTxError = categoryTxQuery.isError
    ? getInlineErrorMessage(categoryTxQuery.error, "Could not load category activity")
    : ""

  const unbudgetedTxQuery = useBudgetUnbudgetedTransactions({
    yyyyMm: selectedYyyyMm,
    page: unbudgetedPage,
    limit: 10,
    refreshKey,
    enabled: isUnbudgetedSheetOpen,
  })
  const unbudgetedTxError = unbudgetedTxQuery.isError
    ? getInlineErrorMessage(
        unbudgetedTxQuery.error,
        "Could not load unbudgeted activity",
      )
    : ""

  const { isMobileTableView, isTabletTableView } = useResponsiveTableView()

  const [isFilterDrawerOpen, setIsFilterDrawerOpen] = useState(false)
  const [filterDrawerKey, setFilterDrawerKey] = useState(0)

  const [isCreateBudgetModalOpen, setIsCreateBudgetModalOpen] = useState(false)
  const [budgetModalMode, setBudgetModalMode] = useState<"create" | "edit">(
    "create",
  )
  const [budgetModalType, setBudgetModalType] =
    useState<BudgetCategoryType>("expense")
  const [budgetModalKey, setBudgetModalKey] = useState(0)
  const [budgetModalInitialRows, setBudgetModalInitialRows] = useState<
    Array<{ category_id: number; amount_minor: number }>
  >([])

  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false)
  const [budgetRowPendingDelete, setBudgetRowPendingDelete] =
    useState<BudgetCategoryTableRow | null>(null)
  const [isDeletingBudget, setIsDeletingBudget] = useState(false)

  const [isCategoryCloneModalOpen, setIsCategoryCloneModalOpen] =
    useState(false)
  const [isPeriodCloneModalOpen, setIsPeriodCloneModalOpen] = useState(false)
  const [categoryCloneRow, setCategoryCloneRow] =
    useState<BudgetCloneRow | null>(null)

  const monthLabel = useMemo(
    () => formatYyyyMmLabel(selectedYyyyMm),
    [selectedYyyyMm],
  )

  const sourceMonthValue = useMemo(
    () => yyyyMmToInputValue(selectedYyyyMm),
    [selectedYyyyMm],
  )

  const sourceCloneRows = useMemo(
    () => mapSummaryToCloneRows(summary?.summaries ?? []),
    [summary?.summaries],
  )

  const derived = useBudgetDerivedData({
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
  })

  const budgetsHeaderControls = useMemo(
    () => ({
      toolbar: (
        <MonthPickerField
          id="budgets-month-picker"
          className="w-full min-w-0 sm:w-[190px]"
          value={sourceMonthValue}
          onChange={(next) => {
            const parsed = inputValueToYyyyMm(next)
            if (parsed === null) return
            setSelectedYyyyMm(parsed)
            setTablePage(1)
            setMobileVisibleCount(5)
            setSelectedCategoryId(null)
            setIsDetailSheetOpen(false)
            setDetailCategoryId(null)
            setDetailPage(1)
            setIsUnbudgetedSheetOpen(false)
            setUnbudgetedPage(1)
          }}
          aria-label="Select budget month"
        />
      ),
      overflowActions: [
        {
          id: "copy-month",
          label: "Copy month",
          icon: Copy,
          onSelect: () => setIsPeriodCloneModalOpen(true),
        },
      ],
    }),
    [sourceMonthValue],
  )

  usePageHeaderControls(budgetsHeaderControls)

  useEffect(() => {
    const handleHeaderPrimaryAction = (event: Event) => {
      const customEvent = event as CustomEvent<AppHeaderPrimaryActionDetail>
      if (customEvent.detail?.actionKey !== "create-budget") return
      openCreate("budget", {
        source: "page-primary",
        initialBudgetYyyyMm: selectedYyyyMm,
        defaultBudgetType: analyticsType,
      })
    }

    window.addEventListener(
      APP_HEADER_PRIMARY_ACTION_EVENT,
      handleHeaderPrimaryAction,
    )
    return () => {
      window.removeEventListener(
        APP_HEADER_PRIMARY_ACTION_EVENT,
        handleHeaderPrimaryAction,
      )
    }
  }, [analyticsType, openCreate, selectedYyyyMm])

  const isEmptyMetrics =
    !isLoading && !metricsError && (summary?.summaries.length ?? 0) === 0

  const formatAmount = (minor: number) =>
    derived.currencyCode ? toCurrency(minor, derived.currencyCode) : "—"

  const detailCategoryRow = useMemo(
    () =>
      detailCategoryId == null
        ? null
        : derived.allCategoryTableRows.find(
            (row) => row.category_id === detailCategoryId,
          ) ?? null,
    [derived.allCategoryTableRows, detailCategoryId],
  )

  const handleOpenCategoryDetail = useCallback((categoryId: number) => {
    setSelectedCategoryId(categoryId)
    setDetailCategoryId(categoryId)
    setDetailPage(1)
    setIsUnbudgetedSheetOpen(false)
    setIsDetailSheetOpen(true)
  }, [])

  const handleOpenUnbudgetedDetails = useCallback(() => {
    setIsDetailSheetOpen(false)
    setUnbudgetedPage(1)
    setIsUnbudgetedSheetOpen(true)
  }, [])

  const scrollToCategorySection = useCallback(() => {
    const target = document.getElementById("budget-categories-section")
    if (!target || typeof target.scrollIntoView !== "function") return
    const reduceMotion =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
    target.scrollIntoView({
      behavior: reduceMotion ? "auto" : "smooth",
      block: "start",
    })
  }, [])

  const handleSelectInsight = useCallback(
    (insight: BudgetInsightItem) => {
      if (insight.action.kind === "open_unbudgeted") {
        handleOpenUnbudgetedDetails()
        return
      }
      setCategoryTypeFilter(insight.action.category_type)
      setHealthFilter(insight.action.health_filter)
      setSearchQuery("")
      setTablePage(1)
      setMobileVisibleCount(5)
      scrollToCategorySection()
    },
    [handleOpenUnbudgetedDetails, scrollToCategorySection],
  )

  const handleFilterOthersCategories = useCallback(() => {
    setCategoryTypeFilter(analyticsType)
    setHealthFilter("all")
    setSearchQuery("")
    setTablePage(1)
    setMobileVisibleCount(5)
    scrollToCategorySection()
  }, [analyticsType, scrollToCategorySection])

  const handleBudgetModalSuccess = (nextYyyyMm: number) => {
    setSelectedYyyyMm(nextYyyyMm)
    setRefreshKey((value) => value + 1)
    void invalidateBudgetQueries()
    toast.success(
      budgetModalMode === "edit"
        ? `Budget updated for ${formatYyyyMmLabel(nextYyyyMm)}`
        : `Budgets saved for ${formatYyyyMmLabel(nextYyyyMm)}`,
    )
  }

  const handleCategoryAction = useCallback(
    (
      action: "detail" | "edit" | "delete" | "clone",
      row: BudgetCategoryTableRow,
    ) => {
      if (action === "detail") {
        handleOpenCategoryDetail(row.category_id)
        return
      }
      if (action === "edit") {
        setBudgetModalMode("edit")
        setBudgetModalType(row.category_type)
        setBudgetModalInitialRows([
          { category_id: row.category_id, amount_minor: row.budget_minor },
        ])
        setBudgetModalKey((value) => value + 1)
        setIsCreateBudgetModalOpen(true)
        return
      }
      if (action === "clone") {
        setCategoryCloneRow({
          category_id: row.category_id,
          category_name: row.category_name,
          category_type: row.category_type,
          amount_minor: row.budget_minor,
        })
        setIsCategoryCloneModalOpen(true)
        return
      }
      if (action === "delete") {
        setBudgetRowPendingDelete(row)
        setIsDeleteDialogOpen(true)
      }
    },
    [handleOpenCategoryDetail],
  )

  const handleCloneCategoryBudget = async (targetMonthValue: string) => {
    if (!categoryCloneRow) return
    const targetYyyyMm = inputValueToYyyyMm(targetMonthValue)
    if (targetYyyyMm === null) return

    await putCategoryBudgets(targetYyyyMm, [
      {
        category_id: categoryCloneRow.category_id,
        amount_minor: categoryCloneRow.amount_minor,
      },
    ])
    setCategoryCloneRow(null)
    setSelectedYyyyMm(targetYyyyMm)
    setRefreshKey((value) => value + 1)
    void invalidateBudgetQueries()
    toast.success(
      `Cloned ${categoryCloneRow.category_name} to ${formatYyyyMmLabel(targetYyyyMm)}`,
    )
  }

  const handleClonePeriodBudgets = async (
    targetMonthValue: string,
    strategy: CloneConflictStrategy,
  ) => {
    const targetYyyyMm = inputValueToYyyyMm(targetMonthValue)
    if (targetYyyyMm === null) return

    const existingTargetCategoryIds =
      await fetchBudgetMonthCategoryIds(targetYyyyMm)
    const categoryBudgets = buildPeriodClonePayload(
      sourceCloneRows,
      existingTargetCategoryIds,
      strategy,
    )
    if (categoryBudgets.length === 0) return

    await putCategoryBudgets(targetYyyyMm, categoryBudgets)
    setSelectedYyyyMm(targetYyyyMm)
    setRefreshKey((value) => value + 1)
    void invalidateBudgetQueries()
    toast.success(
      `Copied ${categoryBudgets.length} budget${categoryBudgets.length === 1 ? "" : "s"} to ${formatYyyyMmLabel(targetYyyyMm)}`,
    )
  }

  const handleDeleteBudget = async () => {
    if (!budgetRowPendingDelete || isDeletingBudget) return

    setIsDeletingBudget(true)
    try {
      await api.delete<ApiEnvelope<unknown>>(
        `/budgets/month/${selectedYyyyMm}/category/${budgetRowPendingDelete.category_id}`,
      )
      const deletedName = budgetRowPendingDelete.category_name
      const deletedCategoryId = budgetRowPendingDelete.category_id
      setIsDeleteDialogOpen(false)
      setBudgetRowPendingDelete(null)
      if (detailCategoryId === deletedCategoryId) {
        setIsDetailSheetOpen(false)
        setDetailCategoryId(null)
      }
      setRefreshKey((value) => value + 1)
      void invalidateBudgetQueries()
      toast.success(
        `Removed ${deletedName} budget. Historical transactions preserved.`,
      )
    } catch (error) {
      setMetricsError(
        getInlineErrorMessage(error, "Could not delete budget category"),
      )
    } finally {
      setIsDeletingBudget(false)
    }
  }

  const handleRemoveFilterChip = (key: BudgetActiveFilterChipKey) => {
    if (key === "type") setCategoryTypeFilter("all")
    if (key === "health") setHealthFilter("all")
    if (key === "search") setSearchQuery("")
    setTablePage(1)
    setMobileVisibleCount(5)
  }

  const handleResetAllFilters = () => {
    setCategoryTypeFilter("all")
    setHealthFilter("all")
    setSortBy("category")
    setSearchQuery("")
    setTablePage(1)
    setMobileVisibleCount(5)
  }

  if (isLoading) {
    return (
      <GridItem span={12} fill>
        <BudgetMetricsLoading />
      </GridItem>
    )
  }

  return (
    <>
      <CreateBudgetModal
        key={budgetModalKey}
        open={isCreateBudgetModalOpen}
        onOpenChange={setIsCreateBudgetModalOpen}
        initialYyyyMm={selectedYyyyMm}
        currencyCode={derived.currencyCode}
        mode={budgetModalMode}
        initialType={budgetModalType}
        initialRows={budgetModalInitialRows}
        onSuccess={handleBudgetModalSuccess}
      />

      <CloneBudgetCategoryModal
        open={isCategoryCloneModalOpen}
        onOpenChange={(open) => {
          setIsCategoryCloneModalOpen(open)
          if (!open) setCategoryCloneRow(null)
        }}
        row={categoryCloneRow}
        sourceMonthValue={sourceMonthValue}
        sourceMonthLabel={monthLabel}
        formatAmount={formatAmount}
        onClone={handleCloneCategoryBudget}
      />

      <CloneBudgetPeriodModal
        open={isPeriodCloneModalOpen}
        onOpenChange={setIsPeriodCloneModalOpen}
        sourceMonthValue={sourceMonthValue}
        sourceMonthLabel={monthLabel}
        sourceRows={sourceCloneRows}
        formatAmount={formatAmount}
        onClone={handleClonePeriodBudgets}
      />

      <BudgetCategoryFiltersDrawer
        key={filterDrawerKey}
        open={isFilterDrawerOpen}
        onOpenChange={setIsFilterDrawerOpen}
        appliedHealthFilter={healthFilter}
        appliedSortBy={sortBy}
        onApply={(nextHealth, nextSort) => {
          setHealthFilter(nextHealth)
          setSortBy(nextSort)
          setTablePage(1)
          setMobileVisibleCount(5)
        }}
      />

      <BudgetCategoryDetailSheet
        open={isDetailSheetOpen}
        onOpenChange={(open) => {
          setIsDetailSheetOpen(open)
          if (!open) setDetailPage(1)
        }}
        yyyyMm={selectedYyyyMm}
        monthLabel={monthLabel}
        currencyCode={derived.currencyCode}
        row={detailCategoryRow}
        data={categoryTxQuery.data}
        isLoading={categoryTxQuery.isLoading}
        error={categoryTxError}
        page={detailPage}
        onPageChange={setDetailPage}
        onRetry={() => {
          void categoryTxQuery.refetch()
        }}
        onAction={handleCategoryAction}
        onNavigateToTransactions={(url) => navigate(url)}
      />

      <UnbudgetedSpendingSheet
        open={isUnbudgetedSheetOpen}
        onOpenChange={(open) => {
          setIsUnbudgetedSheetOpen(open)
          if (!open) setUnbudgetedPage(1)
        }}
        yyyyMm={selectedYyyyMm}
        monthLabel={monthLabel}
        currencyCode={derived.currencyCode}
        fallbackTotalMinor={derived.totals.unbudgeted}
        data={unbudgetedTxQuery.data}
        isLoading={unbudgetedTxQuery.isLoading}
        error={unbudgetedTxError}
        page={unbudgetedPage}
        onPageChange={setUnbudgetedPage}
        onRetry={() => {
          void unbudgetedTxQuery.refetch()
        }}
        onNavigateToTransactions={(url) => navigate(url)}
      />

      <AlertDialog
        open={isDeleteDialogOpen}
        onOpenChange={(open) => {
          if (isDeletingBudget) return
          setIsDeleteDialogOpen(open)
          if (!open) setBudgetRowPendingDelete(null)
        }}
      >
        <AlertDialogContent className="v3-modal-glass rounded-[20px] border border-stroke-strong">
          <AlertDialogHeader>
            <AlertDialogTitle>
              {budgetRowPendingDelete
                ? `Delete ${budgetRowPendingDelete.category_name} budget?`
                : "Delete budget category?"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {budgetRowPendingDelete
                ? `Delete the ${formatAmount(budgetRowPendingDelete.budget_minor)} target for ${monthLabel}? Historical transactions${
                    budgetRowPendingDelete.actual_minor > 0
                      ? ` (${formatAmount(budgetRowPendingDelete.actual_minor)})`
                      : ""
                  } and account balances will remain untouched${
                    budgetRowPendingDelete.category_type === "expense"
                      ? "; expenses will stay counted under unbudgeted spending"
                      : ""
                  }.`
                : "This action cannot be undone."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isDeletingBudget}>
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={handleDeleteBudget}
              disabled={isDeletingBudget}
            >
              {isDeletingBudget ? "Deleting..." : "Delete budget"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <BudgetPageAlerts
        monthLabel={monthLabel}
        metricsError={metricsError}
        isEmptyMetrics={isEmptyMetrics}
      />

      <GridItem span={12} fill>
        <BudgetMetricsGrid
          monthLabel={monthLabel}
          currencyCode={derived.currencyCode}
          totals={derived.totals}
          onOpenUnbudgeted={handleOpenUnbudgetedDetails}
        />
      </GridItem>

      <GridItem span={12} fill>
        <div className="flex flex-col gap-5 md:gap-6">
          <div className="order-2 md:order-1">
            <BudgetChartsSection
              monthLabel={monthLabel}
              currencyCode={derived.currencyCode}
              analyticsType={analyticsType}
              onAnalyticsTypeChange={setAnalyticsType}
              paceMode={paceMode}
              onPaceModeChange={setPaceMode}
              chartSort={chartSort}
              onChartSortChange={setChartSort}
              budgetVsActualRows={derived.budgetVsActualRows}
              budgetBreakdownData={derived.budgetBreakdownData}
              budgetBreakdownPalette={derived.budgetBreakdownPalette}
              hasBudgetBreakdownRows={derived.hasBudgetBreakdownRows}
              analytics={analyticsQuery.data}
              isAnalyticsLoading={analyticsQuery.isLoading}
              analyticsError={analyticsError}
              onRetryAnalytics={() => {
                void analyticsQuery.refetch()
              }}
              onSelectCategoryDetail={handleOpenCategoryDetail}
              onFilterOthersCategories={handleFilterOthersCategories}
              onSelectInsight={handleSelectInsight}
            />
          </div>

          <div className="order-1 md:order-2">
            <BudgetCategoryTable
              currencyCode={derived.currencyCode}
              categoryTypeFilter={categoryTypeFilter}
              searchQuery={searchQuery}
              sortBy={sortBy}
              appliedFilterCount={derived.appliedFilterCount}
              activeFilterChips={derived.activeFilterChips}
              isFilterDrawerOpen={isFilterDrawerOpen}
              filteredRows={derived.filteredCategoryTableRows}
              paginatedRows={derived.paginatedCategoryTableRows}
              mobileRows={derived.mobileCategoryRows}
              totalFilteredRows={derived.totalFilteredRows}
              safeTablePage={derived.safeTablePage}
              tableLimit={tableLimit}
              tableTotalPages={derived.tableTotalPages}
              isMobileTableView={isMobileTableView}
              isTabletTableView={isTabletTableView}
              selectedCategoryId={selectedCategoryId}
              onSelectCategory={setSelectedCategoryId}
              onCategoryTypeFilterChange={(value) => {
                setCategoryTypeFilter(value)
                setTablePage(1)
                setMobileVisibleCount(5)
              }}
              onSearchQueryChange={(value) => {
                setSearchQuery(value)
                setTablePage(1)
                setMobileVisibleCount(5)
              }}
              onSortChange={(value) => {
                setSortBy(value)
                setTablePage(1)
              }}
              onOpenFilters={() => {
                setFilterDrawerKey((k) => k + 1)
                setIsFilterDrawerOpen(true)
              }}
              onRemoveChip={handleRemoveFilterChip}
              onResetAllFilters={handleResetAllFilters}
              onPageChange={(page) =>
                setTablePage(Math.min(Math.max(page, 1), derived.tableTotalPages))
              }
              onLimitChange={(limit) => {
                setTableLimit(limit)
                setTablePage(1)
              }}
              onShowMoreMobile={() =>
                setMobileVisibleCount((count) => count + 5)
              }
              onCategoryAction={handleCategoryAction}
            />
          </div>
        </div>
      </GridItem>
    </>
  )
}
