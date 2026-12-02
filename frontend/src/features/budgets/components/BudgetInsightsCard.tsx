import {
  AlertCircle,
  CheckCircle2,
  ChevronRight,
  Info,
  RotateCcw,
  Target,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"
import type { BudgetComparisonData, BudgetInsightItem } from "../types"
import {
  buildBudgetInsightCopy,
  formatComparisonSummary,
} from "../utils"

type BudgetInsightsCardProps = {
  monthLabel: string
  currencyCode: string | null
  insights: BudgetInsightItem[]
  comparison: BudgetComparisonData | null
  isLoading: boolean
  error: string
  onRetry: () => void
  onSelectInsight: (insight: BudgetInsightItem) => void
}

function renderInsightIcon(code: BudgetInsightItem["code"]) {
  if (code === "over_budget") {
    return <AlertCircle className="size-4" aria-hidden />
  }
  if (code === "near_limit") {
    return <Target className="size-4" aria-hidden />
  }
  if (code === "unbudgeted_expense") {
    return <Info className="size-4" aria-hidden />
  }
  return <CheckCircle2 className="size-4" aria-hidden />
}

export const BudgetInsightsCard = ({
  monthLabel,
  currencyCode,
  insights,
  comparison,
  isLoading,
  error,
  onRetry,
  onSelectInsight,
}: BudgetInsightsCardProps) => {
  const comparisonText = formatComparisonSummary(comparison, monthLabel)

  return (
    <article
      aria-labelledby="insights-heading"
      className="v3-panel flex h-full min-w-0 flex-col overflow-hidden"
    >
      <div className="flex items-start justify-between gap-3 border-b border-stroke px-4 py-4 md:px-[19px] md:pb-[15px] md:pt-[19px]">
        <div className="min-w-0">
          <h3
            id="insights-heading"
            className="text-[13px] font-bold tracking-[-0.025em] text-foreground md:text-sm"
          >
            Things worth a look
          </h3>
          <p className="mt-1 text-[10.5px] leading-snug text-muted-foreground">
            Signals worth noticing, without the noise
          </p>
        </div>

        <span className="grid size-7 shrink-0 place-items-center rounded-[9px] bg-chip text-v3-accent">
          <Target className="size-4" aria-hidden />
        </span>
      </div>

      <div className="flex flex-1 flex-col justify-between p-4 md:p-[19px]">
        {isLoading ? (
          <div className="space-y-2.5" aria-label="Loading budget insights">
            {Array.from({ length: 2 }).map((_, index) => (
              <div
                key={index}
                className="flex items-start gap-3 rounded-[13px] border border-stroke bg-background-alt p-3"
              >
                <Skeleton className="size-[30px] shrink-0 rounded-[11px]" />
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-3.5 w-36" />
                  <Skeleton className="h-3 w-full" />
                </div>
              </div>
            ))}
          </div>
        ) : error ? (
          <div className="flex min-h-[200px] flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-stroke px-4 py-6 text-center">
            <AlertCircle className="size-5 text-destructive" aria-hidden />
            <p className="text-xs font-semibold text-foreground">{error}</p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onRetry}
              className="mt-1 h-8 rounded-[10px] border-stroke-strong bg-background-alt text-xs"
            >
              <RotateCcw className="size-3.5" aria-hidden />
              Retry insights
            </Button>
          </div>
        ) : (
          <div className="flex min-h-[196px] flex-col justify-center gap-2.5">
            {insights.map((insight) => {
              const copy = buildBudgetInsightCopy(insight, currencyCode)
              const markClass =
                insight.severity === "over"
                  ? "is-over"
                  : insight.severity === "warn"
                    ? "is-warn"
                    : ""

              const content = (
                <>
                  <span className={cn("budget-insight-mark", markClass)}>
                    {renderInsightIcon(insight.code)}
                  </span>
                  <span className="min-w-0 flex-1">
                    <strong className="block text-[11.5px] font-bold leading-snug text-foreground">
                      {copy.title}
                    </strong>
                    <small className="mt-0.5 block text-[10.5px] leading-relaxed text-muted-foreground">
                      {copy.description}
                    </small>
                  </span>
                  {copy.isActionable ? (
                    <ChevronRight
                      className="mt-1.5 size-3.5 shrink-0 text-muted-foreground"
                      aria-hidden
                    />
                  ) : null}
                </>
              )

              if (!copy.isActionable) {
                return (
                  <div
                    key={insight.code}
                    className="flex w-full items-start gap-3 rounded-[13px] border border-stroke bg-background-alt p-3 text-left"
                  >
                    {content}
                  </div>
                )
              }

              return (
                <button
                  key={insight.code}
                  type="button"
                  onClick={() => onSelectInsight(insight)}
                  className="flex w-full items-start gap-3 rounded-[13px] border border-stroke bg-background-alt p-3 text-left transition-colors hover:border-stroke-strong hover:bg-raised focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                >
                  {content}
                </button>
              )
            })}
          </div>
        )}
      </div>

      <div className="border-t border-stroke px-4 py-3 text-[11px] leading-snug text-muted-foreground tabular-nums md:px-[19px]">
        {comparisonText}
      </div>
    </article>
  )
}
