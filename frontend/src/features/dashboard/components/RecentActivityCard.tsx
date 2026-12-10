import { createElement } from "react"
import { Link } from "react-router-dom"
import { ArrowRightLeft, ArrowUpRight, ReceiptText } from "lucide-react"
import { Skeleton } from "@/components/ui/skeleton"
import { BALANCE_PRIVACY_MASK } from "@/features/accounts/utils/portfolio"
import { formatSignedMinorCurrency } from "@/features/transactions/utils/presentation"
import { resolveCategoryIcon } from "@/lib/categoryIcons"
import { formatYyyyMmLabel } from "@/lib/month"
import { cn } from "@/lib/utils"
import type {
  DashboardRecentActivitySummary,
  DashboardSectionState,
} from "@/types/dashboard"
import { buildTransactionDrilldownUrl } from "../utils/dashboardDerivers"
import { formatIsoCalendarDate } from "../utils/dashboardPresentation"
import { DashboardSectionErrorCard } from "./DashboardSectionFeedback"

type RecentActivityCardProps = {
  recentActivity: DashboardSectionState<DashboardRecentActivitySummary>
  selectedYyyyMm: number
  privacyMaskActive: boolean
  className?: string
}

export function RecentActivityCard({
  recentActivity,
  selectedYyyyMm,
  privacyMaskActive,
  className,
}: RecentActivityCardProps) {
  const viewAllHref = buildTransactionDrilldownUrl({ yyyyMm: selectedYyyyMm })

  return (
    <section
      aria-label="Recent ledger activity"
      className={cn(
        "v3-panel flex flex-col justify-between gap-4 p-4 sm:p-5",
        className,
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="space-y-0.5">
          <h2 className="text-base font-bold tracking-tight text-foreground">
            Recent activity
          </h2>
          <p className="text-xs text-muted-foreground">
            {recentActivity.data
              ? `${formatYyyyMmLabel(selectedYyyyMm)} · ${recentActivity.data.totalInPeriod} total ${recentActivity.data.totalInPeriod === 1 ? "entry" : "entries"}`
              : `${formatYyyyMmLabel(selectedYyyyMm)} ledger transactions`}
          </p>
        </div>

        <Link
          to={viewAllHref}
          className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-[var(--v3-accent)] hover:underline"
        >
          View all
          <ArrowUpRight className="size-3.5" aria-hidden />
        </Link>
      </div>

      {recentActivity.status === "loading" ? (
        <div className="space-y-2.5" aria-busy="true">
          {[0, 1, 2, 3].map((idx) => (
            <Skeleton key={idx} className="h-14 w-full rounded-xl" />
          ))}
        </div>
      ) : recentActivity.status === "error" ? (
        <DashboardSectionErrorCard
          title="Could not load recent transactions"
          message={
            recentActivity.error ||
            "Transactions for the selected month could not be loaded."
          }
          onRetry={recentActivity.refetch}
          actionLabel="Open Transactions"
          actionTo={viewAllHref}
        />
      ) : !recentActivity.data ||
        recentActivity.status === "empty" ||
        recentActivity.data.items.length === 0 ? (
        <div className="flex min-h-[190px] flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-stroke px-4 py-6 text-center">
          <ReceiptText className="size-5 text-muted-foreground" aria-hidden />
          <p className="text-sm font-semibold text-foreground">
            No transactions in {formatYyyyMmLabel(selectedYyyyMm)}
          </p>
          <p className="max-w-xs text-xs text-muted-foreground">
            Add an expense, income, savings allocation, or transfer to see
            attributed ledger entries here.
          </p>
          <Link
            to={viewAllHref}
            className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--v3-accent)] hover:underline"
          >
            Go to Transactions
            <ArrowUpRight className="size-3.5" aria-hidden />
          </Link>
        </div>
      ) : (
        <ul className="divide-y divide-stroke/80" role="list">
          {recentActivity.data.items.map((item) => {
            const Icon = resolveCategoryIcon(item.categoryIconKey, item.type)
            const href = buildTransactionDrilldownUrl({
              yyyyMm: selectedYyyyMm,
              type: item.type,
              transactionId: item.transactionId,
            })

            const amountText = privacyMaskActive
              ? BALANCE_PRIVACY_MASK
              : formatSignedMinorCurrency(
                  item.amountMinor,
                  item.currency,
                  item.type,
                  item.isTransferPrimary ? { transfer_leg: "primary" } : null,
                )

            const amountToneClass = privacyMaskActive
              ? "text-muted-foreground"
              : item.type === "income" || item.type === "refund"
                ? "text-type-income"
                : item.type === "expense"
                  ? "text-type-expense"
                  : item.type === "savings"
                    ? "text-type-savings"
                    : "text-foreground"

            return (
              <li key={item.transactionId} className="first:pt-0 last:pb-0">
                <Link
                  to={href}
                  className="-mx-2 flex items-center justify-between gap-3 rounded-xl px-2 py-2.5 transition-colors hover:bg-glass/75 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-stroke/80 bg-glass text-muted-foreground">
                      {item.type === "transfer" ? (
                        <ArrowRightLeft className="size-4" aria-hidden />
                      ) : (
                        createElement(Icon, {
                          className: "size-4",
                          "aria-hidden": true,
                        })
                      )}
                    </span>

                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-foreground sm:text-[13px]">
                        {item.description}
                      </p>
                      <p className="truncate text-[11px] text-muted-foreground">
                        <span>{item.categoryName}</span>
                        <span> · {item.accountName}</span>
                        <span>
                          {" "}
                          ·{" "}
                          {formatIsoCalendarDate(item.effectiveDate, {
                            includeYear: false,
                          })}
                        </span>
                      </p>
                    </div>
                  </div>

                  <div className="shrink-0 text-right">
                    <p
                      className={cn(
                        "text-xs font-bold tabular-nums sm:text-[13px]",
                        amountToneClass,
                      )}
                    >
                      {amountText}
                    </p>
                    <p className="text-[10px] capitalize text-muted-foreground">
                      {item.isTransferPrimary ? "Transfer" : item.type}
                    </p>
                  </div>
                </Link>
              </li>
            )
          })}
        </ul>
      )}

      <p className="border-t border-stroke pt-2.5 text-[11px] text-muted-foreground">
        Excludes mirror transfer legs · Ordered by attributed accounting date
      </p>
    </section>
  )
}
