import { useCallback, useEffect, useMemo, useState } from "react"
import { useNavigate } from "react-router-dom"
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query"
import {
  ChevronDown,
  Plus,
  PlusCircle,
  RefreshCw,
  TrendingUp,
} from "lucide-react"
import { toast } from "sonner"
import { GridItem } from "@/components/layout/GridItem"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  APP_HEADER_PRIMARY_ACTION_EVENT,
  type AppHeaderPrimaryActionDetail,
} from "@/constants/headerActions"
import { usePageHeaderControls } from "@/contexts/PageHeaderControlsContext"
import { useCreateSession } from "@/features/create"
import {
  GoalArchiveDialog,
  GoalDetailSheet,
  GoalFormModal,
  GoalFutureReleasesNote,
  GoalsAttentionBanner,
  GoalsFiltersSheet,
  GoalsMomentumSection,
  GoalsNextMoveSection,
  GoalsSummaryGrid,
  GoalsWorkspacePanel,
} from "@/features/goals/components"
import {
  fetchGoals,
  fetchGoalsAnalytics,
  goalsQueryKeys,
} from "@/features/goals/api/goalsApi"
import {
  DEFAULT_GOAL_FILTERS,
  type GoalFilterChipKey,
  type GoalFiltersState,
  type GoalSortBy,
  type GoalStatusTab,
  type GoalViewMode,
} from "@/features/goals/types"
import type { GoalFormMode } from "@/features/goals/utils/goalForm"
import {
  buildGoalFilterChips,
  computeGoalTabCounts,
  filterAndSortGoals,
  getGoalAppliedFilterCount,
} from "@/features/goals/utils/goalsFilters"
import {
  deriveGoalSmartInsights,
  type GoalSmartInsight,
} from "@/features/goals/utils/goalsInsights"
import {
  buildGoalTransactionsUrl,
  getGoalFundabilityState,
} from "@/features/goals/utils/goalsPresentation"
import { deriveGoalWorkspaceSummary } from "@/features/goals/utils/goalsSummary"
import {
  CreateTransactionModal,
  type TransactionGoalContext,
} from "@/features/transactions/components/CreateTransactionModal"
import { api } from "@/lib/api"
import { getInlineErrorMessage } from "@/lib/errors/normalize"
import { resolveGoalIcon } from "@/lib/goalIcons"
import { usePrefsStore } from "@/stores/usePrefsStore"
import type { ApiEnvelope } from "@/types/api"
import type { GoalDetail, GoalListItem } from "@/types/goal"
import type {
  AccountFilterOption,
  CategoryFilterOption,
} from "@/types/transaction"

const scrollToSectionById = (elementId: string) => {
  const target = document.getElementById(elementId)
  if (!target) return
  const prefersReduced =
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  target.scrollIntoView({
    behavior: prefersReduced ? "auto" : "smooth",
    block: "center",
  })
}

export const GoalsPage = () => {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const displayCurrency = usePrefsStore((state) => state.displayCurrency)
  const { openCreate } = useCreateSession()

  const [selectedCurrencyScope, setSelectedCurrencyScope] = useState<string | null>(
    null,
  )
  const [activeTab, setActiveTab] = useState<GoalStatusTab>("active")
  const [searchInput, setSearchInput] = useState("")
  const [debouncedSearch, setDebouncedSearch] = useState("")
  const [sortBy, setSortBy] = useState<GoalSortBy>("priority")
  const [viewMode, setViewMode] = useState<GoalViewMode>("grid")
  const [appliedFilters, setAppliedFilters] = useState<GoalFiltersState>(
    DEFAULT_GOAL_FILTERS,
  )

  const [filterDrawerKey, setFilterDrawerKey] = useState(0)
  const [isFilterSheetOpen, setIsFilterSheetOpen] = useState(false)

  const [formModalKey, setFormModalKey] = useState(0)
  const [formModalOpen, setFormModalOpen] = useState(false)
  const [formModalMode, setFormModalMode] = useState<GoalFormMode>("create")
  const [goalToEdit, setGoalToEdit] = useState<GoalListItem | null>(null)

  const [detailTargetId, setDetailTargetId] = useState<string | null>(null)
  const [detailTab, setDetailTab] = useState<"overview" | "activity" | "plan">(
    "overview",
  )
  const [isDetailOpen, setIsDetailOpen] = useState(false)

  const [archiveTargetGoal, setArchiveTargetGoal] = useState<GoalListItem | null>(null)
  const [isArchiveDialogOpen, setIsArchiveDialogOpen] = useState(false)

  const [savingsModalKey, setSavingsModalKey] = useState(0)
  const [isSavingsModalOpen, setIsSavingsModalOpen] = useState(false)
  const [savingsGoalTarget, setSavingsGoalTarget] = useState<GoalListItem | null>(
    null,
  )

  const [analyticsFocusGoalId, setAnalyticsFocusGoalId] = useState<string | null>(
    null,
  )
  const [analyticsMonths, setAnalyticsMonths] = useState<6 | 12>(6)
  const [analyticsViewMode, setAnalyticsViewMode] = useState<"bars" | "mix">(
    "bars",
  )
  const [analyticsCurrency, setAnalyticsCurrency] = useState<string | null>(null)
  const [analyticsCurrencyOnly, setAnalyticsCurrencyOnly] = useState(false)
  const [plannerGoalId, setPlannerGoalId] = useState<string | null>(null)

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchInput)
    }, 200)
    return () => window.clearTimeout(timer)
  }, [searchInput])

  const goalsQuery = useQuery({
    queryKey: goalsQueryKeys.list(),
    queryFn: fetchGoals,
    staleTime: 20_000,
  })

  const accountsQuery = useQuery({
    queryKey: ["accounts", "options"],
    queryFn: async () => {
      const response = await api.get<ApiEnvelope<AccountFilterOption[]>>("/accounts")
      return [...(response.data ?? [])].sort((left, right) =>
        left.name.localeCompare(right.name),
      )
    },
    staleTime: 60_000,
  })

  const categoriesQuery = useQuery({
    queryKey: ["categories", "options"],
    queryFn: async () => {
      const response =
        await api.get<ApiEnvelope<CategoryFilterOption[]>>("/categories")
      return [...(response.data ?? [])].sort((left, right) =>
        left.name.localeCompare(right.name),
      )
    },
    staleTime: 60_000,
  })

  const goals = useMemo(() => goalsQuery.data ?? [], [goalsQuery.data])

  const resolvedAnalyticsGoalId = useMemo(() => {
    if (
      analyticsFocusGoalId &&
      goals.some((goal) => goal.public_id === analyticsFocusGoalId)
    ) {
      return analyticsFocusGoalId
    }
    return goals.find((goal) => goal.status === "active")?.public_id ?? null
  }, [analyticsFocusGoalId, goals])

  const resolvedAnalyticsCurrency = useMemo(() => {
    if (analyticsCurrency) return analyticsCurrency
    if (selectedCurrencyScope) return selectedCurrencyScope
    const activeCurr = goals.find((g) => g.status === "active")?.target_currency
    return activeCurr || displayCurrency || "INR"
  }, [analyticsCurrency, selectedCurrencyScope, goals, displayCurrency])

  const analyticsParams = useMemo(
    () => ({
      goal_id: resolvedAnalyticsGoalId,
      months: analyticsMonths,
      currency: resolvedAnalyticsCurrency,
      currency_only: analyticsCurrencyOnly,
    }),
    [
      resolvedAnalyticsGoalId,
      analyticsMonths,
      resolvedAnalyticsCurrency,
      analyticsCurrencyOnly,
    ],
  )

  const analyticsQuery = useQuery({
    queryKey: goalsQueryKeys.analytics(analyticsParams),
    queryFn: () => fetchGoalsAnalytics(analyticsParams),
    enabled: goalsQuery.isSuccess,
    placeholderData: keepPreviousData,
    staleTime: 20_000,
  })

  const summary = useMemo(
    () =>
      deriveGoalWorkspaceSummary(
        goals,
        selectedCurrencyScope,
        displayCurrency || "INR",
      ),
    [goals, selectedCurrencyScope, displayCurrency],
  )

  const tabCounts = useMemo(() => computeGoalTabCounts(goals), [goals])

  const filteredGoals = useMemo(
    () =>
      filterAndSortGoals(goals, {
        tab: activeTab,
        searchQuery: debouncedSearch,
        filters: appliedFilters,
        sortBy,
      }),
    [goals, activeTab, debouncedSearch, appliedFilters, sortBy],
  )

  const appliedFilterCount = useMemo(
    () => getGoalAppliedFilterCount(appliedFilters),
    [appliedFilters],
  )

  const activeFilterChips = useMemo(
    () => buildGoalFilterChips(appliedFilters, debouncedSearch, goals),
    [appliedFilters, debouncedSearch, goals],
  )

  const activeGoals = useMemo(
    () => goals.filter((goal) => goal.status === "active"),
    [goals],
  )

  const fundableActiveGoals = useMemo(
    () =>
      activeGoals.filter((goal) => getGoalFundabilityState(goal).canFund),
    [activeGoals],
  )

  const resolvedPlannerGoalId = useMemo(() => {
    if (
      plannerGoalId &&
      activeGoals.some((goal) => goal.public_id === plannerGoalId)
    ) {
      return plannerGoalId
    }
    return (
      activeGoals.find((goal) => !goal.is_completed)?.public_id ??
      activeGoals[0]?.public_id ??
      null
    )
  }, [plannerGoalId, activeGoals])

  const smartInsights = useMemo(
    () =>
      deriveGoalSmartInsights({
        goals,
        focusPace: analyticsQuery.data?.pace ?? null,
        maxItems: 3,
      }),
    [goals, analyticsQuery.data?.pace],
  )

  const detailGoalSummary = useMemo(
    () => goals.find((goal) => goal.public_id === detailTargetId) ?? null,
    [goals, detailTargetId],
  )

  const handleOpenCreateGoal = useCallback(() => {
    openCreate("goal", {
      source: "page-primary",
      preferredCurrencyCode: selectedCurrencyScope ?? displayCurrency ?? "INR",
    })
  }, [displayCurrency, openCreate, selectedCurrencyScope])

  const handleOpenEditGoal = useCallback((goal: GoalListItem) => {
    setFormModalMode("edit")
    setGoalToEdit(goal)
    setFormModalKey((prev) => prev + 1)
    setFormModalOpen(true)
  }, [])

  const handleOpenDetail = useCallback(
    (goal: GoalListItem, initialTab: "overview" | "activity" | "plan" = "overview") => {
      setDetailTargetId(goal.public_id)
      setDetailTab(initialTab)
      setIsDetailOpen(true)
    },
    [],
  )

  const handleOpenArchiveOrRestore = useCallback((goal: GoalListItem) => {
    setArchiveTargetGoal(goal)
    setIsArchiveDialogOpen(true)
  }, [])

  const isAccountsError = accountsQuery.isError
  const refetchAccounts = accountsQuery.refetch
  const isCategoriesError = categoriesQuery.isError
  const refetchCategories = categoriesQuery.refetch

  const handleOpenAddSavings = useCallback(
    (goal: GoalListItem) => {
      const fundability = getGoalFundabilityState(goal)
      if (!fundability.canFund) {
        toast.error(fundability.reason || "This goal cannot accept Add savings.")
        return
      }
      if (isAccountsError) {
        void refetchAccounts()
      }
      if (isCategoriesError) {
        void refetchCategories()
      }
      setSavingsGoalTarget(goal)
      setSavingsModalKey((prev) => prev + 1)
      setIsSavingsModalOpen(true)
    },
    [isAccountsError, isCategoriesError, refetchAccounts, refetchCategories],
  )

  const handleOpenPlannerForGoal = useCallback((goal: GoalListItem) => {
    setIsDetailOpen(false)
    setPlannerGoalId(goal.public_id)
    window.requestAnimationFrame(() => scrollToSectionById("goal-planner"))
  }, [])

  useEffect(() => {
    const handleHeaderPrimaryAction = (event: Event) => {
      const customEvent = event as CustomEvent<AppHeaderPrimaryActionDetail>
      if (customEvent.detail?.actionKey !== "create-goal") return
      handleOpenCreateGoal()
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
  }, [handleOpenCreateGoal])

  const headerControls = useMemo(
    () => ({
      mobileCaption: "Goals tools",
      toolbar:
        activeGoals.length === 0 ? null : (
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="ghost"
              onClick={() => scrollToSectionById("goal-planner")}
              className="hidden h-[41px] rounded-[13px] px-3 text-xs font-semibold text-soft hover:bg-hover hover:text-foreground md:inline-flex"
            >
              <TrendingUp className="mr-1.5 size-3.5 text-v3-accent" aria-hidden />
              <span>Planner</span>
            </Button>

            {fundableActiveGoals.length === 1 ? (
              <Button
                type="button"
                variant="outline"
                onClick={() => handleOpenAddSavings(fundableActiveGoals[0])}
                className="h-9 rounded-[12px] border-stroke-strong bg-card px-3 text-xs font-semibold text-foreground hover:bg-hover md:h-[41px] md:rounded-[13px]"
              >
                <PlusCircle className="mr-1.5 size-3.5 text-v3-accent" aria-hidden />
                <span>Add savings</span>
              </Button>
            ) : fundableActiveGoals.length > 1 ? (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    type="button"
                    variant="outline"
                    className="h-9 rounded-[12px] border-stroke-strong bg-card px-3 text-xs font-semibold text-foreground hover:bg-hover md:h-[41px] md:rounded-[13px]"
                  >
                    <PlusCircle className="mr-1.5 size-3.5 text-v3-accent" aria-hidden />
                    <span>Add savings</span>
                    <ChevronDown
                      className="ml-1 size-3.5 text-muted-foreground"
                      aria-hidden
                    />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-60">
                  {fundableActiveGoals.map((goal) => {
                    const IconComp = resolveGoalIcon(
                      goal.icon_key,
                      goal.category?.icon_key,
                    )
                    return (
                      <DropdownMenuItem
                        key={goal.public_id}
                        onSelect={() => handleOpenAddSavings(goal)}
                      >
                        <IconComp className="mr-2 size-3.5 text-v3-accent" aria-hidden />
                        <span className="flex-1 truncate">{goal.name}</span>
                        <span className="ml-2 text-[10px] font-semibold text-muted-foreground">
                          {goal.target_currency}
                        </span>
                      </DropdownMenuItem>
                    )
                  })}
                </DropdownMenuContent>
              </DropdownMenu>
            ) : null}
          </div>
        ),
    }),
    [activeGoals.length, fundableActiveGoals, handleOpenAddSavings],
  )

  usePageHeaderControls(headerControls)

  const handleRemoveChip = (key: GoalFilterChipKey) => {
    if (key === "search") {
      setSearchInput("")
      setDebouncedSearch("")
      return
    }
    setAppliedFilters((prev) => {
      if (key === "priority") return { ...prev, priority: "all" }
      if (key === "health") return { ...prev, health: "all" }
      if (key === "categoryId") return { ...prev, categoryId: "" }
      if (key === "onlyAttributionWarnings") {
        return { ...prev, onlyAttributionWarnings: false }
      }
      return prev
    })
  }

  const handleResetAllFilters = () => {
    setAppliedFilters(DEFAULT_GOAL_FILTERS)
    setSearchInput("")
    setDebouncedSearch("")
  }

  const handleFilterAttention = () => {
    setActiveTab("active")
    setAppliedFilters({
      ...DEFAULT_GOAL_FILTERS,
      health: "needs_attention",
    })
  }

  const handleInsightAction = (insight: GoalSmartInsight) => {
    if (insight.actionKind === "create_goal") {
      handleOpenCreateGoal()
      return
    }
    const targetGoal = goals.find((g) => g.public_id === insight.goalPublicId)
    if (!targetGoal) return

    if (insight.actionKind === "open_detail_overview") {
      handleOpenDetail(targetGoal, "overview")
    } else if (insight.actionKind === "open_detail_plan") {
      handleOpenDetail(targetGoal, "plan")
    } else if (insight.actionKind === "add_savings") {
      handleOpenAddSavings(targetGoal)
    } else if (insight.actionKind === "open_planner") {
      setPlannerGoalId(targetGoal.public_id)
      window.requestAnimationFrame(() => scrollToSectionById("goal-planner"))
    } else if (insight.actionKind === "focus_pace") {
      setAnalyticsFocusGoalId(targetGoal.public_id)
      window.requestAnimationFrame(() => scrollToSectionById("goals-momentum"))
    }
  }

  const savingsGoalContext: TransactionGoalContext | null = useMemo(() => {
    if (!savingsGoalTarget || savingsGoalTarget.category_id == null) return null
    return {
      goalPublicId: savingsGoalTarget.public_id,
      goalName: savingsGoalTarget.name,
      categoryId: savingsGoalTarget.category_id,
      targetCurrency: savingsGoalTarget.target_currency,
      remainingMinor: savingsGoalTarget.remaining_minor,
      startDate: savingsGoalTarget.start_date,
      endDate: savingsGoalTarget.end_date,
    }
  }, [savingsGoalTarget])

  const mergedCategoryOptions: CategoryFilterOption[] = useMemo(() => {
    const base = categoriesQuery.data ?? []
    if (
      !savingsGoalTarget ||
      savingsGoalTarget.category_id == null ||
      base.some((cat) => cat.category_id === savingsGoalTarget.category_id)
    ) {
      return base
    }
    if (!savingsGoalTarget.category) return base
    return [
      ...base,
      {
        category_id: savingsGoalTarget.category.category_id,
        group_id: null,
        name: savingsGoalTarget.category.name,
        type: savingsGoalTarget.category.type,
        icon_key: savingsGoalTarget.category.icon_key,
        is_active: savingsGoalTarget.category.is_active,
        group: null,
      },
    ]
  }, [categoriesQuery.data, savingsGoalTarget])

  const handleFormCompleted = (savedGoal: GoalDetail, mode: GoalFormMode) => {
    void queryClient.invalidateQueries({ queryKey: goalsQueryKeys.all })
    if (mode === "create") {
      void queryClient.invalidateQueries({ queryKey: ["categories"] })
    }
    if (detailTargetId === savedGoal.public_id) {
      queryClient.setQueryData(goalsQueryKeys.detail(savedGoal.public_id), savedGoal)
    }
    toast.success(
      mode === "edit"
        ? `Updated "${savedGoal.name}".`
        : `Created "${savedGoal.name}".`,
    )
  }

  const handlePlanSaved = (updated: GoalDetail) => {
    queryClient.setQueryData(goalsQueryKeys.detail(updated.public_id), updated)
    void queryClient.invalidateQueries({ queryKey: goalsQueryKeys.all })
  }

  const handleArchiveCompleted = (
    action: "archived" | "restored",
    goalPublicId: string,
  ) => {
    void queryClient.invalidateQueries({ queryKey: goalsQueryKeys.all })
    if (action === "archived" && detailTargetId === goalPublicId) {
      setIsDetailOpen(false)
    }
    toast.success(
      action === "restored"
        ? "Goal restored to active goals."
        : "Goal archived. Historical transactions remain intact.",
    )
  }

  const handleSavingsCompleted = () => {
    void queryClient.invalidateQueries({ queryKey: goalsQueryKeys.all })
    void queryClient.invalidateQueries({ queryKey: ["accounts"] })
    void queryClient.invalidateQueries({ queryKey: ["transactions"] })
    void queryClient.invalidateQueries({ queryKey: ["budgets"] })
    toast.success(
      savingsGoalTarget
        ? `Savings recorded toward "${savingsGoalTarget.name}".`
        : "Savings recorded.",
    )
  }

  const goalsErrorMessage = goalsQuery.isError
    ? getInlineErrorMessage(goalsQuery.error, "Unable to load goals")
    : ""

  const analyticsErrorMessage = analyticsQuery.isError
    ? getInlineErrorMessage(
        analyticsQuery.error,
        "Could not load goals analytics",
      )
    : ""

  return (
    <GridItem span={12} className="space-y-4 md:space-y-6">
      {goalsErrorMessage ? (
        <div
          role="alert"
          className="flex flex-col gap-3 rounded-[18px] border border-[color-mix(in_srgb,var(--trend-negative)_40%,transparent)] bg-[color-mix(in_srgb,var(--trend-negative)_11%,var(--card))] px-4 py-3.5 text-xs text-trend-negative sm:flex-row sm:items-center sm:justify-between"
        >
          <div>
            <p className="font-bold">Could not load your savings goals</p>
            <p className="mt-0.5 text-soft">{goalsErrorMessage}</p>
          </div>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void goalsQuery.refetch()}
              className="h-9 rounded-[11px] border-stroke-strong bg-card px-3 text-xs font-semibold text-foreground"
            >
              <RefreshCw className="mr-1.5 size-3.5" aria-hidden />
              Retry
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={handleOpenCreateGoal}
              className="v3-cta-primary h-9 rounded-[11px] px-3.5 text-xs font-bold"
            >
              <Plus className="mr-1.5 size-3.5" aria-hidden />
              New goal
            </Button>
          </div>
        </div>
      ) : (
        <GoalsSummaryGrid
          summary={summary}
          isLoading={goalsQuery.isLoading}
          onSelectCurrency={(currency) => setSelectedCurrencyScope(currency)}
          onSelectNeedsAttention={handleFilterAttention}
        />
      )}

      {!goalsQuery.isError ? (
        <GoalsAttentionBanner
          summary={summary}
          onInspectGoal={(goal) => handleOpenDetail(goal, "overview")}
          onAddSavings={handleOpenAddSavings}
          onFilterAttention={handleFilterAttention}
        />
      ) : null}

      <GoalsWorkspacePanel
        allGoalsCount={goals.length}
        tabCounts={tabCounts}
        activeTab={activeTab}
        onTabChange={setActiveTab}
        searchInput={searchInput}
        onSearchInputChange={setSearchInput}
        sortBy={sortBy}
        onSortChange={setSortBy}
        viewMode={viewMode}
        onViewModeChange={setViewMode}
        appliedFilterCount={appliedFilterCount}
        activeFilterChips={activeFilterChips}
        onOpenFilters={() => {
          setFilterDrawerKey((prev) => prev + 1)
          setIsFilterSheetOpen(true)
        }}
        onRemoveChip={handleRemoveChip}
        onResetAllFilters={handleResetAllFilters}
        filteredGoals={filteredGoals}
        isLoading={goalsQuery.isLoading}
        onCreateGoal={handleOpenCreateGoal}
        onInspectGoal={(goal) => handleOpenDetail(goal, "overview")}
        onEditGoal={handleOpenEditGoal}
        onAddSavings={handleOpenAddSavings}
        onArchiveOrRestoreGoal={handleOpenArchiveOrRestore}
        onNavigateTransactions={(url) => navigate(url)}
        buildTransactionsUrl={(goal) => buildGoalTransactionsUrl(goal)}
      />

      {!goalsQuery.isError ? (
        <>
          <GoalsMomentumSection
            goals={goals}
            focusGoalId={resolvedAnalyticsGoalId}
            onFocusGoalChange={(publicId) => setAnalyticsFocusGoalId(publicId)}
            months={analyticsMonths}
            onMonthsChange={setAnalyticsMonths}
            viewMode={analyticsViewMode}
            onViewModeChange={setAnalyticsViewMode}
            reportingCurrency={resolvedAnalyticsCurrency}
            currencyOnly={analyticsCurrencyOnly}
            onCurrencyChange={(currency) => setAnalyticsCurrency(currency)}
            onCurrencyOnlyToggle={(nextOnly) => setAnalyticsCurrencyOnly(nextOnly)}
            analytics={analyticsQuery.isError ? undefined : analyticsQuery.data}
            isLoading={goalsQuery.isLoading || analyticsQuery.isLoading}
            error={analyticsErrorMessage}
            onRetry={() => void analyticsQuery.refetch()}
          />

          <GoalsNextMoveSection
            goals={goals}
            plannerGoalId={resolvedPlannerGoalId}
            onPlannerGoalChange={setPlannerGoalId}
            onPlanSaved={handlePlanSaved}
            insights={smartInsights}
            isLoading={goalsQuery.isLoading}
            onSelectInsightAction={handleInsightAction}
          />

          <GoalFutureReleasesNote />
        </>
      ) : null}

      <GoalsFiltersSheet
        key={filterDrawerKey}
        open={isFilterSheetOpen}
        onOpenChange={setIsFilterSheetOpen}
        appliedFilters={appliedFilters}
        goals={goals}
        onApply={setAppliedFilters}
      />

      <GoalFormModal
        key={`${formModalKey}-${formModalMode}-${goalToEdit?.public_id ?? "new"}`}
        open={formModalOpen}
        onOpenChange={setFormModalOpen}
        mode={formModalMode}
        goal={goalToEdit}
        preferredCurrency={selectedCurrencyScope ?? displayCurrency ?? "INR"}
        onCompleted={handleFormCompleted}
      />

      <GoalDetailSheet
        open={isDetailOpen}
        onOpenChange={setIsDetailOpen}
        goalSummary={detailGoalSummary}
        activeTab={detailTab}
        onActiveTabChange={setDetailTab}
        onEdit={handleOpenEditGoal}
        onAddSavings={handleOpenAddSavings}
        onArchiveOrRestore={handleOpenArchiveOrRestore}
        onPlanSaved={handlePlanSaved}
        onOpenPlanner={handleOpenPlannerForGoal}
        onNavigateTransactions={(url) => navigate(url)}
      />

      <GoalArchiveDialog
        open={isArchiveDialogOpen}
        onOpenChange={setIsArchiveDialogOpen}
        goal={archiveTargetGoal}
        onCompleted={handleArchiveCompleted}
      />

      <CreateTransactionModal
        key={`goal-tx-${savingsModalKey}-${savingsGoalTarget?.public_id ?? "none"}`}
        open={isSavingsModalOpen}
        onOpenChange={(nextOpen) => {
          setIsSavingsModalOpen(nextOpen)
          if (!nextOpen) {
            setSavingsGoalTarget(null)
          }
        }}
        mode="create"
        initialTransaction={null}
        accountOptions={accountsQuery.data ?? []}
        categoryOptions={mergedCategoryOptions}
        isLoadingOptions={accountsQuery.isLoading || categoriesQuery.isLoading}
        onCompleted={handleSavingsCompleted}
        goalContext={savingsGoalContext}
      />
    </GridItem>
  )
}
