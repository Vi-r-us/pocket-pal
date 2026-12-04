import { useState } from "react"
import { useMutation, useQuery } from "@tanstack/react-query"
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeftRight,
  CheckCircle2,
  Loader2,
  Pencil,
  Trash2,
  X,
} from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "@/components/ui/sheet"
import { Skeleton } from "@/components/ui/skeleton"
import { useMediaQuery } from "@/hooks/useMediaQuery"
import { getInlineErrorMessage } from "@/lib/errors/normalize"
import { cn } from "@/lib/utils"
import type { AccountListItem, CreditCardStatement } from "@/types/account"
import {
  deleteCardStatement,
  fetchCardStatementDetail,
} from "../api/billing"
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

type StatementDetailSheetProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  card: AccountListItem | null
  statementId: number | null
  hideBalances: boolean
  onPayStatement: (card: AccountListItem, statement: CreditCardStatement) => void
  onEditStatement: (card: AccountListItem, statement: CreditCardStatement) => void
  onDeletedStatement: () => void
}

export const StatementDetailSheet = ({
  open,
  onOpenChange,
  card,
  statementId,
  hideBalances,
  onPayStatement,
  onEditStatement,
  onDeletedStatement,
}: StatementDetailSheetProps) => {
  const isCompactViewport = useMediaQuery("(max-width: 767px)")
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false)
  const [deleteError, setDeleteError] = useState("")

  const detailQuery = useQuery({
    queryKey: ["accounts", "statement-detail", card?.account_id, statementId],
    queryFn: () => fetchCardStatementDetail(card!.account_id, statementId!),
    enabled: open && Boolean(card?.account_id) && Boolean(statementId),
  })

  const deleteMutation = useMutation({
    mutationFn: async () => {
      if (!card || !statementId) return
      return deleteCardStatement(card.account_id, statementId)
    },
    onSuccess: () => {
      setConfirmDeleteOpen(false)
      setDeleteError("")
      toast.success(
        "Statement deleted. Linked repayments and account balances remain intact.",
      )
      onDeletedStatement()
      onOpenChange(false)
    },
    onError: (err) => {
      setDeleteError(
        getInlineErrorMessage(err, "Could not delete credit card statement."),
      )
    },
  })

  const handleOpenChange = (nextOpen: boolean) => {
    if (deleteMutation.isPending) return
    if (!nextOpen) {
      setConfirmDeleteOpen(false)
      setDeleteError("")
    }
    onOpenChange(nextOpen)
  }

  const currencyCode = card?.currency_code ?? "INR"
  const minorUnit = card ? getAccountMinorExponent(currencyCode, card) : 2
  const formatMoney = (minor: number | null | undefined) => {
    if (minor == null) return "—"
    return hideBalances
      ? BALANCE_PRIVACY_MASK
      : formatAccountAmountOrMask(minor, currencyCode, false, minorUnit)
  }

  const detail = detailQuery.data
  const statement = detail?.statement

  return (
    <Sheet open={open} onOpenChange={handleOpenChange}>
      <SheetContent
        side={isCompactViewport ? "bottom" : "right"}
        showCloseButton={false}
        className={cn(
          "v3-filter-drawer flex flex-col gap-0 border-stroke-strong bg-transparent p-0 text-foreground shadow-2xl",
          isCompactViewport
            ? "h-[92dvh] max-h-[92dvh] rounded-b-none rounded-t-[26px] border-x-0 border-b-0"
            : "inset-y-0 h-full w-full sm:max-w-[460px] xl:max-w-[500px]",
        )}
      >
        {isCompactViewport ? (
          <div
            className="mx-auto mt-3 h-[5px] w-[37px] shrink-0 rounded-full bg-stroke-strong"
            aria-hidden
          />
        ) : null}

        <div className="flex items-start justify-between gap-3 border-b border-stroke px-6 pb-4 pt-4 md:pt-6">
          <div className="min-w-0">
            <SheetTitle className="text-[19px] font-bold tracking-[-0.04em] text-foreground">
              Statement summary
            </SheetTitle>
            <SheetDescription className="mt-1 truncate text-xs text-muted-foreground">
              {card && statement
                ? `${card.name} · ${formatStatementCycleLabel(statement.period_start, statement.period_end)}`
                : card?.name || "Credit card statement"}
            </SheetDescription>
          </div>
          <Button
            type="button"
            variant="outline"
            size="icon-sm"
            onClick={() => handleOpenChange(false)}
            disabled={deleteMutation.isPending}
            aria-label="Close statement summary"
            className="size-11 shrink-0 rounded-[11px] border-stroke-strong bg-background-alt text-soft hover:bg-raised sm:size-9"
          >
            <X className="size-4" aria-hidden />
          </Button>
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-5">
          {detailQuery.isLoading ? (
            <div className="space-y-3">
              <Skeleton className="h-28 w-full rounded-[16px]" />
              <Skeleton className="h-32 w-full rounded-[16px]" />
              <Skeleton className="h-24 w-full rounded-[16px]" />
            </div>
          ) : detailQuery.isError || !statement || !card ? (
            <div className="rounded-[14px] border border-destructive/35 bg-destructive/10 p-4 text-xs text-type-expense">
              {getInlineErrorMessage(
                detailQuery.error,
                "Could not load statement details.",
              )}
            </div>
          ) : (
            <>
              <div className="rounded-[16px] border border-stroke-strong bg-gradient-to-br from-chip via-surface to-surface-alt p-5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-[0.09em] text-muted-foreground">
                      {statement.is_paid ? "Statement settled" : "Remaining on bill"}
                    </span>
                    <strong className="mt-1 block text-[28px] font-extrabold leading-tight tracking-[-0.045em] text-foreground tabular-nums">
                      {formatMoney(
                        statement.is_paid
                          ? statement.billed_amount_minor
                          : statement.remaining_amount_minor,
                      )}
                    </strong>
                  </div>
                  {(() => {
                    const statusMeta = getStatementStatusBadgeMeta(statement.status)
                    return (
                      <span
                        className={cn(
                          "rounded-[8px] border px-2.5 py-1 text-[10px] font-bold",
                          statusMeta.tone === "settled"
                            ? "border-status-active/30 bg-chip text-type-income"
                            : statusMeta.tone === "past-due"
                              ? "border-destructive/30 bg-destructive/15 text-type-expense"
                              : "border-warning/30 bg-warning-wash text-warning",
                        )}
                      >
                        {statusMeta.label} · {formatStatementCountdown(statement)}
                      </span>
                    )
                  })()}
                </div>

                <dl className="mt-4 divide-y divide-stroke border-t border-stroke text-[11px]">
                  <div className="flex items-center justify-between py-2.5">
                    <dt className="text-muted-foreground">Issued billed amount</dt>
                    <dd className="font-bold text-foreground tabular-nums">
                      {formatMoney(statement.billed_amount_minor)}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between py-2.5">
                    <dt className="text-muted-foreground">Allocated payments</dt>
                    <dd className="font-bold text-type-income tabular-nums">
                      {formatMoney(statement.paid_amount_minor)}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between py-2.5">
                    <dt className="text-muted-foreground">Minimum due</dt>
                    <dd className="font-bold text-foreground tabular-nums">
                      {statement.minimum_due_minor != null
                        ? `${formatMoney(statement.minimum_due_minor)} (${
                            statement.minimum_satisfied
                              ? "Satisfied"
                              : `${formatMoney(statement.minimum_due_remaining_minor)} left`
                          })`
                        : "Not recorded"}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between py-2.5">
                    <dt className="text-muted-foreground">Issued / Due dates</dt>
                    <dd className="font-semibold text-foreground">
                      {formatDateOnlyShort(statement.statement_date)} →{" "}
                      {formatDateOnlyShort(statement.due_date)}
                    </dd>
                  </div>
                </dl>
              </div>

              <div
                className={cn(
                  "rounded-[14px] border p-3.5 text-xs space-y-2",
                  statement.reconciliation_status === "mismatch"
                    ? "border-warning/35 bg-warning-wash/60"
                    : "border-stroke bg-background-alt",
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 font-bold text-foreground">
                    {statement.reconciliation_status === "mismatch" ? (
                      <AlertTriangle className="size-4 text-warning" aria-hidden />
                    ) : (
                      <CheckCircle2 className="size-4 text-type-income" aria-hidden />
                    )}
                    <span>Cycle ledger check</span>
                  </span>
                  <strong className="font-bold text-foreground tabular-nums">
                    {formatMoney(statement.ledger_cycle_net_minor)}
                  </strong>
                </div>
                <p className="text-[11px] leading-relaxed text-muted-foreground">
                  {statement.discrepancy_explanation}{" "}
                  {statement.reconciliation_status === "mismatch" ? (
                    <strong className="font-semibold text-warning tabular-nums">
                      Difference: {statement.discrepancy_minor > 0 ? "+" : "−"}
                      {formatMoney(Math.abs(statement.discrepancy_minor))}.
                    </strong>
                  ) : null}
                </p>
              </div>

              {statement.notes ? (
                <div className="rounded-[12px] border border-stroke bg-background-alt px-3.5 py-2.5 text-xs text-soft">
                  <span className="block text-[10px] font-bold uppercase tracking-wide text-muted-foreground">
                    Notes
                  </span>
                  <p className="mt-1 whitespace-pre-wrap leading-relaxed">
                    {statement.notes}
                  </p>
                </div>
              ) : null}

              <div className="space-y-2">
                <h4 className="text-xs font-bold text-foreground">
                  Repayments applied ({detail.allocations.length})
                </h4>
                {detail.allocations.length === 0 ? (
                  <p className="rounded-[12px] border border-stroke bg-background-alt px-3.5 py-3 text-[11px] text-muted-foreground">
                    No repayments have been allocated to this statement yet.
                  </p>
                ) : (
                  <div className="divide-y divide-stroke rounded-[14px] border border-stroke bg-background-alt px-3.5 text-xs">
                    {detail.allocations.map((alloc) => (
                      <div
                        key={alloc.allocation_id}
                        className="flex items-center justify-between gap-2 py-2.5"
                      >
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-foreground">
                            {alloc.source_account_name
                              ? `From ${alloc.source_account_name}`
                              : alloc.repayment_description || "Credit card repayment"}
                          </p>
                          <p className="text-[10px] text-muted-foreground">
                            {alloc.repayment_timestamp
                              ? formatDateOnlyShort(alloc.repayment_timestamp)
                              : "Linked transfer"}{" "}
                            ·{" "}
                            {alloc.allocation_source === "statement"
                              ? "Direct statement target"
                              : "Oldest unpaid order"}
                          </p>
                        </div>
                        <strong className="shrink-0 font-bold text-type-income tabular-nums">
                          {formatMoney(alloc.allocated_amount_minor)}
                        </strong>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {confirmDeleteOpen ? (
                <div className="rounded-[14px] border border-destructive/40 bg-destructive/10 p-3.5 space-y-3 text-xs">
                  <p className="font-semibold text-foreground">
                    Delete this manual statement record?
                  </p>
                  <p className="text-[11px] text-soft">
                    This clears its allocation tags without reversing linked repayment transfers or modifying your card balance.
                  </p>
                  {deleteError ? (
                    <div className="flex items-center gap-1.5 text-[11px] text-type-expense">
                      <AlertCircle className="size-3.5 shrink-0" aria-hidden />
                      <span>{deleteError}</span>
                    </div>
                  ) : null}
                  <div className="flex items-center justify-end gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={deleteMutation.isPending}
                      onClick={() => setConfirmDeleteOpen(false)}
                      className="h-8 rounded-[9px]"
                    >
                      Keep
                    </Button>
                    <Button
                      type="button"
                      variant="destructive"
                      size="sm"
                      disabled={deleteMutation.isPending}
                      onClick={() => deleteMutation.mutate()}
                      className="h-8 gap-1 rounded-[9px]"
                    >
                      {deleteMutation.isPending ? (
                        <Loader2 className="size-3 animate-spin" aria-hidden />
                      ) : (
                        <Trash2 className="size-3" aria-hidden />
                      )}
                      <span>Confirm delete</span>
                    </Button>
                  </div>
                </div>
              ) : null}
            </>
          )}
        </div>

        {card && statement ? (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-stroke px-6 py-4">
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => onEditStatement(card, statement)}
                className="min-h-[40px] gap-1.5 rounded-[11px] border-stroke-strong bg-background-alt px-3 text-xs font-bold"
              >
                <Pencil className="size-3.5" aria-hidden />
                <span>Edit</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setConfirmDeleteOpen(true)}
                className="min-h-[40px] gap-1.5 rounded-[11px] border-destructive/30 bg-background-alt px-3 text-xs font-bold text-type-expense hover:bg-destructive/10"
              >
                <Trash2 className="size-3.5" aria-hidden />
                <span>Delete</span>
              </Button>
            </div>

            {statement.remaining_amount_minor > 0 && card.is_active ? (
              <Button
                type="button"
                onClick={() => onPayStatement(card, statement)}
                className="v3-cta-primary min-h-[40px] gap-1.5 rounded-[11px] px-4 text-xs font-bold"
              >
                <ArrowLeftRight className="size-3.5" aria-hidden />
                <span>Pay statement</span>
              </Button>
            ) : null}
          </div>
        ) : null}
      </SheetContent>
    </Sheet>
  )
}
