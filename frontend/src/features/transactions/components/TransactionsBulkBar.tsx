import { Download, Loader2, Tag, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  getEffectiveSelectedCount,
  isAllMatchingActive,
} from "@/features/transactions/utils/bulkSelection"
import { cn } from "@/lib/utils"
import type { TransactionSelectionScope } from "@/types/transaction"

type TransactionsBulkBarProps = {
  selectionScope: TransactionSelectionScope
  totalMatching: number
  isSidebarOpen: boolean
  isExporting: boolean
  isBusy: boolean
  onSelectAllMatching: () => void
  onOpenCategoryDialog: () => void
  onExportCsv: () => void
  onOpenDeleteDialog: () => void
  onClearSelection: () => void
}

const getScopeSubtitle = (
  scope: TransactionSelectionScope,
  selectedCount: number,
  totalMatching: number,
): string => {
  if (scope.kind === "all_matching") {
    if (scope.excludedIds.length > 0) {
      return `All matching (${scope.excludedIds.length} excluded)`
    }
    return "All matching active filters"
  }
  if (selectedCount === totalMatching && totalMatching > 0) {
    return "All visible matched"
  }
  return "Explicitly selected"
}

export const TransactionsBulkBar = ({
  selectionScope,
  totalMatching,
  isSidebarOpen,
  isExporting,
  isBusy,
  onSelectAllMatching,
  onOpenCategoryDialog,
  onExportCsv,
  onOpenDeleteDialog,
  onClearSelection,
}: TransactionsBulkBarProps) => {
  const selectedCount = getEffectiveSelectedCount(selectionScope)
  if (selectedCount === 0) return null

  const allMatching = isAllMatchingActive(selectionScope)
  const canUpgradeToAllMatching = !allMatching && totalMatching > selectedCount
  const subtitle = getScopeSubtitle(selectionScope, selectedCount, totalMatching)

  return (
    <div
      role="region"
      aria-label="Selected transactions actions"
      className={cn(
        "liquid-glass-strong fixed z-40 animate-in fade-in-0 slide-in-from-bottom-2 duration-standard ease-enter !w-fit !h-fit",
        "bottom-[max(0.9375rem,env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2",
        "grid w-[calc(100%-28px)] max-w-[440px] grid-cols-[1fr_auto] items-center gap-[9px] rounded-[22px] p-3 text-foreground",
        "md:bottom-[21px] md:left-[calc(50%+43px)] md:flex md:w-max md:max-w-[calc(100%-114px)] md:items-center md:gap-2 md:rounded-[19px] md:px-3 md:py-[11px]",
        isSidebarOpen
          ? "xl:left-[calc(50%+129.5px)] xl:max-w-[calc(100%-288px)] xl:gap-[11px]"
          : "xl:left-[calc(50%+43px)] xl:max-w-[calc(100%-114px)] xl:gap-[11px]",
      )}
    >
      <div className="flex min-w-0 flex-col px-[5px] md:min-w-[82px] md:px-2 xl:min-w-[120px]">
        <span className="text-xs font-bold leading-tight text-foreground tabular-nums">
          {selectedCount} selected
        </span>
        <span className="mt-0.5 truncate text-[10px] text-muted-foreground">
          {subtitle}
        </span>
      </div>

      <div className="flex items-center justify-end text-[11px] md:justify-start">
        {canUpgradeToAllMatching ? (
          <button
            type="button"
            onClick={onSelectAllMatching}
            disabled={isBusy}
            aria-label={`Select all ${totalMatching} matching`}
            className="cursor-pointer whitespace-nowrap px-1 py-1 text-[11px] font-semibold text-v3-accent underline underline-offset-[3px] transition-opacity hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
          >
            Select all {totalMatching} matching
          </button>
        ) : allMatching ? (
          <span className="whitespace-nowrap text-[11px] font-medium text-muted-foreground">
            All matching
          </span>
        ) : null}
      </div>

      <div className="hidden h-[33px] w-px shrink-0 bg-stroke-strong md:block" aria-hidden />

      <div className="col-span-full grid grid-cols-3 gap-1.5 min-[375px]:gap-[7px] md:col-auto md:flex md:items-center md:gap-1.5 xl:gap-[7px]">
        <Button
          type="button"
          variant="outline"
          onClick={onOpenCategoryDialog}
          disabled={isBusy}
          className="h-[39px] gap-1 rounded-[12px] border-stroke-strong bg-raised px-1 text-[10px] font-bold text-foreground hover:bg-hover min-[375px]:gap-1.5 min-[375px]:px-1.5 min-[375px]:text-[11px] md:px-2.5 xl:px-3"
        >
          <Tag className="size-3.5 shrink-0 min-[375px]:size-[15px]" aria-hidden />
          <span>Category</span>
        </Button>

        <Button
          type="button"
          variant="outline"
          onClick={onExportCsv}
          disabled={isBusy}
          className="h-[39px] gap-1 rounded-[12px] border-stroke-strong bg-raised px-1 text-[10px] font-bold text-foreground hover:bg-hover min-[375px]:gap-1.5 min-[375px]:px-1.5 min-[375px]:text-[11px] md:px-2.5 xl:px-3"
        >
          {isExporting ? (
            <Loader2 className="size-3.5 shrink-0 animate-spin min-[375px]:size-[15px]" aria-hidden />
          ) : (
            <Download className="size-3.5 shrink-0 min-[375px]:size-[15px]" aria-hidden />
          )}
          <span>{isExporting ? "Exporting..." : "Export"}</span>
        </Button>

        <Button
          type="button"
          variant="outline"
          onClick={onOpenDeleteDialog}
          disabled={isBusy}
          className="h-[39px] gap-1 rounded-[12px] border-stroke-strong bg-raised px-1 text-[10px] font-bold text-destructive hover:bg-destructive/12 hover:text-destructive min-[375px]:gap-1.5 min-[375px]:px-1.5 min-[375px]:text-[11px] md:px-2.5 xl:px-3"
        >
          <Trash2 className="size-3.5 shrink-0 min-[375px]:size-[15px]" aria-hidden />
          <span>Delete</span>
        </Button>
      </div>

      <button
        type="button"
        onClick={onClearSelection}
        disabled={isBusy}
        aria-label="Clear selection"
        className={cn(
          "cursor-pointer text-[11px] font-semibold text-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50",
          "absolute right-1 -top-[38px] rounded-[10px] border border-stroke-strong bg-surface-solid px-3 py-1.5 shadow-sm md:static md:min-h-[39px] md:border-0 md:bg-transparent md:px-2.5 md:py-2 md:text-muted-foreground md:shadow-none md:hover:text-foreground",
        )}
      >
        Clear
      </button>
    </div>
  )
}
