import { AlertTriangle } from "lucide-react"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"

type DiscardDraftDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  onConfirmDiscard: () => void
  entityLabel?: string
}

export function DiscardDraftDialog({
  open,
  onOpenChange,
  onConfirmDiscard,
  entityLabel = "changes",
}: DiscardDraftDialogProps) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent className="z-[60] max-w-[390px] rounded-[24px] border border-stroke-strong bg-surface-solid p-6 text-foreground shadow-2xl ring-0">
        <div className="mx-auto mb-1 grid size-11 place-items-center rounded-[14px] bg-warning-wash text-warning">
          <AlertTriangle className="size-5" aria-hidden />
        </div>
        <AlertDialogHeader className="sm:place-items-center sm:text-center">
          <AlertDialogTitle className="text-[18px] font-bold tracking-[-0.03em]">
            Discard this draft?
          </AlertDialogTitle>
          <AlertDialogDescription className="text-xs leading-relaxed text-muted-foreground">
            Your unsaved {entityLabel} will be lost. Keep editing or discard this
            draft.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter className="mx-0 mb-0 mt-1 flex-row gap-2 border-0 bg-transparent p-0 pt-2 sm:justify-stretch">
          <AlertDialogCancel className="min-h-[42px] flex-1 rounded-[12px] border-stroke-strong bg-raised text-xs font-bold hover:bg-chip">
            Keep editing
          </AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            onClick={onConfirmDiscard}
            className="min-h-[42px] flex-1 rounded-[12px] text-xs font-bold"
          >
            Discard draft
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
