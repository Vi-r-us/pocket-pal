import { useMemo, useState } from "react"
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Label as RechartsLabel,
  Pie,
  PieChart,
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
import { Skeleton } from "@/components/ui/skeleton"
import { formatMinorCurrency } from "@/features/transactions/utils/presentation"
import { useMediaQuery } from "@/hooks/useMediaQuery"
import { cn } from "@/lib/utils"
import type { GoalContributionsSummary, GoalFundingMix } from "@/types/goal"
import {
  buildContributionTableRows,
  buildFundingMixSlices,
  formatGoalCompactAxis,
  formatMixPercentLabel,
  formatReportingScopeCaption,
  selectChartXTicks,
} from "../utils/goalsAnalytics"

type GoalContributionsCardProps = {
  months: 6 | 12
  onMonthsChange: (months: 6 | 12) => void
  viewMode: "bars" | "mix"
  onViewModeChange: (mode: "bars" | "mix") => void
  availableCurrencies: readonly string[]
  reportingCurrency: string
  currencyOnly: boolean
  onCurrencyChange: (currency: string) => void
  onCurrencyOnlyToggle: (nextOnly: boolean) => void
  contributions: GoalContributionsSummary | null
  fundingMix: GoalFundingMix | null
  isLoading: boolean
  error: string
  onRetry: () => void
}

export const GoalContributionsCard = ({
  months,
  onMonthsChange,
  viewMode,
  onViewModeChange,
  availableCurrencies,
  reportingCurrency,
  currencyOnly,
  onCurrencyChange,
  onCurrencyOnlyToggle,
  contributions,
  fundingMix,
  isLoading,
  error,
  onRetry,
}: GoalContributionsCardProps) => {
  const isCompact = useMediaQuery("(max-width: 639px)")
  const prefersReducedMotion = useMediaQuery("(prefers-reduced-motion: reduce)")
  const [showTable, setShowTable] = useState(false)

  const chartConfig = useMemo<ChartConfig>(
    () => ({
      allocated_minor: { label: "Allocated", color: "var(--v3-accent)" },
      transferred_minor: { label: "Transferred", color: "var(--type-savings)" },
      unclassified_minor: {
        label: "Unclassified (legacy)",
        color: "var(--muted-foreground)",
      },
    }),
    [],
  )

  const series = useMemo(
    () => contributions?.series ?? [],
    [contributions?.series],
  )
  const totals = contributions?.totals ?? {
    allocated_minor: 0,
    transferred_minor: 0,
    unclassified_minor: 0,
    total_minor: 0,
  }
  const hasUnclassified = totals.unclassified_minor > 0
  const hasMultiCurrencies = availableCurrencies.length > 1
  const resolvedCurrency = contributions?.reporting_currency || reportingCurrency || "INR"

  const xTicks = useMemo(
    () =>
      selectChartXTicks(
        series,
        isCompact ? 4 : months === 12 ? 6 : 6,
        (item) => item.label,
      ),
    [series, isCompact, months],
  )

  const mixSlices = useMemo(() => buildFundingMixSlices(fundingMix), [fundingMix])
  const nonZeroMixSlices = useMemo(
    () => mixSlices.filter((slice) => slice.amountMinor > 0),
    [mixSlices],
  )
  const tableRows = useMemo(
    () => buildContributionTableRows(contributions),
    [contributions],
  )
  const scopeCaption = formatReportingScopeCaption(contributions)

  return (
    <article
      aria-labelledby="goal-contributions-heading"
      className="v3-panel flex h-full min-w-0 flex-col overflow-hidden rounded-[22px] border border-stroke"
    >
      <div className="flex flex-wrap items-start justify-between gap-2.5 border-b border-stroke px-4 py-4 md:px-5">
        <div className="min-w-0 flex-1">
          <h3
            id="goal-contributions-heading"
            className="text-[14px] font-bold tracking-[-0.025em] text-foreground"
          >
            {viewMode === "mix" ? "Funding mix" : "Monthly contributions"}
          </h3>
          <p className="mt-0.5 text-[11px] leading-snug text-muted-foreground">
            {viewMode === "mix"
              ? `Share of allocated vs. transferred savings (${months}M)`
              : "Primary savings entries grouped by reporting month"}
          </p>
        </div>

        <div
          className="inline-flex rounded-[11px] border border-stroke bg-background-alt p-0.5"
          role="group"
          aria-label="Contribution window and view"
        >
          <button
            type="button"
            aria-pressed={viewMode === "bars" && months === 6}
            onClick={() => {
              onMonthsChange(6)
              onViewModeChange("bars")
            }}
            className={cn(
              "min-h-[30px] cursor-pointer rounded-[8px] px-2.5 text-[11px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              viewMode === "bars" && months === 6
                ? "bg-raised text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            6M
          </button>
          <button
            type="button"
            aria-pressed={viewMode === "bars" && months === 12}
            onClick={() => {
              onMonthsChange(12)
              onViewModeChange("bars")
            }}
            className={cn(
              "min-h-[30px] cursor-pointer rounded-[8px] px-2.5 text-[11px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              viewMode === "bars" && months === 12
                ? "bg-raised text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            12M
          </button>
          <button
            type="button"
            aria-pressed={viewMode === "mix"}
            onClick={() =>
              onViewModeChange(viewMode === "mix" ? "bars" : "mix")
            }
            className={cn(
              "min-h-[30px] cursor-pointer rounded-[8px] px-2.5 text-[11px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              viewMode === "mix"
                ? "bg-raised text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            Mix
          </button>
        </div>
      </div>

      <div className="flex flex-1 flex-col justify-between p-4 md:p-5">
        {hasMultiCurrencies ? (
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-[12px] border border-stroke bg-card px-3 py-2 text-[11px]">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-semibold text-soft">Currency:</span>
              {availableCurrencies.map((code) => (
                <button
                  key={code}
                  type="button"
                  aria-pressed={resolvedCurrency === code}
                  onClick={() => onCurrencyChange(code)}
                  className={cn(
                    "cursor-pointer rounded-full border px-2 py-0.5 text-[10px] font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    resolvedCurrency === code
                      ? "border-v3-accent bg-[color-mix(in_srgb,var(--v3-accent)_16%,transparent)] text-foreground"
                      : "border-stroke bg-chip text-muted-foreground hover:text-foreground",
                  )}
                >
                  {code}
                </button>
              ))}
            </div>
            <button
              type="button"
              aria-pressed={currencyOnly}
              onClick={() => onCurrencyOnlyToggle(!currencyOnly)}
              className="cursor-pointer font-semibold text-v3-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {currencyOnly
                ? `Showing ${resolvedCurrency} goals only`
                : `Converting all to ${resolvedCurrency}`}
            </button>
          </div>
        ) : null}

        {isLoading && !contributions ? (
          <div className="space-y-3" aria-label="Loading contributions chart">
            <Skeleton className="h-[210px] w-full rounded-xl" />
            <div className="flex justify-between">
              <Skeleton className="h-3 w-28" />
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
              Retry analytics
            </Button>
          </div>
        ) : viewMode === "mix" ? (
          <div className="space-y-3">
            {totals.total_minor === 0 ? (
              <div className="flex min-h-[205px] flex-col items-center justify-center rounded-[16px] border border-dashed border-stroke bg-card px-4 py-6 text-center">
                <p className="text-xs font-bold text-foreground">
                  No contributions in the {months}M window
                </p>
                <p className="mt-1 max-w-[260px] text-[11px] text-muted-foreground">
                  0% allocated · 0% transferred. Record savings toward an active
                  goal to inspect funding composition.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 items-center gap-3 rounded-[16px] border border-stroke bg-card p-3 sm:grid-cols-[0.9fr_1.1fr]">
                <ChartContainer
                  config={chartConfig}
                  aria-label={`Funding mix across ${months} months in ${resolvedCurrency}. Total ${formatMinorCurrency(totals.total_minor, resolvedCurrency)}`}
                  className="mx-auto aspect-square h-[190px] w-[190px]"
                >
                  <PieChart>
                    <ChartTooltip
                      content={
                        <ChartTooltipContent
                          hideLabel
                          formatter={(value, name) => [
                            formatMinorCurrency(Number(value) || 0, resolvedCurrency),
                            name,
                          ]}
                        />
                      }
                    />
                    <Pie
                      data={nonZeroMixSlices}
                      dataKey="amountMinor"
                      nameKey="label"
                      innerRadius={52}
                      outerRadius={78}
                      paddingAngle={2}
                      cornerRadius={4}
                      stroke="var(--card)"
                      strokeWidth={2}
                      isAnimationActive={!prefersReducedMotion}
                    >
                      {nonZeroMixSlices.map((slice) => (
                        <Cell key={slice.key} fill={slice.colorVar} />
                      ))}
                      <RechartsLabel
                        content={({ viewBox }) => {
                          if (viewBox && "cx" in viewBox && "cy" in viewBox) {
                            const cx = viewBox.cx as number
                            const cy = viewBox.cy as number
                            return (
                              <text
                                x={cx}
                                y={cy}
                                textAnchor="middle"
                                dominantBaseline="middle"
                              >
                                <tspan
                                  x={cx}
                                  y={cy - 5}
                                  className="fill-foreground text-base font-extrabold tabular-nums"
                                >
                                  {formatMixPercentLabel(
                                    fundingMix?.allocated_percent,
                                  )}
                                </tspan>
                                <tspan
                                  x={cx}
                                  y={cy + 13}
                                  className="fill-muted-foreground text-[10px]"
                                >
                                  allocated
                                </tspan>
                              </text>
                            )
                          }
                          return null
                        }}
                      />
                    </Pie>
                  </PieChart>
                </ChartContainer>

                <div className="space-y-2">
                  {mixSlices.map((slice) => (
                    <div
                      key={slice.key}
                      className="flex items-center justify-between gap-2 rounded-[11px] border border-stroke bg-chip px-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 font-bold text-foreground">
                          <span
                            className="size-2.5 shrink-0 rounded-full"
                            style={{ backgroundColor: slice.colorVar }}
                            aria-hidden
                          />
                          <span className="truncate">{slice.label}</span>
                        </div>
                        <p className="mt-0.5 truncate text-[10px] text-muted-foreground">
                          {slice.description}
                        </p>
                      </div>

                      <div className="shrink-0 text-right tabular-nums">
                        <p className="font-bold text-foreground">
                          {formatMinorCurrency(slice.amountMinor, resolvedCurrency)}
                        </p>
                        <p className="text-[10px] font-semibold text-soft">
                          {formatMixPercentLabel(slice.percent)}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            <div className="rounded-[16px] border border-stroke bg-card p-3">
              <ChartContainer
                config={chartConfig}
                aria-label={`${months}-month contributions chart in ${resolvedCurrency}. Total ${formatMinorCurrency(totals.total_minor, resolvedCurrency)}`}
                className="h-[205px] w-full"
              >
                <BarChart
                  data={series}
                  margin={{ top: 8, right: 8, left: -8, bottom: 0 }}
                >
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
                      formatGoalCompactAxis(Number(value), resolvedCurrency)
                    }
                  />
                  <ChartTooltip
                    cursor={{ fill: "color-mix(in srgb, var(--hover) 70%, transparent)" }}
                    content={
                      <ChartTooltipContent
                        formatter={(value, name) => {
                          const numeric =
                            typeof value === "number" ? value : Number(value)
                          const formatted = formatMinorCurrency(
                            Number.isFinite(numeric) ? numeric : 0,
                            resolvedCurrency,
                          )
                          return [formatted, String(name)]
                        }}
                      />
                    }
                  />
                  <Bar
                    stackId="contributions"
                    dataKey="allocated_minor"
                    name="Allocated"
                    fill="var(--v3-accent)"
                    isAnimationActive={!prefersReducedMotion}
                  />
                  <Bar
                    stackId="contributions"
                    dataKey="transferred_minor"
                    name="Transferred"
                    fill="var(--type-savings)"
                    isAnimationActive={!prefersReducedMotion}
                  />
                  {hasUnclassified ? (
                    <Bar
                      stackId="contributions"
                      dataKey="unclassified_minor"
                      name="Unclassified"
                      fill="var(--muted-foreground)"
                      isAnimationActive={!prefersReducedMotion}
                    />
                  ) : null}
                </BarChart>
              </ChartContainer>
            </div>
          </div>
        )}

        <div className="mt-3 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] tabular-nums text-muted-foreground">
            <span>
              {months}-month total{" "}
              <strong className="font-bold text-foreground">
                {formatMinorCurrency(totals.total_minor, resolvedCurrency)}
              </strong>
            </span>
            <span>
              Transferred{" "}
              <strong className="font-bold text-foreground">
                {formatMinorCurrency(totals.transferred_minor, resolvedCurrency)}
              </strong>
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-stroke pt-3 text-[11px] text-muted-foreground">
            <div className="flex flex-wrap items-center gap-3.5">
              <span className="inline-flex items-center gap-1.5">
                <span className="size-2.5 rounded-full bg-v3-accent" aria-hidden />
                <span>Allocated</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span
                  className="size-2.5 rounded-full bg-type-savings"
                  aria-hidden
                />
                <span>Transferred</span>
              </span>
              {hasUnclassified ? (
                <span className="inline-flex items-center gap-1.5">
                  <span
                    className="size-2.5 rounded-full bg-muted-foreground"
                    aria-hidden
                  />
                  <span>Unclassified</span>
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
            {scopeCaption
              ? `${scopeCaption} · Current month totals reflect entries recorded to date. `
              : ""}
            Allocations track earmarked savings without moving balances into
            separate reserve accounts.
          </p>

          {showTable ? (
            <div className="max-h-[210px] overflow-auto rounded-[12px] border border-stroke bg-card">
              <table className="w-full border-collapse text-left text-[11px] tabular-nums">
                <thead className="sticky top-0 border-b border-stroke bg-chip text-[10px] font-bold uppercase tracking-[0.05em] text-muted-foreground">
                  <tr>
                    <th scope="col" className="px-3 py-2">
                      Month
                    </th>
                    <th scope="col" className="px-3 py-2 text-right">
                      Allocated
                    </th>
                    <th scope="col" className="px-3 py-2 text-right">
                      Transferred
                    </th>
                    {hasUnclassified ? (
                      <th scope="col" className="px-3 py-2 text-right">
                        Unclassified
                      </th>
                    ) : null}
                    <th scope="col" className="px-3 py-2 text-right">
                      Total
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {tableRows.map((row) => (
                    <tr
                      key={row.month_key}
                      className="border-b border-stroke last:border-b-0"
                    >
                      <td className="px-3 py-1.5 text-foreground">
                        {row.label}
                        {row.is_incomplete ? " (in progress)" : ""}
                      </td>
                      <td className="px-3 py-1.5 text-right text-foreground">
                        {formatMinorCurrency(row.allocated_minor, resolvedCurrency)}
                      </td>
                      <td className="px-3 py-1.5 text-right text-foreground">
                        {formatMinorCurrency(row.transferred_minor, resolvedCurrency)}
                      </td>
                      {hasUnclassified ? (
                        <td className="px-3 py-1.5 text-right text-muted-foreground">
                          {formatMinorCurrency(
                            row.unclassified_minor,
                            resolvedCurrency,
                          )}
                        </td>
                      ) : null}
                      <td className="px-3 py-1.5 text-right font-semibold text-foreground">
                        {formatMinorCurrency(row.total_minor, resolvedCurrency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </div>
      </div>
    </article>
  )
}
