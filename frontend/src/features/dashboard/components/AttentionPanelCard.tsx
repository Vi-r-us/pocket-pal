import { Link } from "react-router-dom"
import {
  AlertCircle,
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Sparkles,
} from "lucide-react"
import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"
import type {
  DashboardAttentionSeverity,
  DashboardAttentionSignal,
} from "@/types/dashboard"

type AttentionPanelCardProps = {
  signals: DashboardAttentionSignal[]
  isLoading: boolean
  className?: string
}

const SEVERITY_STYLES: Record<
  DashboardAttentionSeverity,
  {
    borderClass: string
    badgeBgClass: string
    iconColorClass: string
  }
> = {
  critical: {
    borderClass:
      "border-[var(--trend-negative)]/30 bg-[color-mix(in_srgb,var(--trend-negative)_7%,var(--surface))]",
    badgeBgClass:
      "bg-[color-mix(in_srgb,var(--trend-negative)_14%,transparent)]",
    iconColorClass: "text-[var(--trend-negative)]",
  },
  warning: {
    borderClass:
      "border-[var(--warning)]/30 bg-[color-mix(in_srgb,var(--warning-wash)_70%,var(--surface))]",
    badgeBgClass: "bg-[var(--warning-wash)]",
    iconColorClass: "text-[var(--warning)]",
  },
  info: {
    borderClass: "border-stroke bg-glass/65",
    badgeBgClass:
      "bg-[color-mix(in_srgb,var(--v3-accent)_14%,transparent)]",
    iconColorClass: "text-[var(--v3-accent)]",
  },
  positive: {
    borderClass:
      "border-[var(--trend-positive)]/25 bg-[color-mix(in_srgb,var(--trend-positive)_7%,var(--surface))]",
    badgeBgClass:
      "bg-[color-mix(in_srgb,var(--trend-positive)_14%,transparent)]",
    iconColorClass: "text-[var(--trend-positive)]",
  },
}

function renderSeverityIcon(severity: DashboardAttentionSeverity) {
  if (severity === "critical" || severity === "warning") {
    return <AlertTriangle className="size-4" aria-hidden />
  }
  if (severity === "positive") {
    return <CheckCircle2 className="size-4" aria-hidden />
  }
  return <AlertCircle className="size-4" aria-hidden />
}

export function AttentionPanelCard({
  signals,
  isLoading,
  className,
}: AttentionPanelCardProps) {
  const visibleSignals = signals.slice(0, 3)

  return (
    <section
      aria-label="Things worth a look"
      className={cn(
        "v3-panel flex flex-col justify-between gap-4 p-4 sm:p-5",
        className,
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="space-y-0.5">
          <h2 className="text-base font-bold tracking-tight text-foreground">
            Things worth a look
          </h2>
          <p className="text-xs text-muted-foreground">
            Deterministic checks from verified account and month data
          </p>
        </div>

        <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-stroke bg-glass px-2.5 py-0.5 text-[11px] font-semibold text-muted-foreground">
          <Sparkles className="size-3 text-[var(--v3-accent)]" aria-hidden />
          {visibleSignals.length}
        </span>
      </div>

      {isLoading && visibleSignals.length === 0 ? (
        <div className="space-y-2.5" aria-busy="true">
          <Skeleton className="h-20 w-full rounded-2xl" />
          <Skeleton className="h-20 w-full rounded-2xl" />
        </div>
      ) : visibleSignals.length === 0 ? (
        <div className="flex min-h-[180px] flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-stroke px-4 py-6 text-center">
          <CheckCircle2
            className="size-5 text-[var(--trend-positive)]"
            aria-hidden
          />
          <p className="text-sm font-semibold text-foreground">
            Everything looks calm right now
          </p>
          <p className="max-w-xs text-xs text-muted-foreground">
            No urgent card bills, budget overruns, or goal alerts require your
            attention.
          </p>
        </div>
      ) : (
        <ul className="space-y-2.5" role="list">
          {visibleSignals.map((signal) => {
            const tone = SEVERITY_STYLES[signal.severity]
            return (
              <li key={signal.id}>
                <Link
                  to={signal.route}
                  className={cn(
                    "group flex items-start gap-3 rounded-2xl border p-3.5 transition-colors hover:bg-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    tone.borderClass,
                  )}
                >
                  <div
                    className={cn(
                      "mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-xl",
                      tone.badgeBgClass,
                      tone.iconColorClass,
                    )}
                  >
                    {renderSeverityIcon(signal.severity)}
                  </div>

                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-xs font-bold leading-snug text-foreground sm:text-[13px]">
                        {signal.title}
                      </p>
                      {signal.metricText ? (
                        <span className="shrink-0 rounded-full bg-glass px-2 py-0.5 text-[11px] font-bold text-foreground tabular-nums">
                          {signal.metricText}
                        </span>
                      ) : null}
                    </div>
                    <p className="text-xs leading-relaxed text-muted-foreground">
                      {signal.detail}
                    </p>
                    <span className="inline-flex items-center gap-1 pt-0.5 text-[11px] font-semibold text-[var(--v3-accent)] group-hover:underline">
                      {signal.actionLabel}
                      <ArrowUpRight className="size-3" aria-hidden />
                    </span>
                  </div>
                </Link>
              </li>
            )
          })}
        </ul>
      )}

      <p className="border-t border-stroke pt-2.5 text-[11px] text-muted-foreground">
        Rule-based signals · Selected month & active account scope
      </p>
    </section>
  )
}
