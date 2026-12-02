import { ArrowUpRight, PiggyBank, Target, Wallet } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"
import { formatProgressLabel, toCompactCurrency, toCurrency } from "../utils"

type BudgetMetricsGridProps = {
  monthLabel: string
  currencyCode: string | null
  totals: {
    budget: number
    spent: number
    unbudgeted: number
    savings: number
    savingsPlanned: number
    remaining: number
    utilizationPercent: number
    expensePlannedCount: number
  }
  onOpenUnbudgeted?: () => void
}

export const BudgetMetricsLoading = () => (
  <section
    aria-label="Monthly budget summary loading"
    className="grid grid-cols-3 gap-[9px] md:grid-cols-2 md:gap-[11px] lg:grid-cols-[1.2fr_repeat(3,minmax(0,0.88fr))] xl:grid-cols-[1.32fr_repeat(3,minmax(0,0.83fr))] xl:gap-[13px]"
  >
    <div className="v3-stat-card v3-hero-card col-span-3 min-h-[167px] rounded-[19px] p-[17px_18px] md:col-span-1 md:min-h-[158px] md:rounded-[20px] md:p-[19px_19px_16px]">
      <Skeleton className="h-3.5 w-36" />
      <Skeleton className="mt-3.5 h-8 w-40" />
      <Skeleton className="mt-4 h-2 w-full rounded-full" />
      <Skeleton className="mt-3 h-3 w-44" />
    </div>
    {Array.from({ length: 3 }).map((_, index) => (
      <div
        key={index}
        className="v3-stat-card min-h-[108px] rounded-[19px] p-[12px_10px] md:min-h-[158px] md:rounded-[20px] md:p-[19px_19px_16px]"
      >
        <Skeleton className="h-3 w-20" />
        <Skeleton className="mt-3 h-6 w-24 md:mt-4 md:h-7 md:w-28" />
        <Skeleton className="mt-3 hidden h-3 w-28 md:block" />
      </div>
    ))}
  </section>
)

export const BudgetMetricsGrid = ({
  monthLabel,
  currencyCode,
  totals,
  onOpenUnbudgeted,
}: BudgetMetricsGridProps) => {
  const remainingValue = currencyCode ? toCurrency(totals.remaining, currencyCode) : "—"
  const expenseBudgetValue = currencyCode ? toCurrency(totals.budget, currencyCode) : "—"
  const totalExpensesValue = currencyCode ? toCurrency(totals.spent, currencyCode) : "—"
  const savingsTargetValue = currencyCode
    ? toCurrency(totals.savingsPlanned, currencyCode)
    : "—"

  const compactSpent = currencyCode ? toCompactCurrency(totals.spent, currencyCode) : "—"
  const compactBudget = currencyCode ? toCompactCurrency(totals.budget, currencyCode) : "—"
  const compactSaved = currencyCode ? toCompactCurrency(totals.savings, currencyCode) : "—"

  const safeUtilization =
    totals.budget > 0 && Number.isFinite(totals.utilizationPercent)
      ? totals.utilizationPercent
      : 0
  const utilizationBarWidth = Math.min(100, Math.max(0, safeUtilization))
  const utilizationToneClass =
    safeUtilization > 100
      ? "is-over"
      : safeUtilization >= 85
        ? "is-near"
        : ""

  const isNegativeRemaining = Boolean(currencyCode) && totals.remaining < 0

  return (
    <section
      aria-label="Monthly budget summary"
      className="grid grid-cols-3 gap-[9px] md:grid-cols-2 md:gap-[11px] lg:grid-cols-[1.2fr_repeat(3,minmax(0,0.88fr))] xl:grid-cols-[1.32fr_repeat(3,minmax(0,0.83fr))] xl:gap-[13px]"
    >
      <article className="v3-stat-card v3-hero-card col-span-3 flex min-h-[167px] min-w-0 flex-col justify-between rounded-[19px] border-[color-mix(in_srgb,var(--v3-accent)_31%,var(--stroke))] p-[17px_18px] md:col-span-1 md:min-h-[158px] md:rounded-[20px] md:p-[19px_19px_16px]">
        <div className="relative z-10 flex items-center justify-between gap-2 text-xs font-semibold text-soft">
          <div className="flex items-center gap-2">
            <span className="hidden size-[29px] shrink-0 place-items-center rounded-[10px] border border-stroke bg-hover text-v3-accent md:grid">
              <Target className="size-3.5" aria-hidden />
            </span>
            <span>Expense budget remaining</span>
          </div>
          {!currencyCode ? (
            <Badge variant="outline" className="rounded-full text-[10px]">
              N/A
            </Badge>
          ) : null}
        </div>

        <div
          className={cn(
            "relative z-10 my-3 truncate font-bold leading-[1.14] tracking-[-0.045em] tabular-nums",
            "text-[30px] sm:text-[32px] md:text-[clamp(25px,2.5vw,33px)]",
            isNegativeRemaining ? "text-type-expense" : "text-foreground",
          )}
        >
          {remainingValue}
        </div>

        <div className="relative z-10 space-y-2">
          <div
            className="budget-utilization-track"
            role="progressbar"
            aria-label="Expense budget utilization"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(utilizationBarWidth)}
          >
            <div
              className={cn("budget-utilization-fill", utilizationToneClass)}
              style={{ width: `${utilizationBarWidth.toFixed(1)}%` }}
            />
          </div>

          <div className="flex items-center justify-between gap-2 text-[10px] leading-snug text-muted-foreground">
            <span className="truncate tabular-nums">
              {currencyCode
                ? `${compactSpent} spent of ${compactBudget}`
                : `No currency set for ${monthLabel}`}
            </span>
            <b className="shrink-0 font-bold text-foreground tabular-nums">
              {formatProgressLabel(safeUtilization)} used
            </b>
          </div>

          {totals.unbudgeted > 0 && currencyCode ? (
            onOpenUnbudgeted ? (
              <button
                type="button"
                onClick={onOpenUnbudgeted}
                className="inline-flex items-center gap-1 rounded-md text-left text-[9.5px] font-medium text-muted-foreground underline decoration-stroke-strong underline-offset-2 transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring md:text-[10px]"
              >
                Includes {toCurrency(totals.unbudgeted, currencyCode)} unbudgeted spending
                <ArrowUpRight className="size-3 shrink-0" aria-hidden />
              </button>
            ) : (
              <p className="text-[9.5px] leading-snug text-muted-foreground md:text-[10px]">
                Includes {toCurrency(totals.unbudgeted, currencyCode)} unbudgeted spending.
              </p>
            )
          ) : (
            <p className="text-[9.5px] leading-snug text-muted-foreground md:text-[10px]">
              Across tracked expenses for {monthLabel}.
            </p>
          )}
        </div>
      </article>

      <article className="v3-stat-card flex min-h-[108px] min-w-0 flex-col justify-between rounded-[19px] p-[12px_10px] md:min-h-[158px] md:rounded-[20px] md:p-[19px_19px_16px]">
        <div className="relative z-10 flex items-center gap-2 text-[10px] font-semibold leading-snug text-soft md:text-xs">
          <span className="hidden size-[29px] shrink-0 place-items-center rounded-[10px] border border-stroke bg-hover text-v3-accent md:grid">
            <Wallet className="size-3.5" aria-hidden />
          </span>
          <span className="md:truncate">Expense budget</span>
        </div>

        <div className="relative z-10 mt-2.5 truncate font-bold leading-tight tracking-[-0.035em] text-foreground tabular-nums text-[clamp(13px,3.7vw,17px)] md:mt-3 md:text-[clamp(19px,1.75vw,25px)]">
          {expenseBudgetValue}
        </div>

        <p className="relative z-10 mt-2 hidden text-[10px] leading-relaxed text-muted-foreground md:block">
          {totals.expensePlannedCount}{" "}
          {totals.expensePlannedCount === 1
            ? "planned spending category"
            : "planned spending categories"}
        </p>
      </article>

      <article className="v3-stat-card flex min-h-[108px] min-w-0 flex-col justify-between rounded-[19px] p-[12px_10px] md:min-h-[158px] md:rounded-[20px] md:p-[19px_19px_16px]">
        <div className="relative z-10 flex items-center gap-2 text-[10px] font-semibold leading-snug text-soft md:text-xs">
          <span className="hidden size-[29px] shrink-0 place-items-center rounded-[10px] border border-stroke bg-type-expense/10 text-type-expense md:grid">
            <ArrowUpRight className="size-3.5" aria-hidden />
          </span>
          <span className="md:truncate">Total expenses</span>
        </div>

        <div className="relative z-10 mt-2.5 truncate font-bold leading-tight tracking-[-0.035em] text-foreground tabular-nums text-[clamp(13px,3.7vw,17px)] md:mt-3 md:text-[clamp(19px,1.75vw,25px)]">
          {totalExpensesValue}
        </div>

        <p className="relative z-10 mt-2 hidden text-[10px] leading-relaxed text-muted-foreground md:block">
          {totals.unbudgeted > 0
            ? "Includes unbudgeted transactions"
            : `Tracked expenses for ${monthLabel}`}
        </p>
      </article>

      <article className="v3-stat-card flex min-h-[108px] min-w-0 flex-col justify-between rounded-[19px] p-[12px_10px] md:min-h-[158px] md:rounded-[20px] md:p-[19px_19px_16px]">
        <div className="relative z-10 flex items-center gap-2 text-[10px] font-semibold leading-snug text-soft md:text-xs">
          <span className="hidden size-[29px] shrink-0 place-items-center rounded-[10px] border border-stroke bg-type-savings/10 text-type-savings md:grid">
            <PiggyBank className="size-3.5" aria-hidden />
          </span>
          <span className="md:truncate">Savings target</span>
        </div>

        <div className="relative z-10 mt-2.5 truncate font-bold leading-tight tracking-[-0.035em] text-foreground tabular-nums text-[clamp(13px,3.7vw,17px)] md:mt-3 md:text-[clamp(19px,1.75vw,25px)]">
          {savingsTargetValue}
        </div>

        <p className="relative z-10 mt-2 hidden text-[10px] leading-relaxed text-muted-foreground md:block">
          {currencyCode
            ? `${compactSaved} saved · kept separate from expenses`
            : `Saved in ${monthLabel}`}
        </p>
      </article>
    </section>
  )
}
