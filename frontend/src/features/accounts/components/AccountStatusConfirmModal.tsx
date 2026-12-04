import { Loader2, ToggleLeft, ToggleRight } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import type { AccountListItem } from "@/types/account"

type AccountStatusConfirmModalProps = {
  account: AccountListItem | null
  isPending: boolean
  errorMessage: string
  onOpenChange: (open: boolean) => void
  onConfirm: () => void
}

export const AccountStatusConfirmModal = ({
  account,
  isPending,
  errorMessage,
  onOpenChange,
  onConfirm,
}: AccountStatusConfirmModalProps) => {
  if (!account) {
    return null
  }

  const nextActive = !account.is_active

  return (
    <Dialog
      open={Boolean(account)}
      onOpenChange={(nextOpen) => {
        if (!isPending) onOpenChange(nextOpen)
      }}
    >
      <DialogContent className="v3-modal-glass p-6 text-foreground sm:max-w-[440px]">
        <DialogHeader className="space-y-2 text-left">
          <div className="flex items-center gap-2.5">
            <span className="grid size-10 shrink-0 place-items-center rounded-[13px] border border-stroke-strong bg-chip text-v3-accent">
              {nextActive ? (
                <ToggleRight className="size-5" aria-hidden />
              ) : (
                <ToggleLeft className="size-5" aria-hidden />
              )}
            </span>
            <DialogTitle className="text-lg font-bold tracking-[-0.03em] text-foreground">
              {nextActive
                ? `Activate ${account.name}?`
                : `Deactivate ${account.name}?`}
            </DialogTitle>
          </div>
          <DialogDescription className="text-xs leading-relaxed text-muted-foreground">
            {nextActive
              ? "Activating returns this account to your active portfolio totals, Asset Distribution, and default account filters."
              : "Deactivating excludes this account from active Tracked Assets totals and default workspace filters. All historical transactions remain untouched."}
          </DialogDescription>
        </DialogHeader>

        {errorMessage ? (
          <p
            role="alert"
            className="rounded-[10px] border border-destructive/35 bg-destructive/10 px-3 py-2 text-xs font-medium text-destructive"
          >
            {errorMessage}
          </p>
        ) : null}

        <DialogFooter className="gap-2 pt-2 sm:justify-end">
          <Button
            type="button"
            variant="outline"
            disabled={isPending}
            onClick={() => onOpenChange(false)}
            className="h-10 rounded-[12px] border-stroke-strong bg-background-alt px-4 text-xs font-bold text-soft hover:bg-raised hover:text-foreground"
          >
            Cancel
          </Button>
          <Button
            type="button"
            disabled={isPending}
            onClick={onConfirm}
            className="v3-cta-primary h-10 gap-1.5 rounded-[12px] px-4 text-xs font-bold"
          >
            {isPending ? (
              <>
                <Loader2 className="size-3.5 animate-spin" aria-hidden />
                <span>Updating...</span>
              </>
            ) : nextActive ? (
              "Activate account"
            ) : (
              "Deactivate account"
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
