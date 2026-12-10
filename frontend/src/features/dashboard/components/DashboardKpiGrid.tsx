import {
  BanknoteArrowDown,
  BanknoteArrowUp,
  Minus,
  PiggyBank,
  TrendingDown,
  TrendingUp,
  Wallet,
  type LucideIcon,
} from "lucide-react"
import { Skeleton } from "@/components/ui/skeleton"
import { BALANCE_PRIVACY_MASK } from "@/features/accounts/utils/portfolio"
import { formatNetCashFlowCurrency } from "@/features/transactions/utils/presentation"
import { cn } from "@/lib/utils"
import type {
  DashboardActivityMetric,
  DashboardMonthlyActivitySummary,
  DashboardSectionState,
} from "@/types/dashboard"
import { formatDashboardAmountOrMask } from "../utils/dashboardDerivers"
import { formatSignedPercentText } from "../utils/dashboardPresentation"
import { DashboardSectionErrorCard } from "./DashboardSectionFeedback"

type DashboardKpiGridProps = {
  activity: DashboardSectionState<DashboardMonthlyActivitySummary>
  privacyMaskActive: boolean
}

type KpiVisualSpec = {
  icon: LucideIcon
  iconColorClass: string
  pillBgClass: string
  sublineFallback: string
}

const KPI_SPECS: Record<DashboardActivityMetric["key"], KpiVisualSpec> = {
  income: {
    icon: BanknoteArrowUp,
    iconColorClass: "text-type-income",
    pillBgClass: "bg-[color-mix(in_srgb,var(--type-income)_12%,transparent)]",
    sublineFallback: "Earned inflows",
  },
  expense: {
    icon: BanknoteArrowDown,
    iconColorClass: "text-type-expense",
    pillBgClass: "bg-[color-mix(in_srgb,var(--type-expense)_12%,transparent)]",
    sublineFallback: "Attributed expenses",
  },
  savings: {
    icon: PiggyBank,
    iconColorClass: "text-type-savings",
    pillBgClass: "bg-[color-mix(in_srgb,var(--type-savings)_12%,transparent)]",
    sublineFallback: "Earmarked & goal savings",
  },
  surplus: {
    icon: Wallet,
    iconColorClass: "text-[var(--v3-accent)]",
    pillBgClass: "bg-[color-mix(in_srgb,var(--v3-accent)_12%,transparent)]",
    sublineFallback: "Income minus expenses",
  },
}

function getSentimentClass(favorable: boolean | null): string {
  if (favorable === true) return "text-[var(--trend-positive)]"
  if (favorable === false) return "text-[var(--trend-negative)]"
  return "text-muted-foreground"
}

export function DashboardKpiGrid({
  activity,
  privacyMaskActive,
}: DashboardKpiGridProps) {
  if (activity.status === "loading") {
    return (
      <section
        aria-label="Monthly financial activity"
        aria-busy="true"
        className="grid grid-cols-1 gap-3 min-[480px]:grid-cols-2 xl:grid-cols-4"
      >
        {[0, 1, 2, 3].map((idx) => (
          <div key={idx} className="v3-stat-card space-y-3 p-4">
            <div className="flex items-center justify-between">
              <Skeleton className="h-3.5 w-20 rounded" />
              <Skeleton className="size-8 rounded-xl" />
            </div>
            <Skeleton className="h-7 w-28 rounded-md" />
            <Skeleton className="h-3.5 w-32 rounded" />
          </div>
        ))}
      </section>
    )
  }

  if (activity.status === "error" || !activity.data) {
    return (
      <section aria-label="Monthly financial activity">
        <DashboardSectionErrorCard
          title="Could not load monthly activity summary"
          message={
            activity.error ||
            "Monthly income, spending, savings, and surplus metrics are unavailable right now."
          }
          onRetry={activity.refetch}
          actionLabel="Open transactions"
          actionTo="/transactions"
        />
      </section>
    )
  }

  const metrics: DashboardActivityMetric[] = [
    activity.data.income,
    activity.data.expense,
    activity.data.savings,
    activity.data.surplus,
  ]

  return (
    <section
      aria-label="Monthly financial activity"
      className="grid grid-cols-1 gap-3 min-[480px]:grid-cols-2 xl:grid-cols-4"
    >
      {metrics.map((metric) => {
        const spec = KPI_SPECS[metric.key]
        const Icon = spec.icon
        const formattedValue =
          privacyMaskActive
            ? BALANCE_PRIVACY_MASK
            : metric.key === "surplus"
              ? formatNetCashFlowCurrency(metric.amountMinor, metric.currencyCode)
              : formatDashboardAmountOrMask(
                  metric.amountMinor,
                  metric.currencyCode,
                  false,
                )

        const formattedPct = formatSignedPercentText(
          metric.percentChange,
          metric.direction,
          privacyMaskActive,
        )
        const hasComparison =
          metric.comparisonMode !== "none" &&
          metric.direction != null &&
          (formattedPct != null || metric.deltaMinor != null)

        const comparisonText = privacyMaskActive
          ? "Comparison masked"
          : hasComparison
            ? `${formattedPct ?? formatNetCashFlowCurrency(metric.deltaMinor ?? 0, metric.currencyCode)} ${metric.comparisonLabel ?? ""}`.trim()
            : metric.comparisonLabel ?? spec.sublineFallback

        return (
          <article
            key={metric.key}
            aria-label={
              privacyMaskActive
                ? `${metric.label} hidden while privacy mode is active`
                : `${metric.label}: ${formattedValue}`
            }
            className="v3-stat-card flex flex-col justify-between gap-2.5 p-4"
          >
            <div className="relative z-10 flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-muted-foreground">
                {metric.label}
              </span>
              <span
                className={cn(
                  "flex size-8 shrink-0 items-center justify-center rounded-xl border border-stroke/70",
                  spec.pillBgClass,
                  spec.iconColorClass,
                )}
              >
                <Icon className="size-4" aria-hidden />
              </span>
            </div>

            <div className="relative z-10 min-w-0">
              <p
                className={cn(
                  "truncate text-xl font-extrabold tracking-tight tabular-nums sm:text-[1.35rem]",
                  metric.key === "surplus" &&
                    !privacyMaskActive &&
                    metric.amountMinor < 0
                    ? "text-[var(--trend-negative)]"
                    : "text-foreground",
                )}
              >
                {formattedValue}
              </p>
            </div>

            <div className="relative z-10 flex items-center gap-1.5 text-[11px] font-medium">
              {privacyMaskActive ? (
                <span className="truncate text-muted-foreground">
                  {comparisonText}
                </span>
              ) : hasComparison ? (
                <span
                  className={cn(
                    "inline-flex min-w-0 items-center gap-1",
                    getSentimentClass(metric.favorable),
                  )}
                >
                  {metric.direction === "up" ? (
                    <TrendingUp className="size-3.5 shrink-0" aria-hidden />
                  ) : metric.direction === "down" ? (
                    <TrendingDown className="size-3.5 shrink-0" aria-hidden />
                  ) : (
                    <Minus className="size-3.5 shrink-0" aria-hidden />
                  )}
                  <span className="truncate tabular-nums">{comparisonText}</span>
                </span>
              ) : (
                <span className="truncate text-muted-foreground">
                  {comparisonText}
                </span>
              )}
            </div>
          </article>
        )
      })}
    </section>
  )
}
