import { createElement } from "react"
import { Link } from "react-router-dom"
import { AlertTriangle, ArrowUpRight, Target } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { BALANCE_PRIVACY_MASK } from "@/features/accounts/utils/portfolio"
import {
  formatGoalDateLabel,
  formatGoalPercent,
  getGoalHealthBadgeLabel,
  getGoalProgressBarWidth,
} from "@/features/goals/utils/goalsPresentation"
import { getGoalVisualTone, resolveGoalIcon } from "@/lib/goalIcons"
import { cn } from "@/lib/utils"
import type {
  DashboardGoalsOverviewSummary,
  DashboardSectionState,
} from "@/types/dashboard"
import { formatDashboardAmountOrMask } from "../utils/dashboardDerivers"
import { DashboardSectionErrorCard } from "./DashboardSectionFeedback"

type GoalsOverviewCardProps = {
  goalsOverview: DashboardSectionState<DashboardGoalsOverviewSummary>
  privacyMaskActive: boolean
  className?: string
}

export function GoalsOverviewCard({
  goalsOverview,
  privacyMaskActive,
  className,
}: GoalsOverviewCardProps) {
  return (
    <section
      aria-label="Savings goals overview"
      className={cn(
        "v3-panel flex flex-col justify-between gap-4 p-4 sm:p-5",
        className,
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="space-y-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-bold tracking-tight text-foreground">
              Your goals
            </h2>
            <span className="rounded-full border border-stroke bg-glass px-2 py-0.5 text-[10px] font-semibold text-muted-foreground">
              Lifetime progress
            </span>
          </div>
          <p className="text-xs text-muted-foreground">
            Savings progress across active goals (independent of header month)
          </p>
        </div>

        <Link
          to="/goals"
          className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-[var(--v3-accent)] hover:underline"
        >
          All goals
          <ArrowUpRight className="size-3.5" aria-hidden />
        </Link>
      </div>

      {goalsOverview.status === "loading" ? (
        <div className="space-y-3 py-1" aria-busy="true">
          <Skeleton className="h-16 w-full rounded-2xl" />
          <Skeleton className="h-16 w-full rounded-xl" />
          <Skeleton className="h-16 w-full rounded-xl" />
        </div>
      ) : goalsOverview.status === "error" ? (
        <DashboardSectionErrorCard
          title="Could not load savings goals"
          message={
            goalsOverview.error ||
            "Savings goals and contribution totals are unavailable right now."
          }
          onRetry={goalsOverview.refetch}
          actionLabel="Open Goals"
          actionTo="/goals"
        />
      ) : !goalsOverview.data || goalsOverview.status === "empty" ? (
        <div className="flex min-h-[190px] flex-col items-center justify-center gap-2.5 rounded-2xl border border-dashed border-stroke px-4 py-6 text-center">
          <Target className="size-5 text-muted-foreground" aria-hidden />
          <p className="text-sm font-semibold text-foreground">
            No active savings goals
          </p>
          <p className="max-w-xs text-xs text-muted-foreground">
            {goalsOverview.data && goalsOverview.data.archivedCount > 0
              ? `You have ${goalsOverview.data.archivedCount} archived goal(s). Create or restore a goal to track target progress here.`
              : "Create a dedicated savings goal to track milestones without mixing goal allocations with daily spending."}
          </p>
          <Button
            asChild
            type="button"
            variant="outline"
            size="sm"
            className="h-8 rounded-xl border-stroke-strong bg-glass px-3 text-xs font-semibold hover:bg-raised"
          >
            <Link to="/goals">
              Go to Goals
              <ArrowUpRight className="ml-1 size-3.5" aria-hidden />
            </Link>
          </Button>
        </div>
      ) : (
        (() => {
          const data = goalsOverview.data
          return (
            <div className="space-y-3.5">
              <div className="rounded-2xl border border-stroke/80 bg-glass/60 p-3.5">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[11px] font-medium text-muted-foreground">
                      Total goal savings ({data.scopedCurrency})
                    </p>
                    <p className="mt-0.5 truncate text-sm font-bold text-foreground tabular-nums">
                      {formatDashboardAmountOrMask(
                        data.scopedSavedMinor,
                        data.scopedCurrency,
                        privacyMaskActive,
                      )}{" "}
                      <span className="font-normal text-muted-foreground">
                        /{" "}
                        {formatDashboardAmountOrMask(
                          data.scopedTargetMinor,
                          data.scopedCurrency,
                          privacyMaskActive,
                        )}
                      </span>
                    </p>
                  </div>

                  <span className="rounded-full bg-[color-mix(in_srgb,var(--v3-accent)_14%,transparent)] px-2.5 py-0.5 text-xs font-bold text-[var(--v3-accent)] tabular-nums">
                    {privacyMaskActive
                      ? BALANCE_PRIVACY_MASK
                      : formatGoalPercent(data.scopedWeightedProgressPercent)}
                  </span>
                </div>

                <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
                  <span>{data.activeCount} active</span>
                  {data.completedCount > 0 ? (
                    <span className="text-[var(--trend-positive)]">
                      {data.completedCount} completed
                    </span>
                  ) : null}
                  {data.needsAttentionCount > 0 ? (
                    <span className="font-semibold text-[var(--warning)]">
                      {data.needsAttentionCount} need attention
                    </span>
                  ) : null}
                </div>

                {data.isMultiCurrency && data.otherCurrencyBuckets.length > 0 ? (
                  <div className="mt-2 flex flex-wrap gap-1.5 border-t border-stroke pt-2">
                    {data.otherCurrencyBuckets.map((bucket) => (
                      <span
                        key={bucket.currency}
                        className="rounded-full border border-stroke bg-glass px-2 py-0.5 text-[10px] font-medium text-muted-foreground tabular-nums"
                      >
                        {bucket.currency}:{" "}
                        {formatDashboardAmountOrMask(
                          bucket.savedMinor,
                          bucket.currency,
                          privacyMaskActive,
                        )}{" "}
                        /{" "}
                        {formatDashboardAmountOrMask(
                          bucket.targetMinor,
                          bucket.currency,
                          privacyMaskActive,
                        )}
                      </span>
                    ))}
                  </div>
                ) : null}
              </div>

              {data.attributionWarningCount > 0 ? (
                <Link
                  to="/goals"
                  className="flex items-start gap-2 rounded-xl border border-[var(--warning)]/35 bg-[var(--warning-wash)] px-3 py-2 text-[11px] text-foreground transition-colors hover:bg-[var(--warning-wash)]/80"
                >
                  <AlertTriangle
                    className="mt-0.5 size-3.5 shrink-0 text-[var(--warning)]"
                    aria-hidden
                  />
                  <span>
                    {data.attributionWarningCount} goal
                    {data.attributionWarningCount === 1 ? " has" : "s have"} a
                    shared category attribution warning. Review on Goals.
                  </span>
                </Link>
              ) : null}

              <ul className="space-y-2" role="list">
                {data.featuredGoals.map((goal) => {
                  const Icon = resolveGoalIcon(
                    goal.icon_key,
                    goal.category?.icon_key,
                  )
                  const tone = getGoalVisualTone(
                    goal.health_status,
                    goal.is_overdue,
                  )
                  const barWidth = privacyMaskActive
                    ? 0
                    : getGoalProgressBarWidth(goal.completion_percent)
                  const badgeLabel = getGoalHealthBadgeLabel(goal)

                  return (
                    <li key={goal.public_id}>
                      <Link
                        to="/goals"
                        className="block rounded-xl border border-stroke/75 bg-glass/50 p-3 transition-colors hover:bg-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex min-w-0 items-center gap-2.5">
                            <span
                              className={cn(
                                "flex size-8 shrink-0 items-center justify-center rounded-xl border",
                                tone.bubbleClassName,
                              )}
                            >
                              {createElement(Icon, {
                                className: "size-4",
                                "aria-hidden": true,
                              })}
                            </span>

                            <div className="min-w-0">
                              <p className="truncate text-xs font-bold text-foreground">
                                {goal.name}
                              </p>
                              <p className="truncate text-[11px] text-muted-foreground">
                                {formatGoalDateLabel(goal.end_date)}
                              </p>
                            </div>
                          </div>

                          <span
                            className={cn(
                              "shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold",
                              tone.badgeClassName,
                            )}
                          >
                            {badgeLabel}
                          </span>
                        </div>

                        <div className="mt-2.5 flex items-center justify-between gap-2 text-[11px] tabular-nums">
                          <span className="font-semibold text-foreground">
                            {formatDashboardAmountOrMask(
                              goal.progress_minor,
                              goal.target_currency,
                              privacyMaskActive,
                            )}{" "}
                            <span className="font-normal text-muted-foreground">
                              /{" "}
                              {formatDashboardAmountOrMask(
                                goal.target_amount_minor,
                                goal.target_currency,
                                privacyMaskActive,
                              )}
                            </span>
                          </span>
                          <span className="font-bold text-foreground">
                            {privacyMaskActive
                              ? BALANCE_PRIVACY_MASK
                              : formatGoalPercent(goal.completion_percent)}
                          </span>
                        </div>

                        <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-chip">
                          {privacyMaskActive ? null : (
                            <div
                              className={cn(
                                "h-full rounded-full transition-all",
                                tone.progressFillClassName,
                              )}
                              style={{ width: `${barWidth}%` }}
                            />
                          )}
                        </div>
                      </Link>
                    </li>
                  )
                })}
              </ul>
            </div>
          )
        })()
      )}
    </section>
  )
}
