import { useId } from "react"
import { ArrowDownLeft, ArrowUpRight, ReceiptText } from "lucide-react"
import { Skeleton } from "@/components/ui/skeleton"
import {
  computeCashFlowSparklinePoints,
  formatMinorCurrency,
  formatNetCashFlowCurrency,
  toMinorNumber,
  type TransactionTableRow,
} from "@/features/transactions/utils/presentation"
import { cn } from "@/lib/utils"
import type { TransactionSummaryData } from "@/types/transaction"

type TransactionsSummaryGridProps = {
  summary: TransactionSummaryData | null
  totalCount: number
  rows: TransactionTableRow[]
  isLoading: boolean
}

export const TransactionsSummaryGrid = ({
  summary,
  totalCount,
  rows,
  isLoading,
}: TransactionsSummaryGridProps) => {
  const sparklineGradientId = useId()
  const summaryCurrency = summary?.totals.currency_code ?? null
  const hasMixedCurrency =
    !summaryCurrency && (summary?.currency_breakdown.length ?? 0) > 1

  const incomeMinor = toMinorNumber(summary?.totals.income_minor ?? 0)
  const expenseMinor = toMinorNumber(summary?.totals.expense_minor ?? 0)
  const netMinor = toMinorNumber(summary?.totals.net_cash_flow_minor ?? 0)
  const entryCount = summary?.totals.transaction_count ?? totalCount

  const netValue = summaryCurrency
    ? formatNetCashFlowCurrency(netMinor, summaryCurrency)
    : "—"
  const incomeValue = summaryCurrency
    ? formatMinorCurrency(incomeMinor, summaryCurrency)
    : "—"
  const expenseValue = summaryCurrency
    ? formatMinorCurrency(expenseMinor, summaryCurrency)
    : "—"

  const metricsFooter = hasMixedCurrency
    ? "Mixed currencies"
    : summaryCurrency
      ? `${summaryCurrency} · filtered`
      : "filtered"

  const sparkline = computeCashFlowSparklinePoints(rows)

  const cashFlowSignalText = hasMixedCurrency
    ? "Mixed currencies"
    : netMinor > 0
      ? "Positive cash flow"
      : netMinor < 0
        ? "Expenses exceed income"
        : "Balanced cash flow"

  const isNegativeFlow = !hasMixedCurrency && netMinor < 0

  if (isLoading && !summary) {
    return (
      <section
        aria-label="Financial overview loading"
        className="grid grid-cols-2 gap-[11px] md:grid-cols-[1.22fr_1fr_1fr] xl:grid-cols-[1.25fr_0.92fr_0.92fr_0.66fr] xl:gap-[14px]"
      >
        <div className="v3-stat-card v3-hero-card col-span-2 min-h-[177px] rounded-[19px] p-[19px] md:col-span-1 md:min-h-[155px] md:rounded-[20px] md:p-[17px] xl:min-h-[182px] xl:rounded-[22px] xl:p-[19px_20px_16px]">
          <Skeleton className="h-4 w-28" />
          <Skeleton className="mt-5 h-9 w-40" />
          <Skeleton className="mt-4 h-3.5 w-32" />
        </div>
        <div className="v3-stat-card min-h-[124px] rounded-[19px] p-[15px_14px] md:min-h-[155px] md:rounded-[20px] md:p-[17px] xl:min-h-[182px] xl:rounded-[22px] xl:p-[19px_20px_16px]">
          <Skeleton className="h-4 w-20" />
          <Skeleton className="mt-5 h-7 w-28" />
          <Skeleton className="mt-3 h-3 w-32" />
        </div>
        <div className="v3-stat-card min-h-[124px] rounded-[19px] p-[15px_14px] md:min-h-[155px] md:rounded-[20px] md:p-[17px] xl:min-h-[182px] xl:rounded-[22px] xl:p-[19px_20px_16px]">
          <Skeleton className="h-4 w-24" />
          <Skeleton className="mt-5 h-7 w-28" />
          <Skeleton className="mt-3 h-3 w-32" />
        </div>
        <div className="v3-stat-card hidden min-h-[182px] rounded-[22px] p-[19px_20px_16px] xl:block">
          <Skeleton className="h-4 w-20" />
          <Skeleton className="mt-5 h-8 w-16" />
          <Skeleton className="mt-3 h-3 w-28" />
        </div>
      </section>
    )
  }

  return (
    <section
      aria-label="Financial overview"
      className="grid grid-cols-2 items-stretch gap-[11px] md:grid-cols-[1.22fr_1fr_1fr] xl:grid-cols-[1.25fr_0.92fr_0.92fr_0.66fr] xl:gap-[14px]"
    >
      <article className="v3-stat-card v3-hero-card col-span-2 min-h-[177px] min-w-0 rounded-[19px] p-[19px] md:col-span-1 md:min-h-[155px] md:rounded-[20px] md:p-[17px] xl:min-h-[182px] xl:rounded-[22px] xl:px-5 xl:pb-4 xl:pt-[19px]">
        <div className="relative z-10 flex items-center gap-2 text-xs font-semibold text-soft md:text-xs">
          <span className="hidden size-[29px] shrink-0 place-items-center rounded-[10px] border border-stroke bg-hover text-v3-accent md:grid">
            <ArrowUpRight className="size-3.5" aria-hidden />
          </span>
          <span>Net cash flow</span>
        </div>

        <div
          className={cn(
            "relative z-10 mt-[17px] truncate font-bold leading-[1.14] tracking-[-0.045em] tabular-nums md:mt-3.5",
            "text-[clamp(26px,8vw,34px)] md:text-[29px] xl:text-[clamp(26px,2.4vw,34px)]",
            isNegativeFlow ? "text-type-expense" : "text-foreground",
          )}
        >
          {netValue}
        </div>

        <div
          className={cn(
            "relative z-20 mt-[9px] flex items-center gap-1.5 text-[11px] font-semibold",
            hasMixedCurrency
              ? "text-muted-foreground"
              : isNegativeFlow
                ? "text-type-expense"
                : "text-type-income",
          )}
        >
          <span
            className={cn(
              "size-1.5 rounded-full",
              hasMixedCurrency
                ? "bg-muted-foreground/70"
                : isNegativeFlow
                  ? "bg-type-expense shadow-[0_0_0_4px_rgba(255,146,156,0.14)]"
                  : "bg-type-income shadow-[0_0_0_4px_rgba(124,218,170,0.14)]",
            )}
            aria-hidden
          />
          <span className="truncate">{cashFlowSignalText}</span>
        </div>

        {sparkline ? (
          <svg
            className="pointer-events-none absolute bottom-0 right-0 z-[1] w-[53%] max-w-[230px] opacity-85 md:w-[43%]"
            viewBox="0 0 230 137"
            aria-hidden="true"
          >
            <defs>
              <linearGradient id={sparklineGradientId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--line-chart)" stopOpacity="0.34" />
                <stop offset="100%" stopColor="var(--line-chart)" stopOpacity="0" />
              </linearGradient>
            </defs>
            <path d={sparkline.areaPath} fill={`url(#${sparklineGradientId})`} />
            <path
              d={sparkline.linePath}
              fill="none"
              stroke="var(--line-chart)"
              strokeWidth="2.4"
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          </svg>
        ) : null}
      </article>

      <article className="v3-stat-card min-h-[124px] min-w-0 rounded-[19px] px-3.5 py-[15px] md:min-h-[155px] md:rounded-[20px] md:p-[17px] xl:min-h-[182px] xl:rounded-[22px] xl:px-5 xl:pb-4 xl:pt-[19px]">
        <div className="relative z-10 flex items-center gap-2 text-[11px] font-semibold text-muted-foreground md:text-xs">
          <span className="hidden size-[29px] shrink-0 place-items-center rounded-[10px] border border-stroke bg-hover text-type-income md:grid">
            <ArrowDownLeft className="size-3.5" aria-hidden />
          </span>
          <span>Income</span>
        </div>

        <div className="relative z-10 mt-[17px] truncate text-[clamp(17px,5vw,21px)] font-bold leading-[1.14] tracking-[-0.045em] text-foreground tabular-nums md:mt-3.5 md:text-[22px] xl:text-[clamp(20px,2vw,27px)]">
          {incomeValue}
        </div>

        <div className="relative z-10 mt-[9px] truncate text-[10px] text-muted-foreground md:mt-2.5 md:text-[11px]">
          <span className="text-type-income">Incoming</span> · {metricsFooter}
        </div>
      </article>

      <article className="v3-stat-card min-h-[124px] min-w-0 rounded-[19px] px-3.5 py-[15px] md:min-h-[155px] md:rounded-[20px] md:p-[17px] xl:min-h-[182px] xl:rounded-[22px] xl:px-5 xl:pb-4 xl:pt-[19px]">
        <div className="relative z-10 flex items-center gap-2 text-[11px] font-semibold text-muted-foreground md:text-xs">
          <span className="hidden size-[29px] shrink-0 place-items-center rounded-[10px] border border-stroke bg-hover text-type-expense md:grid">
            <ArrowUpRight className="size-3.5" aria-hidden />
          </span>
          <span>Expenses</span>
        </div>

        <div className="relative z-10 mt-[17px] truncate text-[clamp(17px,5vw,21px)] font-bold leading-[1.14] tracking-[-0.045em] text-foreground tabular-nums md:mt-3.5 md:text-[22px] xl:text-[clamp(20px,2vw,27px)]">
          {expenseValue}
        </div>

        <div className="relative z-10 mt-[9px] truncate text-[10px] text-muted-foreground md:mt-2.5 md:text-[11px]">
          <span className="text-type-expense">Outgoing</span> · {metricsFooter}
        </div>
      </article>

      <article className="v3-stat-card hidden min-h-[182px] min-w-0 rounded-[22px] px-5 pb-4 pt-[19px] xl:block">
        <div className="relative z-10 flex items-center gap-2 text-xs font-semibold text-muted-foreground">
          <span className="grid size-[29px] shrink-0 place-items-center rounded-[10px] border border-stroke bg-hover text-v3-accent">
            <ReceiptText className="size-3.5" aria-hidden />
          </span>
          <span>Entries</span>
        </div>

        <div className="relative z-10 mt-3.5 truncate text-[32px] font-bold leading-[1.14] tracking-[-0.045em] text-foreground tabular-nums">
          {entryCount}
        </div>

        <div className="relative z-10 mt-2.5 truncate text-[11px] text-muted-foreground">
          Matching current list
        </div>
      </article>
    </section>
  )
}
