import { useRef } from "react"
import { GoalFormModal } from "@/features/goals/components/GoalFormModal"
import { usePrefsStore } from "@/stores/usePrefsStore"
import type { CreateLaunchContext, CreatedEntityOutcome } from "../types"

type GoalCreateAdapterProps = {
  sessionKey: number
  launchContext: CreateLaunchContext
  onCancelClose: () => void
  onCompletedCreate: (outcome: CreatedEntityOutcome) => Promise<void>
}

export default function GoalCreateAdapter({
  sessionKey,
  launchContext,
  onCancelClose,
  onCompletedCreate,
}: GoalCreateAdapterProps) {
  const completedRef = useRef(false)
  const displayCurrency = usePrefsStore((state) => state.displayCurrency)

  return (
    <GoalFormModal
      key={sessionKey}
      open
      onOpenChange={(nextOpen) => {
        if (!nextOpen && !completedRef.current) {
          onCancelClose()
        }
      }}
      mode="create"
      goal={null}
      preferredCurrency={
        launchContext.preferredCurrencyCode ?? displayCurrency ?? "INR"
      }
      onCompleted={(savedGoal) => {
        completedRef.current = true
        void onCompletedCreate({
          kind: "goal",
          goalPublicId: savedGoal.public_id,
          goalName: savedGoal.name,
        })
      }}
    />
  )
}
