import { useRef } from "react"
import { useQuery } from "@tanstack/react-query"
import { Landmark } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { AccountWizardModal } from "@/features/accounts/components/AccountWizardModal"
import { api } from "@/lib/api"
import { usePrefsStore } from "@/stores/usePrefsStore"
import type { AccountListItem, ApiSuccess } from "@/types/account"
import { CreateModalShell } from "../components/CreateModalShell"
import type { CreateLaunchContext, CreatedEntityOutcome } from "../types"

type AccountCreateAdapterProps = {
  sessionKey: number
  launchContext: CreateLaunchContext
  onCancelClose: () => void
  onCompletedCreate: (outcome: CreatedEntityOutcome) => Promise<void>
}

export default function AccountCreateAdapter({
  sessionKey,
  launchContext,
  onCancelClose,
  onCompletedCreate,
}: AccountCreateAdapterProps) {
  const completedRef = useRef(false)
  const displayCurrency = usePrefsStore((state) => state.displayCurrency)

  const portfolioQuery = useQuery({
    queryKey: ["accounts", "portfolio"],
    queryFn: async () => {
      const response = await api.get<ApiSuccess<AccountListItem[]>>("/accounts")
      return Array.isArray(response.data) ? response.data : []
    },
    staleTime: 60_000,
  })

  if (portfolioQuery.isLoading && !portfolioQuery.data) {
    return (
      <CreateModalShell
        open
        size="lg"
        entityTone="blue"
        icon={<Landmark className="size-5" />}
        eyebrow="Accounts & Balances"
        title="Create account"
        description="Guided account setup with transparent ledger and opening-balance rules."
        closeAriaLabel="Close account form"
        onRequestClose={onCancelClose}
        footer={
          <Button
            type="button"
            variant="outline"
            onClick={onCancelClose}
            className="min-h-[42px] rounded-[12px] border-stroke-strong bg-raised px-4 text-xs font-bold"
          >
            Cancel
          </Button>
        }
      >
        <div className="space-y-4 py-2" aria-busy="true">
          <Skeleton className="h-20 w-full rounded-xl" />
          <Skeleton className="h-11 w-full rounded-xl" />
          <Skeleton className="h-11 w-full rounded-xl" />
        </div>
      </CreateModalShell>
    )
  }

  return (
    <AccountWizardModal
      key={sessionKey}
      open
      onOpenChange={(nextOpen) => {
        if (!nextOpen && !completedRef.current) {
          onCancelClose()
        }
      }}
      mode="create"
      initialAccount={null}
      existingAccounts={portfolioQuery.data ?? []}
      preferredCurrencyCode={
        launchContext.preferredCurrencyCode ?? displayCurrency
      }
      defaultAccountType={launchContext.defaultAccountType ?? "bank"}
      onSaved={(savedAccount) => {
        completedRef.current = true
        void onCompletedCreate({
          kind: "account",
          accountId: savedAccount?.account_id,
        })
      }}
    />
  )
}
