import { useRef } from "react"
import { CreateBudgetModal } from "@/features/budgets/components/CreateBudgetModal"
import { getCurrentYyyyMm } from "@/lib/month"
import { usePrefsStore } from "@/stores/usePrefsStore"
import type { CreateLaunchContext, CreatedEntityOutcome } from "../types"

type BudgetCreateAdapterProps = {
  sessionKey: number
  launchContext: CreateLaunchContext
  onCancelClose: () => void
  onCompletedCreate: (outcome: CreatedEntityOutcome) => Promise<void>
}

export default function BudgetCreateAdapter({
  sessionKey,
  launchContext,
  onCancelClose,
  onCompletedCreate,
}: BudgetCreateAdapterProps) {
  const completedRef = useRef(false)
  const displayCurrency = usePrefsStore((state) => state.displayCurrency)

  const initialYyyyMm =
    launchContext.initialBudgetYyyyMm ?? getCurrentYyyyMm()
  const resolvedCurrency =
    launchContext.preferredCurrencyCode ?? displayCurrency ?? "INR"

  return (
    <CreateBudgetModal
      key={sessionKey}
      open
      onOpenChange={(nextOpen) => {
        if (!nextOpen && !completedRef.current) {
          onCancelClose()
        }
      }}
      initialYyyyMm={initialYyyyMm}
      currencyCode={resolvedCurrency}
      mode="create"
      initialType={launchContext.defaultBudgetType ?? "expense"}
      onSuccess={(savedYyyyMm) => {
        completedRef.current = true
        void onCompletedCreate({ kind: "budget", yyyyMm: savedYyyyMm })
      }}
    />
  )
}
