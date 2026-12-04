import {
  Eye,
  MoreHorizontal,
  Pencil,
  RefreshCw,
  ToggleLeft,
  ToggleRight,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"

type AccountRowActionsProps = {
  isActive: boolean
  isReconciling?: boolean
  onInspect?: () => void
  onEdit: () => void
  onToggleActive: () => void
  onReconcileBalance: () => void
}

export const AccountRowActions = ({
  isActive,
  isReconciling = false,
  onInspect,
  onEdit,
  onToggleActive,
  onReconcileBalance,
}: AccountRowActionsProps) => {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          size="icon-sm"
          variant="ghost"
          aria-label="Open account actions"
          disabled={isReconciling}
          onClick={(event) => event.stopPropagation()}
        >
          <MoreHorizontal className="size-4" aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="w-48"
        onClick={(event) => event.stopPropagation()}
      >
        {onInspect ? (
          <DropdownMenuItem onSelect={onInspect}>
            <Eye className="size-4" aria-hidden />
            Inspect details
          </DropdownMenuItem>
        ) : null}
        <DropdownMenuItem onSelect={onEdit}>
          <Pencil className="size-4" aria-hidden />
          Edit account
        </DropdownMenuItem>
        <DropdownMenuItem
          onSelect={onReconcileBalance}
          disabled={isReconciling}
        >
          <RefreshCw
            className={isReconciling ? "size-4 animate-spin" : "size-4"}
            aria-hidden
          />
          Reconcile balance
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={onToggleActive}>
          {isActive ? (
            <ToggleLeft className="size-4" aria-hidden />
          ) : (
            <ToggleRight className="size-4" aria-hidden />
          )}
          {isActive ? "Deactivate" : "Activate"}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
