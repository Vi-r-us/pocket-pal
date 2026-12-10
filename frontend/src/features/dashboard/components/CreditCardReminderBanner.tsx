import { Link } from "react-router-dom"
import {
  AlertTriangle,
  ArrowUpRight,
  CalendarClock,
  CheckCircle2,
  CreditCard,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"
import type {
  DashboardCreditCardObligationsSummary,
  DashboardSectionState,
} from "@/types/dashboard"
import { formatDashboardAmountOrMask } from "../utils/dashboardDerivers"
import { formatIsoCalendarDate } from "../utils/dashboardPresentation"
import { DashboardSectionErrorCard } from "./DashboardSectionFeedback"

type CreditCardReminderBannerProps = {
  creditObligations: DashboardSectionState<DashboardCreditCardObligationsSummary>
  privacyMaskActive: boolean
}

export function CreditCardReminderBanner({
  creditObligations,
  privacyMaskActive,
}: CreditCardReminderBannerProps) {
  if (creditObligations.status === "loading") {
    return (
      <Skeleton
        aria-label="Loading credit-card billing status"
        className="h-14 w-full rounded-[18px]"
      />
    )
  }

  if (creditObligations.status === "error") {
    return (
      <DashboardSectionErrorCard
        title="Could not load credit-card billing reminder"
        message={
          creditObligations.error ||
          "Statement due dates and card payment status could not be loaded."
        }
        onRetry={creditObligations.refetch}
        actionLabel="View cards"
        actionTo="/accounts"
      />
    )
  }

  const data = creditObligations.data
  if (!data || creditObligations.status === "empty" || data.activeCardsCount === 0) {
    return null
  }

  const currency = data.currencyCode || "INR"
  const maskedBilled = formatDashboardAmountOrMask(
    data.billedDueMinor,
    currency,
    privacyMaskActive,
  )
  const maskedUnbilled = formatDashboardAmountOrMask(
    data.unbilledOutstandingMinor,
    currency,
    privacyMaskActive,
  )
  const maskedOutstanding = formatDashboardAmountOrMask(
    data.totalCardOutstandingMinor,
    currency,
    privacyMaskActive,
  )

  const upcoming = data.upcomingDue
  const upcomingName = upcoming?.account_name
    ? upcoming.account_number_last4
      ? `${upcoming.account_name} (••${upcoming.account_number_last4})`
      : upcoming.account_name
    : `${data.openStatementsCount} open statement${data.openStatementsCount === 1 ? "" : "s"}`

  const dueWindowNote = upcoming?.due_date
    ? upcoming.is_overdue
      ? `Overdue since ${formatIsoCalendarDate(upcoming.due_date, { includeYear: false })}`
      : upcoming.is_due_today
        ? "Due today"
        : `Due ${formatIsoCalendarDate(upcoming.due_date, { includeYear: false })} (${upcoming.days_until_due}d)`
    : null

  const isOverdue = data.hasOverdue
  const hasBilledDue = data.billedDueMinor > 0
  const hasUnbilledOnly = !hasBilledDue && data.totalCardOutstandingMinor > 0

  return (
    <section
      aria-label="Credit card billing reminder"
      className={cn(
        "flex flex-col gap-3 rounded-[18px] border px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between",
        isOverdue
          ? "border-[var(--trend-negative)]/35 bg-[color-mix(in_srgb,var(--trend-negative)_9%,var(--surface))]"
          : hasBilledDue
            ? "border-[var(--warning)]/35 bg-[color-mix(in_srgb,var(--warning-wash)_85%,var(--surface))]"
            : "border-stroke bg-[var(--surface)]",
      )}
    >
      <div className="flex min-w-0 items-start gap-3">
        <div
          className={cn(
            "mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-xl border",
            isOverdue
              ? "border-[var(--trend-negative)]/30 bg-[color-mix(in_srgb,var(--trend-negative)_14%,transparent)] text-[var(--trend-negative)]"
              : hasBilledDue
                ? "border-[var(--warning)]/30 bg-[var(--warning-wash)] text-[var(--warning)]"
                : hasUnbilledOnly
                  ? "border-stroke bg-chip text-foreground"
                  : "border-[var(--trend-positive)]/25 bg-[color-mix(in_srgb,var(--trend-positive)_12%,transparent)] text-[var(--trend-positive)]",
          )}
        >
          {isOverdue ? (
            <AlertTriangle className="size-4" aria-hidden />
          ) : hasBilledDue ? (
            <CalendarClock className="size-4" aria-hidden />
          ) : hasUnbilledOnly ? (
            <CreditCard className="size-4" aria-hidden />
          ) : (
            <CheckCircle2 className="size-4" aria-hidden />
          )}
        </div>

        <div className="min-w-0 space-y-0.5">
          {isOverdue || hasBilledDue ? (
            <>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <p className="font-semibold text-foreground">
                  {isOverdue ? "Overdue statement" : "Upcoming card bill"}:{" "}
                  <span className="tabular-nums">{maskedBilled} billed due</span>
                </p>
                {dueWindowNote ? (
                  <span
                    className={cn(
                      "rounded-full px-2 py-0.5 text-[11px] font-semibold",
                      isOverdue
                        ? "bg-[color-mix(in_srgb,var(--trend-negative)_14%,transparent)] text-[var(--trend-negative)]"
                        : "bg-chip text-foreground",
                    )}
                  >
                    {dueWindowNote}
                  </span>
                ) : null}
              </div>
              <p className="text-xs text-muted-foreground">
                <span>{upcomingName}</span>
                {data.unbilledOutstandingMinor > 0 ? (
                  <span className="tabular-nums">
                    {" "}
                    · Unbilled spend: {maskedUnbilled} (total card debt{" "}
                    {maskedOutstanding})
                  </span>
                ) : null}
                {data.hasCoverageGap ? (
                  <span className="font-medium text-[var(--warning)]">
                    {" "}
                    · Liquid cash below billed due
                  </span>
                ) : null}
              </p>
            </>
          ) : hasUnbilledOnly ? (
            <>
              <p className="font-semibold text-foreground">
                No billed card statement due ·{" "}
                <span className="tabular-nums">
                  {maskedUnbilled} unbilled spend
                </span>
              </p>
              <p className="text-xs text-muted-foreground">
                Across {data.activeCardsCount} active credit{" "}
                {data.activeCardsCount === 1 ? "card" : "cards"}. Cycle
                purchases bill on statement close.
              </p>
            </>
          ) : (
            <>
              <p className="font-semibold text-foreground">
                Credit cards settled
              </p>
              <p className="text-xs text-muted-foreground">
                No open statement balances across {data.activeCardsCount} active{" "}
                {data.activeCardsCount === 1 ? "card" : "cards"}.
              </p>
            </>
          )}
        </div>
      </div>

      <Button
        asChild
        type="button"
        variant="outline"
        size="sm"
        className="h-8 shrink-0 self-start rounded-xl border-stroke-strong bg-glass px-3 text-xs font-semibold hover:bg-raised sm:self-center"
      >
        <Link to="/accounts">
          {isOverdue || hasBilledDue ? "Review billing" : "View cards"}
          <ArrowUpRight className="ml-1 size-3.5" aria-hidden />
        </Link>
      </Button>
    </section>
  )
}
