import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Flag,
  PlusCircle,
  TrendingUp,
} from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"
import type {
  GoalSmartInsight,
  GoalSmartInsightSeverity,
} from "../utils/goalsInsights"

type GoalSmartInsightsCardProps = {
  insights: readonly GoalSmartInsight[]
  isLoading: boolean
  onSelectAction: (insight: GoalSmartInsight) => void
}

const SEVERITY_STYLES: Record<
  GoalSmartInsightSeverity,
  { container: string; bubble: string; badge: string }
> = {
  warning: {
    container:
      "border-[color-mix(in_srgb,var(--warning)_42%,var(--stroke))] bg-[color-mix(in_srgb,var(--warning-wash)_55%,var(--card))]",
    bubble:
      "border-[color-mix(in_srgb,var(--warning)_40%,transparent)] bg-warning-wash text-warning",
    badge:
      "border-[color-mix(in_srgb,var(--warning)_35%,transparent)] bg-warning-wash text-warning",
  },
  attention: {
    container:
      "border-[color-mix(in_srgb,var(--warning)_32%,var(--stroke))] bg-card",
    bubble:
      "border-[color-mix(in_srgb,var(--warning)_35%,transparent)] bg-warning-wash text-warning",
    badge:
      "border-[color-mix(in_srgb,var(--warning)_35%,transparent)] bg-warning-wash text-warning",
  },
  info: {
    container: "border-stroke bg-card",
    bubble:
      "border-[color-mix(in_srgb,var(--type-savings)_35%,transparent)] bg-[color-mix(in_srgb,var(--type-savings)_12%,transparent)] text-type-savings",
    badge: "v3-pill-savings",
  },
  positive: {
    container: "border-stroke bg-card",
    bubble:
      "border-[color-mix(in_srgb,var(--trend-positive)_36%,transparent)] bg-[color-mix(in_srgb,var(--trend-positive)_12%,transparent)] text-trend-positive",
    badge: "v3-pill-income",
  },
}

const renderInsightIcon = (insight: GoalSmartInsight) => {
  if (insight.code === "attribution_warning" || insight.code === "overdue") {
    return <AlertTriangle className="size-4" aria-hidden />
  }
  if (insight.code === "plan_shortfall" || insight.code === "behind_schedule") {
    return <Flag className="size-4" aria-hidden />
  }
  if (insight.code === "not_started") {
    return <PlusCircle className="size-4" aria-hidden />
  }
  if (insight.code === "ahead_of_pace") {
    return <TrendingUp className="size-4" aria-hidden />
  }
  return <CheckCircle2 className="size-4" aria-hidden />
}

export const GoalSmartInsightsCard = ({
  insights,
  isLoading,
  onSelectAction,
}: GoalSmartInsightsCardProps) => {
  return (
    <article
      aria-labelledby="smart-insights-heading"
      className="v3-panel flex h-full min-w-0 flex-col overflow-hidden rounded-[22px] border border-stroke"
    >
      <div className="flex items-start justify-between gap-2.5 border-b border-stroke px-4 py-4 md:px-5">
        <div className="min-w-0">
          <h3
            id="smart-insights-heading"
            className="text-[14px] font-bold tracking-[-0.025em] text-foreground"
          >
            Things worth a look
          </h3>
          <p className="mt-0.5 text-[11px] leading-snug text-muted-foreground">
            Rule-based goal pace signals grounded in your saved targets and
            transactions
          </p>
        </div>

        <span className="grid size-8 shrink-0 place-items-center rounded-[10px] border border-stroke bg-chip text-v3-accent">
          <TrendingUp className="size-4" aria-hidden />
        </span>
      </div>

      <div className="flex flex-1 flex-col justify-between p-4 md:p-5">
        {isLoading && insights.length === 0 ? (
          <div className="space-y-3" aria-label="Loading goal insights">
            {Array.from({ length: 2 }).map((_, index) => (
              <div
                key={index}
                className="flex items-start gap-3 rounded-[15px] border border-stroke bg-card p-3.5"
              >
                <Skeleton className="size-9 shrink-0 rounded-[11px]" />
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-3.5 w-40" />
                  <Skeleton className="h-3 w-full" />
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="space-y-2.5">
            {insights.map((insight) => {
              const style = SEVERITY_STYLES[insight.severity]
              return (
                <div
                  key={insight.id}
                  className={cn(
                    "flex items-start gap-3 rounded-[15px] border p-3.5",
                    style.container,
                  )}
                >
                  <span
                    className={cn(
                      "mt-0.5 grid size-8 shrink-0 place-items-center rounded-[10px] border",
                      style.bubble,
                    )}
                  >
                    {renderInsightIcon(insight)}
                  </span>

                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <Badge
                        variant="outline"
                        className={cn(
                          "rounded-full px-2 py-0.5 text-[10px] font-bold",
                          style.badge,
                        )}
                      >
                        {insight.badgeLabel}
                      </Badge>

                      {insight.metricLabel ? (
                        <span className="text-[11px] font-bold text-foreground tabular-nums">
                          {insight.metricLabel}
                        </span>
                      ) : null}
                    </div>

                    <h4 className="text-xs font-bold text-foreground">
                      {insight.title}
                    </h4>
                    <p className="text-[11px] leading-relaxed text-soft">
                      {insight.description}
                    </p>

                    {insight.actionLabel && insight.actionKind ? (
                      <button
                        type="button"
                        onClick={() => onSelectAction(insight)}
                        className="mt-1 inline-flex cursor-pointer items-center gap-1 text-[11px] font-bold text-v3-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <span>{insight.actionLabel}</span>
                        <ArrowRight className="size-3" aria-hidden />
                      </button>
                    ) : null}
                  </div>
                </div>
              )
            })}
          </div>
        )}

        <p className="mt-4 border-t border-stroke pt-3 text-[10.5px] leading-relaxed text-muted-foreground">
          Insights mirror your Phase 1 goal health states cleanly—no AI
          predictions or external balance assumptions.
        </p>
      </div>
    </article>
  )
}
