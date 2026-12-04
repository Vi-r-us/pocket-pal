import { Loader2, RefreshCw, ShieldCheck } from "lucide-react"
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

export type ReconcileTarget =
  | { scope: "all"; activeCount: number; includesCreditCards: boolean }
  | { scope: "single"; account: AccountListItem }

type ConfirmReconcileModalProps = {
  target: ReconcileTarget | null
  isPending: boolean
  errorMessage: string
  onOpenChange: (open: boolean) => void
  onConfirm: () => void
}

export const ConfirmReconcileModal = ({
  target,
  isPending,
  errorMessage,
  onOpenChange,
  onConfirm,
}: ConfirmReconcileModalProps) => {
  if (!target) {
    return null
  }

  const isAll = target.scope === "all"
  const title = isAll
    ? "Reconcile all active account balances?"
    : `Reconcile balance for ${target.account.name}?`

  const includesCreditCard = isAll
    ? target.includesCreditCards
    : target.account.type === "credit_card"

  return (
    <Dialog
      open={Boolean(target)}
      onOpenChange={(nextOpen) => {
        if (!isPending) onOpenChange(nextOpen)
      }}
    >
      <DialogContent className="v3-modal-glass p-6 text-foreground sm:max-w-[460px]">
        <DialogHeader className="space-y-2 text-left">
          <div className="flex items-center gap-2.5">
            <span className="grid size-10 shrink-0 place-items-center rounded-[13px] border border-stroke-strong bg-chip text-v3-accent">
              <ShieldCheck className="size-5" aria-hidden />
            </span>
            <DialogTitle className="text-lg font-bold tracking-[-0.03em] text-foreground">
              {title}
            </DialogTitle>
          </div>
          <DialogDescription className="text-xs leading-relaxed text-muted-foreground">
            {isAll
              ? `Recalculates recorded balances across ${target.activeCount} active ${
                  target.activeCount === 1 ? "account" : "accounts"
                } from each account's opening balance plus recorded PocketPal transactions.`
              : `Recalculates ${target.account.name}'s recorded balance directly from its opening balance plus recorded PocketPal transactions.`}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-2.5">
          <div className="rounded-[13px] border border-stroke-strong bg-chip px-3.5 py-3 text-[11px] leading-relaxed text-soft">
            <b className="text-foreground">Local ledger calculation only.</b>{" "}
            PocketPal does not connect to banks or import external statements.
            If a stored account balance differs from recorded movements, this
            updates the stored balance immediately.
          </div>

          {includesCreditCard ? (
            <div className="rounded-[13px] border border-stroke bg-background-alt px-3.5 py-3 text-[11px] leading-relaxed text-muted-foreground">
              Credit-card accounts preserve negative liability conventions
              (recorded expenses decrease balance toward owed debt; repayments
              increase balance toward zero). Billing schedules are untouched.
            </div>
          ) : null}

          {errorMessage ? (
            <p
              role="alert"
              className="rounded-[10px] border border-destructive/35 bg-destructive/10 px-3 py-2 text-xs font-medium text-destructive"
            >
              {errorMessage}
            </p>
          ) : null}
        </div>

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
                <span>Reconciling...</span>
              </>
            ) : (
              <>
                <RefreshCw className="size-3.5" aria-hidden />
                <span>{isAll ? "Reconcile balances" : "Reconcile balance"}</span>
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
