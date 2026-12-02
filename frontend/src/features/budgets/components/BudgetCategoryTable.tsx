import { type ColumnDef } from "@tanstack/react-table"
import {
  ArrowUpRight,
  Copy,
  MoreHorizontal,
  Pencil,
  Search,
  SlidersHorizontal,
  Trash2,
} from "lucide-react"
import { createElement, useCallback, useMemo } from "react"
import { DataTableBase, DataTablePagination } from "@/components/data-table"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { SegmentedControl, type SegmentedControlOption } from "@/components/ui/segmented-control"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { resolveCategoryIcon } from "@/lib/categoryIcons"
import { cn } from "@/lib/utils"
import type {
  BudgetActiveFilterChip,
  BudgetActiveFilterChipKey,
  BudgetCategoryFilterType,
  BudgetCategoryTableRow,
  BudgetSortOption,
} from "../types"
import {
  BUDGET_SORT_LABELS,
  capitalizeType,
  formatProgressLabel,
  getActualLabelForType,
  toCurrency,
} from "../utils"
import { BudgetActiveFilterChips } from "./BudgetActiveFilterChips"
import { BudgetCategoryInspector } from "./BudgetCategoryInspector"

type CategoryAction = "detail" | "edit" | "delete" | "clone"

const CATEGORY_TYPE_OPTIONS: ReadonlyArray<
  SegmentedControlOption<BudgetCategoryFilterType>
> = [
  { value: "all", label: "All", ariaLabel: "All budget categories" },
  { value: "expense", label: "Expense", ariaLabel: "Expense categories" },
  { value: "income", label: "Income", ariaLabel: "Income categories" },
  { value: "savings", label: "Savings", ariaLabel: "Savings categories" },
]

const SORT_OPTIONS: BudgetSortOption[] = [
  "category",
  "utilization",
  "planned",
  "actual",
  "remaining",
]

type BudgetCategoryTableProps = {
  currencyCode: string | null
  categoryTypeFilter: BudgetCategoryFilterType
  searchQuery: string
  sortBy: BudgetSortOption
  appliedFilterCount: number
  activeFilterChips: BudgetActiveFilterChip[]
  isFilterDrawerOpen: boolean
  filteredRows: BudgetCategoryTableRow[]
  paginatedRows: BudgetCategoryTableRow[]
  mobileRows: BudgetCategoryTableRow[]
  totalFilteredRows: number
  safeTablePage: number
  tableLimit: number
  tableTotalPages: number
  isMobileTableView: boolean
  isTabletTableView: boolean
  selectedCategoryId: number | null
  onSelectCategory: (categoryId: number) => void
  onCategoryTypeFilterChange: (value: BudgetCategoryFilterType) => void
  onSearchQueryChange: (value: string) => void
  onSortChange: (value: BudgetSortOption) => void
  onOpenFilters: () => void
  onRemoveChip: (key: BudgetActiveFilterChipKey) => void
  onResetAllFilters: () => void
  onPageChange: (page: number) => void
  onLimitChange: (limit: number) => void
  onShowMoreMobile: () => void
  onCategoryAction: (action: CategoryAction, row: BudgetCategoryTableRow) => void
}

function getStatusClass(health: BudgetCategoryTableRow["health"]) {
  if (health === "over") return "is-over"
  if (health === "near") return "is-near"
  if (health === "met") return "is-met"
  return ""
}

function getProgressFillClass(row: BudgetCategoryTableRow) {
  if (row.category_type === "savings") return "is-savings"
  if (row.health === "over") return "is-over"
  if (row.health === "near") return "is-near"
  return ""
}

export const BudgetCategoryTable = ({
  currencyCode,
  categoryTypeFilter,
  searchQuery,
  sortBy,
  appliedFilterCount,
  activeFilterChips,
  isFilterDrawerOpen,
  filteredRows,
  paginatedRows,
  mobileRows,
  totalFilteredRows,
  safeTablePage,
  tableLimit,
  tableTotalPages,
  isMobileTableView,
  isTabletTableView,
  selectedCategoryId,
  onSelectCategory,
  onCategoryTypeFilterChange,
  onSearchQueryChange,
  onSortChange,
  onOpenFilters,
  onRemoveChip,
  onResetAllFilters,
  onPageChange,
  onLimitChange,
  onShowMoreMobile,
  onCategoryAction,
}: BudgetCategoryTableProps) => {
  const emptyTitle =
    totalFilteredRows === 0 && (activeFilterChips.length > 0 || sortBy !== "category")
      ? "No budgets match"
      : "No category budgets yet"
  const emptyDescription =
    totalFilteredRows === 0 && activeFilterChips.length > 0
      ? "Try clearing a filter or search term to view other budgets."
      : categoryTypeFilter === "all"
        ? "Create a budget for this month to track category targets."
        : `No ${categoryTypeFilter} categories planned for this month.`

  const renderCategoryRowActions = useCallback(
    (row: BudgetCategoryTableRow) => (
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            onClick={(event) => event.stopPropagation()}
            aria-label={`Actions for ${row.category_name}`}
            className="size-8 rounded-lg text-muted-foreground hover:bg-raised hover:text-foreground"
          >
            <MoreHorizontal className="size-4" aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-44">
          <DropdownMenuItem onSelect={() => onCategoryAction("detail", row)}>
            <ArrowUpRight className="size-4" aria-hidden />
            View details
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => onCategoryAction("edit", row)}>
            <Pencil className="size-4" aria-hidden />
            Edit budget
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => onCategoryAction("clone", row)}>
            <Copy className="size-4" aria-hidden />
            Clone to month
          </DropdownMenuItem>
          <DropdownMenuItem
            variant="destructive"
            onSelect={() => onCategoryAction("delete", row)}
          >
            <Trash2 className="size-4" aria-hidden />
            Delete budget
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    ),
    [onCategoryAction],
  )

  const columns = useMemo<ColumnDef<BudgetCategoryTableRow>[]>(() => {
    const actualHeader =
      categoryTypeFilter === "income"
        ? "Received"
        : categoryTypeFilter === "savings"
          ? "Saved"
          : "Actual"

    const differenceHeader =
      categoryTypeFilter === "income" || categoryTypeFilter === "savings"
        ? "To target"
        : "Remaining"

    return [
      {
        accessorKey: "category_name",
        header: "Category",
        cell: ({ row }) => {
          const item = row.original
          const Icon = resolveCategoryIcon(item.icon_key)
          return (
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="grid size-[31px] shrink-0 place-items-center rounded-[10px] bg-chip text-soft">
                {createElement(Icon, { className: "size-4", "aria-hidden": true })}
              </span>
              <div className="min-w-0">
                <p className="truncate text-[12px] font-bold text-foreground">
                  {item.category_name}
                </p>
                <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10px] text-muted-foreground">
                  <span>{capitalizeType(item.category_type)}</span>
                  <span aria-hidden>·</span>
                  <span className={cn("budget-status-tag", getStatusClass(item.health))}>
                    {item.health_label}
                  </span>
                </div>
              </div>
            </div>
          )
        },
      },
      {
        accessorKey: "budget_minor",
        header: () => <div className="text-right">Plan</div>,
        cell: ({ row }) => (
          <div className="text-right font-medium text-foreground tabular-nums">
            {currencyCode ? toCurrency(row.original.budget_minor, currencyCode) : "—"}
          </div>
        ),
      },
      {
        accessorKey: "actual_minor",
        header: () => <div className="text-right">{actualHeader}</div>,
        cell: ({ row }) => (
          <div className="text-right font-medium text-foreground tabular-nums">
            {currencyCode ? toCurrency(row.original.actual_minor, currencyCode) : "—"}
          </div>
        ),
      },
      {
        accessorKey: "remaining_minor",
        header: () => <div className="text-right">{differenceHeader}</div>,
        cell: ({ row }) => {
          const item = row.original
          const isNegativeExpense =
            item.category_type === "expense" && item.remaining_minor < 0
          return (
            <div
              className={cn(
                "text-right font-semibold tabular-nums",
                isNegativeExpense ? "text-type-expense" : "text-foreground",
              )}
            >
              {currencyCode ? toCurrency(item.remaining_minor, currencyCode) : "—"}
            </div>
          )
        },
      },
      {
        accessorKey: "progress_percent",
        header: "Progress",
        cell: ({ row }) => {
          const item = row.original
          const showOverTick =
            item.category_type === "expense" && item.progress_percent > 100
          return (
            <div className="flex min-w-[130px] items-center gap-2.5">
              <div
                className="budget-bar-track flex-1"
                role="progressbar"
                aria-label={`${item.category_name} progress`}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(item.progress_percent_for_bar)}
              >
                <div
                  className={cn("budget-utilization-fill", getProgressFillClass(item))}
                  style={{ width: `${item.progress_percent_for_bar.toFixed(1)}%` }}
                />
                {showOverTick ? (
                  <span className="budget-bar-over-tick" aria-hidden />
                ) : null}
              </div>
              <span className="w-[42px] shrink-0 text-right text-[10px] font-medium text-muted-foreground tabular-nums">
                {formatProgressLabel(item.progress_percent)}
              </span>
            </div>
          )
        },
      },
      {
        id: "actions",
        header: "",
        cell: ({ row }) => (
          <div className="flex justify-end">
            {renderCategoryRowActions(row.original)}
          </div>
        ),
      },
    ]
  }, [categoryTypeFilter, currencyCode, renderCategoryRowActions])

  const activeInspectorRow = useMemo(() => {
    if (filteredRows.length === 0) return null
    return (
      filteredRows.find((row) => row.category_id === selectedCategoryId) ??
      filteredRows[0]
    )
  }, [filteredRows, selectedCategoryId])

  const remainingMobileCount = Math.max(0, totalFilteredRows - mobileRows.length)

  return (
    <section
      id="budget-categories-section"
      aria-label="Category budgets"
      className="v3-panel-md min-w-0 md:p-[19px]"
    >
      <div className="mb-4 flex flex-col justify-between gap-3 md:flex-row md:items-center">
        <div className="min-w-0">
          <h2 className="text-[18px] font-bold tracking-[-0.035em] text-foreground md:text-[16px]">
            Category budgets
          </h2>
          <p className="mt-1 text-[11px] text-muted-foreground">
            Planned, actual and remaining—without the extra scrolling.
          </p>
        </div>

        <SegmentedControl
          value={categoryTypeFilter}
          onValueChange={onCategoryTypeFilterChange}
          options={CATEGORY_TYPE_OPTIONS}
          ariaLabel="Category type filter"
          className="grid w-full grid-cols-4 md:inline-flex md:w-max"
          itemClassName="flex-1 px-1.5 min-[375px]:px-2.5 md:flex-none md:px-3"
        />
      </div>

      <div className="mb-3.5 flex items-center justify-between gap-2 md:gap-3">
        <label htmlFor="budget-category-search" className="sr-only">
          Search budget categories
        </label>
        <div className="relative min-w-0 flex-1 md:max-w-[360px]">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <Input
            id="budget-category-search"
            type="search"
            placeholder="Search categories..."
            value={searchQuery}
            onChange={(event) => onSearchQueryChange(event.target.value)}
            className="h-[39px] w-full rounded-[12px] border-stroke-strong bg-background-alt pl-8 text-xs placeholder:text-muted-foreground/85 focus-visible:border-v3-accent"
          />
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <div className="hidden md:block">
            <Select
              value={sortBy}
              onValueChange={(value) => onSortChange(value as BudgetSortOption)}
            >
              <SelectTrigger
                className="h-[39px] w-fit max-w-[200px] rounded-[12px] border-stroke-strong bg-background-alt px-3 text-[11px] font-medium text-soft"
                aria-label="Sort category budgets"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent align="end">
                {SORT_OPTIONS.map((option) => (
                  <SelectItem key={option} value={option}>
                    {BUDGET_SORT_LABELS[option]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onOpenFilters}
            aria-expanded={isFilterDrawerOpen}
            aria-controls="budget-filters-sheet"
            aria-label={
              appliedFilterCount > 0
                ? `${appliedFilterCount} active category filters`
                : "Filter categories"
            }
            className={cn(
              "relative h-[39px] w-[40px] min-w-[40px] shrink-0 justify-center gap-1.5 overflow-visible rounded-[12px] border-stroke-strong bg-background-alt p-0 text-[11px] font-bold text-soft transition-[background-color,border-color,box-shadow,color] hover:bg-raised hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring focus-visible:ring-0 md:w-auto md:px-3",
              appliedFilterCount > 0 && "v4-filter-btn-active",
            )}
          >
            <SlidersHorizontal className="size-3.5 shrink-0" aria-hidden />
            <span className="hidden md:inline">Filters</span>
            {appliedFilterCount > 0 ? (
              <span className="v4-filter-badge" aria-hidden>
                {appliedFilterCount}
              </span>
            ) : null}
          </Button>
        </div>
      </div>

      <BudgetActiveFilterChips
        chips={activeFilterChips}
        onRemoveChip={onRemoveChip}
        onResetAll={onResetAllFilters}
      />

      {isMobileTableView ? (
        mobileRows.length === 0 ? (
          <div className="rounded-[15px] border border-dashed border-stroke px-4 py-8 text-center">
            <strong className="block text-[13px] font-semibold text-foreground">
              {emptyTitle}
            </strong>
            <p className="mt-1 text-[11px] text-muted-foreground">{emptyDescription}</p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {mobileRows.map((row) => {
              const Icon = resolveCategoryIcon(row.icon_key)
              const isNegativeExpense =
                row.category_type === "expense" && row.remaining_minor < 0
              const showOverTick =
                row.category_type === "expense" && row.progress_percent > 100

              return (
                <article
                  key={row.category_id}
                  className="v3-stat-card rounded-[15px] p-[13px]"
                >
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => onCategoryAction("detail", row)}
                      aria-label={`View ${row.category_name} details`}
                      className="flex min-w-0 flex-1 items-center gap-2.5 rounded-lg text-left focus-visible:outline-2 focus-visible:outline-ring"
                    >
                      <span className="grid size-[34px] shrink-0 place-items-center rounded-[10px] bg-chip text-soft">
                        {createElement(Icon, { className: "size-4", "aria-hidden": true })}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-[12px] font-bold text-foreground">
                          {row.category_name}
                        </p>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px] text-muted-foreground">
                          <span>{capitalizeType(row.category_type)}</span>
                          <span aria-hidden>·</span>
                          <span className={cn("budget-status-tag", getStatusClass(row.health))}>
                            {row.health_label}
                          </span>
                        </div>
                      </div>
                    </button>
                    {renderCategoryRowActions(row)}
                  </div>

                  <button
                    type="button"
                    onClick={() => onCategoryAction("detail", row)}
                    aria-label={`Open ${row.category_name} summary and transactions`}
                    className="mt-3 block w-full rounded-lg text-left focus-visible:outline-2 focus-visible:outline-ring"
                  >
                    <div className="mb-3 flex items-end justify-between gap-2 text-[11px]">
                      <div className="min-w-0">
                        <span className="block text-[10px] text-muted-foreground">
                          {getActualLabelForType(row.category_type)} / Plan
                        </span>
                        <strong className="block truncate font-bold text-foreground tabular-nums">
                          {currencyCode ? toCurrency(row.actual_minor, currencyCode) : "—"} /{" "}
                          {currencyCode ? toCurrency(row.budget_minor, currencyCode) : "—"}
                        </strong>
                      </div>
                      <div className="min-w-0 text-right">
                        <span className="block text-[10px] text-muted-foreground">
                          {row.category_type === "expense" ? "Remaining" : "To target"}
                        </span>
                        <strong
                          className={cn(
                            "block truncate font-bold tabular-nums",
                            isNegativeExpense ? "text-type-expense" : "text-foreground",
                          )}
                        >
                          {currencyCode ? toCurrency(row.remaining_minor, currencyCode) : "—"}
                        </strong>
                      </div>
                    </div>

                    <div className="flex items-center gap-2.5">
                      <div
                        className="budget-bar-track flex-1"
                        role="progressbar"
                        aria-label={`${row.category_name} progress`}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={Math.round(row.progress_percent_for_bar)}
                      >
                        <div
                          className={cn("budget-utilization-fill", getProgressFillClass(row))}
                          style={{ width: `${row.progress_percent_for_bar.toFixed(1)}%` }}
                        />
                        {showOverTick ? (
                          <span className="budget-bar-over-tick" aria-hidden />
                        ) : null}
                      </div>
                      <span className="shrink-0 text-[10px] font-medium text-muted-foreground tabular-nums">
                        {formatProgressLabel(row.progress_percent)}
                      </span>
                    </div>
                  </button>
                </article>
              )
            })}

            {remainingMobileCount > 0 ? (
              <Button
                type="button"
                variant="outline"
                onClick={onShowMoreMobile}
                className="h-10 w-full rounded-[12px] border-stroke-strong bg-background-alt text-[11px] font-bold text-soft hover:bg-raised hover:text-foreground"
              >
                Show {Math.min(5, remainingMobileCount)} more of {totalFilteredRows}{" "}
                categories
              </Button>
            ) : null}
          </div>
        )
      ) : isTabletTableView ? (
        <div className="grid grid-cols-[minmax(0,1.1fr)_minmax(245px,0.85fr)] items-start gap-3">
          {filteredRows.length === 0 ? (
            <div className="rounded-[15px] border border-dashed border-stroke px-4 py-10 text-center">
              <strong className="block text-[13px] font-semibold text-foreground">
                {emptyTitle}
              </strong>
              <p className="mt-1 text-[11px] text-muted-foreground">
                {emptyDescription}
              </p>
            </div>
          ) : (
            <div className="max-h-[420px] space-y-2 overflow-y-auto pr-1">
              {filteredRows.map((row) => {
                const Icon = resolveCategoryIcon(row.icon_key)
                const isSelected = activeInspectorRow?.category_id === row.category_id
                const isNegativeExpense =
                  row.category_type === "expense" && row.remaining_minor < 0
                const showOverTick =
                  row.category_type === "expense" && row.progress_percent > 100

                return (
                  <button
                    key={row.category_id}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => onSelectCategory(row.category_id)}
                    className={cn(
                      "w-full rounded-[15px] border p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      isSelected
                        ? "border-v3-accent/60 bg-chip"
                        : "border-stroke bg-surface hover:border-stroke-strong hover:bg-surface-alt",
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span className="grid size-8 shrink-0 place-items-center rounded-[10px] bg-chip text-soft">
                          {createElement(Icon, {
                            className: "size-4",
                            "aria-hidden": true,
                          })}
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-[12px] font-bold text-foreground">
                            {row.category_name}
                          </p>
                          <p className="text-[10px] text-muted-foreground">
                            {capitalizeType(row.category_type)} · {row.health_label}
                          </p>
                        </div>
                      </div>

                      <div className="shrink-0 text-right tabular-nums">
                        <p
                          className={cn(
                            "text-[11px] font-bold",
                            isNegativeExpense ? "text-type-expense" : "text-foreground",
                          )}
                        >
                          {currencyCode
                            ? toCurrency(row.remaining_minor, currencyCode)
                            : "—"}
                        </p>
                        <p className="text-[10px] text-muted-foreground">
                          {formatProgressLabel(row.progress_percent)}
                        </p>
                      </div>
                    </div>

                    <div className="mt-2.5 flex items-center gap-2">
                      <div className="budget-bar-track flex-1">
                        <div
                          className={cn(
                            "budget-utilization-fill",
                            getProgressFillClass(row),
                          )}
                          style={{ width: `${row.progress_percent_for_bar.toFixed(1)}%` }}
                        />
                        {showOverTick ? (
                          <span className="budget-bar-over-tick" aria-hidden />
                        ) : null}
                      </div>
                    </div>
                  </button>
                )
              })}
            </div>
          )}

          <BudgetCategoryInspector
            row={activeInspectorRow}
            currencyCode={currencyCode}
            onAction={(action, row) => onCategoryAction(action, row)}
          />
        </div>
      ) : (
        <div className="space-y-4">
          <div className="overflow-hidden rounded-[15px] border border-stroke">
            <DataTableBase
              columns={columns}
              data={paginatedRows}
              onRowActivate={(row) => onCategoryAction("detail", row)}
              getRowAriaLabel={(row) => `View ${row.category_name} budget details`}
              emptyMessage={`${emptyTitle}. ${emptyDescription}`}
            />
          </div>
          <DataTablePagination
            page={safeTablePage}
            totalPages={tableTotalPages}
            total={totalFilteredRows}
            limit={tableLimit}
            limitOptions={[5, 8, 10, 20]}
            onPageChange={onPageChange}
            onLimitChange={onLimitChange}
          />
        </div>
      )}
    </section>
  )
}
