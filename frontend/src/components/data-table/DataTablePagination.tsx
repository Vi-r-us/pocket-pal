import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { cn } from "@/lib/utils"

type DataTablePaginationProps = {
  page: number
  limit: number
  total: number
  totalPages: number
  onPageChange: (page: number) => void
  onLimitChange: (limit: number) => void
  limitOptions?: number[]
  compact?: boolean
  className?: string
}

export const DataTablePagination = ({
  page,
  limit,
  total,
  totalPages,
  onPageChange,
  onLimitChange,
  limitOptions = [10, 20, 50, 100],
  compact = false,
  className,
}: DataTablePaginationProps) => {
  const safePage = Math.max(page, 1)
  const safeLimit = Math.max(limit, 1)
  const safeTotalPages = Math.max(totalPages, 1)
  const canGoPrev = safePage > 1
  const canGoNext = safePage < safeTotalPages

  const startItem = total === 0 ? 0 : (safePage - 1) * safeLimit + 1
  const endItem = total === 0 ? 0 : Math.min(safePage * safeLimit, total)

  return (
    <div
      className={cn(
        "flex flex-wrap items-center justify-between gap-2.5 border-t border-stroke pt-3.5 text-xs text-muted-foreground",
        compact && "border-t-0 pt-2 text-[11px]",
        className,
      )}
    >
      <div className="flex flex-wrap items-center gap-3">
        <span className="tabular-nums">
          Showing {startItem}-{endItem} of {total}
        </span>
        <div className="flex items-center gap-2">
          <span>Rows:</span>
          <Select
            value={String(safeLimit)}
            onValueChange={(value) => {
              const nextLimit = Number(value)
              if (Number.isFinite(nextLimit) && nextLimit > 0) {
                onLimitChange(nextLimit)
              }
            }}
          >
            <SelectTrigger size="sm" className="h-[29px] w-[72px] rounded-[9px] border-stroke bg-background-alt text-soft">
              <SelectValue />
            </SelectTrigger>
            <SelectContent align="end">
              {limitOptions.map((option) => (
                <SelectItem key={option} value={String(option)}>
                  {option}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="flex items-center justify-end gap-1.5">
        <span className="mr-1 tabular-nums text-muted-foreground">
          {compact ? `${safePage} / ${safeTotalPages}` : `Page ${safePage} of ${safeTotalPages}`}
        </span>
        {!compact ? (
          <Button
            type="button"
            variant="outline"
            size="icon-sm"
            className="size-[29px] rounded-[9px] border-stroke bg-background-alt text-soft hover:bg-raised"
            onClick={() => onPageChange(1)}
            disabled={!canGoPrev}
            aria-label="First page"
          >
            <ChevronsLeft className="size-4" aria-hidden />
          </Button>
        ) : null}
        <Button
          type="button"
          variant="outline"
          size="icon-sm"
          className="size-[29px] rounded-[9px] border-stroke bg-background-alt text-soft hover:bg-raised"
          onClick={() => onPageChange(safePage - 1)}
          disabled={!canGoPrev}
          aria-label="Previous page"
        >
          <ChevronLeft className="size-4" aria-hidden />
        </Button>
        <Button
          type="button"
          variant="outline"
          size="icon-sm"
          className="size-[29px] rounded-[9px] border-stroke bg-background-alt text-soft hover:bg-raised"
          onClick={() => onPageChange(safePage + 1)}
          disabled={!canGoNext}
          aria-label="Next page"
        >
          <ChevronRight className="size-4" aria-hidden />
        </Button>
        {!compact ? (
          <Button
            type="button"
            variant="outline"
            size="icon-sm"
            className="size-[29px] rounded-[9px] border-stroke bg-background-alt text-soft hover:bg-raised"
            onClick={() => onPageChange(safeTotalPages)}
            disabled={!canGoNext}
            aria-label="Last page"
          >
            <ChevronsRight className="size-4" aria-hidden />
          </Button>
        ) : null}
      </div>
    </div>
  )
}
