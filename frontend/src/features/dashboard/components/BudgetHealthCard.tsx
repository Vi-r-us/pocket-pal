import { Link } from "react-router-dom"
import { ArrowUpRight, AlertCircle } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Progress } from "@/components/ui/progress"
import { Skeleton } from "@/components/ui/skeleton"
import { BALANCE_PRIVACY_MASK } from "@/features/accounts/utils/portfolio"
import { formatYyyyMmLabel } from "@/lib/month"
import { cn } from "@/lib/utils"
import type {
  DashboardBudgetHealthSummary,
  DashboardSectionState,
} from "@/types/dashboard"
import {
  buildTransactionDrilldownUrl,
  formatDashboardAmountOrMask,
} from "../utils/dashboardDerivers"
import { DashboardSectionErrorCard } from "./DashboardSectionFeedback"

type BudgetHealthCardProps = {
  budgetHealth: DashboardSectionState<DashboardBudgetHealthSummary>
  selectedYyyyMm: number
  privacyMaskActive: boolean
}

export function BudgetHealthCard({
  budgetHealth,
  selectedYyyyMm,
  privacyMaskActive,
}: BudgetHealthCardProps) {
  return (
    <section
      aria-label="Monthly budget health"
      className="v3-panel flex flex-col justify-between gap-4 p-4 sm:p-5"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="space-y-0.5">
          <h2 className="text-base font-bold tracking-tight text-foreground">
            Budget health
          </h2>
          <p className="text-xs text-muted-foreground">
            {formatYyyyMmLabel(selectedYyyyMm)} spending caps & utilization
          </p>
        </div>

        <Link
          to="/budgets"
          className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-[var(--v3-accent)] hover:underline"
        >
          Manage
          <ArrowUpRight className="size-3.5" aria-hidden />
        </Link>
      </div>

      {budgetHealth.status === "loading" ? (
        <div className="space-y-3 py-1" aria-busy="true">
          <Skeleton className="h-6 w-40 rounded" />
          <Skeleton className="h-2.5 w-full rounded-full" />
          <Skeleton className="h-14 w-full rounded-xl" />
          <Skeleton className="h-14 w-full rounded-xl" />
        </div>
      ) : budgetHealth.status === "error" ? (
        <DashboardSectionErrorCard
          title="Could not load budget health"
          message={
            budgetHealth.error ||
            "Monthly budget limits and spending progress could not be loaded."
          }
          onRetry={budgetHealth.refetch}
          actionLabel="Open Budgets"
          actionTo="/budgets"
        />
      ) : !budgetHealth.data || budgetHealth.status === "empty" ? (
        <div className="flex min-h-[190px] flex-col items-center justify-center gap-2.5 rounded-2xl border border-dashed border-stroke px-4 py-6 text-center">
          <p className="text-sm font-semibold text-foreground">
            No budget plan for {formatYyyyMmLabel(selectedYyyyMm)}
          </p>
          <p className="max-w-xs text-xs text-muted-foreground">
            Set category caps on the Budgets page to monitor utilization and
            near-limit spending here.
          </p>
          <Button
            asChild
            type="button"
            variant="outline"
            size="sm"
            className="h-8 rounded-xl border-stroke-strong bg-glass px-3 text-xs font-semibold hover:bg-raised"
          >
            <Link to="/budgets">
              Set up budgets
              <ArrowUpRight className="ml-1 size-3.5" aria-hidden />
            </Link>
          </Button>
        </div>
      ) : (
        (() => {
          const data = budgetHealth.data
          const currency = data.currencyCode || "INR"
          const clampedUtilization = Math.min(
            100,
            Math.max(0, data.utilizationPercent),
          )
          const overallOver = data.actualMinor > data.plannedMinor && data.plannedMinor > 0
          const overallNear = !overallOver && data.utilizationPercent >= 85 && data.plannedMinor > 0

          return (
            <div className="space-y-4">
              {data.currencyMismatchWithDashboardScope && data.currencyCode ? (
                <div className="flex items-start gap-2 rounded-xl border border-stroke bg-glass/70 px-3 py-2 text-[11px] text-muted-foreground">
                  <AlertCircle className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                  <span>
                    Budgets track in <strong>{data.currencyCode}</strong>, while
                    other dashboard panels reflect your default scope.
                  </span>
                </div>
              ) : null}

              <div className="space-y-2 rounded-2xl border border-stroke/80 bg-glass/60 p-3.5">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <div>
                    <p className="text-[11px] font-medium text-muted-foreground">
                      Spent vs. planned
                    </p>
                    <p className="mt-0.5 text-sm font-bold text-foreground tabular-nums">
                      {formatDashboardAmountOrMask(
                        data.actualMinor,
                        currency,
                        privacyMaskActive,
                      )}{" "}
                      <span className="font-normal text-muted-foreground">
                        of{" "}
                        {formatDashboardAmountOrMask(
                          data.plannedMinor,
                          currency,
                          privacyMaskActive,
                        )}
                      </span>
                    </p>
                  </div>

                  <span
                    className={cn(
                      "rounded-full px-2.5 py-0.5 text-xs font-bold tabular-nums",
                      privacyMaskActive
                        ? "bg-chip text-muted-foreground"
                        : overallOver
                          ? "bg-[color-mix(in_srgb,var(--trend-negative)_14%,transparent)] text-[var(--trend-negative)]"
                          : overallNear
                            ? "bg-[var(--warning-wash)] text-[var(--warning)]"
                            : "bg-[color-mix(in_srgb,var(--trend-positive)_14%,transparent)] text-[var(--trend-positive)]",
                    )}
                  >
                    {privacyMaskActive
                      ? BALANCE_PRIVACY_MASK
                      : `${Math.round(data.utilizationPercent)}% used`}
                  </span>
                </div>

                <Progress
                  value={privacyMaskActive ? 0 : clampedUtilization}
                  aria-label="Overall monthly budget utilization"
                  aria-valuetext={
                    privacyMaskActive
                      ? "Hidden while balance privacy mode is active"
                      : `${Math.round(data.utilizationPercent)} percent used`
                  }
                  className={cn(
                    "h-2 bg-chip",
                    !privacyMaskActive && overallOver
                      ? "[&>[data-slot=progress-indicator]]:bg-[var(--trend-negative)]"
                      : !privacyMaskActive && overallNear
                        ? "[&>[data-slot=progress-indicator]]:bg-[var(--warning)]"
                        : "[&>[data-slot=progress-indicator]]:bg-[var(--v3-accent)]",
                  )}
                />

                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
                  <span className="tabular-nums">
                    {privacyMaskActive
                      ? `Remaining: ${BALANCE_PRIVACY_MASK}`
                      : data.remainingMinor < 0
                        ? `Over budget by ${formatDashboardAmountOrMask(Math.abs(data.remainingMinor), currency, false)}`
                        : `${formatDashboardAmountOrMask(data.remainingMinor, currency, false)} remaining`}
                  </span>
                  <span>
                    {data.overspentCategoriesCount > 0
                      ? `${data.overspentCategoriesCount} over cap`
                      : data.nearLimitCategoriesCount > 0
                        ? `${data.nearLimitCategoriesCount} near limit`
                        : `${data.plannedCategoryCount} budgeted`}
                  </span>
                </div>
              </div>

              {data.watchCategories.length > 0 ? (
                <div className="space-y-2">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                    Top watch categories
                  </p>
                  <ul className="space-y-2" role="list">
                    {data.watchCategories.map((cat) => {
                      const barPct = privacyMaskActive
                        ? 0
                        : Math.min(100, Math.max(4, cat.utilizationPercent))
                      return (
                        <li key={cat.categoryId}>
                          <Link
                            to={buildTransactionDrilldownUrl({
                              yyyyMm: selectedYyyyMm,
                              type: "expense",
                              categoryId: cat.categoryId,
                            })}
                            className="block rounded-xl border border-stroke/70 bg-glass/45 px-3 py-2 transition-colors hover:bg-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            <div className="flex items-center justify-between gap-2 text-xs">
                              <span className="truncate font-semibold text-foreground">
                                {cat.categoryName}
                              </span>
                              <div className="flex shrink-0 items-center gap-2 tabular-nums">
                                <span className="text-[11px] text-muted-foreground">
                                  {formatDashboardAmountOrMask(
                                    cat.actualMinor,
                                    currency,
                                    privacyMaskActive,
                                  )}{" "}
                                  /{" "}
                                  {formatDashboardAmountOrMask(
                                    cat.plannedMinor,
                                    currency,
                                    privacyMaskActive,
                                  )}
                                </span>
                                <span
                                  className={cn(
                                    "rounded-full px-2 py-0.5 text-[10px] font-bold",
                                    privacyMaskActive
                                      ? "bg-chip text-muted-foreground"
                                      : cat.health === "over"
                                        ? "bg-[color-mix(in_srgb,var(--trend-negative)_14%,transparent)] text-[var(--trend-negative)]"
                                        : cat.health === "near"
                                          ? "bg-[var(--warning-wash)] text-[var(--warning)]"
                                          : "bg-[color-mix(in_srgb,var(--trend-positive)_14%,transparent)] text-[var(--trend-positive)]",
                                  )}
                                >
                                  {privacyMaskActive
                                    ? BALANCE_PRIVACY_MASK
                                    : `${Math.round(cat.utilizationPercent)}%`}
                                </span>
                              </div>
                            </div>
                            <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-chip">
                              {privacyMaskActive ? null : (
                                <div
                                  className="h-full rounded-full transition-all"
                                  style={{
                                    width: `${barPct}%`,
                                    backgroundColor:
                                      cat.health === "over"
                                        ? "var(--trend-negative)"
                                        : cat.health === "near"
                                          ? "var(--warning)"
                                          : "var(--trend-positive)",
                                  }}
                                />
                              )}
                            </div>
                          </Link>
                        </li>
                      )
                    })}
                  </ul>
                </div>
              ) : null}

              {data.unbudgetedActualMinor > 0 ? (
                <p className="border-t border-stroke pt-2.5 text-[11px] text-muted-foreground">
                  Includes{" "}
                  <strong className="font-semibold text-foreground tabular-nums">
                    {formatDashboardAmountOrMask(
                      data.unbudgetedActualMinor,
                      currency,
                      privacyMaskActive,
                    )}
                  </strong>{" "}
                  in {data.unbudgetedCategoryCount} unbudgeted expense{" "}
                  {data.unbudgetedCategoryCount === 1 ? "category" : "categories"}.
                </p>
              ) : null}
            </div>
          )
        })()
      )}
    </section>
  )
}
