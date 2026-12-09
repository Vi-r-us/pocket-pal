import type { GoalPriority } from "@/types/goal"

export type GoalStatusTab = "active" | "completed" | "archived" | "all"

export type GoalViewMode = "grid" | "list"

export type GoalSortBy =
  | "priority"
  | "completion"
  | "target_date"
  | "remaining"
  | "name"

export type GoalHealthFilter =
  | "all"
  | "on_track"
  | "needs_attention"
  | "not_started"
  | "overdue"
  | "completed"
  | "archived"

export type GoalFiltersState = {
  priority: "all" | GoalPriority
  health: GoalHealthFilter
  categoryId: string
  onlyAttributionWarnings: boolean
}

export const DEFAULT_GOAL_FILTERS: GoalFiltersState = {
  priority: "all",
  health: "all",
  categoryId: "",
  onlyAttributionWarnings: false,
}

export type GoalFilterChipKey =
  | "priority"
  | "health"
  | "categoryId"
  | "onlyAttributionWarnings"
  | "search"

export type GoalFilterChip = {
  key: GoalFilterChipKey
  categoryLabel: string
  valueLabel: string
}
