import { useId, useMemo, useState } from "react"
import { Link } from "react-router-dom"
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  XAxis,
  YAxis,
} from "recharts"
import { AlertTriangle, ArrowUpRight, Eye, EyeOff, Info } from "lucide-react"
import { Button } from "@/components/ui/button"
import { ChartContainer, ChartTooltip, type ChartConfig } from "@/components/ui/chart"
import { Skeleton } from "@/components/ui/skeleton"
import { toMinorNumber } from "@/features/accounts/utils/portfolio"
import {
  formatMinorCurrency,
  formatNetCashFlowCurrency,
} from "@/features/transactions/utils/presentation"
import { formatYyyyMmLabel } from "@/lib/month"
import { cn } from "@/lib/utils"
import type {
  DashboardBalanceHistorySummary,
  DashboardCashFlowRange,
  DashboardSectionState,
  MonthlyAnalyticsSeriesPoint,
} from "@/types/dashboard"
import {
  formatCompactCurrencyTick,
  formatIsoCalendarDate,
  minorToMajorUnit,
  stepChartCursorIndex,
} from "../utils/dashboardPresentation"
import { DashboardSectionErrorCard } from "./DashboardSectionFeedback"

export type DashboardPrimaryChartMode = "cashflow" | "position"

type CashFlowChartDatum = {
  yyyyMm: number
  label: string
  fullLabel: string
  income: number
  expense: number
  incomeMinor: number
  expenseMinor: number
  surplusMinor: number
  isIncomplete: boolean
}

type PositionChartDatum = {
  date: string
  axisLabel: string
  balance: number
  balanceMinor: number
  assetsMinor: number
  debtMinor: number
}

type DashboardPrimaryChartCardProps = {
  cashFlow: DashboardSectionState<{
    currencyCode: string
    minorUnit: number
    months: DashboardCashFlowRange
    series: MonthlyAnalyticsSeriesPoint[]
  }>
  balanceHistory: DashboardSectionState<DashboardBalanceHistorySummary>
  range: DashboardCashFlowRange
  onChangeRange: (range: DashboardCashFlowRange) => void
  privacyMaskActive: boolean
  onRevealBalances?: () => void
  className?: string
}

const CASH_FLOW_CONFIG: ChartConfig = {
  income: {
    label: "Income",
    color: "var(--type-income)",
  },
  expense: {
    label: "Spending",
    color: "var(--type-expense)",
  },
}

const POSITION_CONFIG: ChartConfig = {
  balance: {
    label: "Tracked position",
    color: "var(--line-chart)",
  },
}

const RANGE_OPTIONS: readonly DashboardCashFlowRange[] = [3, 6, 12]

export function DashboardPrimaryChartCard({
  cashFlow,
  balanceHistory,
  range,
  onChangeRange,
  privacyMaskActive,
  onRevealBalances,
  className,
}: DashboardPrimaryChartCardProps) {
  const [chartMode, setChartMode] = useState<DashboardPrimaryChartMode>("cashflow")
  const [hoveredAnnouncement, setHoveredAnnouncement] = useState<string>("")
  const [keyboardCursorIndex, setKeyboardCursorIndex] = useState<number | null>(null)
  const areaGradientId = useId().replace(/:/g, "_")

  const activeSection = chartMode === "cashflow" ? cashFlow : balanceHistory

  const cashFlowChartData = useMemo<CashFlowChartDatum[]>(() => {
    const data = cashFlow.data
    if (!data) return []
    const spansYears =
      data.series.length > 1 &&
      Math.floor(data.series[0].yyyy_mm / 100) !==
        Math.floor(data.series[data.series.length - 1].yyyy_mm / 100)

    return data.series.map((point) => {
      const yrSuffix = String(Math.floor(point.yyyy_mm / 100)).slice(-2)
      return {
        yyyyMm: point.yyyy_mm,
        label: spansYears ? `${point.label} '${yrSuffix}` : point.label,
        fullLabel: formatYyyyMmLabel(point.yyyy_mm),
        income: minorToMajorUnit(point.income_minor, data.currencyCode),
        expense: minorToMajorUnit(point.expense_minor, data.currencyCode),
        incomeMinor: toMinorNumber(point.income_minor),
        expenseMinor: toMinorNumber(point.expense_minor),
        surplusMinor: toMinorNumber(point.surplus_minor),
        isIncomplete: point.is_incomplete,
      }
    })
  }, [cashFlow.data])

  const cashFlowTotals = useMemo(() => {
    let incomeMinor = 0
    let expenseMinor = 0
    let surplusMinor = 0
    for (const point of cashFlowChartData) {
      incomeMinor += point.incomeMinor
      expenseMinor += point.expenseMinor
      surplusMinor += point.surplusMinor
    }
    return { incomeMinor, expenseMinor, surplusMinor }
  }, [cashFlowChartData])

  const positionChartData = useMemo<PositionChartDatum[]>(() => {
    const data = balanceHistory.data
    if (!data) return []
    const cfgPoints = data.points.map((point) => ({
      date: point.date,
      axisLabel: formatIsoCalendarDate(point.date, { includeYear: false }),
      balance: minorToMajorUnit(point.balance_minor, data.currencyCode),
      balanceMinor: toMinorNumber(point.balance_minor),
      assetsMinor: toMinorNumber(point.assets_balance_minor),
      debtMinor: toMinorNumber(point.credit_card_debt_minor),
    }))
    return cfgPoints
  }, [balanceHistory.data])

  const keyboardAnnouncement = useMemo(() => {
    if (privacyMaskActive || keyboardCursorIndex == null) return ""
    if (chartMode === "cashflow") {
      const pt = cashFlowChartData[keyboardCursorIndex]
      const currency = cashFlow.data?.currencyCode
      if (!pt || !currency) return ""
      return `${pt.fullLabel}: Income ${formatMinorCurrency(pt.incomeMinor, currency)}, Spending ${formatMinorCurrency(pt.expenseMinor, currency)}, Surplus ${formatNetCashFlowCurrency(pt.surplusMinor, currency)}`
    }
    const pt = positionChartData[keyboardCursorIndex]
    const currency = balanceHistory.data?.currencyCode
    if (!pt || !currency) return ""
    return `${formatIsoCalendarDate(pt.date)}: Tracked position ${formatMinorCurrency(pt.balanceMinor, currency)}`
  }, [
    balanceHistory.data?.currencyCode,
    cashFlow.data?.currencyCode,
    cashFlowChartData,
    chartMode,
    keyboardCursorIndex,
    positionChartData,
    privacyMaskActive,
  ])

  const handleChartKeyDown = (
    event: React.KeyboardEvent<HTMLDivElement>,
    seriesLength: number,
  ) => {
    if (seriesLength <= 0 || privacyMaskActive) return
    let nextDirection: "prev" | "next" | "first" | "last" | null = null
    if (event.key === "ArrowLeft") nextDirection = "prev"
    else if (event.key === "ArrowRight") nextDirection = "next"
    else if (event.key === "Home") nextDirection = "first"
    else if (event.key === "End") nextDirection = "last"
    else if (event.key === "Escape") {
      setKeyboardCursorIndex(null)
      return
    }
    if (!nextDirection) return
    event.preventDefault()
    setHoveredAnnouncement("")
    setKeyboardCursorIndex((current) =>
      stepChartCursorIndex(current, seriesLength, nextDirection),
    )
  }

  return (
    <section
      aria-label={
        chartMode === "cashflow"
          ? "Cash flow comparison over time"
          : "Tracked financial position history"
      }
      className={cn("v3-panel flex flex-col gap-4 p-4 sm:p-5", className)}
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-0.5">
          <h2 className="text-base font-bold tracking-tight text-foreground">
            {chartMode === "cashflow"
              ? "Cash flow"
              : "Tracked position over time"}
          </h2>
          <p className="text-xs text-muted-foreground">
            {chartMode === "cashflow"
              ? `Monthly income vs. spending (${range}-month window, ${cashFlow.data?.currencyCode ?? "INR"})`
              : `Recorded portfolio curve (${range}-month window${balanceHistory.data?.currencyCode ? `, ${balanceHistory.data.currencyCode}` : ""})`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Chart metric view"
            className="v4-segmented-track inline-flex items-center p-1"
          >
            <button
              type="button"
              aria-pressed={chartMode === "cashflow"}
              onClick={() => {
                setChartMode("cashflow")
                setHoveredAnnouncement("")
                setKeyboardCursorIndex(null)
              }}
              className="v4-segmented-item px-2.5 py-1 text-xs font-semibold"
            >
              Cash flow
            </button>
            <button
              type="button"
              aria-pressed={chartMode === "position"}
              onClick={() => {
                setChartMode("position")
                setHoveredAnnouncement("")
                setKeyboardCursorIndex(null)
              }}
              className="v4-segmented-item px-2.5 py-1 text-xs font-semibold"
            >
              Position
            </button>
          </div>

          <div
            role="group"
            aria-label="Chart time range"
            className="v4-segmented-track inline-flex items-center p-1"
          >
            {RANGE_OPTIONS.map((option) => (
              <button
                key={option}
                type="button"
                aria-pressed={range === option}
                onClick={() => {
                  onChangeRange(option)
                  setHoveredAnnouncement("")
                  setKeyboardCursorIndex(null)
                }}
                className="v4-segmented-item px-2.5 py-1 text-xs font-semibold"
              >
                {option}M
              </button>
            ))}
          </div>
        </div>
      </div>

      {privacyMaskActive ? (
        <div className="flex min-h-[250px] flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-stroke-strong bg-glass/50 px-4 py-8 text-center">
          <div className="flex size-10 items-center justify-center rounded-2xl border border-stroke bg-chip text-muted-foreground">
            <EyeOff className="size-4" aria-hidden />
          </div>
          <div className="max-w-xs space-y-1">
            <p className="text-sm font-semibold text-foreground">
              Chart hidden in privacy mode
            </p>
            <p className="text-xs text-muted-foreground">
              Historical curves, bars, and axis values are concealed while
              balance masking is active. Your {range}M range stays selected.
            </p>
          </div>
          {onRevealBalances ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onRevealBalances}
              className="h-8 gap-1.5 rounded-xl border-stroke-strong bg-glass px-3 text-xs font-semibold hover:bg-raised"
            >
              <Eye className="size-3.5" aria-hidden />
              Show balances
            </Button>
          ) : null}
        </div>
      ) : activeSection.status === "loading" ? (
        <Skeleton
          aria-label="Loading chart data"
          className="h-[255px] w-full rounded-2xl"
        />
      ) : activeSection.status === "error" ? (
        <DashboardSectionErrorCard
          title={
            chartMode === "cashflow"
              ? "Could not load cash-flow chart"
              : "Could not load position history"
          }
          message={
            activeSection.error ||
            "Historical chart series could not be loaded right now."
          }
          onRetry={activeSection.refetch}
        />
      ) : chartMode === "cashflow" ? (
        !cashFlow.data ||
        cashFlow.status === "empty" ||
        cashFlowChartData.length === 0 ? (
          <div className="flex min-h-[250px] flex-col items-center justify-center gap-2.5 rounded-2xl border border-dashed border-stroke px-4 py-8 text-center">
            <p className="text-sm font-semibold text-foreground">
              No cash-flow activity in this {range}-month window
            </p>
            <p className="max-w-sm text-xs text-muted-foreground">
              Record income or expense transactions (internal transfers and card
              repayments are excluded automatically) to visualize monthly flow.
            </p>
            <Link
              to="/transactions"
              className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--v3-accent)] hover:underline"
            >
              Go to Transactions
              <ArrowUpRight className="size-3.5" aria-hidden />
            </Link>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-4">
                <span className="inline-flex items-center gap-1.5 font-medium text-muted-foreground">
                  <span
                    className="size-2.5 rounded-full"
                    style={{ backgroundColor: "var(--type-income)" }}
                    aria-hidden
                  />
                  Income
                </span>
                <span className="inline-flex items-center gap-1.5 font-medium text-muted-foreground">
                  <span
                    className="size-2.5 rounded-full"
                    style={{ backgroundColor: "var(--type-expense)" }}
                    aria-hidden
                  />
                  Spending
                </span>
              </div>
              <span className="text-[11px] text-muted-foreground">
                Attributed dates · Excludes transfers
              </span>
            </div>

            <div
              tabIndex={0}
              role="region"
              aria-label={`Interactive cash flow chart for ${range} months. Use Left or Right arrow keys to inspect individual months.`}
              onKeyDown={(event) =>
                handleChartKeyDown(event, cashFlowChartData.length)
              }
              onBlur={() => setKeyboardCursorIndex(null)}
              className="rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
            <ChartContainer
              config={CASH_FLOW_CONFIG}
              className="aspect-auto h-[230px] w-full sm:h-[250px]"
            >
              <BarChart
                data={cashFlowChartData}
                margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
                onMouseMove={(state) => {
                  const idx =
                    typeof state?.activeTooltipIndex === "number"
                      ? state.activeTooltipIndex
                      : -1
                  const pt = idx >= 0 ? cashFlowChartData[idx] : undefined
                  if (pt && cashFlow.data) {
                    setHoveredAnnouncement(
                      `${pt.fullLabel}: Income ${formatMinorCurrency(pt.incomeMinor, cashFlow.data.currencyCode)}, Spending ${formatMinorCurrency(pt.expenseMinor, cashFlow.data.currencyCode)}`,
                    )
                  }
                }}
                onMouseLeave={() => setHoveredAnnouncement("")}
              >
                <CartesianGrid
                  vertical={false}
                  stroke="var(--stroke)"
                  strokeDasharray="3 3"
                />
                <XAxis
                  dataKey="label"
                  tickLine={false}
                  axisLine={false}
                  tickMargin={8}
                  fontSize={11}
                />
                <YAxis
                  width={56}
                  tickLine={false}
                  axisLine={false}
                  fontSize={11}
                  tickFormatter={(value) =>
                    formatCompactCurrencyTick(
                      Number(value),
                      cashFlow.data?.currencyCode ?? "INR",
                    )
                  }
                />
                <ChartTooltip
                  cursor={{ fill: "var(--chip)", fillOpacity: 0.45 }}
                  content={({ active, payload }) => {
                    if (!active || !payload?.length || !cashFlow.data) {
                      return null
                    }
                    const point = payload[0]?.payload as
                      | CashFlowChartDatum
                      | undefined
                    if (!point) return null
                    const currency = cashFlow.data.currencyCode
                    return (
                      <div className="v3-period-popover min-w-[180px] space-y-1.5 rounded-xl border border-stroke-strong p-2.5 text-xs shadow-lg">
                        <div className="flex items-center justify-between gap-2 font-semibold text-foreground">
                          <span>{point.fullLabel}</span>
                          {point.isIncomplete ? (
                            <span className="rounded-full bg-chip px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                              MTD
                            </span>
                          ) : null}
                        </div>
                        <div className="space-y-1 tabular-nums">
                          <div className="flex items-center justify-between gap-3">
                            <span className="text-muted-foreground">Income</span>
                            <span className="font-semibold text-type-income">
                              {formatMinorCurrency(point.incomeMinor, currency)}
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-3">
                            <span className="text-muted-foreground">
                              Spending
                            </span>
                            <span className="font-semibold text-type-expense">
                              {formatMinorCurrency(point.expenseMinor, currency)}
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-3 border-t border-stroke pt-1">
                            <span className="text-muted-foreground">Surplus</span>
                            <span
                              className={cn(
                                "font-semibold",
                                point.surplusMinor < 0
                                  ? "text-[var(--trend-negative)]"
                                  : "text-foreground",
                              )}
                            >
                              {formatNetCashFlowCurrency(
                                point.surplusMinor,
                                currency,
                              )}
                            </span>
                          </div>
                        </div>
                      </div>
                    )
                  }}
                />
                <Bar
                  dataKey="income"
                  name="Income"
                  fill="var(--type-income)"
                  radius={[6, 6, 0, 0]}
                  maxBarSize={22}
                />
                <Bar
                  dataKey="expense"
                  name="Spending"
                  fill="var(--type-expense)"
                  radius={[6, 6, 0, 0]}
                  maxBarSize={22}
                />
              </BarChart>
            </ChartContainer>
            </div>

            {keyboardAnnouncement ? (
              <p className="rounded-xl border border-stroke bg-glass/70 px-3 py-1.5 text-xs font-medium text-foreground tabular-nums">
                {keyboardAnnouncement}
              </p>
            ) : null}

            <div className="grid grid-cols-1 gap-2 border-t border-stroke pt-3 text-xs min-[460px]:grid-cols-3">
              <div className="min-w-0">
                <span className="text-[11px] text-muted-foreground">
                  {range}M total income
                </span>
                <p className="truncate font-bold text-foreground tabular-nums">
                  {formatMinorCurrency(
                    cashFlowTotals.incomeMinor,
                    cashFlow.data.currencyCode,
                  )}
                </p>
              </div>
              <div className="min-w-0">
                <span className="text-[11px] text-muted-foreground">
                  {range}M total spending
                </span>
                <p className="truncate font-bold text-foreground tabular-nums">
                  {formatMinorCurrency(
                    cashFlowTotals.expenseMinor,
                    cashFlow.data.currencyCode,
                  )}
                </p>
              </div>
              <div className="min-w-0">
                <span className="text-[11px] text-muted-foreground">
                  {range}M net surplus
                </span>
                <p
                  className={cn(
                    "truncate font-bold tabular-nums",
                    cashFlowTotals.surplusMinor < 0
                      ? "text-[var(--trend-negative)]"
                      : "text-[var(--trend-positive)]",
                  )}
                >
                  {formatNetCashFlowCurrency(
                    cashFlowTotals.surplusMinor,
                    cashFlow.data.currencyCode,
                  )}
                </p>
              </div>
            </div>
          </div>
        )
      ) : !balanceHistory.data ||
        balanceHistory.status === "empty" ||
        positionChartData.length === 0 ? (
        <div className="flex min-h-[250px] flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-stroke px-4 py-8 text-center">
          <Info className="size-5 text-muted-foreground" aria-hidden />
          <p className="text-sm font-semibold text-foreground">
            Historical position series unavailable for {range}M
          </p>
          <p className="max-w-sm text-xs text-muted-foreground">
            Recorded portfolio history requires active net-worth accounts with
            settled ledger snapshots.
          </p>
          <Link
            to="/accounts"
            className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--v3-accent)] hover:underline"
          >
            Inspect account history
            <ArrowUpRight className="size-3.5" aria-hidden />
          </Link>
        </div>
      ) : (
        <div className="space-y-3">
          {balanceHistory.data.historyStatus === "partial_drift" ? (
            <div className="flex items-start gap-2 rounded-xl border border-[var(--warning)]/35 bg-[var(--warning-wash)] px-3 py-2 text-xs text-foreground">
              <AlertTriangle
                className="mt-0.5 size-4 shrink-0 text-[var(--warning)]"
                aria-hidden
              />
              <span>
                Historical reconciliation drift of{" "}
                <strong className="tabular-nums">
                  {formatMinorCurrency(
                    balanceHistory.data.driftMinor,
                    balanceHistory.data.currencyCode,
                  )}
                </strong>{" "}
                was detected versus current balances; only verified recorded
                transactions are plotted.
              </span>
            </div>
          ) : balanceHistory.data.historyStatus === "flat_opening_only" ? (
            <div className="flex items-start gap-2 rounded-xl border border-stroke bg-glass/70 px-3 py-2 text-xs text-muted-foreground">
              <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
              <span>
                Only opening balances appear inside this {range}-month window.
              </span>
            </div>
          ) : null}

          <div
            tabIndex={0}
            role="region"
            aria-label={`Interactive position curve for ${range} months. Use Left or Right arrow keys to inspect historical balance snapshots.`}
            onKeyDown={(event) =>
              handleChartKeyDown(event, positionChartData.length)
            }
            onBlur={() => setKeyboardCursorIndex(null)}
            className="rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
          <ChartContainer
            config={POSITION_CONFIG}
            className="aspect-auto h-[230px] w-full sm:h-[250px]"
          >
            <AreaChart
              data={positionChartData}
              margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
              onMouseMove={(state) => {
                const idx =
                  typeof state?.activeTooltipIndex === "number"
                    ? state.activeTooltipIndex
                    : -1
                const pt = idx >= 0 ? positionChartData[idx] : undefined
                if (pt && balanceHistory.data) {
                  setHoveredAnnouncement(
                    `${formatIsoCalendarDate(pt.date)}: Tracked position ${formatMinorCurrency(pt.balanceMinor, balanceHistory.data.currencyCode)}`,
                  )
                }
              }}
              onMouseLeave={() => setHoveredAnnouncement("")}
            >
              <defs>
                <linearGradient id={areaGradientId} x1="0" y1="0" x2="0" y2="1">
                  <stop
                    offset="0%"
                    stopColor="var(--line-chart)"
                    stopOpacity={0.28}
                  />
                  <stop
                    offset="100%"
                    stopColor="var(--line-chart)"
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
                dataKey="axisLabel"
                tickLine={false}
                axisLine={false}
                tickMargin={8}
                minTickGap={24}
                fontSize={11}
              />
              <YAxis
                width={56}
                tickLine={false}
                axisLine={false}
                fontSize={11}
                tickFormatter={(value) =>
                  formatCompactCurrencyTick(
                    Number(value),
                    balanceHistory.data?.currencyCode ?? "INR",
                  )
                }
              />
              <ChartTooltip
                content={({ active, payload }) => {
                  if (!active || !payload?.length || !balanceHistory.data) {
                    return null
                  }
                  const point = payload[0]?.payload as
                    | PositionChartDatum
                    | undefined
                  if (!point) return null
                  const currency = balanceHistory.data.currencyCode
                  return (
                    <div className="v3-period-popover min-w-[180px] space-y-1.5 rounded-xl border border-stroke-strong p-2.5 text-xs shadow-lg">
                      <p className="font-semibold text-foreground">
                        {formatIsoCalendarDate(point.date)}
                      </p>
                      <div className="space-y-1 tabular-nums">
                        <div className="flex items-center justify-between gap-3">
                          <span className="text-muted-foreground">Position</span>
                          <span className="font-bold text-foreground">
                            {formatMinorCurrency(point.balanceMinor, currency)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-3">
                          <span className="text-muted-foreground">Assets</span>
                          <span>
                            {formatMinorCurrency(point.assetsMinor, currency)}
                          </span>
                        </div>
                        {point.debtMinor > 0 ? (
                          <div className="flex items-center justify-between gap-3">
                            <span className="text-muted-foreground">
                              Card debt
                            </span>
                            <span className="text-[var(--trend-negative)]">
                              {formatMinorCurrency(point.debtMinor, currency)}
                            </span>
                          </div>
                        ) : null}
                      </div>
                    </div>
                  )
                }}
              />
              <Area
                type="monotone"
                dataKey="balance"
                stroke="var(--line-chart)"
                strokeWidth={2.25}
                fill={`url(#${areaGradientId})`}
                activeDot={{ r: 4, fill: "var(--line-chart)" }}
              />
            </AreaChart>
          </ChartContainer>
          </div>

          {keyboardAnnouncement ? (
            <p className="rounded-xl border border-stroke bg-glass/70 px-3 py-1.5 text-xs font-medium text-foreground tabular-nums">
              {keyboardAnnouncement}
            </p>
          ) : null}

          <div className="grid grid-cols-1 gap-2 border-t border-stroke pt-3 text-xs min-[460px]:grid-cols-3">
            <div className="min-w-0">
              <span className="text-[11px] text-muted-foreground">
                Window net change
              </span>
              <p
                className={cn(
                  "truncate font-bold tabular-nums",
                  balanceHistory.data.netChangeMinor < 0
                    ? "text-[var(--trend-negative)]"
                    : "text-[var(--trend-positive)]",
                )}
              >
                {formatNetCashFlowCurrency(
                  balanceHistory.data.netChangeMinor,
                  balanceHistory.data.currencyCode,
                )}
              </p>
            </div>
            <div className="min-w-0">
              <span className="text-[11px] text-muted-foreground">
                Range high
              </span>
              <p className="truncate font-bold text-foreground tabular-nums">
                {formatMinorCurrency(
                  balanceHistory.data.highBalanceMinor,
                  balanceHistory.data.currencyCode,
                )}
              </p>
            </div>
            <div className="min-w-0">
              <span className="text-[11px] text-muted-foreground">
                As of {formatIsoCalendarDate(balanceHistory.data.asOfDate)}
              </span>
              <p className="truncate font-bold text-foreground tabular-nums">
                {formatMinorCurrency(
                  balanceHistory.data.endBalanceMinor,
                  balanceHistory.data.currencyCode,
                )}
              </p>
            </div>
          </div>
        </div>
      )}

      <div className="sr-only" aria-live="polite">
        {privacyMaskActive
          ? ""
          : keyboardAnnouncement || hoveredAnnouncement}
      </div>
    </section>
  )
}
