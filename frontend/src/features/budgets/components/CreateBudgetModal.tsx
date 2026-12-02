import { createElement, useEffect, useMemo, useState, type FormEvent } from "react"
import { Check, Loader2, Plus, Trash2, X } from "lucide-react"
import { MonthPickerField } from "@/components/MonthPickerField"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { SegmentedControl, type SegmentedControlOption } from "@/components/ui/segmented-control"
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "@/components/ui/sheet"
import { useMediaQuery } from "@/hooks/useMediaQuery"
import { api } from "@/lib/api"
import { resolveCategoryIcon } from "@/lib/categoryIcons"
import { getInlineErrorMessage } from "@/lib/errors/normalize"
import { inputValueToYyyyMm, yyyyMmToInputValue } from "@/lib/month"
import { cn } from "@/lib/utils"
import type { ApiEnvelope } from "@/types/api"
import { fetchBudgetMonthCategoryIds } from "../budgetClone"
import type { BudgetCategoryType, BudgetFormRow } from "../types"
import {
  parseMajorAmountToMinor,
  toCurrency,
  validateBudgetFormRows,
} from "../utils"

type BudgetCategoryOption = {
  category_id: number
  name: string
  type: BudgetCategoryType
  icon_key?: string | null
  group?: {
    group_id: number
    name: string
    icon_key?: string | null
  } | null
  is_active?: boolean
}

export type BudgetPrefillRow = {
  category_id: number
  amount_minor: number
}

type CreateBudgetModalProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  initialYyyyMm: number
  currencyCode?: string | null
  mode?: "create" | "edit"
  initialType?: BudgetCategoryType
  initialRows?: BudgetPrefillRow[]
  onSuccess: (yyyyMm: number) => void
}

const BUDGET_TYPE_OPTIONS: ReadonlyArray<SegmentedControlOption<BudgetCategoryType>> = [
  { value: "expense", label: "Expense" },
  { value: "income", label: "Income" },
  { value: "savings", label: "Savings" },
]

const createEmptyRow = (seed: number): BudgetFormRow => ({
  rowId: `row-${seed}`,
  categoryId: "",
  amountMajor: "",
})

const toMajorAmountString = (minor: number) => {
  if (!Number.isFinite(minor)) return "0.00"
  return (minor / 100).toFixed(2)
}

const toFormRows = (initialRows?: BudgetPrefillRow[]) => {
  if (!initialRows || initialRows.length === 0) {
    return [createEmptyRow(0)]
  }
  return initialRows.map((row, index) => ({
    rowId: `row-init-${index}`,
    categoryId: String(row.category_id),
    amountMajor: toMajorAmountString(row.amount_minor),
  }))
}

export const CreateBudgetModal = ({
  open,
  onOpenChange,
  initialYyyyMm,
  currencyCode = null,
  mode = "create",
  initialType = "expense",
  initialRows,
  onSuccess,
}: CreateBudgetModalProps) => {
  const isMobileViewport = useMediaQuery("(max-width: 767px)")
  const isEditing = mode === "edit"

  const [monthInput, setMonthInput] = useState(() =>
    yyyyMmToInputValue(initialYyyyMm),
  )
  const [entryType, setEntryType] = useState<BudgetCategoryType>(initialType)
  const [rows, setRows] = useState<BudgetFormRow[]>(() => toFormRows(initialRows))
  const [rowSeed, setRowSeed] = useState(() => (initialRows?.length ?? 1) + 1)
  const [isDirty, setIsDirty] = useState(false)
  const [showDiscardConfirm, setShowDiscardConfirm] = useState(false)

  const [categoryOptions, setCategoryOptions] = useState<BudgetCategoryOption[]>([])
  const [existingMonthCategoryIds, setExistingMonthCategoryIds] = useState<
    number[]
  >([])
  const [isLoadingCategories, setIsLoadingCategories] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState("")

  useEffect(() => {
    if (!open) return

    let isCurrent = true
    const fetchCategories = async () => {
      setIsLoadingCategories(true)
      try {
        const response =
          await api.get<ApiEnvelope<BudgetCategoryOption[]>>("/categories")
        if (!isCurrent) return
        const nextOptions = [...response.data]
          .filter((item) => item.is_active ?? true)
          .sort((a, b) => a.name.localeCompare(b.name))
        setCategoryOptions(nextOptions)
      } catch (error) {
        if (!isCurrent) return
        setSubmitError(
          getInlineErrorMessage(
            error,
            "Could not load categories for budget setup",
          ),
        )
      } finally {
        if (isCurrent) setIsLoadingCategories(false)
      }
    }

    fetchCategories()

    return () => {
      isCurrent = false
    }
  }, [open])

  useEffect(() => {
    if (!open || isEditing) return
    const targetYyyyMm = inputValueToYyyyMm(monthInput)
    if (!targetYyyyMm) return

    let isCurrent = true
    fetchBudgetMonthCategoryIds(targetYyyyMm)
      .then((ids) => {
        if (isCurrent) setExistingMonthCategoryIds(ids)
      })
      .catch(() => {
        if (isCurrent) setExistingMonthCategoryIds([])
      })

    return () => {
      isCurrent = false
    }
  }, [isEditing, monthInput, open])

  const filteredCategories = useMemo(
    () => categoryOptions.filter((option) => option.type === entryType),
    [categoryOptions, entryType],
  )

  const groupedCategories = useMemo(() => {
    const groups = new Map<
      string,
      { key: string; label: string; items: BudgetCategoryOption[] }
    >()

    for (const category of filteredCategories) {
      const groupName = category.group?.name?.trim() || "Categories"
      const groupId = category.group?.group_id
        ? String(category.group.group_id)
        : "none"
      const key = `${groupId}:${groupName}`

      if (!groups.has(key)) {
        groups.set(key, { key, label: groupName, items: [] })
      }
      groups.get(key)?.items.push(category)
    }

    return Array.from(groups.values())
  }, [filteredCategories])

  const runningTotalMinor = useMemo(
    () =>
      rows.reduce((sum, row) => {
        const parsed = parseMajorAmountToMinor(row.amountMajor)
        return sum + (parsed ?? 0)
      }, 0),
    [rows],
  )

  const canSubmit = useMemo(
    () => rows.some((row) => row.categoryId && row.amountMajor.trim()),
    [rows],
  )

  const requestClose = (nextOpen: boolean) => {
    if (isSubmitting) return
    if (nextOpen) {
      onOpenChange(true)
      return
    }
    if (isDirty) {
      setShowDiscardConfirm(true)
      return
    }
    onOpenChange(false)
  }

  const handleEntryTypeChange = (nextType: BudgetCategoryType) => {
    if (isEditing || nextType === entryType) return
    setEntryType(nextType)
    setRows([createEmptyRow(rowSeed)])
    setRowSeed((seed) => seed + 1)
    setSubmitError("")
    setIsDirty(true)
  }

  const handleRowChange = (
    rowId: string,
    key: keyof Omit<BudgetFormRow, "rowId">,
    value: string,
  ) => {
    setRows((previous) =>
      previous.map((row) => (row.rowId === rowId ? { ...row, [key]: value } : row)),
    )
    setIsDirty(true)
    setSubmitError("")
  }

  const handleAddRow = () => {
    setRows((previous) => [...previous, createEmptyRow(rowSeed)])
    setRowSeed((seed) => seed + 1)
    setIsDirty(true)
  }

  const handleRemoveRow = (rowId: string) => {
    if (isEditing) return
    setRows((previous) => {
      if (previous.length === 1) return previous
      return previous.filter((row) => row.rowId !== rowId)
    })
    setIsDirty(true)
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (isSubmitting) return
    setSubmitError("")

    const validation = validateBudgetFormRows({
      rows,
      monthInput,
      mode,
      existingCategoryIds: existingMonthCategoryIds,
      sourceCategoryIds: (initialRows ?? []).map((r) => r.category_id),
    })

    if (validation.error || !validation.yyyyMm) {
      setSubmitError(validation.error || "Select a valid month")
      return
    }

    setIsSubmitting(true)
    try {
      await api.put<ApiEnvelope<unknown>>(`/budgets/month/${validation.yyyyMm}`, {
        categoryBudgets: validation.categoryBudgets,
      })
      setIsDirty(false)
      onSuccess(validation.yyyyMm)
      onOpenChange(false)
    } catch (error) {
      setSubmitError(getInlineErrorMessage(error, "Could not save budget"))
    } finally {
      setIsSubmitting(false)
    }
  }

  const title = isEditing ? "Edit budget" : "Create budgets"
  const description = isEditing
    ? "Update the monthly limit without altering transactions or balances."
    : "Add one or more category allocations for the selected month."
  const submitLabel = isEditing ? "Save changes" : "Save budgets"
  const formattedTotal = currencyCode
    ? toCurrency(runningTotalMinor, currencyCode)
    : toMajorAmountString(runningTotalMinor)

  const formBody = (
    <form
      id="create-budget-form"
      className="flex min-h-0 flex-1 flex-col"
      onSubmit={handleSubmit}
    >
      <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
        <div className="space-y-1.5">
          <Label htmlFor="budget-month" className="text-[11px] font-bold text-soft">
            Month
          </Label>
          <MonthPickerField
            id="budget-month"
            value={monthInput}
            disabled={isEditing}
            onChange={(value) => {
              setMonthInput(value)
              setIsDirty(true)
              setSubmitError("")
            }}
            placeholder="Pick a month"
            aria-label="Budget month"
          />
          {isEditing ? (
            <p className="text-[10px] text-muted-foreground">
              Use Clone to copy this budget into a different month.
            </p>
          ) : null}
        </div>

        {isEditing ? (
          <div className="flex items-center justify-between rounded-[12px] border border-stroke bg-background-alt px-3 py-2 text-xs">
            <span className="text-muted-foreground">Category type</span>
            <span className="font-semibold capitalize text-foreground">
              {entryType}
            </span>
          </div>
        ) : (
          <SegmentedControl
            value={entryType}
            onValueChange={handleEntryTypeChange}
            options={BUDGET_TYPE_OPTIONS}
            ariaLabel="Budget category type"
            className="grid w-full grid-cols-3"
            itemClassName="flex-1"
          />
        )}

        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-bold text-foreground">Category targets</p>
            {!isEditing ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleAddRow}
                disabled={rows.length >= 12}
                className="h-8 rounded-[10px] border-stroke-strong bg-chip px-2.5 text-[11px] font-semibold text-v3-accent hover:bg-raised"
              >
                <Plus className="size-3.5" aria-hidden />
                Add row
              </Button>
            ) : null}
          </div>

          <div className="space-y-2.5">
            {rows.map((row, index) => (
              <div
                key={row.rowId}
                className="grid grid-cols-[1fr_auto] items-end gap-2.5 rounded-[14px] border border-stroke bg-background-alt p-3 md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_auto]"
              >
                <div className="min-w-0 space-y-1.5">
                  <Label
                    htmlFor={`budget-category-${row.rowId}`}
                    className="text-[10px] font-bold text-soft"
                  >
                    Category {rows.length > 1 ? index + 1 : ""}
                  </Label>
                  <Select
                    surface="v4"
                    value={row.categoryId}
                    onValueChange={(value) =>
                      handleRowChange(row.rowId, "categoryId", value)
                    }
                    disabled={isLoadingCategories || isEditing}
                  >
                    <SelectTrigger
                      id={`budget-category-${row.rowId}`}
                      aria-label={`Category for budget row ${index + 1}`}
                    >
                      <SelectValue
                        placeholder={
                          isLoadingCategories
                            ? "Loading categories..."
                            : `Select ${entryType} category`
                        }
                      />
                    </SelectTrigger>
                    <SelectContent>
                      {groupedCategories.length === 0 ? (
                        <div className="px-3 py-2 text-xs text-muted-foreground">
                          No active {entryType} categories found.
                        </div>
                      ) : (
                        groupedCategories.map((group) => (
                          <SelectGroup key={group.key} className="flex flex-col">
                            <SelectLabel>{group.label}</SelectLabel>
                            {group.items.map((option) => {
                              const Icon = resolveCategoryIcon(
                                option.icon_key,
                                option.group?.icon_key,
                              )
                              const alreadyAllocated =
                                !isEditing &&
                                existingMonthCategoryIds.includes(option.category_id)
                              return (
                                <SelectItem
                                  key={option.category_id}
                                  value={String(option.category_id)}
                                >
                                  <span className="flex items-center gap-2.5">
                                    {createElement(Icon, {
                                      className: "size-4 text-muted-foreground",
                                      "aria-hidden": true,
                                    })}
                                    <span className="truncate">{option.name}</span>
                                    {alreadyAllocated ? (
                                      <span className="text-[10px] text-muted-foreground">
                                        (Set)
                                      </span>
                                    ) : null}
                                  </span>
                                </SelectItem>
                              )
                            })}
                          </SelectGroup>
                        ))
                      )}
                    </SelectContent>
                  </Select>
                </div>

                <div className="col-span-2 space-y-1.5 md:col-span-1">
                  <Label
                    htmlFor={`budget-amount-${row.rowId}`}
                    className="text-[10px] font-bold text-soft"
                  >
                    Monthly amount {currencyCode ? `(${currencyCode})` : ""}
                  </Label>
                  <Input
                    id={`budget-amount-${row.rowId}`}
                    type="text"
                    inputMode="decimal"
                    placeholder="0.00"
                    value={row.amountMajor}
                    onChange={(event) =>
                      handleRowChange(row.rowId, "amountMajor", event.target.value)
                    }
                    className="h-10 rounded-[11px] border-stroke-strong bg-surface text-xs tabular-nums"
                    aria-label={`Amount for budget row ${index + 1}`}
                  />
                </div>

                <div className="col-start-2 row-start-1 flex items-end md:col-start-auto md:row-start-auto">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    onClick={() => handleRemoveRow(row.rowId)}
                    disabled={rows.length === 1 || isEditing}
                    aria-label={`Remove budget row ${index + 1}`}
                    className="size-9 rounded-lg text-muted-foreground hover:bg-raised hover:text-destructive"
                  >
                    <Trash2 className="size-4" aria-hidden />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="flex items-center justify-between rounded-[13px] border border-stroke-strong bg-chip px-3.5 py-3 text-xs font-semibold">
          <span className="text-soft">
            Total allocation ({rows.length}{" "}
            {rows.length === 1 ? "category" : "categories"})
          </span>
          <strong className="font-bold text-v3-accent tabular-nums">
            {formattedTotal}
          </strong>
        </div>

        <p className="text-[10.5px] leading-relaxed text-muted-foreground">
          Actual transactions, account balances, and savings transfers are never created
          or altered by budget allocations.
        </p>

        {submitError ? (
          <p
            role="alert"
            aria-live="polite"
            className="rounded-[11px] border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive"
          >
            {submitError}
          </p>
        ) : null}
      </div>

      <div
        className={cn(
          "flex shrink-0 items-center justify-end gap-2.5 border-t border-stroke bg-glass-strong px-5 pt-3.5 backdrop-blur-md",
          isMobileViewport ? "pb-[max(1rem,env(safe-area-inset-bottom))]" : "pb-4",
        )}
      >
        <Button
          type="button"
          variant="outline"
          onClick={() => requestClose(false)}
          disabled={isSubmitting}
          className="h-10 rounded-[12px] border-stroke-strong bg-chip px-4 text-xs font-semibold text-soft hover:bg-raised"
        >
          Cancel
        </Button>
        <Button
          type="submit"
          disabled={!canSubmit || isSubmitting}
          className="v3-cta-primary h-10 rounded-[12px] px-4 text-xs font-bold"
        >
          {isSubmitting ? (
            <>
              <Loader2 className="size-3.5 animate-spin" aria-hidden />
              Saving...
            </>
          ) : (
            <>
              <Check className="size-3.5" aria-hidden />
              {submitLabel}
            </>
          )}
        </Button>
      </div>
    </form>
  )

  return (
    <>
      {isMobileViewport ? (
        <Sheet open={open} onOpenChange={requestClose}>
          <SheetContent
            side="bottom"
            showCloseButton={false}
            className="v3-modal-glass flex h-[min(92dvh,760px)] max-h-[92dvh] flex-col gap-0 overflow-hidden rounded-t-[26px] border-x-0 border-b-0 border-t border-stroke-strong p-0 text-foreground"
          >
            <div className="shrink-0 border-b border-stroke px-5 pb-3.5 pt-2.5">
              <div
                className="mx-auto mb-3 h-1 w-[38px] rounded-full bg-stroke-strong"
                aria-hidden
              />
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <SheetTitle className="text-[18px] font-bold tracking-[-0.03em] text-foreground">
                    {title}
                  </SheetTitle>
                  <SheetDescription className="mt-1 text-[11px] leading-snug text-muted-foreground">
                    {description}
                  </SheetDescription>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  onClick={() => requestClose(false)}
                  aria-label="Close budget form"
                  className="size-[34px] shrink-0 rounded-full border-stroke bg-chip text-foreground hover:bg-raised"
                >
                  <X className="size-4" aria-hidden />
                </Button>
              </div>
            </div>
            {formBody}
          </SheetContent>
        </Sheet>
      ) : (
        <Dialog open={open} onOpenChange={requestClose}>
          <DialogContent
            showCloseButton={false}
            className="v3-modal-glass flex max-h-[88dvh] flex-col gap-0 overflow-hidden rounded-[22px] border border-stroke-strong p-0 text-foreground sm:max-w-[570px]"
          >
            <DialogHeader className="shrink-0 border-b border-stroke px-5 pb-4 pt-5 text-left">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <DialogTitle className="text-[18px] font-bold tracking-[-0.03em] text-foreground">
                    {title}
                  </DialogTitle>
                  <DialogDescription className="mt-1 text-[11px] leading-snug text-muted-foreground">
                    {description}
                  </DialogDescription>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  onClick={() => requestClose(false)}
                  aria-label="Close budget form"
                  className="size-[34px] shrink-0 rounded-full border-stroke bg-chip text-foreground hover:bg-raised"
                >
                  <X className="size-4" aria-hidden />
                </Button>
              </div>
            </DialogHeader>
            {formBody}
            <DialogFooter className="sr-only" />
          </DialogContent>
        </Dialog>
      )}

      <AlertDialog open={showDiscardConfirm} onOpenChange={setShowDiscardConfirm}>
        <AlertDialogContent className="v3-modal-glass rounded-[20px] border border-stroke-strong">
          <AlertDialogHeader>
            <AlertDialogTitle>Discard budget changes?</AlertDialogTitle>
            <AlertDialogDescription>
              Your unsaved budget edits will be lost. Keep editing or discard them?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep editing</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => {
                setShowDiscardConfirm(false)
                setIsDirty(false)
                onOpenChange(false)
              }}
            >
              Discard changes
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
