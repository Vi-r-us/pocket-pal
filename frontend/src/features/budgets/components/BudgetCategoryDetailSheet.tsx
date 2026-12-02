import { createElement } from "react"
import {
  AlertCircle,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Copy,
  Pencil,
  RotateCcw,
  Trash2,
  X,
} from "lucide-react"
import { Badge } from "@/components/ui/badge"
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
import type {
  BudgetCategoryTableRow,
  BudgetCategoryTransactionsData,
} from "../types"
import {
  buildTransactionsFilterUrl,
  capitalizeType,
  formatProgressLabel,
  getActualLabelForType,
  toCurrency,
} from "../utils"

type BudgetCategoryDetailSheetProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  yyyyMm: number
  monthLabel: string
  currencyCode: string | null
  row: BudgetCategoryTableRow | null
  data: BudgetCategoryTransactionsData | undefined
  isLoading: boolean
  error: string
  page: number
  onPageChange: (page: number) => void
  onRetry: () => void
  onAction: (action: "edit" | "clone" | "delete", row: BudgetCategoryTableRow) => void
  onNavigateToTransactions: (url: string) => void
}

function getStatusClass(health: BudgetCategoryTableRow["health"]) {
  if (health === "over") return "is-over"
  if (health === "near") return "is-near"
  if (health === "met") return "is-met"
  return ""
}

function getFillClass(row: BudgetCategoryTableRow) {
  if (row.category_type === "savings") return "is-savings"
  if (row.health === "over") return "is-over"
  if (row.health === "near") return "is-near"
  return ""
}

export const BudgetCategoryDetailSheet = ({
  open,
  onOpenChange,
  yyyyMm,
  monthLabel,
  currencyCode,
  row,
  data,
  isLoading,
  error,
  page,
  onPageChange,
  onRetry,
  onAction,
  onNavigateToTransactions,
}: BudgetCategoryDetailSheetProps) => {
  const isDesktop = useMediaQuery("(min-width: 1280px)")
  const isMobile = useMediaQuery("(max-width: 767px)")

  if (!row) return null

  const Icon = resolveCategoryIcon(row.icon_key)
  const displayCurrency = data?.currency_code ?? currencyCode
  const plannedMinor = data?.budget?.planned_minor ?? row.budget_minor
  const actualMinor = data?.reconciliation.matched_total_minor ?? row.actual_minor
  const remainingMinor = plannedMinor - actualMinor
  const progressPercent =
    plannedMinor > 0 ? Number(((actualMinor / plannedMinor) * 100).toFixed(2)) : row.progress_percent
  const progressForBar = Math.min(100, Math.max(0, progressPercent))
  const isNegativeExpense = row.category_type === "expense" && remainingMinor < 0
  const actualLabel = getActualLabelForType(row.category_type)
  const diffLabel =
    row.category_type === "expense" ? "Remaining budget" : "Still to target"

  const formatMoney = (minor: number, code: string | null = displayCurrency) =>
    code ? toCurrency(minor, code) : "—"

  const viewAllUrl = buildTransactionsFilterUrl({
    categoryId: row.category_id,
    categoryType: row.category_type,
    yyyyMm,
  })

  const handleActionWithClose = (action: "edit" | "clone" | "delete") => {
    onOpenChange(false)
    onAction(action, row)
  }

  const totalPages = data?.pagination.totalPages ?? 0
  const totalCount = data?.pagination.total ?? 0
  const items = data?.items ?? []

  const headerContent = (
    <div className="flex shrink-0 items-start justify-between gap-3 border-b border-stroke px-5 pb-4 pt-5">
      <div className="flex min-w-0 items-center gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-[12px] bg-chip text-soft">
          {createElement(Icon, { className: "size-5", "aria-hidden": true })}
        </span>
        <div className="min-w-0">
          <h2 className="truncate text-base font-bold tracking-[-0.025em] text-foreground">
            {row.category_name}
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {capitalizeType(row.category_type)} · {monthLabel}
          </p>
        </div>
      </div>

      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        onClick={() => onOpenChange(false)}
        aria-label="Close category details"
        className="size-9 shrink-0 rounded-xl text-muted-foreground hover:bg-raised hover:text-foreground"
      >
        <X className="size-4" aria-hidden />
      </Button>
    </div>
  )

  const bodyContent = (
    <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
      <div className="rounded-[16px] border border-stroke-strong bg-chip p-4">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-medium text-muted-foreground">
            {diffLabel}
          </span>
          <span className={cn("budget-status-tag", getStatusClass(row.health))}>
            {row.health_label}
          </span>
        </div>

        <strong
          className={cn(
            "mt-2 block text-[28px] font-bold leading-tight tracking-[-0.045em] tabular-nums",
            isNegativeExpense ? "text-type-expense" : "text-foreground",
          )}
        >
          {formatMoney(remainingMinor)}
        </strong>

        <div
          className="budget-utilization-track mt-3"
          role="progressbar"
          aria-label={`${row.category_name} progress`}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(progressForBar)}
        >
          <div
            className={cn("budget-utilization-fill", getFillClass(row))}
            style={{ width: `${progressForBar.toFixed(1)}%` }}
          />
        </div>

        <div className="mt-2.5 flex items-center justify-between gap-2 text-[11px] tabular-nums">
          <span className="text-muted-foreground">
            {formatMoney(actualMinor)} {actualLabel.toLowerCase()} /{" "}
            {formatMoney(plannedMinor)}
          </span>
          <b className="font-bold text-foreground">
            {formatProgressLabel(progressPercent)}
          </b>
        </div>
      </div>

      <dl className="divide-y divide-stroke rounded-[15px] border border-stroke bg-background-alt px-3.5 text-xs">
        <div className="flex items-center justify-between py-2.5">
          <dt className="text-muted-foreground">
            Monthly {row.category_type} target
          </dt>
          <dd className="font-semibold text-foreground tabular-nums">
            {formatMoney(plannedMinor)}
          </dd>
        </div>
        <div className="flex items-center justify-between py-2.5">
          <dt className="text-muted-foreground">{actualLabel} this month</dt>
          <dd className="font-semibold text-foreground tabular-nums">
            {formatMoney(actualMinor)}
          </dd>
        </div>
        <div className="flex items-center justify-between py-2.5">
          <dt className="text-muted-foreground">Matched transactions</dt>
          <dd className="font-semibold text-foreground tabular-nums">
            {isLoading ? "…" : totalCount}
          </dd>
        </div>
      </dl>

      <div className="grid grid-cols-3 gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => handleActionWithClose("edit")}
          className="h-10 rounded-[11px] border-stroke-strong bg-raised px-2 text-[11px] font-bold text-foreground"
        >
          <Pencil className="size-3.5" aria-hidden />
          Edit
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => handleActionWithClose("clone")}
          className="h-10 rounded-[11px] border-stroke-strong bg-raised px-2 text-[11px] font-bold text-foreground"
        >
          <Copy className="size-3.5" aria-hidden />
          Clone
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => handleActionWithClose("delete")}
          className="h-10 rounded-[11px] border-stroke-strong bg-raised px-2 text-[11px] font-bold text-type-expense hover:text-type-expense"
        >
          <Trash2 className="size-3.5" aria-hidden />
          Delete
        </Button>
      </div>

      <div>
        <div className="mb-2 flex items-center justify-between gap-2">
          <h3 className="text-xs font-bold text-foreground">
            {capitalizeType(row.category_type)} activity
          </h3>
          {totalCount > 0 ? (
            <span className="text-[10.5px] text-muted-foreground tabular-nums">
              {totalCount} {totalCount === 1 ? "item" : "items"}
            </span>
          ) : null}
        </div>

        {isLoading ? (
          <div className="space-y-2" aria-label="Loading category transactions">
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
            No eligible {row.category_type} activity recorded in {monthLabel}.
          </p>
        ) : (
          <div className="divide-y divide-stroke rounded-[14px] border border-stroke bg-background-alt px-3">
            {items.map((tx) => {
              const txUrl = buildTransactionsFilterUrl({
                categoryId: row.category_id,
                categoryType: row.category_type,
                yyyyMm,
                transactionId: tx.transaction_id,
              })
              const showOriginalHint =
                Boolean(tx.original_currency) &&
                Boolean(displayCurrency) &&
                tx.original_currency !== displayCurrency
              const amortizationMeta = tx.context?.amortization
              const savingsMode = tx.context?.savings_mode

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
                    <div className="flex flex-wrap items-center gap-1.5">
                      <strong className="truncate text-xs font-semibold text-foreground">
                        {tx.description.trim() || row.category_name}
                      </strong>
                      {amortizationMeta ? (
                        <Badge
                          variant="outline"
                          className="h-4 rounded px-1.5 text-[9.5px] font-medium text-muted-foreground"
                        >
                          Part {amortizationMeta.index + 1} of {amortizationMeta.count}
                        </Badge>
                      ) : null}
                      {savingsMode ? (
                        <Badge
                          variant="outline"
                          className="h-4 rounded px-1.5 text-[9.5px] font-medium text-type-savings"
                        >
                          {savingsMode === "transfer" ? "Transfer" : "Allocated"}
                        </Badge>
                      ) : null}
                    </div>
                    <small className="mt-0.5 block truncate text-[10.5px] text-muted-foreground">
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
                aria-label="Previous transactions page"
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
                aria-label="Next transactions page"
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
        "flex shrink-0 items-center justify-between gap-2.5 border-t border-stroke bg-glass-strong px-5 pt-3.5 backdrop-blur-md",
        isMobile ? "pb-[max(1rem,env(safe-area-inset-bottom))]" : "pb-4",
      )}
    >
      <Button
        type="button"
        variant="outline"
        onClick={() => onOpenChange(false)}
        className="h-10 rounded-[12px] border-stroke-strong bg-chip px-4 text-xs font-semibold text-soft hover:bg-raised"
      >
        Done
      </Button>
      <Button
        type="button"
        onClick={() => {
          onOpenChange(false)
          onNavigateToTransactions(viewAllUrl)
        }}
        className="v3-cta-primary h-10 rounded-[12px] px-4 text-xs font-bold"
      >
        View in Transactions
        <ArrowUpRight className="size-3.5" aria-hidden />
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
            {row.category_name} budget details
          </DialogTitle>
          <DialogDescription className="sr-only">
            {capitalizeType(row.category_type)} category budget details and
            activity for {monthLabel}.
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
        <SheetTitle className="sr-only">
          {row.category_name} budget details
        </SheetTitle>
        <SheetDescription className="sr-only">
          {capitalizeType(row.category_type)} category budget details and
          activity for {monthLabel}.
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
