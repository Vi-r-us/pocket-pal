import { useId, useMemo } from "react"
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  XAxis,
  YAxis,
} from "recharts"
import { AlertCircle, RotateCcw } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart"
import { SegmentedControl, type SegmentedControlOption } from "@/components/ui/segmented-control"
import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"
import type {
  BudgetCategoryType,
  BudgetMonthStatus,
  BudgetPaceMode,
  BudgetPaceSeries,
} from "../types"
import {
  formatPaceCompactAxis,
  formatPaceFooterSummary,
  toCompactCurrency,
  toCurrency,
} from "../utils"

type BudgetSpendingPaceCardProps = {
  monthLabel: string
  currencyCode: string | null
  analyticsType: BudgetCategoryType
  paceMode: BudgetPaceMode
  onPaceModeChange: (mode: BudgetPaceMode) => void
  paceSeries: BudgetPaceSeries | null
  monthStatus: BudgetMonthStatus
  isLoading: boolean
  error: string
  onRetry: () => void
}

const PACE_MODE_OPTIONS: ReadonlyArray<SegmentedControlOption<BudgetPaceMode>> = [
  { value: "cumulative", label: "Total", ariaLabel: "Cumulative monthly pace" },
  { value: "daily", label: "Daily", ariaLabel: "Daily activity pace" },
]

const COPY_BY_TYPE: Record<
  BudgetCategoryType,
  {
    title: string
    actualLegend: string
    cumulativeCaption: string
    dailyCaption: string
    colorVar: string
  }
> = {
  expense: {
    title: "Spending pace",
    actualLegend: "All expenses",
    cumulativeCaption: "Cumulative expenses against an even monthly target",
    dailyCaption: "Daily expenses against an even daily target",
    colorVar: "var(--v3-accent)",
  },
  income: {
    title: "Income progress",
    actualLegend: "Received",
    cumulativeCaption: "Cumulative income received against monthly target",
    dailyCaption: "Daily income received against an even daily target",
    colorVar: "var(--type-income)",
  },
  savings: {
    title: "Savings progress",
    actualLegend: "Saved",
    cumulativeCaption: "Cumulative savings contributions against monthly target",
    dailyCaption: "Daily savings contributions against an even daily target",
    colorVar: "var(--type-savings)",
  },
}

const SHORT_MONTHS = [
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
]

function formatShortDayTick(isoDate: string, fallbackDay: number): string {
  const parts = isoDate.split("-")
  if (parts.length !== 3) return `Day ${fallbackDay}`
  const monthIdx = Number(parts[1]) - 1
  const day = Number(parts[2])
  const monthShort = SHORT_MONTHS[monthIdx] ?? ""
  return monthShort ? `${monthShort} ${day}` : `Day ${fallbackDay}`
}

export const BudgetSpendingPaceCard = ({
  monthLabel,
  currencyCode,
  analyticsType,
  paceMode,
  onPaceModeChange,
  paceSeries,
  monthStatus,
  isLoading,
  error,
  onRetry,
}: BudgetSpendingPaceCardProps) => {
  const gradientId = useId().replace(/:/g, "")
  const copy = COPY_BY_TYPE[analyticsType]

  const chartConfig = useMemo<ChartConfig>(
    () => ({
      actualValue: {
        label: copy.actualLegend,
        color: copy.colorVar,
      },
      targetValue: {
        label: "Even target pace",
        color: "var(--muted-foreground)",
      },
    }),
    [copy.actualLegend, copy.colorVar],
  )

  const chartData = useMemo(() => {
    if (!paceSeries) return []
    return paceSeries.days.map((point) => ({
      day: point.day,
      date: point.date,
      shortDate: formatShortDayTick(point.date, point.day),
      isElapsed: point.is_elapsed,
      actualValue:
        paceMode === "daily"
          ? point.actual_daily_minor
          : point.actual_cumulative_minor,
      targetValue:
        paceMode === "daily"
          ? point.planned_daily_minor
          : point.planned_cumulative_minor,
    }))
  }, [paceMode, paceSeries])

  const xTicks = useMemo(() => {
    const count = chartData.length
    if (count <= 1) return chartData.map((d) => d.shortDate)
    const indexes = [
      0,
      Math.floor((count - 1) / 3),
      Math.floor(((count - 1) * 2) / 3),
      count - 1,
    ]
    return [
      ...new Set(
        indexes.map((idx) => chartData[idx]?.shortDate).filter(Boolean),
      ),
    ]
  }, [chartData])

  const footer = useMemo(() => {
    if (!paceSeries) return null
    return formatPaceFooterSummary(paceSeries, paceMode, monthStatus)
  }, [monthStatus, paceMode, paceSeries])

  const formatMoney = (minor: number) =>
    currencyCode ? toCurrency(minor, currencyCode) : "—"

  const summaryAria = paceSeries
    ? `${copy.title} (${paceMode}) for ${monthLabel}. ${copy.actualLegend}: ${formatMoney(paceSeries.actual_minor)} vs planned ${formatMoney(paceSeries.planned_minor)}.`
    : `${copy.title} for ${monthLabel}`

  return (
    <article
      aria-labelledby="pace-heading"
      className="v3-panel flex h-full min-w-0 flex-col overflow-hidden"
    >
      <div className="flex flex-wrap items-start justify-between gap-2.5 border-b border-stroke px-4 py-4 md:px-[19px] md:pb-[15px] md:pt-[19px]">
        <div className="min-w-0">
          <h3
            id="pace-heading"
            className="text-[13px] font-bold tracking-[-0.025em] text-foreground md:text-sm"
          >
            {copy.title}
          </h3>
          <p className="mt-1 text-[10.5px] leading-snug text-muted-foreground">
            {paceMode === "daily" ? copy.dailyCaption : copy.cumulativeCaption}
          </p>
        </div>

        <SegmentedControl
          value={paceMode}
          onValueChange={onPaceModeChange}
          options={PACE_MODE_OPTIONS}
          ariaLabel="Spending chart mode"
          className="w-fit shrink-0"
          itemClassName="px-2.5 py-1 text-[11px]"
        />
      </div>

      <div className="flex flex-1 flex-col justify-between p-4 md:p-[19px]">
        {isLoading ? (
          <div className="space-y-3" aria-label="Loading spending pace">
            <Skeleton className="h-[196px] w-full rounded-xl" />
            <div className="flex justify-between">
              <Skeleton className="h-3 w-28" />
              <Skeleton className="h-3 w-24" />
            </div>
          </div>
        ) : error ? (
          <div className="flex min-h-[210px] flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-stroke px-4 py-6 text-center">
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
              Retry pace
            </Button>
          </div>
        ) : !paceSeries || !paceSeries.has_activity_or_plan ? (
          <div className="flex min-h-[210px] flex-col items-center justify-center rounded-xl border border-dashed border-stroke px-4 py-6 text-center">
            <strong className="text-[13px] font-semibold text-foreground">
              No activity yet
            </strong>
            <p className="mt-1 max-w-[260px] text-[11px] text-muted-foreground">
              Choose a populated month or add{" "}
              {analyticsType === "savings" ? "a" : "an"} {analyticsType} category
              budget for {monthLabel}.
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            <ChartContainer
              config={chartConfig}
              aria-label={summaryAria}
              className="h-[212px] w-full"
            >
              <ComposedChart
                data={chartData}
                margin={{ top: 8, right: 8, left: -12, bottom: 0 }}
              >
                <defs>
                  <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={copy.colorVar} stopOpacity={0.25} />
                    <stop offset="100%" stopColor={copy.colorVar} stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid
                  vertical={false}
                  stroke="var(--stroke)"
                  strokeDasharray="3 3"
                />
                <XAxis
                  dataKey="shortDate"
                  ticks={xTicks}
                  tickLine={false}
                  axisLine={false}
                  tickMargin={8}
                  tick={{ fill: "var(--muted-foreground)", fontSize: 10 }}
                />
                <YAxis
                  width={52}
                  tickLine={false}
                  axisLine={false}
                  tickMargin={6}
                  tick={{ fill: "var(--muted-foreground)", fontSize: 10 }}
                  tickFormatter={(value) =>
                    formatPaceCompactAxis(Number(value), currencyCode)
                  }
                />
                <ChartTooltip
                  cursor={{ stroke: "var(--stroke-strong)", strokeDasharray: "4 4" }}
                  content={
                    <ChartTooltipContent
                      formatter={(value, name) => {
                        const numeric =
                          typeof value === "number" ? value : Number(value)
                        const formatted = Number.isFinite(numeric)
                          ? formatMoney(numeric)
                          : "—"
                        const label =
                          name === "actualValue" || name === copy.actualLegend
                            ? copy.actualLegend
                            : "Even target pace"
                        return [formatted, label]
                      }}
                    />
                  }
                />
                <Line
                  type="linear"
                  dataKey="targetValue"
                  name="targetValue"
                  stroke="var(--muted-foreground)"
                  strokeWidth={1.75}
                  strokeDasharray="6 6"
                  dot={false}
                  activeDot={false}
                  isAnimationActive={false}
                />
                <Area
                  type="monotone"
                  dataKey="actualValue"
                  name="actualValue"
                  stroke={copy.colorVar}
                  strokeWidth={2.5}
                  fill={`url(#${gradientId})`}
                  connectNulls={false}
                  dot={false}
                  activeDot={{
                    r: 4,
                    fill: copy.colorVar,
                    stroke: "var(--background)",
                    strokeWidth: 2,
                  }}
                  isAnimationActive={false}
                />
              </ComposedChart>
            </ChartContainer>

            {footer ? (
              <div className="flex flex-wrap items-center justify-between gap-2 text-[10.5px] text-muted-foreground tabular-nums">
                <span>
                  {footer.actualLabel}{" "}
                  <b className="font-bold text-foreground">
                    {formatMoney(footer.actualMinor)}
                  </b>
                </span>
                <span>
                  {footer.planLabel}{" "}
                  <b className="font-bold text-foreground">
                    {formatMoney(footer.planMinor)}
                  </b>
                </span>
              </div>
            ) : null}

            {paceSeries.future_attributed_minor > 0 && currencyCode ? (
              <p className="text-[10px] text-muted-foreground">
                Includes {toCompactCurrency(paceSeries.future_attributed_minor, currencyCode)}{" "}
                attributed to later dates in {monthLabel}.
              </p>
            ) : null}
          </div>
        )}

        <div className="mt-4 flex flex-wrap items-center gap-4 border-t border-stroke pt-3 text-[11px] text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <span
              className="size-2.5 rounded-full"
              style={{ backgroundColor: copy.colorVar }}
              aria-hidden
            />
            <span>{copy.actualLegend}</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              className={cn(
                "inline-block w-3.5 border-t-2 border-dashed border-muted-foreground",
              )}
              aria-hidden
            />
            <span>Even target pace</span>
          </span>
        </div>
      </div>
    </article>
  )
}
