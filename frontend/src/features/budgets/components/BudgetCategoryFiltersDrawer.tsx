import { type FormEvent, useState } from "react"
import { Check, Info, RotateCcw, X } from "lucide-react"
import { useMediaQuery } from "@/hooks/useMediaQuery"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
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
  SheetTitle,
} from "@/components/ui/sheet"
import type { BudgetHealthFilter, BudgetSortOption } from "../types"
import { BUDGET_HEALTH_FILTER_LABELS, BUDGET_SORT_LABELS } from "../utils"

const HEALTH_OPTIONS: BudgetHealthFilter[] = [
  "all",
  "attention",
  "near",
  "over",
  "met",
]

const SORT_OPTIONS: BudgetSortOption[] = [
  "category",
  "utilization",
  "planned",
  "actual",
  "remaining",
]

type BudgetCategoryFiltersDrawerProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  appliedHealthFilter: BudgetHealthFilter
  appliedSortBy: BudgetSortOption
  onApply: (nextHealth: BudgetHealthFilter, nextSort: BudgetSortOption) => void
}

export const BudgetCategoryFiltersDrawer = ({
  open,
  onOpenChange,
  appliedHealthFilter,
  appliedSortBy,
  onApply,
}: BudgetCategoryFiltersDrawerProps) => {
  const isCompactViewport = useMediaQuery("(max-width: 767px)")
  const [draftHealth, setDraftHealth] = useState<BudgetHealthFilter>(appliedHealthFilter)
  const [draftSort, setDraftSort] = useState<BudgetSortOption>(appliedSortBy)

  const handleClearDraft = () => {
    setDraftHealth("all")
    setDraftSort("category")
  }

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    onApply(draftHealth, draftSort)
    onOpenChange(false)
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        id="budget-filters-sheet"
        side={isCompactViewport ? "bottom" : "right"}
        showCloseButton={false}
        className={cn(
          "v3-filter-drawer flex flex-col gap-0 overflow-hidden p-0 text-foreground",
          isCompactViewport
            ? "h-[min(88dvh,640px)] max-h-[88dvh] rounded-t-[26px] border-x-0 border-b-0 border-t"
            : "h-full w-full border-l sm:max-w-[400px]",
        )}
      >
        <div
          className={cn(
            "shrink-0 border-b border-stroke px-5 pb-4",
            isCompactViewport ? "pt-2.5" : "pt-5",
          )}
        >
          {isCompactViewport ? (
            <div
              className="mx-auto mb-3 h-1 w-[38px] rounded-full bg-stroke-strong"
              aria-hidden
            />
          ) : null}

          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <SheetTitle className="text-[17px] font-bold tracking-[-0.025em] text-foreground">
                Refine budgets
              </SheetTitle>
              <SheetDescription className="mt-0.5 text-[11px] leading-snug text-muted-foreground">
                Spot categories that need attention.
              </SheetDescription>
            </div>
            <Button
              type="button"
              variant="outline"
              size="icon"
              onClick={() => onOpenChange(false)}
              aria-label="Close budget filters"
              className="size-[34px] shrink-0 rounded-full border-stroke bg-chip text-foreground hover:border-stroke-strong hover:bg-raised"
            >
              <X className="size-4" aria-hidden />
            </Button>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
          <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
            <section className="space-y-3" aria-labelledby="budget-health-heading">
              <h3
                id="budget-health-heading"
                className="text-[10px] font-bold uppercase tracking-[0.07em] text-muted-foreground"
              >
                Budget health
              </h3>

              <div className="flex flex-wrap gap-2">
                {HEALTH_OPTIONS.map((option) => {
                  const isActive = draftHealth === option
                  return (
                    <button
                      key={option}
                      type="button"
                      aria-pressed={isActive}
                      onClick={() => setDraftHealth(option)}
                      className={cn(
                        "min-h-[38px] rounded-[11px] border px-3 py-2 text-[11px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        isActive
                          ? "border-v3-accent bg-chip text-v3-accent"
                          : "border-stroke-strong bg-background-alt text-soft hover:bg-raised hover:text-foreground",
                      )}
                    >
                      {BUDGET_HEALTH_FILTER_LABELS[option]}
                    </button>
                  )
                })}
              </div>

              <p className="text-[11px] leading-relaxed text-muted-foreground">
                Near limit means 85%–100% used. Over budget is more than 100% of an expense limit.
              </p>
            </section>

            <section className="space-y-2" aria-labelledby="budget-sort-heading">
              <label
                id="budget-sort-heading"
                htmlFor="budget-filter-sort"
                className="block text-[10px] font-bold uppercase tracking-[0.07em] text-muted-foreground"
              >
                Sort categories
              </label>
              <Select
                surface="v4"
                value={draftSort}
                onValueChange={(value) => setDraftSort(value as BudgetSortOption)}
              >
                <SelectTrigger id="budget-filter-sort">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {SORT_OPTIONS.map((option) => (
                    <SelectItem key={option} value={option}>
                      {BUDGET_SORT_LABELS[option]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </section>

            <div className="flex items-start gap-2.5 rounded-[13px] border border-stroke bg-chip p-[13px] text-[11px] leading-relaxed text-soft">
              <Info className="mt-0.5 size-3.5 shrink-0 text-v3-accent" aria-hidden />
              <p>
                <strong className="font-semibold text-foreground">
                  Income and savings are targets, not spending limits.
                </strong>{" "}
                Reaching 100% of those targets is a positive outcome.
              </p>
            </div>
          </div>

          <div
            className={cn(
              "shrink-0 border-t border-stroke bg-glass-strong px-5 pt-3.5 backdrop-blur-md",
              isCompactViewport ? "pb-[max(1rem,env(safe-area-inset-bottom))]" : "pb-4",
            )}
          >
            <div className="flex items-center gap-2.5">
              <Button
                type="button"
                variant="outline"
                onClick={handleClearDraft}
                className="h-10 flex-1 rounded-[12px] border-stroke-strong bg-chip text-xs font-semibold text-soft hover:bg-raised hover:text-foreground"
              >
                <RotateCcw className="size-3.5" aria-hidden />
                Clear filters
              </Button>
              <Button
                type="submit"
                className="v3-cta-primary h-10 flex-[1.35] rounded-[12px] text-xs font-bold"
              >
                <Check className="size-3.5" aria-hidden />
                Apply filters
              </Button>
            </div>
          </div>
        </form>
      </SheetContent>
    </Sheet>
  )
}
