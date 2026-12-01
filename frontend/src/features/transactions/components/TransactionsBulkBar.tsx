import { Download, Loader2, Tag, Trash2, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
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
        "liquid-glass-strong fixed z-40 animate-in fade-in-0 slide-in-from-bottom-2 duration-standard ease-enter !h-fit !w-fit",
        "bottom-[max(0.8125rem,env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2",
        "flex w-[calc(100%-24px)] max-w-[440px] items-center gap-1.5 rounded-[20px] p-2.5 text-foreground",
        "md:bottom-[21px] md:left-[calc(50%+37px)] md:w-max md:max-w-[calc(100%-110px)] md:gap-2 md:rounded-[19px] md:px-3 md:py-[11px]",
        isSidebarOpen
          ? "xl:left-[calc(50%+129.5px)] xl:max-w-[calc(100%-288px)] xl:gap-[11px]"
          : "xl:left-[calc(50%+43px)] xl:max-w-[calc(100%-114px)] xl:gap-[11px]",
      )}
    >
      <div className="flex min-w-0 flex-1 flex-col px-0.5 md:min-w-[78px] md:flex-none md:px-2 xl:min-w-[120px]">
        <span className="whitespace-nowrap text-[11px] font-bold leading-tight text-foreground tabular-nums md:text-xs">
          {selectedCount} selected
        </span>
        <span className="mt-0.5 hidden truncate text-[9px] text-muted-foreground min-[360px]:block md:text-[10px]">
          {subtitle}
        </span>
      </div>

      <div className="hidden items-center text-[11px] md:flex">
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

      <div className="flex shrink-0 items-center gap-[5px] md:gap-1.5 xl:gap-[7px]">
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant="outline"
              onClick={onOpenCategoryDialog}
              disabled={isBusy}
              aria-label="Change category"
              className="h-[41px] w-[34px] shrink-0 rounded-[12px] border-stroke-strong bg-raised p-0 text-[11px] font-bold text-foreground hover:bg-hover min-[360px]:w-[39px] md:h-[39px] md:w-[39px] lg:w-auto lg:gap-1.5 lg:px-2.5 xl:px-3"
            >
              <Tag className="size-[17px] shrink-0 lg:size-[15px]" aria-hidden />
              <span className="hidden lg:inline">Category</span>
            </Button>
          </TooltipTrigger>
          <TooltipContent sideOffset={8} className="lg:hidden">
            Change category
          </TooltipContent>
        </Tooltip>

        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant="outline"
              onClick={onExportCsv}
              disabled={isBusy}
              aria-label={isExporting ? "Exporting selected transactions" : "Export selected"}
              className="h-[41px] w-[34px] shrink-0 rounded-[12px] border-stroke-strong bg-raised p-0 text-[11px] font-bold text-foreground hover:bg-hover min-[360px]:w-[39px] md:h-[39px] md:w-[39px] lg:w-auto lg:gap-1.5 lg:px-2.5 xl:px-3"
            >
              {isExporting ? (
                <Loader2 className="size-[17px] shrink-0 animate-spin lg:size-[15px]" aria-hidden />
              ) : (
                <Download className="size-[17px] shrink-0 lg:size-[15px]" aria-hidden />
              )}
              <span className="hidden lg:inline">
                {isExporting ? "Exporting..." : "Export"}
              </span>
            </Button>
          </TooltipTrigger>
          <TooltipContent sideOffset={8} className="lg:hidden">
            {isExporting ? "Exporting..." : "Export CSV"}
          </TooltipContent>
        </Tooltip>

        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant="outline"
              onClick={onOpenDeleteDialog}
              disabled={isBusy}
              aria-label="Delete selected"
              className="h-[41px] w-[34px] shrink-0 rounded-[12px] border-stroke-strong bg-raised p-0 text-[11px] font-bold text-destructive hover:bg-destructive/12 hover:text-destructive min-[360px]:w-[39px] md:h-[39px] md:w-[39px] lg:w-auto lg:gap-1.5 lg:px-2.5 xl:px-3"
            >
              <Trash2 className="size-[17px] shrink-0 lg:size-[15px]" aria-hidden />
              <span className="hidden lg:inline">Delete</span>
            </Button>
          </TooltipTrigger>
          <TooltipContent sideOffset={8} className="lg:hidden">
            Delete selected
          </TooltipContent>
        </Tooltip>
      </div>

      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            onClick={onClearSelection}
            disabled={isBusy}
            aria-label="Clear selection"
            className="grid h-[41px] w-[31px] shrink-0 cursor-pointer place-items-center rounded-[11px] border border-stroke-strong bg-raised p-0 text-soft transition-colors hover:bg-hover hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 min-[360px]:w-[34px] md:h-[39px] md:w-8 lg:inline-flex lg:w-auto lg:gap-1 lg:border-0 lg:bg-transparent lg:px-2 lg:text-[11px] lg:font-semibold lg:text-muted-foreground"
          >
            <X className="size-[15px] shrink-0" aria-hidden />
            <span className="hidden lg:inline">Clear</span>
          </button>
        </TooltipTrigger>
        <TooltipContent sideOffset={8} className="lg:hidden">
          Clear selection
        </TooltipContent>
      </Tooltip>
    </div>
  )
}
