import {
  LayoutGrid,
  List,
  Plus,
  Search,
  SlidersHorizontal,
  Target,
  X,
} from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  SegmentedControl,
  type SegmentedControlOption,
} from "@/components/ui/segmented-control"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"
import type { GoalListItem } from "@/types/goal"
import type {
  GoalFilterChip,
  GoalFilterChipKey,
  GoalSortBy,
  GoalStatusTab,
  GoalViewMode,
} from "../types"
import { GOAL_SORT_LABELS } from "../utils/goalsFilters"
import { GoalCard } from "./GoalCard"
import { GoalListView } from "./GoalListView"

type GoalsWorkspacePanelProps = {
  allGoalsCount: number
  tabCounts: Record<GoalStatusTab, number>
  activeTab: GoalStatusTab
  onTabChange: (tab: GoalStatusTab) => void
  searchInput: string
  onSearchInputChange: (value: string) => void
  sortBy: GoalSortBy
  onSortChange: (sortBy: GoalSortBy) => void
  viewMode: GoalViewMode
  onViewModeChange: (viewMode: GoalViewMode) => void
  appliedFilterCount: number
  activeFilterChips: GoalFilterChip[]
  onOpenFilters: () => void
  onRemoveChip: (key: GoalFilterChipKey) => void
  onResetAllFilters: () => void
  filteredGoals: readonly GoalListItem[]
  isLoading: boolean
  onCreateGoal: () => void
  onInspectGoal: (goal: GoalListItem) => void
  onEditGoal: (goal: GoalListItem) => void
  onAddSavings: (goal: GoalListItem) => void
  onArchiveOrRestoreGoal: (goal: GoalListItem) => void
  onNavigateTransactions: (url: string) => void
  buildTransactionsUrl: (goal: GoalListItem) => string | null
}

const SORT_OPTIONS: readonly GoalSortBy[] = [
  "priority",
  "completion",
  "target_date",
  "remaining",
  "name",
]

export const GoalsWorkspacePanel = ({
  allGoalsCount,
  tabCounts,
  activeTab,
  onTabChange,
  searchInput,
  onSearchInputChange,
  sortBy,
  onSortChange,
  viewMode,
  onViewModeChange,
  appliedFilterCount,
  activeFilterChips,
  onOpenFilters,
  onRemoveChip,
  onResetAllFilters,
  filteredGoals,
  isLoading,
  onCreateGoal,
  onInspectGoal,
  onEditGoal,
  onAddSavings,
  onArchiveOrRestoreGoal,
  onNavigateTransactions,
  buildTransactionsUrl,
}: GoalsWorkspacePanelProps) => {
  const tabOptions: ReadonlyArray<SegmentedControlOption<GoalStatusTab>> = [
    { value: "active", label: `Active (${tabCounts.active})`, ariaLabel: "Active goals" },
    {
      value: "completed",
      label: `Completed (${tabCounts.completed})`,
      ariaLabel: "Completed goals",
    },
    {
      value: "archived",
      label: `Archived (${tabCounts.archived})`,
      ariaLabel: "Archived goals",
    },
    { value: "all", label: `All (${tabCounts.all})`, ariaLabel: "All goals" },
  ]

  const hasFiltersOrSearch =
    appliedFilterCount > 0 || searchInput.trim().length > 0

  return (
    <section
      aria-label="Your goals workspace"
      className="v3-panel min-w-0 rounded-[22px] border border-stroke p-4 md:p-5 xl:p-6"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2.5">
          <h2 className="text-[17px] font-bold tracking-[-0.03em] text-foreground md:text-[18px]">
            Your goals
          </h2>
          <Badge
            variant="outline"
            className="rounded-full border-stroke-strong bg-chip px-2.5 py-0.5 text-[11px] font-bold tabular-nums text-soft"
          >
            {filteredGoals.length}
          </Badge>
        </div>

        <div
          className="inline-flex self-start rounded-[12px] border border-stroke bg-background-alt p-1 sm:self-auto"
          role="group"
          aria-label="Goals layout view"
        >
          <button
            type="button"
            aria-pressed={viewMode === "grid"}
            onClick={() => onViewModeChange("grid")}
            className={cn(
              "inline-flex min-h-[34px] cursor-pointer items-center gap-1.5 rounded-[9px] px-2.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              viewMode === "grid"
                ? "bg-raised text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            <LayoutGrid className="size-3.5" aria-hidden />
            <span>Grid</span>
          </button>
          <button
            type="button"
            aria-pressed={viewMode === "list"}
            onClick={() => onViewModeChange("list")}
            className={cn(
              "inline-flex min-h-[34px] cursor-pointer items-center gap-1.5 rounded-[9px] px-2.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              viewMode === "list"
                ? "bg-raised text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            <List className="size-3.5" aria-hidden />
            <span>List</span>
          </button>
        </div>
      </div>

      <div className="mt-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0 overflow-x-auto pb-0.5 lg:pb-0">
          <SegmentedControl
            value={activeTab}
            onValueChange={onTabChange}
            options={tabOptions}
            ariaLabel="Filter goals by status"
            className="w-max min-w-full sm:w-auto sm:min-w-0"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-0 w-full flex-1 sm:w-[220px] sm:flex-initial">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
              aria-hidden
            />
            <Input
              type="search"
              value={searchInput}
              onChange={(event) => onSearchInputChange(event.target.value)}
              placeholder="Search goals or categories..."
              aria-label="Search goals"
              className="h-9 rounded-[11px] border-stroke-strong bg-card pl-8 pr-8 text-xs"
            />
            {searchInput ? (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => onSearchInputChange("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 cursor-pointer text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <X className="size-3.5" aria-hidden />
              </button>
            ) : null}
          </div>

          <Select
            value={sortBy}
            onValueChange={(value) => onSortChange(value as GoalSortBy)}
          >
            <SelectTrigger
              aria-label="Sort goals by"
              className="h-9 min-w-[140px] flex-1 rounded-[11px] border-stroke-strong bg-card text-xs font-medium sm:w-[155px] sm:flex-initial"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {SORT_OPTIONS.map((option) => (
                <SelectItem key={option} value={option} className="text-xs">
                  Sort: {GOAL_SORT_LABELS[option]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Button
            type="button"
            variant="outline"
            onClick={onOpenFilters}
            aria-label={`Filters${appliedFilterCount > 0 ? `, ${appliedFilterCount} active` : ""}`}
            className={cn(
              "relative h-9 rounded-[11px] border-stroke-strong bg-card px-3 text-xs font-semibold",
              appliedFilterCount > 0 &&
                "border-v3-accent/70 text-foreground",
            )}
          >
            <SlidersHorizontal className="mr-1.5 size-3.5" aria-hidden />
            <span>Filters</span>
            {appliedFilterCount > 0 ? (
              <span className="absolute -right-1.5 -top-1.5 grid size-5 place-items-center rounded-full bg-v3-accent text-[10px] font-extrabold text-[#072114] shadow-sm">
                {appliedFilterCount}
              </span>
            ) : null}
          </Button>
        </div>
      </div>

      {activeFilterChips.length > 0 ? (
        <div
          className="mt-3 flex flex-wrap items-center gap-1.5"
          aria-label="Active goal filters"
        >
          {activeFilterChips.map((chip) => (
            <Badge
              key={chip.key}
              variant="outline"
              className="gap-1.5 rounded-full border-stroke-strong bg-chip py-1 pl-2.5 pr-1.5 text-[11px]"
            >
              <span className="text-muted-foreground">{chip.categoryLabel}:</span>
              <span className="font-semibold text-foreground">
                {chip.valueLabel}
              </span>
              <button
                type="button"
                aria-label={`Remove ${chip.categoryLabel} filter`}
                onClick={() => onRemoveChip(chip.key)}
                className="grid size-4 cursor-pointer place-items-center rounded-full text-muted-foreground hover:bg-hover hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <X className="size-3" aria-hidden />
              </button>
            </Badge>
          ))}
          <button
            type="button"
            onClick={onResetAllFilters}
            className="ml-1 cursor-pointer text-[11px] font-semibold text-v3-accent underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Clear all
          </button>
        </div>
      ) : null}

      <div className="mt-4">
        {isLoading ? (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 2xl:grid-cols-3">
            {Array.from({ length: 3 }).map((_, index) => (
              <div
                key={index}
                className="rounded-[20px] border border-stroke bg-card p-5"
              >
                <div className="flex items-center gap-3">
                  <Skeleton className="size-10 rounded-[13px]" />
                  <div className="flex-1 space-y-2">
                    <Skeleton className="h-4 w-36" />
                    <Skeleton className="h-3 w-24" />
                  </div>
                </div>
                <Skeleton className="mt-5 h-6 w-32" />
                <Skeleton className="mt-2.5 h-2 w-full rounded-full" />
                <Skeleton className="mt-4 h-9 w-full rounded-[11px]" />
              </div>
            ))}
          </div>
        ) : allGoalsCount === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-[18px] border border-dashed border-stroke-strong bg-card px-6 py-12 text-center">
            <span className="grid size-12 place-items-center rounded-[16px] border border-stroke bg-chip text-v3-accent">
              <Target className="size-6" aria-hidden />
            </span>
            <h3 className="mt-4 text-base font-bold tracking-[-0.02em] text-foreground">
              Set your first savings goal
            </h3>
            <p className="mt-1.5 max-w-md text-xs leading-relaxed text-muted-foreground">
              Track dedicated milestones with real posted savings contributions,
              multi-currency conversion accuracy, and optional monthly targets.
            </p>
            <Button
              type="button"
              onClick={onCreateGoal}
              className="v3-cta-primary mt-5 h-10 rounded-[12px] px-5 text-xs font-bold"
            >
              <Plus className="mr-1.5 size-4" aria-hidden />
              New goal
            </Button>
          </div>
        ) : filteredGoals.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-[18px] border border-dashed border-stroke-strong bg-card px-6 py-10 text-center">
            <h3 className="text-sm font-bold text-foreground">
              {hasFiltersOrSearch
                ? "No goals match your active search or filters"
                : activeTab === "active" && tabCounts.archived > 0
                  ? "No active goals — you have archived goals"
                  : `No ${activeTab === "all" ? "" : activeTab} goals right now`}
            </h3>
            <p className="mt-1.5 max-w-md text-xs text-muted-foreground">
              {hasFiltersOrSearch
                ? "Try adjusting your search query or clearing applied filters."
                : activeTab === "active" && tabCounts.archived > 0
                  ? "Switch to the Archived tab to restore one, or start a new goal."
                  : "Create a new savings goal or switch status tabs to review others."}
            </p>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              {hasFiltersOrSearch ? (
                <Button
                  type="button"
                  variant="outline"
                  onClick={onResetAllFilters}
                  className="h-9 rounded-[11px] border-stroke-strong px-4 text-xs font-semibold"
                >
                  Reset filters
                </Button>
              ) : activeTab === "active" && tabCounts.archived > 0 ? (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => onTabChange("archived")}
                  className="h-9 rounded-[11px] border-stroke-strong px-4 text-xs font-semibold"
                >
                  View archived ({tabCounts.archived})
                </Button>
              ) : null}
              <Button
                type="button"
                onClick={onCreateGoal}
                className="v3-cta-primary h-9 rounded-[11px] px-4 text-xs font-bold"
              >
                <Plus className="mr-1.5 size-3.5" aria-hidden />
                New goal
              </Button>
            </div>
          </div>
        ) : viewMode === "list" ? (
          <GoalListView
            goals={filteredGoals}
            onInspect={onInspectGoal}
            onEdit={onEditGoal}
            onAddSavings={onAddSavings}
            onArchiveOrRestore={onArchiveOrRestoreGoal}
          />
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 2xl:grid-cols-3">
            {filteredGoals.map((goal) => (
              <GoalCard
                key={goal.public_id}
                goal={goal}
                onInspect={onInspectGoal}
                onEdit={onEditGoal}
                onAddSavings={onAddSavings}
                onArchiveOrRestore={onArchiveOrRestoreGoal}
                onNavigateTransactions={onNavigateTransactions}
                transactionsUrl={buildTransactionsUrl(goal)}
              />
            ))}
          </div>
        )}
      </div>
    </section>
  )
}
