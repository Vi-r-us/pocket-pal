import { createElement } from "react"
import { Copy, Info, Pencil, Trash2 } from "lucide-react"
import { Badge } from "@/components/ui/badge"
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
import { resolveCategoryIcon } from "@/lib/categoryIcons"
import { cn } from "@/lib/utils"
import {
  getAmortizationMeta,
  type AccountFilterOption,
  type TransactionListItem,
  type TransactionType,
} from "@/types/transaction"
import { RichNotesContent } from "./RichNotesContent"

const TYPE_LABELS: Record<TransactionType, string> = {
  income: "Income",
  expense: "Expense",
  savings: "Savings",
  transfer: "Repayment",
  refund: "Refund",
}

const TYPE_AMOUNT_CLASS: Record<TransactionType, string> = {
  income: "text-type-income",
  expense: "text-type-expense",
  savings: "text-type-savings",
  transfer: "text-foreground",
  refund: "text-type-income",
}

export type TransactionInspectorDetailsProps = {
  transaction: TransactionTableRow
  accountOptions?: AccountFilterOption[]
  onEdit: (transaction: TransactionListItem) => void
  onClone: (transaction: TransactionListItem) => void
  onDelete: (transactionId: number) => void
  showEyebrow?: boolean
}

export const TransactionInspectorDetails = ({
  transaction,
  accountOptions = [],
  onEdit,
  onClone,
  onDelete,
  showEyebrow = true,
}: TransactionInspectorDetailsProps) => {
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
  const isMirrorLeg = constraints.isMirrorLeg
  const isSpecialCardEntry =
    transaction.type === "transfer" || transaction.type === "refund"

  return (
    <>
      {showEyebrow ? (
        <div className="text-[10px] font-bold uppercase tracking-[0.11em] text-muted-foreground">
          Transaction details
        </div>
      ) : null}

      <div
        className={cn(
          showEyebrow ? "mt-6" : "mt-1",
          "mb-4 grid size-14 place-items-center rounded-[20px] border border-stroke bg-chip text-v3-accent",
        )}
      >
        {createElement(
          resolveCategoryIcon(
            transaction.category_icon_key,
            transaction.category_group_icon_key,
          ),
          { className: "size-6", "aria-hidden": true },
        )}
      </div>

      <h3 className="break-words text-[17px] font-bold tracking-[-0.035em] text-foreground">
        {displayTitle}
      </h3>

      <div
        className={cn(
          "mt-2 mb-[18px] text-[27px] font-extrabold tracking-[-0.045em] tabular-nums",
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

      <div className="flex justify-between gap-2.5 border-t border-stroke py-3 text-[11px]">
        <span className="text-muted-foreground">Type</span>
        <span className="flex flex-wrap items-center justify-end gap-1.5 text-right font-medium text-foreground">
          <span>{TYPE_LABELS[transaction.type]}</span>
          {transferBadge ? (
            <Badge variant="secondary" className="h-4 rounded-full px-1.5 text-[9px]">
              {transferBadge}
            </Badge>
          ) : null}
          {amortizationBadge ? (
            <Badge variant="secondary" className="h-4 rounded-full px-1.5 text-[9px]">
              Spread {amortizationBadge}
            </Badge>
          ) : null}
        </span>
      </div>

      <div className="flex justify-between gap-2.5 border-t border-stroke py-3 text-[11px]">
        <span className="text-muted-foreground">Category</span>
        <span className="max-w-[58%] truncate text-right text-muted-foreground">
          {transaction.category_name}
        </span>
      </div>

      <div className="flex justify-between gap-2.5 border-t border-stroke py-3 text-[11px]">
        <span className="text-muted-foreground">Account</span>
        <span className="max-w-[58%] truncate text-right text-muted-foreground">
          {transaction.account_name}
        </span>
      </div>

      {transferRelation ? (
        <div className="flex justify-between gap-2.5 border-t border-stroke py-3 text-[11px]">
          <span className="text-muted-foreground">{transferRelation.label}</span>
          <span className="max-w-[58%] truncate text-right text-muted-foreground">
            {transferRelation.value}
          </span>
        </div>
      ) : null}

      <div className="flex justify-between gap-2.5 border-t border-stroke py-3 text-[11px]">
        <span className="text-muted-foreground">Date</span>
        <span className="max-w-[58%] text-right text-muted-foreground">
          {formatShortDateLabel(transaction.timestamp)}
          {timeLabel ? ` · ${timeLabel}` : ""}
        </span>
      </div>

      <div className="flex justify-between gap-2.5 border-t border-stroke py-3 text-[11px]">
        <span className="text-muted-foreground">Source</span>
        <span className="max-w-[58%] truncate text-right text-muted-foreground">
          {formatSourceLabel(transaction.source)}
        </span>
      </div>

      {transaction.raw_transaction.accounting_date ? (
        <div className="flex justify-between gap-2.5 border-t border-stroke py-3 text-[11px]">
          <span className="text-muted-foreground">Budget date</span>
          <span className="max-w-[58%] truncate text-right text-muted-foreground">
            {formatShortDateLabel(transaction.raw_transaction.accounting_date)}
          </span>
        </div>
      ) : null}

      {amortizationMeta ? (
        <div className="flex justify-between gap-2.5 border-t border-stroke py-3 text-[11px]">
          <span className="text-muted-foreground">Spread schedule</span>
          <span className="max-w-[58%] text-right text-muted-foreground tabular-nums">
            Slice {amortizationMeta.index + 1} of {amortizationMeta.count} · Total{" "}
            {formatMinorCurrency(amortizationMeta.total_minor, transaction.currency)}
          </span>
        </div>
      ) : null}

      {showNotes ? (
        <div className="v3-note-preview-card mt-3">
          <div className="mb-2 text-[10px] font-bold uppercase tracking-[0.06em] text-muted-foreground">
            Purchase notes
          </div>
          <RichNotesContent notes={notesValue} />
        </div>
      ) : null}

      {isMirrorLeg || isSpecialCardEntry ? (
        <div className="mt-3 flex items-start gap-2 rounded-[12px] border border-stroke bg-chip px-3 py-2.5 text-[11px] leading-snug text-muted-foreground">
          <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          <span>
            {transaction.type === "transfer"
              ? "Linked credit-card repayment pair. Deleting either leg atomically reverses both accounts. Manage new payments in Accounts → Credit card center."
              : transaction.type === "refund"
                ? "Contra-expense credit-card refund. Delete to reverse if recorded incorrectly, or record new refunds from Accounts → Credit card center."
                : "Managed via primary transfer. Edit the outgoing primary transfer to change details, or duplicate as a standalone transaction."}
          </span>
        </div>
      ) : null}

      <div className="v3-inspector-action">
        <button
          type="button"
          onClick={() => !isSpecialCardEntry && onClone(transaction.raw_transaction)}
          disabled={isSpecialCardEntry}
          title={isSpecialCardEntry ? "Record repayments and refunds from Accounts" : undefined}
          className={cn(
            "inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-[12px] border border-stroke-strong bg-raised px-2 py-2.5 text-[11px] font-bold text-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            isSpecialCardEntry ? "cursor-not-allowed opacity-45" : "hover:bg-chip",
          )}
        >
          <Copy className="size-3.5" aria-hidden />
          Duplicate
        </button>

        <button
          type="button"
          onClick={() => !isMirrorLeg && !isSpecialCardEntry && onEdit(transaction.raw_transaction)}
          disabled={isMirrorLeg || isSpecialCardEntry}
          title={
            isSpecialCardEntry
              ? "Repayments and refunds cannot be edited in the generic form"
              : isMirrorLeg
                ? "Managed via primary transfer"
                : undefined
          }
          className={cn(
            "inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-[12px] bg-v3-accent px-2 py-2.5 text-[11px] font-bold text-v3-accent-foreground transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            isMirrorLeg || isSpecialCardEntry
              ? "cursor-not-allowed opacity-45"
              : "hover:opacity-90",
          )}
        >
          <Pencil className="size-3.5" aria-hidden />
          Edit
        </button>
      </div>

      <button
        type="button"
        onClick={() => onDelete(transaction.transaction_id)}
        className="mt-2.5 inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-[12px] border border-stroke-strong bg-background-alt px-3 py-2 text-xs font-bold text-type-expense transition-colors hover:bg-destructive/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Trash2 className="size-3.5" aria-hidden />
        Delete transaction
      </button>
    </>
  )
}
