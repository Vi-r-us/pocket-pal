import type { CSSProperties } from "react"
import { useState } from "react"
import { AlertTriangle, Info } from "lucide-react"
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceLine,
  XAxis,
  YAxis,
} from "recharts"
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
import { cn } from "@/lib/utils"
import type {
  AccountListItem,
  BalanceHistoryAnalyticsData,
  BalanceHistoryPoint,
  BalanceHistoryRange,
} from "@/types/account"
import {
  formatDateOnlyShort,
  formatSignedAccountAmountOrMask,
} from "../utils/billing"
import { getAccountMinorExponent } from "../utils/portfolio"

type BalanceHistoryCardProps = {
  data: BalanceHistoryAnalyticsData | undefined
  isLoading: boolean
  isError: boolean
  scope: "portfolio" | "account"
  accountId: number | null
  currencyCode: string | null
  range: BalanceHistoryRange
  accounts: readonly AccountListItem[]
  hideBalances: boolean
  onScopeSelectionChange: (
    nextScope: "portfolio" | "account",
    nextAccountId: number | null,
  ) => void
  onRangeChange: (range: BalanceHistoryRange) => void
  onReconcileBalances?: () => void
}

const RANGE_OPTIONS: ReadonlyArray<{
  value: BalanceHistoryRange
  label: string
}> = [
  { value: "1m", label: "1M" },
  { value: "3m", label: "3M" },
  { value: "6m", label: "6M" },
  { value: "1y", label: "1Y" },
  { value: "all", label: "All" },
]

export const BalanceHistoryCard = ({
  data,
  isLoading,
  isError,
  scope,
  accountId,
  currencyCode,
  range,
  accounts,
  hideBalances,
  onScopeSelectionChange,
  onRangeChange,
  onReconcileBalances,
}: BalanceHistoryCardProps) => {
  const [selectedPoint, setSelectedPoint] =
    useState<BalanceHistoryPoint | null>(null)

  const resolvedCurrency = data?.currency_code ?? currencyCode ?? "INR"
  const minorUnit = getAccountMinorExponent(resolvedCurrency)
  const formatMoney = (minor: number, showSign = false) =>
    formatSignedAccountAmountOrMask(
      minor,
      resolvedCurrency,
      hideBalances,
      showSign,
      minorUnit,
    )

  const points = data?.points ?? []
  const factor = 10 ** minorUnit
  const chartData = points.map((pt) => ({
    ...pt,
    majorBalance: Number((pt.balance_minor / factor).toFixed(minorUnit)),
  }))

  const isSingleCard =
    data?.scope === "account" && data.account_type === "credit_card"

  const chartConfig: ChartConfig = {
    majorBalance: {
      label: isSingleCard ? "Card balance" : "Tracked balance",
      color: isSingleCard ? "var(--type-expense)" : "var(--line-chart)",
    },
  }

  const latestPoint = points.at(-1) ?? null
  const activePoint =
    selectedPoint && points.some((p) => p.date === selectedPoint.date)
      ? selectedPoint
      : latestPoint

  const headlineMinor =
    activePoint?.balance_minor ?? data?.summary?.end_balance_minor ?? 0
  const netChangeMinor = data?.summary?.net_change_minor ?? 0
  const selectValue =
    scope === "account" && accountId ? `acct:${accountId}` : "portfolio"

  const handleSelectChange = (value: string) => {
    setSelectedPoint(null)
    if (value === "portfolio") {
      onScopeSelectionChange("portfolio", null)
    } else if (value.startsWith("acct:")) {
      onScopeSelectionChange("account", Number(value.slice(5)))
    }
  }

  return (
    <article
      id="history-panel"
      aria-labelledby="balance-history-heading"
      className="flex min-w-0 flex-col rounded-[20px] border border-stroke bg-surface p-4 sm:p-5"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h4
            id="balance-history-heading"
            className="text-sm font-bold tracking-[-0.02em] text-foreground"
          >
            Account balance history
          </h4>
          <p className="mt-0.5 text-[11px] text-muted-foreground">
            Ledger-reconstructed timeline ({resolvedCurrency}) from opening balances and recorded movements.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Select
            surface="v4"
            value={selectValue}
            onValueChange={handleSelectChange}
          >
            <SelectTrigger
              aria-label="Choose balance history account scope"
              className="min-h-[36px] w-[165px] rounded-[10px] border-stroke-strong bg-background-alt text-[11px] font-semibold"
            >
              <SelectValue placeholder="Portfolio" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="portfolio">
                Portfolio ({resolvedCurrency})
              </SelectItem>
              {accounts.map((acc) => (
                <SelectItem
                  key={acc.account_id}
                  value={`acct:${acc.account_id}`}
                >
                  {acc.name} ({acc.currency_code}
                  {acc.is_active ? "" : ", Inactive"})
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <div
            role="group"
            aria-label="Balance history date range"
            className="inline-flex gap-0.5 rounded-[10px] border border-stroke bg-background-alt p-1"
          >
            {RANGE_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                aria-pressed={range === opt.value}
                onClick={() => {
                  setSelectedPoint(null)
                  onRangeChange(opt.value)
                }}
                className={cn(
                  "rounded-[7px] px-2 py-1 text-[10px] font-bold transition-colors",
                  range === opt.value
                    ? "bg-raised text-foreground shadow-2xs"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {data?.history_status === "partial_drift" ? (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-[12px] border border-warning/35 bg-warning-wash/60 px-3 py-2 text-[11px] text-soft">
          <span className="flex items-center gap-1.5">
            <AlertTriangle className="size-3.5 shrink-0 text-warning" aria-hidden />
            <span>
              Stored balance differs from transaction sum by{" "}
              <strong className="font-bold text-foreground tabular-nums">
                {formatMoney(data.drift_minor, true)}
              </strong>
              .
            </span>
          </span>
          {onReconcileBalances ? (
            <button
              type="button"
              onClick={onReconcileBalances}
              className="font-bold text-v3-accent hover:underline"
            >
              Sync balances
            </button>
          ) : null}
        </div>
      ) : null}

      <div className="mt-4 flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <strong className="text-[22px] font-extrabold tracking-[-0.04em] text-foreground tabular-nums">
            {formatMoney(headlineMinor)}
          </strong>
          {isSingleCard && headlineMinor < 0 ? (
            <span className="ml-2 text-[11px] font-semibold text-type-expense">
              ({formatMoney(Math.abs(headlineMinor))} card debt)
            </span>
          ) : null}
        </div>

        <span
          className={cn(
            "text-[11px] font-bold tabular-nums",
            netChangeMinor >= 0 ? "text-type-income" : "text-type-expense",
          )}
        >
          {formatMoney(netChangeMinor, true)} over {range.toUpperCase()}
        </span>
      </div>

      <div className="mt-3 flex-1">
        {isLoading ? (
          <Skeleton className="h-[190px] w-full rounded-[14px]" />
        ) : isError ? (
          <div className="flex h-[190px] items-center justify-center rounded-[14px] border border-destructive/35 bg-destructive/10 p-4 text-xs text-type-expense">
            Could not reconstruct balance history.
          </div>
        ) : points.length === 0 || data?.history_status === "empty_accounts" ? (
          <div className="flex h-[190px] flex-col items-center justify-center rounded-[14px] border border-dashed border-stroke bg-background-alt p-4 text-center">
            <p className="text-xs font-semibold text-foreground">
              Historical balance timeline unavailable
            </p>
            <p className="mt-1 max-w-xs text-[11px] text-muted-foreground">
              Add an active account or record transactions in {resolvedCurrency} to build a ledger-verified history curve.
            </p>
          </div>
        ) : (
          <ChartContainer
            config={chartConfig}
            style={{ "--chart-height": "195px" } as CSSProperties}
          >
            <AreaChart
              data={chartData}
              margin={{ top: 10, right: 10, left: 0, bottom: 0 }}
              onClick={(state) => {
                const payload = (
                  state as {
                    activePayload?: Array<{ payload?: BalanceHistoryPoint }>
                  } | null
                )?.activePayload?.[0]?.payload
                if (payload) {
                  setSelectedPoint(payload)
                }
              }}
            >
              <defs>
                <linearGradient id="acctBalanceHistFill" x1="0" y1="0" x2="0" y2="1">
                  <stop
                    offset="0%"
                    stopColor={
                      isSingleCard ? "var(--type-expense)" : "var(--line-chart)"
                    }
                    stopOpacity={0.28}
                  />
                  <stop
                    offset="100%"
                    stopColor={
                      isSingleCard ? "var(--type-expense)" : "var(--line-chart)"
                    }
                    stopOpacity={0.0}
                  />
                </linearGradient>
              </defs>
              <CartesianGrid
                strokeDasharray="4 4"
                stroke="var(--stroke)"
                vertical={false}
              />
              <ReferenceLine y={0} stroke="var(--stroke-strong)" strokeDasharray="3 3" />
              <XAxis
                dataKey="date"
                tickLine={false}
                axisLine={false}
                minTickGap={28}
                tickFormatter={(val) => formatDateOnlyShort(String(val)).replace(/ \d{4}$/, "")}
                stroke="var(--muted-foreground)"
                fontSize={10}
              />
              <YAxis
                tickLine={false}
                axisLine={false}
                width={52}
                stroke="var(--muted-foreground)"
                fontSize={10}
                tickFormatter={(val) =>
                  hideBalances
                    ? "••••"
                    : new Intl.NumberFormat("en-IN", {
                        notation: "compact",
                        maximumFractionDigits: 1,
                      }).format(Number(val) || 0)
                }
              />
              <ChartTooltip
                labelFormatter={(label) => formatDateOnlyShort(String(label))}
                content={
                  <ChartTooltipContent
                    formatter={(val) => [
                      formatMoney(Math.round((Number(val) || 0) * factor)),
                      isSingleCard ? "Signed balance" : "Net balance",
                    ]}
                  />
                }
              />
              <Area
                type="monotone"
                dataKey="majorBalance"
                stroke="var(--color-majorBalance)"
                strokeWidth={2.2}
                fill="url(#acctBalanceHistFill)"
                activeDot={{ r: 4.5 }}
              />
            </AreaChart>
          </ChartContainer>
        )}
      </div>

      {activePoint && points.length > 0 ? (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-[11px] border border-stroke bg-background-alt px-3 py-2 text-[10.5px]">
          <span className="font-semibold text-soft">
            {formatDateOnlyShort(activePoint.date)}
            {activePoint.tx_count > 0
              ? ` · ${activePoint.tx_count} movement${activePoint.tx_count === 1 ? "" : "s"}`
              : " · Closing balance"}
          </span>
          <span className="font-bold text-foreground tabular-nums">
            {formatMoney(activePoint.balance_minor)}
            {activePoint.daily_delta_minor !== 0 ? (
              <span
                className={cn(
                  "ml-1.5 font-semibold",
                  activePoint.daily_delta_minor > 0
                    ? "text-type-income"
                    : "text-type-expense",
                )}
              >
                ({formatMoney(activePoint.daily_delta_minor, true)})
              </span>
            ) : null}
          </span>
        </div>
      ) : null}

      <div className="mt-3 flex items-start gap-1.5 border-t border-stroke pt-2.5 text-[10px] leading-relaxed text-muted-foreground">
        <Info className="mt-0.5 size-3 shrink-0 text-v3-accent" aria-hidden />
        <span>
          {data?.history_status === "flat_opening_only"
            ? "No ledger movements posted yet in this scope; flat curve reflects recorded opening balances."
            : "Computed strictly from recorded opening balances and transaction movement dates."}
          {data?.multi_currency_scope_active && scope === "portfolio"
            ? ` Multi-currency portfolio scoped strictly to ${resolvedCurrency}.`
            : ""}
        </span>
      </div>
    </article>
  )
}
