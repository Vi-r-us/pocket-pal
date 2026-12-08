import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import { useMediaQuery } from "@/hooks/useMediaQuery"
import { cn } from "@/lib/utils"
import type { GoalListItem, GoalPriority } from "@/types/goal"
import {
  DEFAULT_GOAL_FILTERS,
  type GoalFiltersState,
  type GoalHealthFilter,
} from "../types"
import { GOAL_HEALTH_FILTER_LABELS } from "../utils/goalsFilters"
import { GOAL_PRIORITY_LABELS } from "../utils/goalsPresentation"

type GoalsFiltersSheetProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  appliedFilters: GoalFiltersState
  goals: readonly GoalListItem[]
  onApply: (nextFilters: GoalFiltersState) => void
}

const PRIORITY_OPTIONS: ReadonlyArray<"all" | GoalPriority> = [
  "all",
  "high",
  "medium",
  "low",
]

const HEALTH_OPTIONS: ReadonlyArray<GoalHealthFilter> = [
  "all",
  "on_track",
  "needs_attention",
  "not_started",
  "overdue",
  "completed",
  "archived",
]

export const GoalsFiltersSheet = ({
  open,
  onOpenChange,
  appliedFilters,
  goals,
  onApply,
}: GoalsFiltersSheetProps) => {
  const isMobile = useMediaQuery("(max-width: 767px)")
  const [draft, setDraft] = useState<GoalFiltersState>(appliedFilters)

  const categoryChoices = Array.from(
    new Map(
      goals
        .filter((goal) => goal.category != null)
        .map((goal) => [goal.category!.category_id, goal.category!]),
    ).values(),
  ).sort((left, right) => left.name.localeCompare(right.name))

  const handleApply = () => {
    onApply(draft)
    onOpenChange(false)
  }

  const handleReset = () => {
    onApply(DEFAULT_GOAL_FILTERS)
    onOpenChange(false)
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side={isMobile ? "bottom" : "right"}
        className={cn(
          "v3-filter-drawer flex flex-col gap-0 border-stroke-strong bg-transparent p-0 text-foreground",
          isMobile
            ? "max-h-[88dvh] rounded-t-[28px] rounded-b-none border-x-0 border-b-0"
            : "w-full sm:max-w-[400px]",
        )}
      >
        <SheetHeader className="shrink-0 border-b border-stroke px-6 py-4 text-left">
          {isMobile ? (
            <div
              className="mx-auto mb-2 h-1 w-[38px] rounded-full bg-stroke-strong"
              aria-hidden
            />
          ) : null}
          <SheetTitle className="text-base font-bold tracking-[-0.02em] text-foreground">
            Filter goals
          </SheetTitle>
          <SheetDescription className="text-xs text-muted-foreground">
            Narrow goals by priority, pace health, linked savings category, or
            attribution diagnostics.
          </SheetDescription>
        </SheetHeader>

        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
          <div className="space-y-2">
            <Label className="text-xs font-bold text-soft">Priority</Label>
            <div
              className="grid grid-cols-4 gap-1.5"
              role="group"
              aria-label="Filter by priority"
            >
              {PRIORITY_OPTIONS.map((option) => {
                const isSelected = draft.priority === option
                return (
                  <button
                    key={option}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() =>
                      setDraft((current) => ({ ...current, priority: option }))
                    }
                    className={cn(
                      "min-h-[38px] cursor-pointer rounded-[11px] border px-2 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      isSelected
                        ? "border-v3-accent bg-[color-mix(in_srgb,var(--v3-accent)_16%,transparent)] text-foreground"
                        : "border-stroke bg-card text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {option === "all" ? "All" : GOAL_PRIORITY_LABELS[option]}
                  </button>
                )
              })}
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="goal-filter-health" className="text-xs font-bold text-soft">
              Health state
            </Label>
            <Select
              value={draft.health}
              onValueChange={(value) =>
                setDraft((current) => ({
                  ...current,
                  health: value as GoalHealthFilter,
                }))
              }
            >
              <SelectTrigger
                id="goal-filter-health"
                className="h-10 rounded-[12px] border-stroke-strong bg-card text-xs"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {HEALTH_OPTIONS.map((option) => (
                  <SelectItem key={option} value={option} className="text-xs">
                    {GOAL_HEALTH_FILTER_LABELS[option]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label htmlFor="goal-filter-category" className="text-xs font-bold text-soft">
              Linked category
            </Label>
            <Select
              value={draft.categoryId || "__all__"}
              onValueChange={(value) =>
                setDraft((current) => ({
                  ...current,
                  categoryId: value === "__all__" ? "" : value,
                }))
              }
            >
              <SelectTrigger
                id="goal-filter-category"
                className="h-10 rounded-[12px] border-stroke-strong bg-card text-xs"
              >
                <SelectValue placeholder="All categories" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__all__" className="text-xs">
                  All categories
                </SelectItem>
                {categoryChoices.map((category) => (
                  <SelectItem
                    key={category.category_id}
                    value={String(category.category_id)}
                    className="text-xs"
                  >
                    {category.name}
                    {category.is_active === false ? " (Inactive)" : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="flex items-start gap-3 rounded-[14px] border border-stroke bg-card p-3.5">
            <Checkbox
              id="goal-filter-warnings"
              checked={draft.onlyAttributionWarnings}
              onCheckedChange={(checked) =>
                setDraft((current) => ({
                  ...current,
                  onlyAttributionWarnings: Boolean(checked),
                }))
              }
              className="mt-0.5"
            />
            <div className="space-y-1">
              <Label
                htmlFor="goal-filter-warnings"
                className="cursor-pointer text-xs font-bold text-foreground"
              >
                Only attribution warnings
              </Label>
              <p className="text-[11px] leading-relaxed text-muted-foreground">
                Focus on goals with legacy shared, system, or missing savings
                categories.
              </p>
            </div>
          </div>
        </div>

        <SheetFooter className="shrink-0 flex-row items-center justify-between gap-2 border-t border-stroke px-6 py-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <Button
            type="button"
            variant="ghost"
            onClick={handleReset}
            className="h-10 rounded-[12px] px-3 text-xs font-semibold text-soft"
          >
            Reset
          </Button>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              className="h-10 rounded-[12px] border-stroke-strong px-4 text-xs font-semibold"
            >
              Cancel
            </Button>
            <Button
              type="button"
              onClick={handleApply}
              className="v3-cta-primary h-10 rounded-[12px] px-5 text-xs font-bold"
            >
              Apply filters
            </Button>
          </div>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  )
}
