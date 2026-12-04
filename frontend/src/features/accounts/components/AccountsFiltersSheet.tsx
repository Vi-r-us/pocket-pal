import { type FormEvent, useState } from "react"
import { Check, Info, RotateCcw, X } from "lucide-react"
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
  SheetTitle,
} from "@/components/ui/sheet"
import { useMediaQuery } from "@/hooks/useMediaQuery"
import { cn } from "@/lib/utils"
import {
  DEFAULT_ACCOUNT_FILTERS,
  type AccountFiltersState,
  type AccountGroupBy,
  type AccountSortOption,
  type AccountStatusFilter,
} from "../types"
import { ACCOUNT_GROUP_LABELS, ACCOUNT_SORT_LABELS } from "../utils/portfolio"

type AccountsFiltersSheetProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  appliedFilters: AccountFiltersState
  onApplyFilters: (nextFilters: AccountFiltersState) => void
}

const STATUS_OPTIONS: ReadonlyArray<{ value: AccountStatusFilter; label: string }> = [
  { value: "active", label: "Active only" },
  { value: "all", label: "All accounts" },
  { value: "inactive", label: "Inactive only" },
]

const SORT_OPTIONS: readonly AccountSortOption[] = [
  "display_order",
  "name",
  "balance_desc",
  "balance_asc",
  "updated_desc",
]

const GROUP_OPTIONS: readonly AccountGroupBy[] = ["none", "type", "institution"]

export const AccountsFiltersSheet = ({
  open,
  onOpenChange,
  appliedFilters,
  onApplyFilters,
}: AccountsFiltersSheetProps) => {
  const isCompactViewport = useMediaQuery("(max-width: 767px)")
  const [draftFilters, setDraftFilters] = useState<AccountFiltersState>(appliedFilters)

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    onApplyFilters(draftFilters)
    onOpenChange(false)
  }

  const handleClearDrawerFilters = () => {
    setDraftFilters(DEFAULT_ACCOUNT_FILTERS)
    onApplyFilters(DEFAULT_ACCOUNT_FILTERS)
    onOpenChange(false)
  }

  const headerControls = (
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <SheetTitle className="text-[19px] font-bold leading-tight tracking-[-0.045em] text-foreground">
          Refine accounts
        </SheetTitle>
        <SheetDescription className="mt-1 text-xs text-muted-foreground">
          Filter, sort, and group your account portfolio across all matching records.
        </SheetDescription>
      </div>
      <Button
        type="button"
        variant="outline"
        size="icon-sm"
        onClick={() => onOpenChange(false)}
        aria-label="Close filters"
        className="size-9 shrink-0 rounded-[11px] border-stroke-strong bg-background-alt text-soft hover:bg-raised hover:text-foreground"
      >
        <X className="size-4" aria-hidden />
      </Button>
    </div>
  )

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side={isCompactViewport ? "bottom" : "right"}
        showCloseButton={false}
        className={cn(
          "v3-filter-drawer flex flex-col gap-0 border-stroke-strong bg-transparent p-0 text-foreground shadow-2xl",
          isCompactViewport
            ? "h-[91dvh] max-h-[91dvh] rounded-b-none rounded-t-[26px] border-x-0 border-b-0"
            : "inset-y-0 h-full w-full sm:max-w-[380px] xl:max-w-[427px]",
        )}
      >
        <div className="border-b border-stroke px-6 pb-4 pt-4 md:pt-6">
          {isCompactViewport ? (
            <div
              className="mx-auto mb-3.5 h-[5px] w-[37px] rounded-full bg-stroke-strong"
              aria-hidden
            />
          ) : null}
          {headerControls}
        </div>

        <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
          <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
            <div className="space-y-2">
              <Label
                htmlFor="accounts-filter-status"
                className="text-xs font-semibold text-soft"
              >
                Account status
              </Label>
              <Select
                value={draftFilters.status}
                onValueChange={(value) =>
                  setDraftFilters((prev) => ({
                    ...prev,
                    status: value as AccountStatusFilter,
                  }))
                }
              >
                <SelectTrigger
                  id="accounts-filter-status"
                  className="h-11 rounded-[12px] border-stroke-strong bg-background-alt text-sm"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {STATUS_OPTIONS.map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label
                htmlFor="accounts-filter-sort"
                className="text-xs font-semibold text-soft"
              >
                Sort by
              </Label>
              <Select
                value={draftFilters.sort}
                onValueChange={(value) =>
                  setDraftFilters((prev) => ({
                    ...prev,
                    sort: value as AccountSortOption,
                  }))
                }
              >
                <SelectTrigger
                  id="accounts-filter-sort"
                  className="h-11 rounded-[12px] border-stroke-strong bg-background-alt text-sm"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {SORT_OPTIONS.map((option) => (
                    <SelectItem key={option} value={option}>
                      {ACCOUNT_SORT_LABELS[option]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label
                htmlFor="accounts-filter-group"
                className="text-xs font-semibold text-soft"
              >
                Group accounts by
              </Label>
              <Select
                value={draftFilters.groupBy}
                onValueChange={(value) =>
                  setDraftFilters((prev) => ({
                    ...prev,
                    groupBy: value as AccountGroupBy,
                  }))
                }
              >
                <SelectTrigger
                  id="accounts-filter-group"
                  className="h-11 rounded-[12px] border-stroke-strong bg-background-alt text-sm"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {GROUP_OPTIONS.map((option) => (
                    <SelectItem key={option} value={option}>
                      {ACCOUNT_GROUP_LABELS[option]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="rounded-[15px] border border-stroke bg-background-alt p-3.5">
              <label
                htmlFor="accounts-filter-net-worth"
                className="flex cursor-pointer items-start gap-3"
              >
                <Checkbox
                  id="accounts-filter-net-worth"
                  checked={draftFilters.includedInNetWorthOnly}
                  onCheckedChange={(checked) =>
                    setDraftFilters((prev) => ({
                      ...prev,
                      includedInNetWorthOnly: checked === true,
                    }))
                  }
                  className="mt-0.5"
                />
                <span className="min-w-0 space-y-1 text-xs">
                  <span className="block font-semibold text-foreground">
                    Only accounts included in net worth
                  </span>
                  <span className="block text-[11px] leading-relaxed text-muted-foreground">
                    Filters list items only; Overview tracked-assets totals remain
                    unfiltered.
                  </span>
                </span>
              </label>
            </div>

            <div className="flex items-start gap-2.5 rounded-[14px] border border-stroke-strong bg-chip px-3.5 py-3 text-[11px] leading-relaxed text-soft">
              <Info className="mt-0.5 size-4 shrink-0 text-v3-accent" aria-hidden />
              <p>
                Grouping processes the full matching portfolio. Tracked-asset totals
                remain separated from credit liabilities and mixed currencies.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 border-t border-stroke bg-background/70 px-6 pb-[max(1rem,env(safe-area-inset-bottom))] pt-4">
            <Button
              type="button"
              variant="outline"
              onClick={handleClearDrawerFilters}
              className="h-11 flex-1 gap-1.5 rounded-[12px] border-stroke-strong bg-background-alt text-xs font-bold text-soft hover:bg-raised hover:text-foreground"
            >
              <RotateCcw className="size-3.5" aria-hidden />
              Clear filters
            </Button>
            <Button
              type="submit"
              className="v3-cta-primary h-11 flex-1 gap-1.5 rounded-[12px] text-xs font-bold"
            >
              <Check className="size-3.5" aria-hidden />
              Apply filters
            </Button>
          </div>
        </form>
      </SheetContent>
    </Sheet>
  )
}
