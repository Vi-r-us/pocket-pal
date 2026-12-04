import { useQuery } from "@tanstack/react-query"
import {
  AlertTriangle,
  ArrowLeftRight,
  CheckCircle2,
  ChevronRight,
  FilePlus2,
  FileText,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { getInlineErrorMessage } from "@/lib/errors/normalize"
import { cn } from "@/lib/utils"
import type { AccountListItem, CreditCardStatement } from "@/types/account"
import { fetchCardStatements } from "../api/billing"
import {
  formatDateOnlyShort,
  formatStatementCountdown,
  formatStatementCycleLabel,
  getStatementStatusBadgeMeta,
} from "../utils/billing"
import {
  BALANCE_PRIVACY_MASK,
  formatAccountAmountOrMask,
  getAccountMinorExponent,
} from "../utils/portfolio"

type AccountBillsTabProps = {
  card: AccountListItem
  hideBalances: boolean
  onRecordStatement: (card: AccountListItem) => void
  onViewStatement: (card: AccountListItem, statement: CreditCardStatement) => void
  onPayCard?: (card: AccountListItem, statement?: CreditCardStatement) => void
}

export const AccountBillsTab = ({
  card,
  hideBalances,
  onRecordStatement,
  onViewStatement,
  onPayCard,
}: AccountBillsTabProps) => {
  const statementsQuery = useQuery({
    queryKey: ["accounts", "statements", card.account_id],
    queryFn: () => fetchCardStatements(card.account_id, true),
    enabled: Boolean(card.account_id) && card.type === "credit_card",
  })

  const minorUnit = getAccountMinorExponent(card.currency_code, card)
  const formatMoney = (minor: number | null | undefined) => {
    if (minor == null) return "—"
    return hideBalances
      ? BALANCE_PRIVACY_MASK
      : formatAccountAmountOrMask(minor, card.currency_code, false, minorUnit)
  }

  if (statementsQuery.isLoading) {
    return (
      <div className="space-y-3">
        <Skeleton className="h-24 w-full rounded-[14px]" />
        <Skeleton className="h-20 w-full rounded-[14px]" />
        <Skeleton className="h-20 w-full rounded-[14px]" />
      </div>
    )
  }

  if (statementsQuery.isError) {
    return (
      <div className="rounded-[14px] border border-destructive/35 bg-destructive/10 p-4 text-xs text-type-expense">
        {getInlineErrorMessage(
          statementsQuery.error,
          "Could not load statement billing history.",
        )}
      </div>
    )
  }

  const data = statementsQuery.data
  const summary = data?.billing_summary
  const statements = data?.items ?? []

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-xs font-bold text-foreground">
            Recorded billing cycles
          </h4>
          <p className="text-[10.5px] text-muted-foreground">
            Manual statements stay separate from account balances.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {onPayCard && (summary?.total_unpaid_billed_minor ?? 0) > 0 && card.is_active ? (
            <Button
              type="button"
              size="sm"
              onClick={() => onPayCard(card, summary?.upcoming_due ?? undefined)}
              className="v3-cta-primary h-9 gap-1 rounded-[10px] px-3 text-[11px] font-bold"
            >
              <ArrowLeftRight className="size-3" aria-hidden />
              <span>Pay card</span>
            </Button>
          ) : null}
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onRecordStatement(card)}
            className="h-9 gap-1 rounded-[10px] border-stroke-strong bg-chip px-3 text-[11px] font-bold text-v3-accent hover:bg-raised"
          >
            <FilePlus2 className="size-3.5" aria-hidden />
            <span>Record statement</span>
          </Button>
        </div>
      </div>

      {summary ? (
        <div className="grid grid-cols-3 gap-2 rounded-[14px] border border-stroke bg-background-alt p-3 text-xs">
          <div className="min-w-0">
            <span className="block text-[9.5px] text-muted-foreground">
              Unpaid billed
            </span>
            <strong className="mt-1 block truncate font-bold text-foreground tabular-nums">
              {formatMoney(summary.total_unpaid_billed_minor)}
            </strong>
          </div>
          <div className="min-w-0">
            <span className="block text-[9.5px] text-muted-foreground">
              Unbilled spend
            </span>
            <strong className="mt-1 block truncate font-bold text-type-expense tabular-nums">
              {formatMoney(summary.unbilled_activity_minor)}
            </strong>
          </div>
          <div className="min-w-0">
            <span className="block text-[9.5px] text-muted-foreground">
              Min due left
            </span>
            <strong className="mt-1 block truncate font-bold text-warning tabular-nums">
              {formatMoney(summary.total_minimum_due_remaining_minor)}
            </strong>
          </div>
        </div>
      ) : null}

      {statements.length === 0 ? (
        <div className="rounded-[16px] border border-stroke bg-background-alt p-5 text-center">
          <span className="mx-auto grid size-10 place-items-center rounded-[12px] bg-chip text-v3-accent">
            <FileText className="size-4.5" aria-hidden />
          </span>
          <p className="mt-3 text-xs font-bold text-foreground">
            No statements recorded yet
          </p>
          <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
            Historical statement dates and due amounts are unavailable until you record an issuer bill. All current spending ({formatMoney(summary?.unbilled_activity_minor ?? 0)}) is tracked as unbilled activity.
          </p>
          <Button
            type="button"
            onClick={() => onRecordStatement(card)}
            className="v3-cta-primary mt-4 h-9 gap-1.5 rounded-[10px] px-3.5 text-xs font-bold"
          >
            <FilePlus2 className="size-3.5" aria-hidden />
            <span>Record first statement</span>
          </Button>
        </div>
      ) : (
        <div className="space-y-2">
          {statements.map((stmt) => {
            const statusMeta = getStatementStatusBadgeMeta(stmt.status)
            const hasMismatch = stmt.reconciliation_status === "mismatch"

            return (
              <button
                key={stmt.statement_id}
                type="button"
                onClick={() => onViewStatement(card, stmt)}
                className="flex w-full items-center gap-3 rounded-[14px] border border-stroke-strong bg-background-alt px-3.5 py-3 text-left transition-colors hover:bg-raised"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <strong className="text-xs font-bold text-foreground">
                      {formatStatementCycleLabel(stmt.period_start, stmt.period_end)}
                    </strong>
                    <span
                      className={cn(
                        "rounded-[6px] border px-1.5 py-0.5 text-[9.5px] font-bold",
                        statusMeta.tone === "settled"
                          ? "border-status-active/30 bg-chip text-type-income"
                          : statusMeta.tone === "past-due"
                            ? "border-destructive/30 bg-destructive/15 text-type-expense"
                            : "border-warning/30 bg-warning-wash text-warning",
                      )}
                    >
                      {statusMeta.label}
                    </span>
                    {hasMismatch ? (
                      <span
                        title={stmt.discrepancy_explanation}
                        className="inline-flex items-center gap-1 rounded-[6px] border border-warning/30 bg-warning-wash px-1.5 py-0.5 text-[9.5px] font-semibold text-warning"
                      >
                        <AlertTriangle className="size-2.5" aria-hidden />
                        <span>Ledger diff</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-[6px] border border-stroke bg-chip px-1.5 py-0.5 text-[9.5px] font-semibold text-soft">
                        <CheckCircle2 className="size-2.5 text-type-income" aria-hidden />
                        <span>Matched</span>
                      </span>
                    )}
                  </div>

                  <p className="text-[10.5px] text-muted-foreground">
                    Due {formatDateOnlyShort(stmt.due_date)} · {formatStatementCountdown(stmt)} · Billed{" "}
                    <span className="tabular-nums font-semibold text-soft">
                      {formatMoney(stmt.billed_amount_minor)}
                    </span>
                    {stmt.minimum_due_minor != null ? (
                      <>
                        {" · "}
                        {stmt.minimum_satisfied
                          ? "Min satisfied"
                          : `Min left ${formatMoney(stmt.minimum_due_remaining_minor)}`}
                      </>
                    ) : null}
                  </p>
                </div>

                <div className="shrink-0 text-right">
                  <span className="block text-[9.5px] text-muted-foreground">
                    {stmt.is_paid ? "Settled" : "Remaining"}
                  </span>
                  <strong
                    className={cn(
                      "block text-xs font-bold tabular-nums",
                      stmt.is_paid ? "text-type-income" : "text-foreground",
                    )}
                  >
                    {formatMoney(stmt.is_paid ? stmt.billed_amount_minor : stmt.remaining_amount_minor)}
                  </strong>
                </div>

                <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}
