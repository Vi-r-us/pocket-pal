import { createElement, useMemo, useState } from "react"
import { Link } from "react-router-dom"
import { ArrowUpRight, EyeOff } from "lucide-react"
import { Label, Pie, PieChart } from "recharts"
import { ChartContainer, ChartTooltip, type ChartConfig } from "@/components/ui/chart"
import { Skeleton } from "@/components/ui/skeleton"
import { BALANCE_PRIVACY_MASK } from "@/features/accounts/utils/portfolio"
import { formatMinorCurrency } from "@/features/transactions/utils/presentation"
import { resolveCategoryIcon } from "@/lib/categoryIcons"
import { formatYyyyMmLabel } from "@/lib/month"
import type {
  DashboardExpenseBreakdownItem,
  DashboardExpenseBreakdownSummary,
  DashboardSectionState,
} from "@/types/dashboard"
import { buildTransactionDrilldownUrl } from "../utils/dashboardDerivers"
import { minorToMajorUnit } from "../utils/dashboardPresentation"
import { DashboardSectionErrorCard } from "./DashboardSectionFeedback"

export type SpendingBreakdownViewMode = "bars" | "donut"

type DonutDatum = {
  key: string
  label: string
  value: number
  amountMinor: number
  sharePercent: number
  fill: string
  categoryId: number | null
  isOtherBucket: boolean
}

type SpendingBreakdownCardProps = {
  expenseBreakdown: DashboardSectionState<DashboardExpenseBreakdownSummary>
  selectedYyyyMm: number
  privacyMaskActive: boolean
}

export function SpendingBreakdownCard({
  expenseBreakdown,
  selectedYyyyMm,
  privacyMaskActive,
}: SpendingBreakdownCardProps) {
  const [viewMode, setViewMode] = useState<SpendingBreakdownViewMode>("bars")

  const donutData = useMemo<DonutDatum[]>(() => {
    const data = expenseBreakdown.data
    if (!data) return []
    return data.items.map((item) => ({
      key: item.key,
      label: item.label,
      value: minorToMajorUnit(item.amountMinor, data.currencyCode),
      amountMinor: item.amountMinor,
      sharePercent: item.sharePercent,
      fill: item.colorVar,
      categoryId: item.categoryId,
      isOtherBucket: item.isOtherBucket,
    }))
  }, [expenseBreakdown.data])

  const donutConfig = useMemo<ChartConfig>(() => {
    const cfg: ChartConfig = {}
    for (const row of donutData) {
      cfg[row.key] = { label: row.label, color: row.fill }
    }
    return cfg
  }, [donutData])

  const getItemHref = (item: Pick<DashboardExpenseBreakdownItem, "categoryId" | "isOtherBucket">) =>
    buildTransactionDrilldownUrl({
      yyyyMm: selectedYyyyMm,
      type: "expense",
      categoryId: item.isOtherBucket ? null : item.categoryId,
    })

  const maxAmountMinor = useMemo(() => {
    const items = expenseBreakdown.data?.items ?? []
    if (items.length === 0) return 0
    return Math.max(...items.map((item) => item.amountMinor))
  }, [expenseBreakdown.data?.items])

  return (
    <section
      aria-label="Spending by category"
      className="v3-panel flex flex-col justify-between gap-4 p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="space-y-0.5">
          <h2 className="text-base font-bold tracking-tight text-foreground">
            Where money went
          </h2>
          <p className="text-xs text-muted-foreground">
            {formatYyyyMmLabel(selectedYyyyMm)} expense categories
          </p>
        </div>

        <div
          role="group"
          aria-label="Spending breakdown display mode"
          className="v4-segmented-track inline-flex items-center p-1"
        >
          <button
            type="button"
            aria-pressed={viewMode === "bars"}
            onClick={() => setViewMode("bars")}
            className="v4-segmented-item px-2.5 py-1 text-xs font-semibold"
          >
            Bars
          </button>
          <button
            type="button"
            aria-pressed={viewMode === "donut"}
            onClick={() => setViewMode("donut")}
            className="v4-segmented-item px-2.5 py-1 text-xs font-semibold"
          >
            Donut
          </button>
        </div>
      </div>

      {expenseBreakdown.status === "loading" ? (
        <div className="space-y-3 py-1" aria-busy="true">
          {[0, 1, 2, 3].map((idx) => (
            <div key={idx} className="space-y-1.5">
              <div className="flex justify-between">
                <Skeleton className="h-3.5 w-28 rounded" />
                <Skeleton className="h-3.5 w-16 rounded" />
              </div>
              <Skeleton className="h-2 w-full rounded-full" />
            </div>
          ))}
        </div>
      ) : expenseBreakdown.status === "error" ? (
        <DashboardSectionErrorCard
          title="Could not load spending breakdown"
          message={
            expenseBreakdown.error ||
            "Category expense totals could not be loaded for this month."
          }
          onRetry={expenseBreakdown.refetch}
        />
      ) : !expenseBreakdown.data || expenseBreakdown.status === "empty" ? (
        <div className="flex min-h-[190px] flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-stroke px-4 py-6 text-center">
          <p className="text-sm font-semibold text-foreground">
            No expenses in {formatYyyyMmLabel(selectedYyyyMm)}
          </p>
          <p className="max-w-xs text-xs text-muted-foreground">
            Categorized expenses will appear here once transactions are recorded.
          </p>
          <Link
            to={buildTransactionDrilldownUrl({
              yyyyMm: selectedYyyyMm,
              type: "expense",
            })}
            className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--v3-accent)] hover:underline"
          >
            Inspect month transactions
            <ArrowUpRight className="size-3.5" aria-hidden />
          </Link>
        </div>
      ) : privacyMaskActive && viewMode === "donut" ? (
        <div className="flex min-h-[210px] flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-stroke-strong bg-glass/50 px-4 py-6 text-center">
          <EyeOff className="size-5 text-muted-foreground" aria-hidden />
          <p className="text-sm font-semibold text-foreground">
            Donut hidden in privacy mode
          </p>
          <p className="max-w-xs text-xs text-muted-foreground">
            Category totals and proportions stay masked while balances are
            hidden.
          </p>
        </div>
      ) : viewMode === "bars" ? (
        <ul className="space-y-2.5" role="list">
          {expenseBreakdown.data.items.map((item) => {
            const Icon = resolveCategoryIcon(item.iconKey, "expense")
            const widthPercent =
              privacyMaskActive || maxAmountMinor <= 0
                ? 0
                : Math.max(4, Math.round((item.amountMinor / maxAmountMinor) * 100))

            return (
              <li key={item.key}>
                <Link
                  to={getItemHref(item)}
                  className="group block rounded-xl border border-transparent p-1.5 transition-colors hover:border-stroke hover:bg-glass/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <div className="flex min-w-0 items-center gap-2">
                      <span
                        className="flex size-6 shrink-0 items-center justify-center rounded-lg border border-stroke/70 bg-glass"
                        style={{ color: item.colorVar }}
                      >
                        {createElement(Icon, {
                          className: "size-3.5",
                          "aria-hidden": true,
                        })}
                      </span>
                      <span className="truncate font-semibold text-foreground group-hover:underline">
                        {item.label}
                      </span>
                      <span className="hidden text-[11px] text-muted-foreground sm:inline">
                        {item.isOtherBucket
                          ? "combined"
                          : `${item.transactionCount} tx`}
                      </span>
                    </div>

                    <div className="flex shrink-0 items-baseline gap-2 tabular-nums">
                      <span className="text-[11px] text-muted-foreground">
                        {privacyMaskActive
                          ? BALANCE_PRIVACY_MASK
                          : `${item.sharePercent.toFixed(1)}%`}
                      </span>
                      <span className="font-bold text-foreground">
                        {privacyMaskActive
                          ? BALANCE_PRIVACY_MASK
                          : formatMinorCurrency(
                              item.amountMinor,
                              expenseBreakdown.data!.currencyCode,
                            )}
                      </span>
                    </div>
                  </div>

                  <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-chip">
                    {privacyMaskActive ? null : (
                      <div
                        className="h-full rounded-full transition-all"
                        style={{
                          width: `${widthPercent}%`,
                          backgroundColor: item.colorVar,
                        }}
                      />
                    )}
                  </div>
                </Link>
              </li>
            )
          })}
        </ul>
      ) : (
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
          <div className="mx-auto w-full max-w-[205px] shrink-0">
            <ChartContainer
              config={donutConfig}
              className="aspect-square w-full max-h-[205px]"
              aria-label={`Expense category donut for ${formatYyyyMmLabel(selectedYyyyMm)}`}
            >
              <PieChart margin={{ top: 4, right: 4, bottom: 4, left: 4 }}>
                <ChartTooltip
                  cursor={false}
                  content={({ active, payload }) => {
                    if (!active || !payload?.length || !expenseBreakdown.data) {
                      return null
                    }
                    const row = payload[0]?.payload as DonutDatum | undefined
                    if (!row) return null
                    return (
                      <div className="v3-period-popover space-y-1 rounded-xl border border-stroke-strong p-2.5 text-xs shadow-lg">
                        <p className="font-semibold text-foreground">
                          {row.label}
                        </p>
                        <p className="tabular-nums text-muted-foreground">
                          <span className="font-bold text-foreground">
                            {formatMinorCurrency(
                              row.amountMinor,
                              expenseBreakdown.data.currencyCode,
                            )}
                          </span>{" "}
                          ({row.sharePercent.toFixed(1)}%)
                        </p>
                      </div>
                    )
                  }}
                />
                <Pie
                  data={donutData}
                  dataKey="value"
                  nameKey="label"
                  innerRadius={58}
                  outerRadius={84}
                  paddingAngle={1.5}
                  cornerRadius={4}
                  stroke="var(--background)"
                  strokeWidth={1.5}
                >
                  <Label
                    content={({ viewBox }) => {
                      if (
                        !viewBox ||
                        !("cx" in viewBox) ||
                        !("cy" in viewBox) ||
                        !expenseBreakdown.data
                      ) {
                        return null
                      }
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
                            y={cy - 6}
                            className="fill-foreground text-sm font-extrabold tabular-nums"
                          >
                            {formatMinorCurrency(
                              expenseBreakdown.data.positiveTotalMinor,
                              expenseBreakdown.data.currencyCode,
                            )}
                          </tspan>
                          <tspan
                            x={cx}
                            y={cy + 13}
                            className="fill-muted-foreground text-[11px]"
                          >
                            Categorized
                          </tspan>
                        </text>
                      )
                    }}
                  />
                </Pie>
              </PieChart>
            </ChartContainer>
          </div>

          <ul className="min-w-0 flex-1 space-y-1.5" role="list">
            {expenseBreakdown.data.items.map((item) => (
              <li key={item.key}>
                <Link
                  to={getItemHref(item)}
                  className="flex items-center justify-between gap-2 rounded-lg px-2 py-1 text-xs transition-colors hover:bg-glass focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <span
                      className="size-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: item.colorVar }}
                      aria-hidden
                    />
                    <span className="truncate font-medium text-foreground">
                      {item.label}
                    </span>
                  </span>
                  <span className="shrink-0 font-semibold text-foreground tabular-nums">
                    {item.sharePercent.toFixed(1)}%
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}

      {expenseBreakdown.status === "ready" && expenseBreakdown.data ? (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-stroke pt-3 text-[11px] text-muted-foreground">
          {expenseBreakdown.data.netRefundOffsetMinor > 0 && !privacyMaskActive ? (
            <span>
              Refunds reduced net monthly spending by{" "}
              <strong className="font-semibold text-type-income tabular-nums">
                {formatMinorCurrency(
                  expenseBreakdown.data.netRefundOffsetMinor,
                  expenseBreakdown.data.currencyCode,
                )}
              </strong>{" "}
              (net{" "}
              <strong className="tabular-nums text-foreground">
                {formatMinorCurrency(
                  expenseBreakdown.data.totalExpenseMinor,
                  expenseBreakdown.data.currencyCode,
                )}
              </strong>
              ).
            </span>
          ) : (
            <span>Click any category to inspect matching transactions.</span>
          )}
          <Link
            to={buildTransactionDrilldownUrl({
              yyyyMm: selectedYyyyMm,
              type: "expense",
            })}
            className="inline-flex shrink-0 items-center gap-1 font-semibold text-[var(--v3-accent)] hover:underline"
          >
            All expenses
            <ArrowUpRight className="size-3" aria-hidden />
          </Link>
        </div>
      ) : null}
    </section>
  )
}
