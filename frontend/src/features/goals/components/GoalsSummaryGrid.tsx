import {
  AlertTriangle,
  CalendarClock,
  Info,
  PiggyBank,
  Target,
} from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Skeleton } from "@/components/ui/skeleton"
import { formatMinorCurrency } from "@/features/transactions/utils/presentation"
import { cn } from "@/lib/utils"
import type { GoalsWorkspaceSummary } from "../utils/goalsSummary"
import {
  formatGoalPercent,
  getGoalProgressBarWidth,
} from "../utils/goalsPresentation"

type GoalsSummaryGridProps = {
  summary: GoalsWorkspaceSummary
  isLoading: boolean
  onSelectCurrency: (currency: string) => void
  onSelectNeedsAttention?: () => void
}

export const GoalsSummaryLoading = () => (
  <section
    aria-label="Goals overview loading"
    className="grid grid-cols-2 gap-[10px] md:grid-cols-2 md:gap-[11px] xl:grid-cols-[1.35fr_repeat(3,minmax(0,0.88fr))] xl:gap-[13px]"
  >
    <div className="v3-stat-card v3-hero-card col-span-2 min-h-[164px] rounded-[19px] p-[17px_18px] md:col-span-1 md:rounded-[20px] md:p-[19px_19px_16px]">
      <Skeleton className="h-3.5 w-36" />
      <Skeleton className="mt-3.5 h-8 w-44" />
      <Skeleton className="mt-4 h-2 w-full rounded-full" />
      <Skeleton className="mt-3 h-3 w-48" />
    </div>
    {Array.from({ length: 3 }).map((_, index) => (
      <div
        key={index}
        className="v3-stat-card min-h-[120px] rounded-[19px] p-[14px] md:min-h-[164px] md:rounded-[20px] md:p-[19px_19px_16px]"
      >
        <Skeleton className="h-3 w-24" />
        <Skeleton className="mt-4 h-7 w-28" />
        <Skeleton className="mt-3 h-3 w-32" />
      </div>
    ))}
  </section>
)

export const GoalsSummaryGrid = ({
  summary,
  isLoading,
  onSelectCurrency,
  onSelectNeedsAttention,
}: GoalsSummaryGridProps) => {
  if (isLoading && summary.totalGoalsCount === 0) {
    return <GoalsSummaryLoading />
  }

  const { scopedCurrency, scopedMetrics } = summary
  const heroSavedLabel = formatMinorCurrency(scopedMetrics.savedMinor, scopedCurrency)
  const heroTargetLabel = formatMinorCurrency(
    scopedMetrics.targetMinor,
    scopedCurrency,
  )
  const remainingLabel = formatMinorCurrency(
    scopedMetrics.remainingMinor,
    scopedCurrency,
  )
  const requiredMonthlyLabel =
    scopedMetrics.timedOpenCount > 0
      ? formatMinorCurrency(scopedMetrics.requiredMonthlyMinor, scopedCurrency)
      : "Flexible"
  const plannedMonthlyLabel =
    scopedMetrics.plannedGoalCount > 0
      ? formatMinorCurrency(scopedMetrics.monthlyPlanMinor, scopedCurrency)
      : null

  const attentionCount = summary.attentionGoals.length
  const barWidth = getGoalProgressBarWidth(scopedMetrics.weightedProgressPercent)

  return (
    <div className="space-y-3">
      {summary.isMultiCurrency ? (
        <div
          className="flex flex-wrap items-center justify-between gap-2 rounded-[16px] border border-stroke bg-card px-3.5 py-2.5 text-xs"
          role="region"
          aria-label="Multi-currency summary selector"
        >
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-soft">
              Currency summary scope:
            </span>
            <div
              className="flex flex-wrap items-center gap-1"
              role="group"
              aria-label="Select currency scope"
            >
              {summary.currencies.map((currency) => {
                const isActive = currency === scopedCurrency
                return (
                  <button
                    key={currency}
                    type="button"
                    aria-pressed={isActive}
                    onClick={() => onSelectCurrency(currency)}
                    className={cn(
                      "min-h-[30px] cursor-pointer rounded-full border px-2.5 text-[11px] font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      isActive
                        ? "border-v3-accent bg-[color-mix(in_srgb,var(--v3-accent)_16%,transparent)] text-foreground"
                        : "border-stroke bg-chip text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {currency}
                  </button>
                )
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
            <span>Other active currencies:</span>
            {summary.otherCurrencyBuckets.map((bucket) => (
              <Badge
                key={bucket.currency}
                variant="outline"
                className="rounded-full border-stroke bg-chip px-2 py-0.5 font-medium tabular-nums text-soft"
              >
                {bucket.currency}:{" "}
                {formatMinorCurrency(bucket.savedMinor, bucket.currency)} /{" "}
                {formatMinorCurrency(bucket.targetMinor, bucket.currency)} (
                {bucket.activeCount})
              </Badge>
            ))}
          </div>
        </div>
      ) : null}

      <section
        aria-label="Goals summary"
        className="grid grid-cols-2 gap-[10px] md:grid-cols-2 md:gap-[11px] xl:grid-cols-[1.35fr_repeat(3,minmax(0,0.88fr))] xl:gap-[13px]"
      >
        <article className="v3-stat-card v3-hero-card col-span-2 flex min-h-[164px] min-w-0 flex-col justify-between rounded-[19px] border-[color-mix(in_srgb,var(--v3-accent)_31%,var(--stroke))] p-[17px_18px] md:col-span-1 md:rounded-[20px] md:p-[19px_19px_16px]">
          <div className="relative z-10 flex items-center justify-between gap-2 text-xs font-semibold text-soft">
            <div className="flex min-w-0 items-center gap-2">
              <span className="hidden size-[29px] shrink-0 place-items-center rounded-[10px] border border-stroke bg-hover text-v3-accent md:grid">
                <PiggyBank className="size-3.5" aria-hidden />
              </span>
              <span className="truncate">
                Total saved ({scopedCurrency})
              </span>
            </div>
            <Badge
              variant="outline"
              className="shrink-0 rounded-full border-stroke-strong bg-chip px-2 py-0.5 text-[10px] font-bold tabular-nums text-v3-accent"
            >
              {formatGoalPercent(scopedMetrics.weightedProgressPercent)}
            </Badge>
          </div>

          <div className="relative z-10 my-2.5 min-w-0">
            <p
              className="truncate text-[26px] font-bold leading-[1.12] tracking-[-0.04em] text-foreground tabular-nums sm:text-[28px]"
              title={heroSavedLabel}
            >
              {heroSavedLabel}
            </p>
            <div
              className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-[color-mix(in_srgb,var(--stroke-strong)_55%,transparent)]"
              role="progressbar"
              aria-label={`Overall ${scopedCurrency} goal completion`}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(barWidth)}
            >
              <div
                className="h-full rounded-full bg-v3-accent transition-[width] duration-medium ease-standard"
                style={{ width: `${barWidth}%` }}
              />
            </div>
          </div>

          <p className="relative z-10 truncate text-[11px] font-medium text-muted-foreground tabular-nums">
            {scopedMetrics.goalCount > 0
              ? `of ${heroTargetLabel} across ${scopedMetrics.goalCount} active ${
                  scopedMetrics.goalCount === 1 ? "goal" : "goals"
                } · ${remainingLabel} remaining`
              : `No active ${scopedCurrency} goals yet`}
          </p>
        </article>

        <article className="v3-stat-card flex min-h-[120px] min-w-0 flex-col justify-between rounded-[19px] p-[14px] md:min-h-[164px] md:rounded-[20px] md:p-[19px_19px_16px]">
          <div className="relative z-10 flex items-center justify-between gap-2 text-xs font-semibold text-soft">
            <div className="flex min-w-0 items-center gap-2">
              <span className="hidden size-[29px] shrink-0 place-items-center rounded-[10px] border border-stroke bg-hover text-type-savings md:grid">
                <CalendarClock className="size-3.5" aria-hidden />
              </span>
              <span className="truncate">Required monthly</span>
            </div>
          </div>

          <p
            className="relative z-10 my-2 truncate text-[18px] font-bold leading-[1.15] tracking-[-0.035em] text-foreground tabular-nums sm:text-[22px]"
            title={requiredMonthlyLabel}
          >
            {requiredMonthlyLabel}
            {scopedMetrics.timedOpenCount > 0 ? (
              <span className="ml-0.5 text-xs font-semibold text-muted-foreground">
                /mo
              </span>
            ) : null}
          </p>

          <p className="relative z-10 line-clamp-2 text-[11px] font-medium text-muted-foreground tabular-nums">
            {plannedMonthlyLabel
              ? `Saved monthly plan: ${plannedMonthlyLabel}/mo (${scopedMetrics.plannedGoalCount})`
              : scopedMetrics.timedOpenCount > 0
                ? `Across ${scopedMetrics.timedOpenCount} timed ${
                    scopedMetrics.timedOpenCount === 1 ? "goal" : "goals"
                  }`
                : "Set deadlines or plans inside goals"}
          </p>
        </article>

        <article className="v3-stat-card flex min-h-[120px] min-w-0 flex-col justify-between rounded-[19px] p-[14px] md:min-h-[164px] md:rounded-[20px] md:p-[19px_19px_16px]">
          <div className="relative z-10 flex items-center justify-between gap-2 text-xs font-semibold text-soft">
            <div className="flex min-w-0 items-center gap-2">
              <span className="hidden size-[29px] shrink-0 place-items-center rounded-[10px] border border-stroke bg-hover text-trend-positive md:grid">
                <Target className="size-3.5" aria-hidden />
              </span>
              <span className="truncate">Active goals</span>
            </div>
          </div>

          <p className="relative z-10 my-2 text-[22px] font-bold leading-[1.15] tracking-[-0.035em] text-foreground tabular-nums sm:text-[24px]">
            {summary.activeCount}
          </p>

          <p className="relative z-10 line-clamp-2 text-[11px] font-medium text-muted-foreground tabular-nums">
            {summary.completedCount} completed · {summary.onTrackCount} on track
            {summary.archivedCount > 0
              ? ` · ${summary.archivedCount} archived`
              : ""}
          </p>
        </article>

        <article
          className={cn(
            "v3-stat-card col-span-2 flex min-h-[112px] min-w-0 flex-col justify-between rounded-[19px] p-[14px] sm:col-span-1 md:min-h-[164px] md:rounded-[20px] md:p-[19px_19px_16px]",
            attentionCount > 0 &&
              "border-[color-mix(in_srgb,var(--warning)_42%,var(--stroke))]",
          )}
        >
          <div className="relative z-10 flex items-center justify-between gap-2 text-xs font-semibold text-soft">
            <div className="flex min-w-0 items-center gap-2">
              <span
                className={cn(
                  "hidden size-[29px] shrink-0 place-items-center rounded-[10px] border md:grid",
                  attentionCount > 0
                    ? "border-[color-mix(in_srgb,var(--warning)_35%,transparent)] bg-warning-wash text-warning"
                    : "border-stroke bg-hover text-trend-positive",
                )}
              >
                <AlertTriangle className="size-3.5" aria-hidden />
              </span>
              <span className="truncate">Needing attention</span>
            </div>
            {attentionCount > 0 && onSelectNeedsAttention ? (
              <button
                type="button"
                onClick={onSelectNeedsAttention}
                className="cursor-pointer text-[11px] font-semibold text-warning underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                Filter
              </button>
            ) : null}
          </div>

          <p
            className={cn(
              "relative z-10 my-2 text-[22px] font-bold leading-[1.15] tracking-[-0.035em] tabular-nums sm:text-[24px]",
              attentionCount > 0 ? "text-warning" : "text-trend-positive",
            )}
          >
            {attentionCount}
          </p>

          <p className="relative z-10 line-clamp-2 text-[11px] font-medium text-muted-foreground tabular-nums">
            {attentionCount === 0
              ? summary.activeCount > 0
                ? "All active goals are on pace"
                : "No active goal alerts"
              : `${summary.overdueCount} overdue · ${summary.needsAttentionCount} behind${
                  summary.attributionWarningCount > 0
                    ? ` · ${summary.attributionWarningCount} warning`
                    : ""
                }`}
          </p>
        </article>
      </section>

      <div className="flex items-start gap-2 px-1 text-[11px] leading-relaxed text-muted-foreground">
        <Info className="mt-0.5 size-3.5 shrink-0 text-soft" aria-hidden />
        <p>
          Goal progress totals posted primary savings transactions dated on or
          after each goal&apos;s start date (converted to target currency).
          Archiving preserves transactions and account balances.
        </p>
      </div>
    </div>
  )
}
