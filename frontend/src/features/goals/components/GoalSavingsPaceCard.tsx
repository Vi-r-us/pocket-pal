import { useId, useMemo, useState } from "react"
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  XAxis,
  YAxis,
} from "recharts"
import { AlertCircle, ChevronDown, ChevronUp, RefreshCw } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { formatMinorCurrency } from "@/features/transactions/utils/presentation"
import { useMediaQuery } from "@/hooks/useMediaQuery"
import type { GoalListItem, GoalPaceSeries } from "@/types/goal"
import {
  buildPaceTableRows,
  formatGoalCompactAxis,
  formatGoalPaceVarianceText,
  selectChartXTicks,
} from "../utils/goalsAnalytics"
import { formatGoalDateLabel } from "../utils/goalsPresentation"

type GoalSavingsPaceCardProps = {
  goals: readonly GoalListItem[]
  selectedGoalId: string | null
  onSelectGoalId: (publicId: string) => void
  pace: GoalPaceSeries | null
  isLoading: boolean
  error: string
  onRetry: () => void
}

export const GoalSavingsPaceCard = ({
  goals,
  selectedGoalId,
  onSelectGoalId,
  pace,
  isLoading,
  error,
  onRetry,
}: GoalSavingsPaceCardProps) => {
  const gradientId = useId().replace(/:/g, "")
  const isCompact = useMediaQuery("(max-width: 639px)")
  const prefersReducedMotion = useMediaQuery("(prefers-reduced-motion: reduce)")
  const [showTable, setShowTable] = useState(false)

  const selectableGoals = useMemo(
    () =>
      [...goals].sort((left, right) => {
        if (left.status !== right.status) {
          return left.status === "active" ? -1 : 1
        }
        return left.name.localeCompare(right.name)
      }),
    [goals],
  )

  const chartConfig = useMemo<ChartConfig>(
    () => ({
      actual_saved_minor: {
        label: "Actual saved",
        color: "var(--v3-accent)",
      },
      even_target_pace_minor: {
        label: "Even target pace",
        color: "var(--muted-foreground)",
      },
    }),
    [],
  )

  const chartData = useMemo(() => pace?.points ?? [], [pace?.points])
  const hasDeadline = Boolean(pace?.end_date)
  const currencyCode = pace?.target_currency ?? "INR"

  const xTicks = useMemo(
    () =>
      selectChartXTicks(
        chartData,
        isCompact ? 3 : 6,
        (point) => point.label,
      ),
    [chartData, isCompact],
  )

  const tableRows = useMemo(() => buildPaceTableRows(pace), [pace])
  const varianceText = formatGoalPaceVarianceText(pace)

  const chartAriaLabel = pace
    ? `${pace.goal_name}: cumulative saved ${formatMinorCurrency(pace.actual_saved_minor, currencyCode)}${
        pace.even_target_pace_minor !== null
          ? ` compared against even target pace ${formatMinorCurrency(pace.even_target_pace_minor, currencyCode)}`
          : " (no deadline target)"
      }`
    : "Goal savings pace chart"

  return (
    <article
      aria-labelledby="goal-pace-heading"
      className="v3-panel flex h-full min-w-0 flex-col overflow-hidden rounded-[22px] border border-stroke"
    >
      <div className="flex flex-wrap items-start justify-between gap-2.5 border-b border-stroke px-4 py-4 md:px-5">
        <div className="min-w-0 flex-1">
          <h3
            id="goal-pace-heading"
            className="text-[14px] font-bold tracking-[-0.025em] text-foreground"
          >
            Savings pace
          </h3>
          <p className="mt-0.5 text-[11px] leading-snug text-muted-foreground">
            {hasDeadline
              ? "Cumulative savings compared with a straight-line target"
              : "Cumulative posted savings toward this flexible goal"}
          </p>
        </div>

        {selectableGoals.length > 0 ? (
          <Select
            value={selectedGoalId ?? undefined}
            onValueChange={onSelectGoalId}
          >
            <SelectTrigger
              aria-label="Select goal for Savings Pace"
              className="h-9 w-full rounded-[10px] border-stroke-strong bg-card px-2.5 text-xs font-semibold sm:w-[190px]"
            >
              <SelectValue placeholder="Choose goal" />
            </SelectTrigger>
            <SelectContent align="end">
              {selectableGoals.map((goal) => (
                <SelectItem
                  key={goal.public_id}
                  value={goal.public_id}
                  className="text-xs"
                >
                  {goal.name} ({goal.target_currency}
                  {goal.status === "archived" ? ", Archived" : ""})
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : null}
      </div>

      <div className="flex flex-1 flex-col justify-between p-4 md:p-5">
        {isLoading && !pace ? (
          <div className="space-y-3" aria-label="Loading savings pace">
            <Skeleton className="h-[210px] w-full rounded-xl" />
            <div className="flex justify-between">
              <Skeleton className="h-3 w-32" />
              <Skeleton className="h-3 w-28" />
            </div>
          </div>
        ) : error ? (
          <div
            role="alert"
            className="flex min-h-[220px] flex-col items-center justify-center gap-2 rounded-[16px] border border-dashed border-stroke px-4 py-6 text-center"
          >
            <AlertCircle className="size-5 text-trend-negative" aria-hidden />
            <p className="text-xs font-semibold text-foreground">{error}</p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onRetry}
              className="mt-1 h-8 rounded-[10px] border-stroke-strong text-xs"
            >
              <RefreshCw className="mr-1.5 size-3.5" aria-hidden />
              Retry pace
            </Button>
          </div>
        ) : !pace ? (
          <div className="flex min-h-[220px] flex-col items-center justify-center rounded-[16px] border border-dashed border-stroke px-4 py-6 text-center">
            <p className="text-xs font-bold text-foreground">No goals to plot</p>
            <p className="mt-1 max-w-[260px] text-[11px] text-muted-foreground">
              Create a savings goal to view cumulative contribution velocity over
              time.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {pace.goal_status === "archived" ? (
              <p className="rounded-[10px] border border-stroke bg-chip px-3 py-1.5 text-[11px] text-muted-foreground">
                Showing archived goal history from {formatGoalDateLabel(pace.start_date)}.
              </p>
            ) : null}

            <div className="rounded-[16px] border border-stroke bg-card p-3">
              <ChartContainer
                config={chartConfig}
                aria-label={chartAriaLabel}
                className="h-[205px] w-full"
              >
                <ComposedChart
                  data={chartData}
                  margin={{ top: 8, right: 10, left: -8, bottom: 0 }}
                >
                  <defs>
                    <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                      <stop
                        offset="0%"
                        stopColor="var(--v3-accent)"
                        stopOpacity={0.28}
                      />
                      <stop
                        offset="100%"
                        stopColor="var(--v3-accent)"
                        stopOpacity={0}
                      />
                    </linearGradient>
                  </defs>
                  <CartesianGrid
                    vertical={false}
                    stroke="var(--stroke)"
                    strokeDasharray="3 3"
                  />
                  <XAxis
                    dataKey="label"
                    ticks={xTicks}
                    tickLine={false}
                    axisLine={false}
                    tickMargin={8}
                    tick={{ fill: "var(--muted-foreground)", fontSize: 10 }}
                  />
                  <YAxis
                    width={54}
                    tickLine={false}
                    axisLine={false}
                    tickMargin={6}
                    tick={{ fill: "var(--muted-foreground)", fontSize: 10 }}
                    tickFormatter={(value) =>
                      formatGoalCompactAxis(Number(value), currencyCode)
                    }
                  />
                  <ChartTooltip
                    cursor={{
                      stroke: "var(--stroke-strong)",
                      strokeDasharray: "4 4",
                    }}
                    content={
                      <ChartTooltipContent
                        formatter={(value, name) => {
                          const numeric =
                            typeof value === "number" ? value : Number(value)
                          const formatted = Number.isFinite(numeric)
                            ? formatMinorCurrency(numeric, currencyCode)
                            : "—"
                          const label =
                            name === "actual_saved_minor" ||
                            name === "Actual saved"
                              ? "Actual saved"
                              : "Even target pace"
                          return [formatted, label]
                        }}
                      />
                    }
                  />
                  {hasDeadline ? (
                    <Line
                      type="linear"
                      dataKey="even_target_pace_minor"
                      name="Even target pace"
                      stroke="var(--muted-foreground)"
                      strokeWidth={1.75}
                      strokeDasharray="6 6"
                      dot={false}
                      activeDot={false}
                      isAnimationActive={!prefersReducedMotion}
                    />
                  ) : null}
                  <Area
                    type="monotone"
                    dataKey="actual_saved_minor"
                    name="Actual saved"
                    stroke="var(--v3-accent)"
                    strokeWidth={2.5}
                    fill={`url(#${gradientId})`}
                    dot={{ r: 2.5, fill: "var(--v3-accent)", strokeWidth: 0 }}
                    activeDot={{
                      r: 4.5,
                      fill: "var(--v3-accent)",
                      stroke: "var(--background)",
                      strokeWidth: 2,
                    }}
                    isAnimationActive={!prefersReducedMotion}
                  />
                </ComposedChart>
              </ChartContainer>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] tabular-nums text-muted-foreground">
              <span>
                Actual saved{" "}
                <strong className="font-bold text-foreground">
                  {formatMinorCurrency(pace.actual_saved_minor, currencyCode)}
                </strong>
              </span>
              {pace.even_target_pace_minor !== null ? (
                <span>
                  Even pace{" "}
                  <strong className="font-bold text-foreground">
                    {formatMinorCurrency(pace.even_target_pace_minor, currencyCode)}
                  </strong>
                </span>
              ) : (
                <span>{varianceText}</span>
              )}
            </div>

            {pace.future_attributed_minor > 0 ? (
              <p className="text-[10.5px] text-muted-foreground">
                Plus{" "}
                {formatMinorCurrency(pace.future_attributed_minor, currencyCode)}{" "}
                dated after today (total recorded progress:{" "}
                {formatMinorCurrency(pace.total_goal_progress_minor, currencyCode)}).
              </p>
            ) : null}

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-stroke pt-3 text-[11px] text-muted-foreground">
              <div className="flex flex-wrap items-center gap-4">
                <span className="inline-flex items-center gap-1.5">
                  <span
                    className="size-2.5 rounded-full bg-v3-accent"
                    aria-hidden
                  />
                  <span>Actual saved (solid)</span>
                </span>
                {hasDeadline ? (
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      className="inline-block w-3.5 border-t-2 border-dashed border-muted-foreground"
                      aria-hidden
                    />
                    <span>Even target pace (dashed)</span>
                  </span>
                ) : null}
              </div>

              <button
                type="button"
                aria-expanded={showTable}
                onClick={() => setShowTable((prev) => !prev)}
                className="inline-flex cursor-pointer items-center gap-1 font-semibold text-v3-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span>{showTable ? "Hide data table" : "View data table"}</span>
                {showTable ? (
                  <ChevronUp className="size-3.5" aria-hidden />
                ) : (
                  <ChevronDown className="size-3.5" aria-hidden />
                )}
              </button>
            </div>

            <p className="text-[10.5px] leading-relaxed text-muted-foreground">
              {pace.reconstruction_note}
            </p>

            {showTable ? (
              <div className="max-h-[210px] overflow-auto rounded-[12px] border border-stroke bg-card">
                <table className="w-full border-collapse text-left text-[11px] tabular-nums">
                  <thead className="sticky top-0 border-b border-stroke bg-chip text-[10px] font-bold uppercase tracking-[0.05em] text-muted-foreground">
                    <tr>
                      <th scope="col" className="px-3 py-2">
                        Checkpoint
                      </th>
                      <th scope="col" className="px-3 py-2 text-right">
                        Actual saved
                      </th>
                      {hasDeadline ? (
                        <th scope="col" className="px-3 py-2 text-right">
                          Even target
                        </th>
                      ) : null}
                    </tr>
                  </thead>
                  <tbody>
                    {tableRows.map((row) => (
                      <tr
                        key={`${row.monthKey}-${row.cutoffDate}`}
                        className="border-b border-stroke last:border-b-0"
                      >
                        <td className="px-3 py-1.5 text-foreground">
                          {row.label}
                          {row.isCurrentPeriod ? " (to date)" : ""}
                        </td>
                        <td className="px-3 py-1.5 text-right font-semibold text-foreground">
                          {formatMinorCurrency(row.actualMinor, currencyCode)}
                        </td>
                        {hasDeadline ? (
                          <td className="px-3 py-1.5 text-right text-muted-foreground">
                            {row.evenPaceMinor !== null
                              ? formatMinorCurrency(row.evenPaceMinor, currencyCode)
                              : "—"}
                          </td>
                        ) : null}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}
          </div>
        )}
      </div>
    </article>
  )
}
