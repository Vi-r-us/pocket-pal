import { Copy, Info, Pencil, Trash2, X } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "@/components/ui/sheet"
import { hasNonEmptyNotes } from "@/features/transactions/utils/noteMarkdown"
import {
  formatMinorCurrency,
  formatShortDateLabel,
  formatSignedMinorCurrency,
  formatSourceLabel,
  formatTimeLabel,
  getAmortizationBadgeLabel,
  getSavingsTransferBadgeLabel,
  type TransactionTableRow,
} from "@/features/transactions/utils/presentation"
import {
  getTransactionEditConstraints,
  getTransferAccountRelationLabel,
} from "@/features/transactions/utils/transactionForm"
import { useMediaQuery } from "@/hooks/useMediaQuery"
import { cn } from "@/lib/utils"
import {
  getAmortizationMeta,
  type AccountFilterOption,
  type TransactionListItem,
  type TransactionType,
} from "@/types/transaction"
import { RichNotesContent } from "./RichNotesContent"
import { TransactionInspectorDetails } from "./TransactionInspectorDetails"

const TYPE_LABELS: Record<TransactionType, string> = {
  income: "Income",
  expense: "Expense",
  savings: "Savings",
  transfer: "Repayment",
  refund: "Refund",
}

const TYPE_PILL_CLASSES: Record<TransactionType, string> = {
  income: "v3-pill-income",
  expense: "v3-pill-expense",
  savings: "v3-pill-savings",
  transfer: "border-stroke-strong bg-chip text-foreground",
  refund: "v3-pill-income",
}

const TYPE_AMOUNT_CLASS: Record<TransactionType, string> = {
  income: "text-type-income",
  expense: "text-type-expense",
  savings: "text-type-savings",
  transfer: "text-foreground",
  refund: "text-type-income",
}

type TransactionDetailSheetProps = {
  transaction: TransactionTableRow | null
  accountOptions?: AccountFilterOption[]
  open: boolean
  onOpenChange: (open: boolean) => void
  onEdit: (transaction: TransactionListItem) => void
  onClone: (transaction: TransactionListItem) => void
  onDelete: (transactionId: number) => void
}

export const TransactionDetailSheet = ({
  transaction,
  accountOptions = [],
  open,
  onOpenChange,
  onEdit,
  onClone,
  onDelete,
}: TransactionDetailSheetProps) => {
  const isDesktop = useMediaQuery("(min-width: 1280px)")

  if (!transaction) return null

  const handleEdit = (tx: TransactionListItem) => {
    onOpenChange(false)
    onEdit(tx)
  }

  const handleClone = (tx: TransactionListItem) => {
    onOpenChange(false)
    onClone(tx)
  }

  const handleDelete = (transactionId: number) => {
    onOpenChange(false)
    onDelete(transactionId)
  }

  if (isDesktop) {
    return (
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent
          side="right"
          showCloseButton={false}
          className="v3-filter-drawer flex h-full w-[420px] flex-col gap-0 border-y-0 border-r-0 border-l border-stroke-strong bg-transparent p-0 text-foreground sm:max-w-[420px]"
        >
          <div className="flex shrink-0 items-start justify-between gap-3 border-b border-stroke px-5 pb-4 pt-5">
            <div className="min-w-0">
              <SheetTitle className="text-[11px] font-bold uppercase tracking-[0.11em] text-muted-foreground">
                Transaction details
              </SheetTitle>
              <SheetDescription className="mt-0.5 text-[11px] text-muted-foreground">
                Inspect metadata, notes, and safe transaction actions.
              </SheetDescription>
            </div>
            <Button
              type="button"
              variant="outline"
              size="icon"
              onClick={() => onOpenChange(false)}
              aria-label="Close transaction details"
              className="size-[34px] shrink-0 rounded-full border-stroke bg-chip text-foreground hover:border-stroke-strong hover:bg-raised"
            >
              <X className="size-4" aria-hidden />
            </Button>
          </div>

          <div className="flex-1 overflow-y-auto px-5 py-5">
            <TransactionInspectorDetails
              transaction={transaction}
              accountOptions={accountOptions}
              onEdit={handleEdit}
              onClone={handleClone}
              onDelete={handleDelete}
              showEyebrow={false}
            />
          </div>
        </SheetContent>
      </Sheet>
    )
  }

  const transferBadge = getSavingsTransferBadgeLabel(
    transaction.raw_transaction.metadata,
    transaction.type,
  )
  const amortizationBadge = getAmortizationBadgeLabel(transaction.raw_transaction.metadata)
  const amortizationMeta = getAmortizationMeta(transaction.raw_transaction.metadata)
  const transferRelation = getTransferAccountRelationLabel(
    transaction.raw_transaction,
    accountOptions,
  )
  const timeLabel = formatTimeLabel(transaction.timestamp)
  const constraints = getTransactionEditConstraints(transaction.raw_transaction)
  const displayTitle = transaction.description
  const notesValue = transaction.raw_transaction.notes
  const showNotes = hasNonEmptyNotes(notesValue)
  const isSpecialCardEntry =
    transaction.type === "transfer" || transaction.type === "refund"

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="bottom"
        showCloseButton={false}
        className="v3-filter-drawer flex data-[side=bottom]:h-auto max-h-[85dvh] w-full !max-w-full flex-col gap-0 rounded-t-[28px] rounded-b-none border-x-0 border-b-0 border-t border-stroke-strong bg-transparent p-0 text-foreground"
      >
        <div className="shrink-0 px-5 pb-3 pt-2.5">
          <div className="mx-auto mb-3 h-1 w-[38px] rounded-full bg-stroke-strong" aria-hidden />
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <SheetTitle className="truncate text-xl font-bold tracking-[-0.035em] text-foreground">
                {displayTitle}
              </SheetTitle>
              <SheetDescription className="mt-0.5 text-xs text-muted-foreground">
                {TYPE_LABELS[transaction.type]} · {transaction.category_name}
              </SheetDescription>
            </div>
            <Button
              type="button"
              variant="outline"
              size="icon"
              onClick={() => onOpenChange(false)}
              aria-label="Close details"
              className="size-[34px] shrink-0 rounded-full border-stroke bg-chip text-foreground hover:border-stroke-strong hover:bg-raised"
            >
              <X className="size-4" aria-hidden />
            </Button>
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-4">
          <div
            className={cn(
              "my-2 text-[34px] font-bold leading-[1.14] tracking-[-0.045em] tabular-nums",
              TYPE_AMOUNT_CLASS[transaction.type],
            )}
          >
            {formatSignedMinorCurrency(
              transaction.amount_minor,
              transaction.currency,
              transaction.type,
              transaction.raw_transaction.metadata,
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <Badge
              variant="outline"
              className={cn(
                "rounded-[7px] px-2 py-1 text-[10px] font-semibold",
                TYPE_PILL_CLASSES[transaction.type],
              )}
            >
              {TYPE_LABELS[transaction.type]}
            </Badge>
            {transferBadge ? (
              <Badge variant="secondary" className="rounded-[7px] px-2 py-1 text-[10px]">
                {transferBadge}
              </Badge>
            ) : null}
            {amortizationBadge ? (
              <Badge variant="secondary" className="rounded-[7px] px-2 py-1 text-[10px]">
                Spread {amortizationBadge}
              </Badge>
            ) : null}
          </div>

          <div className="my-4 rounded-[15px] border border-stroke bg-background-alt px-3.5 py-1">
            <div className="flex justify-between gap-2.5 border-b border-stroke py-3 text-xs">
              <span className="text-muted-foreground">Category</span>
              <strong className="text-right font-semibold text-foreground">
                {transaction.category_name}
              </strong>
            </div>
            <div className="flex justify-between gap-2.5 border-b border-stroke py-3 text-xs">
              <span className="text-muted-foreground">Account</span>
              <strong className="text-right font-semibold text-foreground">
                {transaction.account_name}
              </strong>
            </div>
            {transferRelation ? (
              <div className="flex justify-between gap-2.5 border-b border-stroke py-3 text-xs">
                <span className="text-muted-foreground">{transferRelation.label}</span>
                <strong className="text-right font-semibold text-foreground">
                  {transferRelation.value}
                </strong>
              </div>
            ) : null}
            <div className="flex justify-between gap-2.5 border-b border-stroke py-3 text-xs">
              <span className="text-muted-foreground">Date</span>
              <strong className="text-right font-semibold text-foreground">
                {formatShortDateLabel(transaction.timestamp)}
                {timeLabel ? ` · ${timeLabel}` : ""}
              </strong>
            </div>
            <div className="flex justify-between gap-2.5 border-b border-stroke py-3 text-xs last:border-b-0">
              <span className="text-muted-foreground">Source</span>
              <strong className="text-right font-semibold text-foreground">
                {formatSourceLabel(transaction.source)}
              </strong>
            </div>
            {transaction.raw_transaction.accounting_date ? (
              <div className="flex justify-between gap-2.5 border-t border-stroke py-3 text-xs">
                <span className="text-muted-foreground">Budget date</span>
                <strong className="text-right font-semibold text-foreground">
                  {formatShortDateLabel(transaction.raw_transaction.accounting_date)}
                </strong>
              </div>
            ) : null}
            {amortizationMeta ? (
              <div className="flex justify-between gap-2.5 border-t border-stroke py-3 text-xs">
                <span className="text-muted-foreground">Spread schedule</span>
                <strong className="text-right font-semibold text-foreground tabular-nums">
                  {amortizationMeta.index + 1}/{amortizationMeta.count} ·{" "}
                  {formatMinorCurrency(amortizationMeta.total_minor, transaction.currency)}
                </strong>
              </div>
            ) : null}
          </div>

          {showNotes ? (
            <div className="v3-note-preview-card mb-4">
              <div className="mb-2 text-[10px] font-bold uppercase tracking-[0.06em] text-muted-foreground">
                Purchase notes
              </div>
              <RichNotesContent notes={notesValue} />
            </div>
          ) : null}

          {constraints.isMirrorLeg || isSpecialCardEntry ? (
            <div className="mb-4 flex items-start gap-2 rounded-[12px] border border-stroke bg-chip px-3 py-2.5 text-[11px] leading-snug text-muted-foreground">
              <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden />
              <span>
                {transaction.type === "transfer"
                  ? "Linked credit-card repayment pair. Deleting either leg reverses both accounts atomically."
                  : transaction.type === "refund"
                    ? "Contra-expense credit-card refund. Record new refunds in Accounts → Credit card center."
                    : "Managed via primary transfer. Edit the primary transaction to update amounts or accounts."}
              </span>
            </div>
          ) : null}

          <div className="grid grid-cols-2 gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={isSpecialCardEntry}
              onClick={() => !isSpecialCardEntry && handleClone(transaction.raw_transaction)}
              className={cn(
                "min-h-[44px] rounded-[11px] border-stroke-strong bg-raised text-xs font-semibold text-soft hover:text-foreground",
                isSpecialCardEntry && "cursor-not-allowed opacity-45",
              )}
            >
              <Copy className="size-3.5" aria-hidden />
              Duplicate
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => handleDelete(transaction.transaction_id)}
              className="min-h-[44px] rounded-[11px] border-stroke-strong bg-raised text-xs font-semibold text-type-expense hover:bg-destructive/15"
            >
              <Trash2 className="size-3.5" aria-hidden />
              Delete
            </Button>
          </div>
        </div>

        <div className="grid shrink-0 grid-cols-2 gap-2 border-t border-stroke bg-surface-solid px-5 py-3.5 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            className="min-h-[44px] rounded-[12px] border-stroke-strong bg-raised text-xs font-semibold"
          >
            Done
          </Button>
          <Button
            type="button"
            disabled={constraints.isMirrorLeg || isSpecialCardEntry}
            title={
              isSpecialCardEntry
                ? "Repayments and refunds cannot be edited in the generic form"
                : constraints.isMirrorLeg
                  ? "Managed via primary transfer"
                  : undefined
            }
            onClick={() =>
              !constraints.isMirrorLeg &&
              !isSpecialCardEntry &&
              handleEdit(transaction.raw_transaction)
            }
            className={cn(
              "v3-cta-primary min-h-[44px] rounded-[12px] text-xs font-bold",
              (constraints.isMirrorLeg || isSpecialCardEntry) &&
                "cursor-not-allowed opacity-45",
            )}
          >
            <Pencil className="size-3.5" aria-hidden />
            Edit transaction
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  )
}
