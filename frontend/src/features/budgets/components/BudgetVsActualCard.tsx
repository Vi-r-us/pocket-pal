import { createElement } from "react"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { resolveCategoryIcon } from "@/lib/categoryIcons"
import { cn } from "@/lib/utils"
import type {
  BudgetCategoryType,
  BudgetChartSortOption,
  BudgetVsActualDataPoint,
} from "../types"
import {
  formatProgressLabel,
  getActualLabelForType,
  toCompactCurrency,
} from "../utils"

type BudgetVsActualCardProps = {
  analyticsType: BudgetCategoryType
  currencyCode: string | null
  chartSort: BudgetChartSortOption
  onChartSortChange: (value: BudgetChartSortOption) => void
  rows: BudgetVsActualDataPoint[]
  onSelectCategory?: (categoryId: number) => void
}

const HEADINGS: Record<BudgetCategoryType, { title: string; subtitle: string }> = {
  expense: {
    title: "Budget vs actual",
    subtitle: "What you have used of each category limit",
  },
  income: {
    title: "Target vs actual",
    subtitle: "Income received against planned targets",
  },
  savings: {
    title: "Target vs actual",
    subtitle: "Savings achieved against your targets",
  },
}

export const BudgetVsActualCard = ({
  analyticsType,
  currencyCode,
  chartSort,
  onChartSortChange,
  rows,
  onSelectCategory,
}: BudgetVsActualCardProps) => {
  const copy = HEADINGS[analyticsType]
  const actualDotColor =
    analyticsType === "savings"
      ? "bg-type-savings"
      : analyticsType === "income"
        ? "bg-type-income"
        : "bg-trend-positive"

  const formatAmount = (minor: number) =>
    currencyCode ? toCompactCurrency(minor, currencyCode) : "—"

  return (
    <article
      aria-labelledby="budget-vs-actual-heading"
      className="v3-panel flex h-full min-w-0 flex-col overflow-hidden"
    >
      <div className="flex items-start justify-between gap-3 border-b border-stroke px-4 py-4 md:px-[19px] md:pb-[15px] md:pt-[19px]">
        <div className="min-w-0">
          <h3
            id="budget-vs-actual-heading"
            className="text-[13px] font-bold tracking-[-0.025em] text-foreground md:text-sm"
          >
            {copy.title}
          </h3>
          <p className="mt-1 text-[10.5px] leading-snug text-muted-foreground">
            {copy.subtitle}
          </p>
        </div>

        <Select
          value={chartSort}
          onValueChange={(value) => {
            if (value === "planned" || value === "utilization") {
              onChartSortChange(value)
            }
          }}
        >
          <SelectTrigger
            className="h-[34px] w-fit max-w-[155px] shrink-0 rounded-[10px] border-stroke-strong bg-background-alt px-2.5 text-[11px] font-medium text-soft"
            aria-label="Sort categories in chart"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent align="end">
            <SelectItem value="planned">Largest budget</SelectItem>
            <SelectItem value="utilization">Most used</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div className="flex flex-1 flex-col justify-between p-4 md:p-[19px]">
        {rows.length === 0 ? (
          <div className="flex min-h-[210px] flex-col items-center justify-center rounded-xl border border-dashed border-stroke px-4 py-6 text-center">
            <strong className="text-[13px] font-semibold text-foreground">
              Nothing to compare yet
            </strong>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Add {analyticsType} budgets for this month to see category progress.
            </p>
          </div>
        ) : (
          <ul
            role="list"
            aria-label={`${copy.title} for ${analyticsType} budgets`}
            className="flex min-h-[224px] flex-col justify-center gap-4"
          >
            {rows.map((row) => {
              const Icon = resolveCategoryIcon(row.icon_key)
              const fillClass =
                row.category_type === "savings"
                  ? "is-savings"
                  : row.category_type === "expense" && row.health === "over"
                    ? "is-over"
                    : row.category_type === "expense" && row.health === "near"
                      ? "is-near"
                      : ""

              const showOverTick =
                row.category_type === "expense" && row.progress_percent > 100

              const barRowInner = (
                <>
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="hidden size-[27px] shrink-0 place-items-center rounded-[9px] bg-chip text-soft md:grid">
                      {createElement(Icon, {
                        className: "size-[15px]",
                        "aria-hidden": true,
                      })}
                    </span>
                    <span className="truncate text-left text-[10px] font-semibold text-foreground md:text-[11px]">
                      {row.category}
                    </span>
                  </div>

                  <div
                    className="budget-bar-track"
                    role="progressbar"
                    aria-label={`${row.category} ${formatProgressLabel(row.progress_percent)}`}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={Math.round(row.progress_percent_for_bar)}
                  >
                    <div
                      className={cn("budget-utilization-fill", fillClass)}
                      style={{
                        width: `${row.progress_percent_for_bar.toFixed(1)}%`,
                      }}
                    />
                    {showOverTick ? (
                      <span className="budget-bar-over-tick" aria-hidden />
                    ) : null}
                  </div>

                  <div className="text-right leading-tight tabular-nums">
                    <strong className="block truncate text-[10px] font-bold text-foreground md:text-[11px]">
                      {formatAmount(row.actual_minor)}
                    </strong>
                    <small className="block truncate text-[9px] text-muted-foreground">
                      {formatProgressLabel(row.progress_percent)} of{" "}
                      {formatAmount(row.budget_minor)}
                    </small>
                  </div>
                </>
              )

              return (
                <li key={row.category_id} className="min-w-0">
                  {onSelectCategory ? (
                    <button
                      type="button"
                      onClick={() => onSelectCategory(row.category_id)}
                      aria-label={`View ${row.category} details`}
                      className="grid w-full min-w-0 grid-cols-[minmax(86px,0.96fr)_minmax(92px,1.2fr)_minmax(72px,0.82fr)] items-center gap-2 rounded-[10px] px-1 py-1 text-left transition-colors hover:bg-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring md:grid-cols-[minmax(112px,1.05fr)_minmax(95px,1.36fr)_minmax(86px,0.85fr)] md:gap-3"
                    >
                      {barRowInner}
                    </button>
                  ) : (
                    <div className="grid min-w-0 grid-cols-[minmax(86px,0.96fr)_minmax(92px,1.2fr)_minmax(72px,0.82fr)] items-center gap-2 md:grid-cols-[minmax(112px,1.05fr)_minmax(95px,1.36fr)_minmax(86px,0.85fr)] md:gap-3">
                      {barRowInner}
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        )}

        <div className="mt-4 flex flex-wrap items-center justify-center gap-4 text-[10px] text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <i
              className={cn("inline-block size-[7px] rounded-full", actualDotColor)}
              aria-hidden
            />
            {getActualLabelForType(analyticsType)} amount
          </span>
          <span className="inline-flex items-center gap-1.5">
            <i
              className="inline-block size-[7px] rounded-full bg-muted-foreground/60"
              aria-hidden
            />
            Planned {analyticsType === "expense" ? "limit" : "target"}
          </span>
        </div>
      </div>
    </article>
  )
}
