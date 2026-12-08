import type { GoalListItem, GoalPriority } from "@/types/goal"
import type {
  GoalFilterChip,
  GoalFiltersState,
  GoalHealthFilter,
  GoalSortBy,
  GoalStatusTab,
} from "../types"
import { GOAL_PRIORITY_LABELS } from "./goalsPresentation"

const PRIORITY_SORT_WEIGHT: Record<GoalPriority, number> = {
  high: 0,
  medium: 1,
  low: 2,
}

export const GOAL_SORT_LABELS: Record<GoalSortBy, string> = {
  priority: "Priority",
  completion: "Progress %",
  target_date: "Target date",
  remaining: "Remaining amount",
  name: "Name",
}

export const GOAL_HEALTH_FILTER_LABELS: Record<GoalHealthFilter, string> = {
  all: "All health states",
  on_track: "On track",
  needs_attention: "Needs attention",
  not_started: "Not started",
  overdue: "Overdue",
  completed: "Completed",
  archived: "Archived",
}

export const computeGoalTabCounts = (
  goals: readonly GoalListItem[],
): Record<GoalStatusTab, number> => {
  let active = 0
  let completed = 0
  let archived = 0

  for (const goal of goals) {
    if (goal.status === "archived") {
      archived += 1
    } else if (goal.is_completed) {
      active += 1
      completed += 1
    } else {
      active += 1
    }
  }

  return {
    active,
    completed,
    archived,
    all: goals.length,
  }
}

export const matchesGoalStatusTab = (
  goal: GoalListItem,
  tab: GoalStatusTab,
): boolean => {
  if (tab === "all") return true
  if (tab === "archived") return goal.status === "archived"
  if (tab === "completed") return goal.status === "active" && goal.is_completed
  return goal.status === "active"
}

export const matchesGoalHealthFilter = (
  goal: GoalListItem,
  healthFilter: GoalHealthFilter,
): boolean => {
  if (healthFilter === "all") return true
  if (healthFilter === "overdue") return goal.status === "active" && goal.is_overdue
  return goal.health_status === healthFilter
}

export const matchesGoalFilters = (
  goal: GoalListItem,
  tab: GoalStatusTab,
  searchQuery: string,
  filters: GoalFiltersState,
): boolean => {
  if (!matchesGoalStatusTab(goal, tab)) return false

  if (filters.priority !== "all" && goal.priority !== filters.priority) {
    return false
  }

  if (!matchesGoalHealthFilter(goal, filters.health)) {
    return false
  }

  if (filters.categoryId) {
    const expectedCategoryId = Number(filters.categoryId)
    if (Number.isFinite(expectedCategoryId) && goal.category_id !== expectedCategoryId) {
      return false
    }
  }

  if (filters.onlyAttributionWarnings && goal.attribution_warning === null) {
    return false
  }

  const trimmedQuery = searchQuery.trim().toLowerCase()
  if (trimmedQuery) {
    const nameMatches = goal.name.toLowerCase().includes(trimmedQuery)
    const categoryMatches =
      goal.category?.name.toLowerCase().includes(trimmedQuery) ?? false
    const currencyMatches = goal.target_currency.toLowerCase().includes(trimmedQuery)
    if (!nameMatches && !categoryMatches && !currencyMatches) {
      return false
    }
  }

  return true
}

export const compareGoals = (
  left: GoalListItem,
  right: GoalListItem,
  sortBy: GoalSortBy,
): number => {
  switch (sortBy) {
    case "priority": {
      if (left.status !== right.status) {
        return left.status === "active" ? -1 : 1
      }
      const priorityDiff =
        PRIORITY_SORT_WEIGHT[left.priority] - PRIORITY_SORT_WEIGHT[right.priority]
      if (priorityDiff !== 0) return priorityDiff
      if (left.is_overdue !== right.is_overdue) return left.is_overdue ? -1 : 1
      return right.completion_percent - left.completion_percent || left.name.localeCompare(right.name)
    }
    case "completion": {
      const pctDiff = right.completion_percent - left.completion_percent
      if (pctDiff !== 0) return pctDiff
      return left.name.localeCompare(right.name)
    }
    case "target_date": {
      if (left.end_date && right.end_date) {
        const diff = left.end_date.localeCompare(right.end_date)
        if (diff !== 0) return diff
      } else if (left.end_date || right.end_date) {
        return left.end_date ? -1 : 1
      }
      return left.name.localeCompare(right.name)
    }
    case "remaining": {
      const remDiff = right.remaining_minor - left.remaining_minor
      if (remDiff !== 0) return remDiff
      return left.name.localeCompare(right.name)
    }
    case "name":
    default:
      return left.name.localeCompare(right.name)
  }
}

export const filterAndSortGoals = (
  goals: readonly GoalListItem[],
  options: {
    tab: GoalStatusTab
    searchQuery: string
    filters: GoalFiltersState
    sortBy: GoalSortBy
  },
): GoalListItem[] => {
  return goals
    .filter((goal) =>
      matchesGoalFilters(goal, options.tab, options.searchQuery, options.filters),
    )
    .sort((left, right) => compareGoals(left, right, options.sortBy))
}

export const getGoalAppliedFilterCount = (filters: GoalFiltersState): number => {
  let count = 0
  if (filters.priority !== "all") count += 1
  if (filters.health !== "all") count += 1
  if (filters.categoryId) count += 1
  if (filters.onlyAttributionWarnings) count += 1
  return count
}

export const buildGoalFilterChips = (
  filters: GoalFiltersState,
  searchQuery: string,
  goals: readonly GoalListItem[],
): GoalFilterChip[] => {
  const chips: GoalFilterChip[] = []

  if (filters.priority !== "all") {
    chips.push({
      key: "priority",
      categoryLabel: "Priority",
      valueLabel: GOAL_PRIORITY_LABELS[filters.priority],
    })
  }

  if (filters.health !== "all") {
    chips.push({
      key: "health",
      categoryLabel: "Health",
      valueLabel: GOAL_HEALTH_FILTER_LABELS[filters.health],
    })
  }

  if (filters.categoryId) {
    const matched = goals.find((g) => String(g.category_id) === filters.categoryId)
    chips.push({
      key: "categoryId",
      categoryLabel: "Category",
      valueLabel: matched?.category?.name || `#${filters.categoryId}`,
    })
  }

  if (filters.onlyAttributionWarnings) {
    chips.push({
      key: "onlyAttributionWarnings",
      categoryLabel: "Attribution",
      valueLabel: "Warnings only",
    })
  }

  if (searchQuery.trim()) {
    chips.push({
      key: "search",
      categoryLabel: "Search",
      valueLabel: searchQuery.trim(),
    })
  }

  return chips
}
