import { useState } from "react"
import { Loader2 } from "lucide-react"
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { getInlineErrorMessage } from "@/lib/errors/normalize"
import type { GoalListItem } from "@/types/goal"
import { archiveGoal, updateGoal } from "../api/goalsApi"

type GoalArchiveDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  goal: GoalListItem | null
  onCompleted: (action: "archived" | "restored", goalPublicId: string) => void
}

export const GoalArchiveDialog = ({
  open,
  onOpenChange,
  goal,
  onCompleted,
}: GoalArchiveDialogProps) => {
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [errorMessage, setErrorMessage] = useState("")

  if (!goal) return null

  const isRestore = goal.status === "archived"

  const handleConfirm = async () => {
    if (isSubmitting) return
    setErrorMessage("")
    setIsSubmitting(true)
    try {
      if (isRestore) {
        await updateGoal(goal.public_id, { status: "active" })
        onCompleted("restored", goal.public_id)
      } else {
        await archiveGoal(goal.public_id)
        onCompleted("archived", goal.public_id)
      }
      onOpenChange(false)
    } catch (error) {
      setErrorMessage(
        getInlineErrorMessage(
          error,
          isRestore ? "Could not restore goal" : "Could not archive goal",
        ),
      )
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <AlertDialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (isSubmitting) return
        setErrorMessage("")
        onOpenChange(nextOpen)
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {isRestore ? `Restore "${goal.name}"?` : `Archive "${goal.name}"?`}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {isRestore
              ? "Restoring brings this goal back into your Active view and recalculates progress from all eligible posted savings transactions."
              : "Archiving hides this goal from Active totals without deleting any historical transactions, linked category records, or account balances. You can restore it anytime from the Archived tab."}
          </AlertDialogDescription>
        </AlertDialogHeader>

        {errorMessage ? (
          <div
            role="alert"
            className="rounded-[11px] border border-[color-mix(in_srgb,var(--trend-negative)_40%,transparent)] bg-[color-mix(in_srgb,var(--trend-negative)_11%,transparent)] px-3 py-2 text-xs text-trend-negative"
          >
            {errorMessage}
          </div>
        ) : null}

        <AlertDialogFooter>
          <AlertDialogCancel disabled={isSubmitting}>Cancel</AlertDialogCancel>
          <Button
            type="button"
            variant={isRestore ? "default" : "destructive"}
            disabled={isSubmitting}
            onClick={() => void handleConfirm()}
            className={isRestore ? "v3-cta-primary font-bold" : undefined}
          >
            {isSubmitting ? (
              <>
                <Loader2 className="mr-1.5 size-3.5 animate-spin" aria-hidden />
                {isRestore ? "Restoring..." : "Archiving..."}
              </>
            ) : isRestore ? (
              "Restore goal"
            ) : (
              "Archive goal"
            )}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
