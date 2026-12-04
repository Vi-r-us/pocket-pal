import { Check, StickyNote } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Skeleton } from "@/components/ui/skeleton"
import { isRowSelectedInScope } from "@/features/transactions/utils/bulkSelection"
import { hasNonEmptyNotes } from "@/features/transactions/utils/noteMarkdown"
import {
  formatSignedMinorCurrency,
  formatTimeLabel,
  getAmortizationBadgeLabel,
  getSavingsTransferBadgeLabel,
  groupTransactionsByDate,
  type TransactionTableRow,
} from "@/features/transactions/utils/presentation"
import { resolveCategoryIcon } from "@/lib/categoryIcons"
import { cn } from "@/lib/utils"
import type { TransactionSelectionScope, TransactionType } from "@/types/transaction"

const TYPE_AMOUNT_CLASS: Record<TransactionType, string> = {
  income: "text-type-income",
  expense: "text-type-expense",
  savings: "text-type-savings",
  transfer: "text-foreground",
  refund: "text-type-income",
}

type TransactionsActivityFeedProps = {
  rows: TransactionTableRow[]
  selectedRowId: number | null
  isSelectionMode: boolean
  selectionScope: TransactionSelectionScope
  isLoading: boolean
  emptyMessage?: string
  onSelectRow: (row: TransactionTableRow) => void
  onToggleSelectTransaction: (transactionId: number) => void
}

export const TransactionsActivityFeed = ({
  rows,
  selectedRowId,
  isSelectionMode,
  selectionScope,
  isLoading,
  emptyMessage = "No transactions found for this filter.",
  onSelectRow,
  onToggleSelectTransaction,
}: TransactionsActivityFeedProps) => {
  if (isLoading && rows.length === 0) {
    return (
      <div className="space-y-3" aria-label="Loading activity feed">
        <Skeleton className="h-3.5 w-24" />
        <div className="overflow-hidden rounded-[16px] border border-stroke bg-surface md:rounded-[15px] md:bg-background-alt">
          {Array.from({ length: 4 }).map((_, index) => (
            <div
              key={index}
              className="flex items-center gap-3 border-b border-stroke p-3.5 last:border-b-0"
            >
              <Skeleton className="size-[39px] shrink-0 rounded-[13px]" />
              <div className="min-w-0 flex-1 space-y-2">
                <Skeleton className="h-3.5 w-2/3" />
                <Skeleton className="h-2.5 w-1/2" />
              </div>
              <div className="space-y-1.5 text-right">
                <Skeleton className="ml-auto h-3.5 w-16" />
                <Skeleton className="ml-auto h-2.5 w-12" />
              </div>
            </div>
          ))}
        </div>
      </div>
    )
  }

  if (rows.length === 0) {
    return (
      <div className="rounded-[16px] border border-stroke bg-surface px-5 py-10 text-center text-xs text-muted-foreground md:bg-background-alt">
        {emptyMessage}
      </div>
    )
  }

  const groups = groupTransactionsByDate(rows)

  return (
    <div className="space-y-1">
      {groups.map((group) => (
        <section key={group.dateKey} aria-label={group.label}>
          <div className="mb-[9px] mt-[14px] px-1 text-[11px] font-bold tracking-[0.02em] text-muted-foreground first:mt-1 md:px-[5px]">
            {group.label}
          </div>

          <div className="overflow-hidden rounded-[16px] border border-stroke bg-surface md:rounded-[15px] md:bg-background-alt">
            {group.items.map((row) => {
              const Icon = resolveCategoryIcon(
                row.category_icon_key,
                row.category_group_icon_key,
              )
              const isBulkSelected = isRowSelectedInScope(selectionScope, row.transaction_id)
              const isInspectorActive = !isSelectionMode && selectedRowId === row.transaction_id
              const transferBadge = getSavingsTransferBadgeLabel(
                row.raw_transaction.metadata,
                row.type,
              )
              const amortizationBadge = getAmortizationBadgeLabel(
                row.raw_transaction.metadata,
              )
              const timeLabel = formatTimeLabel(row.timestamp)

              return (
                <button
                  key={row.transaction_id}
                  type="button"
                  onClick={() =>
                    isSelectionMode
                      ? onToggleSelectTransaction(row.transaction_id)
                      : onSelectRow(row)
                  }
                  aria-label={`${isSelectionMode ? "Select" : "Open"} ${row.description}`}
                  aria-pressed={isSelectionMode ? isBulkSelected : undefined}
                  aria-current={!isSelectionMode && isInspectorActive ? "true" : undefined}
                  className={cn(
                    "flex min-h-[56px] w-full items-center gap-2.5 border-b border-stroke px-3 py-3 text-left transition-colors duration-fast last:border-b-0 hover:bg-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring md:gap-[11px] md:px-3",
                    (isBulkSelected || isInspectorActive) && "bg-chip",
                  )}
                >
                  {isSelectionMode ? (
                    <span
                      aria-hidden
                      className={cn(
                        "flex size-6 shrink-0 items-center justify-center rounded-full border-[1.5px] transition-colors duration-fast",
                        isBulkSelected
                          ? "border-v3-accent bg-v3-accent text-v3-accent-foreground"
                          : "border-stroke-strong bg-transparent text-transparent",
                      )}
                    >
                      <Check className="size-3.5" aria-hidden />
                    </span>
                  ) : (
                    <span className="grid size-10 shrink-0 place-items-center rounded-[13px] bg-chip text-soft md:size-[39px]">
                      <Icon className="size-[18px]" aria-hidden />
                    </span>
                  )}

                  <span className="min-w-0 flex-1">
                    <span className="flex min-w-0 items-center gap-1.5">
                      <span className="truncate text-[13px] font-bold text-foreground md:text-xs">
                        {row.description}
                      </span>
                      {hasNonEmptyNotes(row.notes) ? (
                        <StickyNote
                          className="size-3.5 shrink-0 text-muted-foreground"
                          aria-label="Has purchase notes"
                        />
                      ) : null}
                    </span>
                    <span className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px] text-muted-foreground">
                      <span className="truncate">
                        {row.category_name} · {row.account_name}
                      </span>
                      {transferBadge ? (
                        <Badge
                          variant="secondary"
                          className="h-4 rounded-full px-1.5 text-[9px]"
                        >
                          {transferBadge}
                        </Badge>
                      ) : null}
                      {amortizationBadge ? (
                        <Badge
                          variant="secondary"
                          className="h-4 rounded-full px-1.5 text-[9px]"
                        >
                          Spread {amortizationBadge}
                        </Badge>
                      ) : null}
                    </span>
                  </span>

                  <span className="shrink-0 pl-1 text-right">
                    <span
                      className={cn(
                        "block whitespace-nowrap text-xs font-bold tabular-nums",
                        TYPE_AMOUNT_CLASS[row.type],
                      )}
                    >
                      {formatSignedMinorCurrency(
                        row.amount_minor,
                        row.currency,
                        row.type,
                        row.raw_transaction.metadata,
                      )}
                    </span>
                    {timeLabel ? (
                      <span className="mt-1 block text-[10px] text-muted-foreground">
                        {timeLabel}
                      </span>
                    ) : null}
                  </span>
                </button>
              )
            })}
          </div>
        </section>
      ))}
    </div>
  )
}
