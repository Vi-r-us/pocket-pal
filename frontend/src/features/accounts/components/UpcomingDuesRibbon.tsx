import { AlertTriangle, CalendarClock, CreditCard, FileText } from "lucide-react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import type { BillingOverviewData, CreditCardStatement } from "@/types/account"
import {
  formatDateOnlyShort,
  formatStatementCountdown,
  getStatementStatusBadgeMeta,
} from "../utils/billing"
import {
  BALANCE_PRIVACY_MASK,
  formatAccountAmountOrMask,
  getAccountMinorExponent,
} from "../utils/portfolio"

type UpcomingDuesRibbonProps = {
  overview: BillingOverviewData | null | undefined
  hideBalances: boolean
  onViewStatement: (statement: CreditCardStatement) => void
  onPayStatement: (statement: CreditCardStatement) => void
}

export const UpcomingDuesRibbon = ({
  overview,
  hideBalances,
  onViewStatement,
  onPayStatement,
}: UpcomingDuesRibbonProps) => {
  const urgent = overview?.upcoming_due
  if (!overview || !urgent || overview.open_statements_count <= 0) {
    return null
  }

  const minorUnit = getAccountMinorExponent(urgent.currency_code)
  const statusMeta = getStatementStatusBadgeMeta(urgent.status)
  const isPastDue = urgent.status === "overdue"
  const formattedRemaining = hideBalances
    ? BALANCE_PRIVACY_MASK
    : formatAccountAmountOrMask(
        urgent.remaining_amount_minor,
        urgent.currency_code,
        false,
        minorUnit,
      )
  const formattedTotalCommitment = hideBalances
    ? BALANCE_PRIVACY_MASK
    : formatAccountAmountOrMask(
        overview.total_unpaid_billed_minor,
        overview.currency_code ?? urgent.currency_code,
        false,
        minorUnit,
      )

  return (
    <section
      aria-label="Upcoming credit-card payment obligations"
      className={cn(
        "liquid-glass flex flex-col gap-3 rounded-[18px] border px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between",
        isPastDue
          ? "border-destructive/40 bg-destructive/10"
          : "border-warning/35 bg-warning-wash/60",
      )}
    >
      <div className="flex min-w-0 items-start gap-3 sm:items-center">
        <span
          className={cn(
            "grid size-10 shrink-0 place-items-center rounded-[12px] border",
            isPastDue
              ? "border-destructive/30 bg-destructive/15 text-type-expense"
              : "border-warning/30 bg-warning-wash text-warning",
          )}
        >
          {isPastDue ? (
            <AlertTriangle className="size-4.5" aria-hidden />
          ) : (
            <CalendarClock className="size-4.5" aria-hidden />
          )}
        </span>

        <div className="min-w-0 space-y-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={cn(
                "rounded-[7px] border px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.06em]",
                isPastDue
                  ? "border-destructive/35 bg-destructive/15 text-type-expense"
                  : "border-warning/30 bg-warning-wash text-warning",
              )}
            >
              {statusMeta.label} · {formatStatementCountdown(urgent)}
            </span>
            <p className="truncate text-xs font-bold text-foreground">
              {urgent.account_name || "Credit card"} statement due{" "}
              {formatDateOnlyShort(urgent.due_date)}
            </p>
          </div>
          <p className="text-[11px] text-soft">
            Remaining{" "}
            <strong className="font-bold text-foreground tabular-nums">
              {formattedRemaining}
            </strong>
            {urgent.minimum_due_minor != null ? (
              <>
                {" · "}
                {urgent.minimum_satisfied
                  ? "Minimum due satisfied"
                  : `Min due left ${
                      hideBalances
                        ? BALANCE_PRIVACY_MASK
                        : formatAccountAmountOrMask(
                            urgent.minimum_due_remaining_minor ?? 0,
                            urgent.currency_code,
                            false,
                            minorUnit,
                          )
                    }`}
              </>
            ) : null}
            {overview.open_statements_count > 1 ? (
              <>
                {" · "}
                <span>
                  {overview.open_statements_count} open statements totaling{" "}
                  <strong className="font-semibold text-foreground tabular-nums">
                    {formattedTotalCommitment}
                  </strong>
                </span>
              </>
            ) : null}
          </p>
        </div>
      </div>

      <div className="flex shrink-0 items-center justify-end gap-2 pl-12 sm:pl-0">
        <Button
          type="button"
          variant="outline"
          onClick={() => onViewStatement(urgent)}
          className="min-h-[40px] gap-1.5 rounded-[11px] border-stroke-strong bg-background-alt/90 px-3 text-xs font-bold text-foreground hover:bg-raised"
        >
          <FileText className="size-3.5" aria-hidden />
          <span>View bill</span>
        </Button>
        <Button
          type="button"
          onClick={() => onPayStatement(urgent)}
          className="v3-cta-primary min-h-[40px] gap-1.5 rounded-[11px] px-3.5 text-xs font-bold"
        >
          <CreditCard className="size-3.5" aria-hidden />
          <span>Pay card</span>
        </Button>
      </div>
    </section>
  )
}
