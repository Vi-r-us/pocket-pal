import { createElement } from "react"
import {
  AlertCircle,
  Check,
  ChevronLeft,
  ChevronRight,
  Info,
  RotateCcw,
  X,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "@/components/ui/sheet"
import { Skeleton } from "@/components/ui/skeleton"
import { formatShortDateLabel } from "@/features/transactions/utils/presentation"
import { useMediaQuery } from "@/hooks/useMediaQuery"
import { resolveCategoryIcon } from "@/lib/categoryIcons"
import { cn } from "@/lib/utils"
import type { BudgetUnbudgetedTransactionsData } from "../types"
import { buildTransactionsFilterUrl, toCurrency } from "../utils"

type UnbudgetedSpendingSheetProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  yyyyMm: number
  monthLabel: string
  currencyCode: string | null
  fallbackTotalMinor: number
  data: BudgetUnbudgetedTransactionsData | undefined
  isLoading: boolean
  error: string
  page: number
  onPageChange: (page: number) => void
  onRetry: () => void
  onNavigateToTransactions: (url: string) => void
}

export const UnbudgetedSpendingSheet = ({
  open,
  onOpenChange,
  yyyyMm,
  monthLabel,
  currencyCode,
  fallbackTotalMinor,
  data,
  isLoading,
  error,
  page,
  onPageChange,
  onRetry,
  onNavigateToTransactions,
}: UnbudgetedSpendingSheetProps) => {
  const isDesktop = useMediaQuery("(min-width: 1280px)")
  const isMobile = useMediaQuery("(max-width: 767px)")

  const displayCurrency = data?.currency_code ?? currencyCode
  const totalMinor = data?.unbudgeted_total_minor ?? fallbackTotalMinor
  const categories = data?.expense_categories ?? []
  const items = data?.items ?? []
  const totalPages = data?.pagination.totalPages ?? 0
  const totalCount = data?.pagination.total ?? 0

  const formatMoney = (minor: number | string, code: string | null = displayCurrency) =>
    code ? toCurrency(minor, code) : "—"

  const headerContent = (
    <div className="flex shrink-0 items-start justify-between gap-3 border-b border-stroke px-5 pb-4 pt-5">
      <div className="flex min-w-0 items-center gap-3">
        <span className="budget-insight-mark is-warn size-10 shrink-0 rounded-[12px]">
          <Info className="size-5" aria-hidden />
        </span>
        <div className="min-w-0">
          <h2 className="truncate text-base font-bold tracking-[-0.025em] text-foreground">
            Unbudgeted spending
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">{monthLabel}</p>
        </div>
      </div>

      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        onClick={() => onOpenChange(false)}
        aria-label="Close unbudgeted details"
        className="size-9 shrink-0 rounded-xl text-muted-foreground hover:bg-raised hover:text-foreground"
      >
        <X className="size-4" aria-hidden />
      </Button>
    </div>
  )

  const bodyContent = (
    <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
      <div className="rounded-[16px] border border-stroke-strong bg-chip p-4">
        <small className="block text-[11px] font-medium text-muted-foreground">
          Expenses in categories without a budget
        </small>
        <strong className="mt-1.5 block text-[28px] font-bold leading-tight tracking-[-0.045em] text-foreground tabular-nums">
          {formatMoney(totalMinor)}
        </strong>
        <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">
          Included in total expenses and overall remaining budget, without
          assigning them to another budgeted category&apos;s progress.
        </p>
      </div>

      {categories.length > 0 ? (
        <div>
          <h3 className="mb-2 text-xs font-bold text-foreground">
            Categories without allocations
          </h3>
          <div className="divide-y divide-stroke rounded-[14px] border border-stroke bg-background-alt px-3">
            {categories.map((entry) => {
              const CatIcon = resolveCategoryIcon(entry.category.icon_key)
              return (
                <div
                  key={entry.category_id}
                  className="flex items-center justify-between gap-3 py-2.5 text-xs"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="grid size-7 shrink-0 place-items-center rounded-[8px] bg-chip text-soft">
                      {createElement(CatIcon, {
                        className: "size-3.5",
                        "aria-hidden": true,
                      })}
                    </span>
                    <div className="min-w-0">
                      <span className="block truncate font-semibold text-foreground">
                        {entry.category.name}
                      </span>
                      <span className="block text-[10px] text-muted-foreground">
                        {entry.transaction_count}{" "}
                        {entry.transaction_count === 1 ? "transaction" : "transactions"}
                      </span>
                    </div>
                  </div>
                  <b className="shrink-0 font-bold text-foreground tabular-nums">
                    {formatMoney(entry.actual_minor)}
                  </b>
                </div>
              )
            })}
          </div>
        </div>
      ) : null}

      <div>
        <div className="mb-2 flex items-center justify-between gap-2">
          <h3 className="text-xs font-bold text-foreground">
            Unbudgeted activity
          </h3>
          {totalCount > 0 ? (
            <span className="text-[10.5px] text-muted-foreground tabular-nums">
              {totalCount} {totalCount === 1 ? "item" : "items"}
            </span>
          ) : null}
        </div>

        {isLoading ? (
          <div className="space-y-2" aria-label="Loading unbudgeted transactions">
            {Array.from({ length: 3 }).map((_, idx) => (
              <div
                key={idx}
                className="flex items-center justify-between rounded-xl border border-stroke bg-background-alt px-3 py-2.5"
              >
                <div className="space-y-1.5">
                  <Skeleton className="h-3.5 w-36" />
                  <Skeleton className="h-2.5 w-24" />
                </div>
                <Skeleton className="h-4 w-16" />
              </div>
            ))}
          </div>
        ) : error ? (
          <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-stroke px-4 py-5 text-center">
            <AlertCircle className="size-4 text-destructive" aria-hidden />
            <p className="text-xs font-medium text-foreground">{error}</p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onRetry}
              className="h-8 rounded-lg text-xs"
            >
              <RotateCcw className="size-3" aria-hidden />
              Retry
            </Button>
          </div>
        ) : items.length === 0 ? (
          <p className="rounded-xl border border-dashed border-stroke px-4 py-5 text-center text-xs text-muted-foreground">
            No unbudgeted transactions in {monthLabel}.
          </p>
        ) : (
          <div className="divide-y divide-stroke rounded-[14px] border border-stroke bg-background-alt px-3">
            {items.map((tx) => {
              const txUrl = buildTransactionsFilterUrl({
                categoryId: tx.category_id > 0 ? tx.category_id : undefined,
                categoryType: "expense",
                yyyyMm,
                transactionId: tx.transaction_id,
              })
              const showOriginalHint =
                Boolean(tx.original_currency) &&
                Boolean(displayCurrency) &&
                tx.original_currency !== displayCurrency

              return (
                <button
                  key={tx.transaction_id}
                  type="button"
                  onClick={() => {
                    onOpenChange(false)
                    onNavigateToTransactions(txUrl)
                  }}
                  className="flex w-full items-center justify-between gap-3 py-2.5 text-left transition-colors hover:text-v3-accent focus-visible:outline-2 focus-visible:outline-ring"
                >
                  <div className="min-w-0 flex-1">
                    <strong className="block truncate text-xs font-semibold text-foreground">
                      {tx.description.trim() || tx.category_name}
                    </strong>
                    <small className="mt-0.5 block truncate text-[10.5px] text-muted-foreground">
                      {tx.category_name} ·{" "}
                      {tx.effective_date
                        ? formatShortDateLabel(tx.effective_date)
                        : monthLabel}
                      {tx.account_name ? ` · ${tx.account_name}` : ""}
                    </small>
                  </div>

                  <div className="shrink-0 text-right tabular-nums">
                    <b className="block text-xs font-bold text-foreground">
                      {formatMoney(tx.converted_amount_minor)}
                    </b>
                    {showOriginalHint ? (
                      <small className="block text-[9.5px] text-muted-foreground">
                        {formatMoney(tx.original_amount_minor, tx.original_currency)}
                      </small>
                    ) : null}
                  </div>
                </button>
              )
            })}
          </div>
        )}

        {totalPages > 1 ? (
          <div className="mt-2.5 flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
            <span className="tabular-nums">
              Page {page} of {totalPages}
            </span>
            <div className="flex items-center gap-1.5">
              <Button
                type="button"
                variant="outline"
                size="icon-sm"
                disabled={page <= 1 || isLoading}
                onClick={() => onPageChange(page - 1)}
                aria-label="Previous unbudgeted page"
                className="size-8 rounded-lg border-stroke-strong bg-background-alt"
              >
                <ChevronLeft className="size-3.5" aria-hidden />
              </Button>
              <Button
                type="button"
                variant="outline"
                size="icon-sm"
                disabled={page >= totalPages || isLoading}
                onClick={() => onPageChange(page + 1)}
                aria-label="Next unbudgeted page"
                className="size-8 rounded-lg border-stroke-strong bg-background-alt"
              >
                <ChevronRight className="size-3.5" aria-hidden />
              </Button>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  )

  const footerContent = (
    <div
      className={cn(
        "flex shrink-0 items-center justify-end border-t border-stroke bg-glass-strong px-5 pt-3.5 backdrop-blur-md",
        isMobile ? "pb-[max(1rem,env(safe-area-inset-bottom))]" : "pb-4",
      )}
    >
      <Button
        type="button"
        onClick={() => onOpenChange(false)}
        className="v3-cta-primary h-10 rounded-[12px] px-4 text-xs font-bold"
      >
        Done
        <Check className="size-3.5" aria-hidden />
      </Button>
    </div>
  )

  if (isDesktop) {
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent
          showCloseButton={false}
          className="v3-modal-glass flex max-h-[88dvh] flex-col gap-0 overflow-hidden rounded-[22px] border border-stroke-strong p-0 text-foreground sm:max-w-[540px]"
        >
          <DialogTitle className="sr-only">
            Unbudgeted spending details
          </DialogTitle>
          <DialogDescription className="sr-only">
            Expense categories and transactions without monthly budget targets in{" "}
            {monthLabel}.
          </DialogDescription>
          {headerContent}
          {bodyContent}
          {footerContent}
        </DialogContent>
      </Dialog>
    )
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side={isMobile ? "bottom" : "right"}
        showCloseButton={false}
        className={cn(
          "v3-filter-drawer flex flex-col gap-0 overflow-hidden bg-transparent p-0 text-foreground",
          isMobile
            ? "h-[min(90dvh,740px)] max-h-[90dvh] rounded-t-[26px] rounded-b-none border-x-0 border-b-0 border-t border-stroke-strong"
            : "h-full w-[440px] border-y-0 border-r-0 border-l border-stroke-strong sm:max-w-[440px]",
        )}
      >
        <SheetTitle className="sr-only">Unbudgeted spending details</SheetTitle>
        <SheetDescription className="sr-only">
          Expense categories and transactions without monthly budget targets in{" "}
          {monthLabel}.
        </SheetDescription>
        {isMobile ? (
          <div className="mx-auto mt-2.5 h-1 w-10 shrink-0 rounded-full bg-stroke-strong" />
        ) : null}
        {headerContent}
        {bodyContent}
        {footerContent}
      </SheetContent>
    </Sheet>
  )
}
