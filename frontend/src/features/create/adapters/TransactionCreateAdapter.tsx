import { useRef } from "react"
import { useQuery } from "@tanstack/react-query"
import { CreateTransactionModal } from "@/features/transactions/components/CreateTransactionModal"
import { api } from "@/lib/api"
import type { ApiEnvelope } from "@/types/api"
import type {
  AccountFilterOption,
  CategoryFilterOption,
} from "@/types/transaction"
import type { CreatedEntityOutcome } from "../types"

type TransactionCreateAdapterProps = {
  sessionKey: number
  onCancelClose: () => void
  onCompletedCreate: (outcome: CreatedEntityOutcome) => Promise<void>
}

export default function TransactionCreateAdapter({
  sessionKey,
  onCancelClose,
  onCompletedCreate,
}: TransactionCreateAdapterProps) {
  const completedRef = useRef(false)

  const accountsQuery = useQuery({
    queryKey: ["accounts", "options"],
    queryFn: async () => {
      const response =
        await api.get<ApiEnvelope<AccountFilterOption[]>>("/accounts")
      return [...(response.data ?? [])].sort((left, right) =>
        left.name.localeCompare(right.name),
      )
    },
    staleTime: 60_000,
  })

  const categoriesQuery = useQuery({
    queryKey: ["categories", "options"],
    queryFn: async () => {
      const response =
        await api.get<ApiEnvelope<CategoryFilterOption[]>>("/categories")
      return [...(response.data ?? [])].sort((left, right) =>
        left.name.localeCompare(right.name),
      )
    },
    staleTime: 60_000,
  })

  return (
    <CreateTransactionModal
      key={sessionKey}
      open
      onOpenChange={(nextOpen) => {
        if (!nextOpen && !completedRef.current) {
          onCancelClose()
        }
      }}
      mode="create"
      initialTransaction={null}
      accountOptions={accountsQuery.data ?? []}
      categoryOptions={categoriesQuery.data ?? []}
      isLoadingOptions={accountsQuery.isLoading || categoriesQuery.isLoading}
      onCompleted={() => {
        completedRef.current = true
        void onCompletedCreate({ kind: "transaction" })
      }}
    />
  )
}
