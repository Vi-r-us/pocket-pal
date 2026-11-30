import { useState } from "react"
import { CalendarRange, ChevronDown, ChevronLeft, ChevronRight, LayoutGrid, X } from "lucide-react"
import { useMediaQuery } from "@/hooks/useMediaQuery"
import {
  formatPeriodTriggerLabel,
  validateCustomPeriod,
} from "@/features/transactions/utils/periodAndFilters"
import { getCurrentYyyyMm } from "@/lib/month"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet"
import type { TransactionPeriodFilter, TransactionPeriodMode } from "@/types/transaction"

const MONTH_ABBREVIATIONS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const

const PERIOD_MODE_OPTIONS: Array<{ value: TransactionPeriodMode; label: string }> = [
  { value: "all", label: "All time" },
  { value: "month", label: "Month" },
  { value: "custom", label: "Custom" },
]

const MIN_YEAR = 1970
const MAX_YEAR = 2100

type PeriodDraftState = {
  mode: TransactionPeriodMode
  year: number
  dateFrom: string
  dateTo: string
  error: string
}

const buildDraftFromPeriod = (period: TransactionPeriodFilter): PeriodDraftState => {
  const currentYear = Math.floor(getCurrentYyyyMm() / 100)

  if (period.mode === "month") {
    return {
      mode: "month",
      year: Math.floor(period.yyyyMm / 100),
      dateFrom: "",
      dateTo: "",
      error: "",
    }
  }

  if (period.mode === "custom") {
    const parsedFromYear = Number(period.dateFrom.slice(0, 4))
    const fallbackYear =
      Number.isInteger(parsedFromYear) && parsedFromYear >= MIN_YEAR && parsedFromYear <= MAX_YEAR
        ? parsedFromYear
        : currentYear

    return {
      mode: "custom",
      year: fallbackYear,
      dateFrom: period.dateFrom,
      dateTo: period.dateTo,
      error: "",
    }
  }

  return {
    mode: "month",
    year: currentYear,
    dateFrom: "",
    dateTo: "",
    error: "",
  }
}

type TransactionsPeriodControlProps = {
  period: TransactionPeriodFilter
  onPeriodChange: (nextPeriod: TransactionPeriodFilter) => void
}

export const TransactionsPeriodControl = ({
  period,
  onPeriodChange,
}: TransactionsPeriodControlProps) => {
  const isCompactViewport = useMediaQuery("(max-width: 767px)")
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState<PeriodDraftState>(() => buildDraftFromPeriod(period))

  const triggerLabel = formatPeriodTriggerLabel(period)
  const activeYyyyMm = period.mode === "month" ? period.yyyyMm : null

  const handleOpenChange = (nextOpen: boolean) => {
    if (nextOpen) {
      setDraft(buildDraftFromPeriod(period))
    }
    setOpen(nextOpen)
  }

  const handleModeSwitch = (nextMode: TransactionPeriodMode) => {
    setDraft((prev) => ({
      ...prev,
      mode: nextMode,
      error: "",
    }))
  }

  const handleYearStep = (delta: number) => {
    setDraft((prev) => ({
      ...prev,
      year: Math.min(MAX_YEAR, Math.max(MIN_YEAR, prev.year + delta)),
    }))
  }

  const handleChooseMonth = (monthOneIndexed: number) => {
    const yyyyMm = draft.year * 100 + monthOneIndexed
    onPeriodChange({ mode: "month", yyyyMm })
    setOpen(false)
  }

  const handleApplyAllTime = () => {
    onPeriodChange({ mode: "all" })
    setOpen(false)
  }

  const handleApplyCustomRange = () => {
    const validationError = validateCustomPeriod(draft.dateFrom, draft.dateTo)
    if (validationError) {
      setDraft((prev) => ({ ...prev, error: validationError }))
      return
    }

    onPeriodChange({
      mode: "custom",
      dateFrom: draft.dateFrom.trim(),
      dateTo: draft.dateTo.trim(),
    })
    setOpen(false)
  }

  const triggerButton = (
    <Button
      type="button"
      variant="outline"
      className={cn(
        "h-[39px] min-w-[116px] max-w-[196px] justify-between gap-2 rounded-[13px] border-stroke-strong bg-glass px-3 text-xs font-semibold text-soft shadow-none transition-colors hover:bg-raised hover:text-foreground md:h-[41px] md:min-w-[139px] md:max-w-[232px] md:px-[13px]",
      )}
    >
      <span className="inline-flex min-w-0 items-center gap-2">
        <LayoutGrid className="size-3.5 shrink-0 opacity-85" aria-hidden />
        <span className="sr-only">Reporting period: </span>
        <span className="truncate">{triggerLabel}</span>
      </span>
      <ChevronDown
        className={cn(
          "size-3.5 shrink-0 opacity-70 transition-transform duration-fast",
          open ? "rotate-180" : "",
        )}
        aria-hidden
      />
    </Button>
  )

  const pickerBody = (
    <>
      <div
        role="tablist"
        aria-label="Reporting period mode"
        className="mb-3 grid grid-cols-3 gap-0.5 rounded-[12px] border border-stroke bg-background-alt p-[3px]"
      >
        {PERIOD_MODE_OPTIONS.map((option) => {
          const isSelected = draft.mode === option.value
          return (
            <button
              key={option.value}
              type="button"
              role="tab"
              aria-selected={isSelected}
              onClick={() => handleModeSwitch(option.value)}
              className={cn(
                "rounded-[9px] px-2.5 py-2 text-[11px] font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                isCompactViewport ? "min-h-[38px]" : "",
                isSelected
                  ? "bg-raised text-foreground shadow-[0_1px_5px_rgba(0,0,0,0.14),inset_0_1px_rgba(255,255,255,0.08)]"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {option.label}
            </button>
          )
        })}
      </div>

      {draft.mode === "month" ? (
        <div>
          <div className="mb-2.5 flex items-center justify-between gap-2">
            <Button
              type="button"
              variant="outline"
              size="icon"
              onClick={() => handleYearStep(-1)}
              disabled={draft.year <= MIN_YEAR}
              aria-label="Previous year"
              className={cn(
                "rounded-full border-stroke bg-raised text-foreground hover:border-stroke-strong hover:bg-chip",
                isCompactViewport ? "size-9" : "size-[34px]",
              )}
            >
              <ChevronLeft className="size-4" aria-hidden />
            </Button>
            <span
              className="text-sm font-bold tracking-[-0.02em] text-foreground tabular-nums"
              aria-live="polite"
            >
              {draft.year}
            </span>
            <Button
              type="button"
              variant="outline"
              size="icon"
              onClick={() => handleYearStep(1)}
              disabled={draft.year >= MAX_YEAR}
              aria-label="Next year"
              className={cn(
                "rounded-full border-stroke bg-raised text-foreground hover:border-stroke-strong hover:bg-chip",
                isCompactViewport ? "size-9" : "size-[34px]",
              )}
            >
              <ChevronRight className="size-4" aria-hidden />
            </Button>
          </div>

          <div
            role="grid"
            aria-label={`Months in ${draft.year}`}
            className="grid grid-cols-3 gap-1.5 sm:grid-cols-4"
          >
            {MONTH_ABBREVIATIONS.map((monthLabel, index) => {
              const monthNumber = index + 1
              const cellYyyyMm = draft.year * 100 + monthNumber
              const isActiveMonth = activeYyyyMm === cellYyyyMm
              return (
                <button
                  key={cellYyyyMm}
                  type="button"
                  onClick={() => handleChooseMonth(monthNumber)}
                  aria-pressed={isActiveMonth}
                  aria-label={`${monthLabel} ${draft.year}`}
                  className={cn(
                    "rounded-[11px] border text-center text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    isCompactViewport ? "min-h-[45px] py-2.5" : "min-h-[38px] py-2",
                    isActiveMonth
                      ? "border-transparent bg-v3-accent font-bold text-v3-accent-foreground shadow-[0_3px_12px_rgba(75,182,123,0.22)]"
                      : "border-transparent bg-chip font-semibold text-soft hover:border-stroke-strong hover:bg-raised hover:text-foreground",
                  )}
                >
                  {monthLabel}
                </button>
              )
            })}
          </div>
          <p className="mt-2.5 text-[10px] leading-snug text-muted-foreground">
            Pick any month or use the arrows to move between years.
          </p>
        </div>
      ) : null}

      {draft.mode === "custom" ? (
        <div className="space-y-2.5 pt-0.5">
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <label className="block space-y-1.5">
              <span className="block text-[10px] font-bold uppercase tracking-[0.06em] text-muted-foreground">
                From
              </span>
              <Input
                type="date"
                value={draft.dateFrom}
                onChange={(event) => {
                  const nextValue = event.target.value
                  setDraft((prev) => ({
                    ...prev,
                    dateFrom: nextValue,
                    error: "",
                  }))
                }}
                className={cn(
                  "v3-date-input rounded-[11px] border-stroke bg-raised px-2.5 text-xs text-foreground focus-visible:border-v3-accent",
                  isCompactViewport ? "h-[43px]" : "h-[38px]",
                )}
              />
            </label>

            <label className="block space-y-1.5">
              <span className="block text-[10px] font-bold uppercase tracking-[0.06em] text-muted-foreground">
                To
              </span>
              <Input
                type="date"
                value={draft.dateTo}
                onChange={(event) => {
                  const nextValue = event.target.value
                  setDraft((prev) => ({
                    ...prev,
                    dateTo: nextValue,
                    error: "",
                  }))
                }}
                className={cn(
                  "v3-date-input rounded-[11px] border-stroke bg-raised px-2.5 text-xs text-foreground focus-visible:border-v3-accent",
                  isCompactViewport ? "h-[43px]" : "h-[38px]",
                )}
              />
            </label>
          </div>

          {draft.error ? (
            <p
              role="status"
              aria-live="polite"
              className="rounded-[10px] border border-destructive/30 bg-destructive/10 px-2.5 py-2 text-[11px] font-medium text-destructive"
            >
              {draft.error}
            </p>
          ) : null}

          <Button
            type="button"
            onClick={handleApplyCustomRange}
            className="v3-cta-primary h-10 w-full rounded-[12px] text-xs font-bold"
          >
            <CalendarRange className="size-3.5" aria-hidden />
            Apply date range
          </Button>
        </div>
      ) : null}

      {draft.mode === "all" ? (
        <div className="space-y-3 pt-1">
          <p className="rounded-[12px] border border-stroke bg-chip p-3 text-xs leading-relaxed text-soft">
            Show transactions across your entire recorded history without a month or custom date
            boundary.
          </p>
          <Button
            type="button"
            onClick={handleApplyAllTime}
            className="v3-cta-primary h-10 w-full rounded-[12px] text-xs font-bold"
          >
            Show all transactions
          </Button>
        </div>
      ) : null}
    </>
  )

  if (isCompactViewport) {
    return (
      <Sheet open={open} onOpenChange={handleOpenChange}>
        <SheetTrigger asChild>{triggerButton}</SheetTrigger>
        <SheetContent
          side="bottom"
          showCloseButton={false}
          className="v3-filter-drawer max-h-[88dvh] overflow-y-auto rounded-t-[28px] rounded-b-none border-x-0 border-b-0 border-t border-stroke-strong bg-transparent p-4 pb-[max(1.5rem,env(safe-area-inset-bottom))]"
        >
          <div className="mx-auto mb-3.5 h-1 w-[38px] rounded-full bg-stroke-strong" aria-hidden />
          <div className="mb-3.5 flex items-center justify-between gap-2">
            <div>
              <SheetTitle className="text-[15px] font-bold tracking-[-0.02em] text-foreground">
                Reporting period
              </SheetTitle>
              <SheetDescription className="sr-only">
                Choose all time, a month, or a custom date range for transactions.
              </SheetDescription>
            </div>
            <Button
              type="button"
              variant="outline"
              size="icon"
              onClick={() => setOpen(false)}
              aria-label="Close reporting period selector"
              className="size-[34px] rounded-full border-stroke bg-chip text-foreground hover:bg-raised"
            >
              <X className="size-4" aria-hidden />
            </Button>
          </div>
          {pickerBody}
        </SheetContent>
      </Sheet>
    )
  }

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger asChild>{triggerButton}</PopoverTrigger>
      <PopoverContent
        align="end"
        sideOffset={8}
        collisionPadding={16}
        className="v3-period-popover w-[322px] max-w-[calc(100vw-2rem)] bg-transparent p-[15px] text-foreground outline-none ring-0"
      >
        <div className="mb-2.5 flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold tracking-[-0.01em] text-soft">
            Choose reporting period
          </span>
          {period.mode !== "all" ? (
            <span className="rounded-full bg-chip px-2 py-0.5 text-[10px] font-semibold text-soft">
              {triggerLabel}
            </span>
          ) : null}
        </div>
        {pickerBody}
      </PopoverContent>
    </Popover>
  )
}
