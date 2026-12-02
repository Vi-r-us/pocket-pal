import { createElement } from "react"
import { ArrowUpRight, Copy, Pencil, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { resolveCategoryIcon } from "@/lib/categoryIcons"
import { cn } from "@/lib/utils"
import type { BudgetCategoryTableRow } from "../types"
import {
  formatProgressLabel,
  getActualLabelForType,
  toCurrency,
} from "../utils"

type BudgetCategoryInspectorProps = {
  row: BudgetCategoryTableRow | null
  currencyCode: string | null
  onAction: (action: "detail" | "edit" | "clone" | "delete", row: BudgetCategoryTableRow) => void
}

export const BudgetCategoryInspector = ({
  row,
  currencyCode,
  onAction,
}: BudgetCategoryInspectorProps) => {
  if (!row) {
    return (
      <aside
        aria-label="Selected budget details"
        className="v3-panel sticky top-6 p-4 text-center text-xs text-muted-foreground"
      >
        <div className="text-[10px] font-bold uppercase tracking-[0.11em] text-muted-foreground">
          Selected category
        </div>
        <p className="py-10">Select a budget category to inspect summary details.</p>
      </aside>
    )
  }

  const Icon = resolveCategoryIcon(row.icon_key)
  const formatAmount = (minor: number) =>
    currencyCode ? toCurrency(minor, currencyCode) : "—"
  const isNegativeExpense = row.category_type === "expense" && row.remaining_minor < 0

  const statusTagClass =
    row.health === "over"
      ? "is-over"
      : row.health === "near"
        ? "is-near"
        : row.health === "met"
          ? "is-met"
          : ""

  return (
    <aside
      aria-label="Selected budget details"
      className="v3-panel sticky top-6 space-y-4 p-4"
    >
      <div>
        <p className="text-[10px] font-bold uppercase tracking-[0.11em] text-muted-foreground">
          Selected category
        </p>
        <div className="mt-3 flex items-center gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-[12px] bg-chip text-soft">
            {createElement(Icon, { className: "size-5", "aria-hidden": true })}
          </span>
          <div className="min-w-0">
            <h3 className="truncate text-sm font-bold text-foreground">
              {row.category_name}
            </h3>
            <p className="text-[11px] capitalize text-muted-foreground">
              {row.category_type}
            </p>
          </div>
        </div>
      </div>

      <div className="rounded-[15px] border border-stroke bg-background-alt p-3.5">
        <p className="text-[10px] font-semibold uppercase tracking-[0.06em] text-muted-foreground">
          {row.category_type === "expense" ? "Remaining" : "To target"}
        </p>
        <p
          className={cn(
            "mt-1 text-2xl font-bold tracking-[-0.04em] tabular-nums",
            isNegativeExpense ? "text-type-expense" : "text-foreground",
          )}
        >
          {formatAmount(row.remaining_minor)}
        </p>
      </div>

      <dl className="divide-y divide-stroke text-xs">
        <div className="flex items-center justify-between py-2.5">
          <dt className="text-muted-foreground">
            {row.category_type === "expense" ? "Planned budget" : "Target"}
          </dt>
          <dd className="font-semibold text-foreground tabular-nums">
            {formatAmount(row.budget_minor)}
          </dd>
        </div>
        <div className="flex items-center justify-between py-2.5">
          <dt className="text-muted-foreground">
            {getActualLabelForType(row.category_type)}
          </dt>
          <dd className="font-semibold text-foreground tabular-nums">
            {formatAmount(row.actual_minor)}
          </dd>
        </div>
        <div className="flex items-center justify-between py-2.5">
          <dt className="text-muted-foreground">Progress</dt>
          <dd className="font-semibold text-foreground tabular-nums">
            {formatProgressLabel(row.progress_percent)}
          </dd>
        </div>
        <div className="flex items-center justify-between py-2.5">
          <dt className="text-muted-foreground">Status</dt>
          <dd>
            <span className={cn("budget-status-tag", statusTagClass)}>
              {row.health_label}
            </span>
          </dd>
        </div>
      </dl>

      <div className="space-y-2 pt-1">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => onAction("detail", row)}
          className="h-9 w-full justify-center gap-1.5 rounded-[10px] border-stroke-strong bg-chip px-3 text-[11px] font-bold text-v3-accent hover:bg-raised"
        >
          Open category details
          <ArrowUpRight className="size-3.5" aria-hidden />
        </Button>

        <div className="grid grid-cols-3 gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onAction("edit", row)}
            className="h-9 rounded-[10px] border-stroke-strong bg-raised px-2 text-[11px] font-semibold text-foreground"
          >
            <Pencil className="size-3.5" aria-hidden />
            Edit
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onAction("clone", row)}
            className="h-9 rounded-[10px] border-stroke-strong bg-raised px-2 text-[11px] font-semibold text-foreground"
          >
            <Copy className="size-3.5" aria-hidden />
            Clone
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onAction("delete", row)}
            className="h-9 rounded-[10px] border-stroke-strong bg-raised px-2 text-[11px] font-semibold text-type-expense hover:text-type-expense"
          >
            <Trash2 className="size-3.5" aria-hidden />
            Delete
          </Button>
        </div>
      </div>
    </aside>
  )
}
