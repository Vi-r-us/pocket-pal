import type { AccountFilterOption, TransactionListItem } from "@/types/transaction"
import { type TransactionTableRow } from "@/features/transactions/utils/presentation"
import { TransactionInspectorDetails } from "./TransactionInspectorDetails"

type TransactionInspectorPanelProps = {
  transaction: TransactionTableRow | null
  accountOptions?: AccountFilterOption[]
  onEdit: (transaction: TransactionListItem) => void
  onClone: (transaction: TransactionListItem) => void
  onDelete: (transactionId: number) => void
}

export const TransactionInspectorPanel = ({
  transaction,
  accountOptions = [],
  onEdit,
  onClone,
  onDelete,
}: TransactionInspectorPanelProps) => {
  if (!transaction) {
    return (
      <aside
        aria-label="Selected transaction details"
        className="v3-panel sticky top-6 p-[21px_18px]"
      >
        <div className="text-[10px] font-bold uppercase tracking-[0.11em] text-muted-foreground">
          Transaction details
        </div>
        <div className="py-10 text-center text-xs text-muted-foreground">
          Select a transaction or adjust your filters to inspect details.
        </div>
      </aside>
    )
  }

  return (
    <aside
      aria-label="Selected transaction details"
      className="v3-panel sticky top-6 p-[21px_18px]"
    >
      <TransactionInspectorDetails
        transaction={transaction}
        accountOptions={accountOptions}
        onEdit={onEdit}
        onClone={onClone}
        onDelete={onDelete}
      />
    </aside>
  )
}
