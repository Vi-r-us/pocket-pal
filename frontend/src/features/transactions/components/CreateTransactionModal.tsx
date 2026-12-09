import { createElement, useMemo, useRef, useState } from "react"
import {
  ArrowUpRight,
  Check,
  ChevronDown,
  ChevronLeft,
  Copy,
  Info,
  Loader2,
  Pencil,
  Plus,
  Trash2,
  X,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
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
import {
  hasNonEmptyNotes,
} from "@/features/transactions/utils/noteMarkdown"
import { isValidIsoDate } from "@/features/transactions/utils/periodAndFilters"
import {
  formatMinorCurrency,
} from "@/features/transactions/utils/presentation"
import {
  buildAccountingDate,
  buildInitialFormState,
  buildTransactionMutationPayload,
  computeAmortizationPreview,
  describeReviewFinancialEffects,
  EXTERNAL_TRANSFER_DESTINATION_VALUE,
  formatMinorToMajorString,
  getTransactionEditConstraints,
  isAllowedDecimalAmountKey,
  isTransactionFormDirty,
  parseMajorAmountToMinor,
  sanitizeDecimalAmountInput,
  validateTransactionDetailsStep,
  type FormErrors,
  type FormState,
  type TransactionEditConstraints,
  type TransactionGoalContext,
  type TransactionModalMode,
} from "@/features/transactions/utils/transactionForm"
import { RichNotesContent } from "./RichNotesContent"
import { RichNotesEditor } from "./RichNotesEditor"
import { TransactionsDatePicker } from "./TransactionsDatePicker"
import { TransactionsTimePicker } from "./TransactionsTimePicker"
import { useMediaQuery } from "@/hooks/useMediaQuery"
import { api } from "@/lib/api"
import { resolveCategoryIcon } from "@/lib/categoryIcons"
import { getInlineErrorMessage } from "@/lib/errors/normalize"
import { cn } from "@/lib/utils"
import {
  getAmortizationMeta,
  type AccountFilterOption,
  type ApiSuccess,
  type CategoryFilterOption,
  type SavingsMode,
  type TransactionListItem,
  type TransactionType,
} from "@/types/transaction"

export type { TransactionGoalContext, TransactionModalMode }

type CreateTransactionModalProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  mode: TransactionModalMode
  initialTransaction: TransactionListItem | null
  accountOptions: AccountFilterOption[]
  categoryOptions: CategoryFilterOption[]
  isLoadingOptions: boolean
  onCompleted: () => void
  goalContext?: TransactionGoalContext | null
}

type Stage = "details" | "review"

const MINUS_SIGN = "\u2212"

const TYPE_AMOUNT_CLASSES: Record<TransactionType, string> = {
  income: "text-type-income",
  expense: "text-type-expense",
  savings: "text-type-savings",
  transfer: "text-foreground",
  refund: "text-type-income",
}

const getModalTitle = (
  mode: TransactionModalMode,
  isGoalFunding = false,
): string => {
  if (isGoalFunding) return "Add savings"
  if (mode === "edit") return "Edit transaction"
  if (mode === "clone") return "Clone transaction"
  return "New transaction"
}

const getSubmitLabel = (
  mode: TransactionModalMode,
  isGoalFunding = false,
): string => {
  if (isGoalFunding) return "Confirm savings"
  if (mode === "edit") return "Save Changes"
  if (mode === "clone") return "Create Clone"
  return "Save Transaction"
}

const getCurrencySymbol = (currencyCode: string): string => {
  if (!currencyCode) return ""
  try {
    const parts = new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: currencyCode,
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    }).formatToParts(0)
    const symbolPart = parts.find((part) => part.type === "currency")
    return symbolPart?.value || currencyCode
  } catch {
    return currencyCode
  }
}

export const CreateTransactionModal = ({
  open,
  onOpenChange,
  mode,
  initialTransaction,
  accountOptions,
  categoryOptions,
  isLoadingOptions,
  onCompleted,
  goalContext = null,
}: CreateTransactionModalProps) => {
  const isMobile = useMediaQuery("(max-width: 767px)")
  const isGoalFunding = mode === "create" && Boolean(goalContext)
  const [stage, setStage] = useState<Stage>("details")
  const [form, setForm] = useState<FormState>(() =>
    buildInitialFormState(mode, initialTransaction, goalContext),
  )
  const [showBudgetOptions, setShowBudgetOptions] = useState<boolean>(() => {
    const initial = buildInitialFormState(mode, initialTransaction, goalContext)
    return initial.countTowardNextMonth || Number(initial.amortizeMonths) > 1
  })
  const [errors, setErrors] = useState<FormErrors>({})
  const [submitError, setSubmitError] = useState("")
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isConfirmDiscardOpen, setIsConfirmDiscardOpen] = useState(false)
  const submittingRef = useRef(false)
  const scrollContainerRef = useRef<HTMLDivElement | null>(null)

  const initialFormSnapshot = useMemo(
    () => buildInitialFormState(mode, initialTransaction, goalContext),
    // Computed once per modal mount (`key={transactionModalKey}` remounts per open).
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  )

  const constraints: TransactionEditConstraints = useMemo(
    () =>
      mode === "edit" && initialTransaction
        ? getTransactionEditConstraints(initialTransaction)
        : {
          isMirrorLeg: false,
          isInternalTransfer: false,
          isExternalTransfer: false,
          isAmortizedSlice: false,
          areCoreFinancialFieldsLocked: false,
          lockReason: null,
        },
    [mode, initialTransaction],
  )

  const amortizationMeta = useMemo(
    () =>
      mode === "edit" && initialTransaction
        ? getAmortizationMeta(initialTransaction.metadata)
        : null,
    [mode, initialTransaction],
  )

  const filteredCategories = useMemo(
    () => categoryOptions.filter((category) => category.type === form.type),
    [categoryOptions, form.type],
  )

  const groupedCategories = useMemo(() => {
    const groups = new Map<string, { key: string; label: string; items: CategoryFilterOption[] }>()
    for (const category of filteredCategories) {
      const groupName = category.group?.name?.trim() || "Other categories"
      const groupId = category.group?.group_id ? String(category.group.group_id) : "none"
      const key = `${groupId}:${groupName}`
      if (!groups.has(key)) {
        groups.set(key, { key, label: groupName, items: [] })
      }
      groups.get(key)?.items.push(category)
    }
    return Array.from(groups.values())
  }, [filteredCategories])

  const sourceAccountOptions = useMemo(() => {
    if (!isGoalFunding) return accountOptions
    return accountOptions.filter(
      (account) =>
        account.is_active !== false && account.type !== "credit_card",
    )
  }, [accountOptions, isGoalFunding])

  const selectedAccount = accountOptions.find(
    (account) => String(account.account_id) === form.accountId,
  )
  const selectedCategory = filteredCategories.find(
    (category) => String(category.category_id) === form.categoryId,
  )
  const selectedDestinationAccount = accountOptions.find(
    (account) => String(account.account_id) === form.destinationAccountId,
  )
  const selectedCurrencyCode =
    selectedAccount?.currency_code?.trim().toUpperCase() ||
    initialTransaction?.currency?.trim().toUpperCase() ||
    ""
  const isExternalTransferDestination =
    form.destinationAccountId === EXTERNAL_TRANSFER_DESTINATION_VALUE

  const destinationAccountOptions = useMemo(() => {
    if (!form.accountId || !selectedCurrencyCode) return []
    return accountOptions
      .filter(
        (account) =>
          account.is_active !== false &&
          account.type !== "credit_card" &&
          String(account.account_id) !== form.accountId &&
          account.currency_code?.trim().toUpperCase() === selectedCurrencyCode,
      )
      .sort((left, right) => {
        const leftIsSavings = left.type === "savings" ? 0 : 1
        const rightIsSavings = right.type === "savings" ? 0 : 1
        if (leftIsSavings !== rightIsSavings) return leftIsSavings - rightIsSavings
        return left.name.localeCompare(right.name)
      })
  }, [accountOptions, form.accountId, selectedCurrencyCode])

  const amortizeMonthsCount = Number(form.amortizeMonths) || 1
  const isAmortized = form.type === "expense" && mode !== "edit" && amortizeMonthsCount > 1

  const amortizationSummary = useMemo(() => {
    if (!isAmortized) return null
    return computeAmortizationPreview(
      form.amountMajor,
      form.dateValue,
      amortizeMonthsCount,
      selectedCurrencyCode || "INR",
    )
  }, [isAmortized, form.amountMajor, form.dateValue, amortizeMonthsCount, selectedCurrencyCode])

  const accountingDateValue = buildAccountingDate(
    form.dateValue,
    form.type === "income" && form.countTowardNextMonth,
  )
  const nextMonthLabel = accountingDateValue
    ? new Date(`${accountingDateValue}T00:00`).toLocaleDateString(undefined, {
      month: "long",
      year: "numeric",
    })
    : ""

  const reviewEffectsText = useMemo(
    () =>
      describeReviewFinancialEffects(
        form,
        constraints,
        selectedAccount,
        selectedDestinationAccount,
        selectedCurrencyCode || "INR",
        mode,
      ),
    [
      form,
      constraints,
      selectedAccount,
      selectedDestinationAccount,
      selectedCurrencyCode,
      mode,
    ],
  )

  const closeAndReset = () => {
    setErrors({})
    setSubmitError("")
    setIsSubmitting(false)
    setStage("details")
    setIsConfirmDiscardOpen(false)
    onOpenChange(false)
  }

  const handleRequestClose = () => {
    if (submittingRef.current || isSubmitting) return
    if (isConfirmDiscardOpen) return
    if (isTransactionFormDirty(initialFormSnapshot, form)) {
      setIsConfirmDiscardOpen(true)
      return
    }
    closeAndReset()
  }

  const handleTypeChange = (nextType: TransactionType) => {
    if (constraints.areCoreFinancialFieldsLocked || isGoalFunding) return
    const shouldClearCategory =
      !!form.categoryId &&
      !categoryOptions.some(
        (category) =>
          String(category.category_id) === form.categoryId && category.type === nextType,
      )
    setForm((prev) => ({
      ...prev,
      type: nextType,
      categoryId: shouldClearCategory ? "" : prev.categoryId,
      ...(nextType !== "savings"
        ? { savingsMode: "allocate" as SavingsMode, destinationAccountId: "" }
        : {}),
      ...(nextType !== "income" ? { countTowardNextMonth: false } : {}),
      ...(nextType !== "expense" ? { amortizeMonths: "1" } : {}),
    }))
    setErrors({})
  }

  const focusFirstValidationError = (nextErrors: FormErrors) => {
    const fieldOrder: Array<{ key: keyof FormErrors; elementId: string }> = [
      { key: "amount", elementId: "tx-amount" },
      { key: "account_id", elementId: "tx-account" },
      { key: "category_id", elementId: "tx-category" },
      { key: "date", elementId: "tx-date" },
      { key: "time", elementId: "tx-time" },
      { key: "destination_account_id", elementId: "tx-destination" },
      { key: "amortize_months", elementId: "tx-amortize-months" },
      { key: "notes", elementId: "tx-notes" },
    ]
    const first = fieldOrder.find((item) => Boolean(nextErrors[item.key]))
    if (!first) return
    if (first.key === "amortize_months") {
      setShowBudgetOptions(true)
    }
    requestAnimationFrame(() => {
      const target = document.getElementById(first.elementId)
      target?.scrollIntoView({ block: "center", behavior: "smooth" })
      target?.focus()
    })
  }

  const goToReview = () => {
    const nextErrors = validateTransactionDetailsStep(
      form,
      constraints,
      selectedCurrencyCode || "INR",
      mode,
    )
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length > 0) {
      focusFirstValidationError(nextErrors)
      return
    }
    setSubmitError("")
    setStage("review")
    scrollContainerRef.current?.scrollTo({ top: 0 })
  }

  const handleSubmit = async () => {
    if (submittingRef.current || isSubmitting) return
    if (stage !== "review") {
      goToReview()
      return
    }

    const nextErrors = validateTransactionDetailsStep(
      form,
      constraints,
      selectedCurrencyCode || "INR",
      mode,
    )
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length > 0) {
      setStage("details")
      focusFirstValidationError(nextErrors)
      return
    }

    if (mode === "edit" && !initialTransaction?.transaction_id) {
      setSubmitError("Could not update transaction: missing transaction id")
      return
    }

    setSubmitError("")
    setIsSubmitting(true)
    submittingRef.current = true

    try {
      const payload = buildTransactionMutationPayload(
        form,
        mode,
        initialTransaction,
        selectedAccount?.currency_code?.trim().toUpperCase() || selectedCurrencyCode,
      )

      if (mode === "edit") {
        await api.patch(`/transactions/${initialTransaction!.transaction_id}`, payload)
      } else {
        await api.post<ApiSuccess<TransactionListItem>>("/transactions", payload)
      }

      onCompleted()
      closeAndReset()
    } catch (error) {
      setSubmitError(
        getInlineErrorMessage(
          error,
          mode === "edit" ? "Could not update transaction" : "Could not create transaction",
        ),
      )
    } finally {
      setIsSubmitting(false)
      submittingRef.current = false
    }
  }

  const isSavingsMethodLocked = mode === "edit"

  const detailsStageContent = (
    <div className="space-y-4">
      <div
        className="grid grid-cols-3 gap-1 rounded-[15px] border border-stroke bg-background-alt p-1"
        role="group"
        aria-label="Transaction type"
      >
        {(
          [
            { value: "expense", label: "Expense" },
            { value: "income", label: "Income" },
            { value: "savings", label: "Savings" },
          ] as const
        ).map(({ value, label }) => {
          const isActive = form.type === value
          const isCardRestricted =
            selectedAccount?.type === "credit_card" && value !== "expense"
          return (
            <button
              key={value}
              type="button"
              disabled={
                constraints.areCoreFinancialFieldsLocked ||
                isCardRestricted ||
                isGoalFunding
              }
              aria-pressed={isActive}
              onClick={() => handleTypeChange(value)}
              className={cn(
                "min-h-[40px] rounded-[11px] px-2 text-xs font-bold transition-colors",
                isActive
                  ? "bg-raised text-foreground shadow-[0_4px_12px_rgba(0,0,0,0.16),inset_0_1px_rgba(255,255,255,0.12)]"
                  : "text-muted-foreground hover:text-foreground",
                (constraints.areCoreFinancialFieldsLocked ||
                  isCardRestricted ||
                  isGoalFunding) &&
                  "cursor-not-allowed opacity-45",
              )}
            >
              {label}
            </button>
          )
        })}
      </div>

      {isGoalFunding && goalContext ? (
        <div className="space-y-1.5 rounded-[14px] border border-[color-mix(in_srgb,var(--type-savings)_36%,var(--stroke))] bg-background-alt px-3.5 py-2.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-bold text-foreground">
              Goal: {goalContext.goalName}
            </span>
            <span className="font-semibold text-type-savings tabular-nums">
              {formatMinorCurrency(
                goalContext.remainingMinor,
                goalContext.targetCurrency,
              )}{" "}
              remaining ({goalContext.targetCurrency})
            </span>
          </div>
          {!isLoadingOptions && sourceAccountOptions.length === 0 ? (
            <p className="text-[11px] font-medium text-type-expense">
              No active bank, cash, savings, or investment accounts are available
              to fund savings. Create or activate a non-credit-card account first.
            </p>
          ) : null}
          {selectedCurrencyCode &&
          selectedCurrencyCode !== goalContext.targetCurrency.toUpperCase() ? (
            <p className="text-[11px] text-soft">
              Recorded in {selectedCurrencyCode}; converted into{" "}
              {goalContext.targetCurrency.toUpperCase()} for goal progress using
              posted FX rates.
            </p>
          ) : null}
          {form.dateValue &&
          isValidIsoDate(form.dateValue) &&
          form.dateValue < goalContext.startDate ? (
            <p className="text-[11px] font-medium text-warning">
              Dates earlier than {goalContext.startDate} post to your ledger
              normally, but will not count toward this goal&apos;s progress.
            </p>
          ) : null}
        </div>
      ) : null}

      {constraints.lockReason ? (
        <div className="flex items-start gap-2 rounded-[12px] border border-stroke bg-chip px-3 py-2 text-[11px] leading-snug text-muted-foreground">
          <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          <span>{constraints.lockReason}</span>
        </div>
      ) : null}

      <div className="v3-amount-hero">
        <Label
          htmlFor="tx-amount"
          className="text-[11px] font-bold text-muted-foreground"
        >
          Amount{" "}
          <span className="font-semibold opacity-80">
            ({selectedCurrencyCode || "Select account"})
          </span>
        </Label>
        <div className="flex w-full items-center justify-center gap-1.5">
          {selectedCurrencyCode ? (
            <span className="text-[22px] font-semibold text-soft" aria-hidden>
              {getCurrencySymbol(selectedCurrencyCode)}
            </span>
          ) : null}
          <Input
            id="tx-amount"
            type="text"
            inputMode="decimal"
            autoComplete="off"
            placeholder="0.00"
            disabled={constraints.areCoreFinancialFieldsLocked}
            value={form.amountMajor}
            onKeyDown={(event) => {
              if (
                !isAllowedDecimalAmountKey(event.key, {
                  ctrlKey: event.ctrlKey,
                  metaKey: event.metaKey,
                  altKey: event.altKey,
                  currency: selectedCurrencyCode || "INR",
                })
              ) {
                event.preventDefault()
              }
            }}
            onChange={(event) => {
              const sanitized = sanitizeDecimalAmountInput(
                event.target.value,
                selectedCurrencyCode || "INR",
              )
              setForm((prev) => ({ ...prev, amountMajor: sanitized }))
            }}
            aria-invalid={errors.amount ? true : undefined}
            className={cn(
              "h-auto min-w-0 max-w-[230px] scroll-mb-28 border-0 bg-transparent p-1 text-center ",
              "lg:text-[50px] md:text-[40px] text-[30px] font-extrabold tracking-[-0.045em]",
              "text-foreground tabular-nums shadow-none focus-visible:ring-0",
              constraints.areCoreFinancialFieldsLocked && "opacity-60",
            )}
          />
        </div>
        <span className="text-[10px] text-muted-foreground">
          {selectedCurrencyCode
            ? `${selectedCurrencyCode} · Derived from account currency`
            : "Account currency applies automatically"}
        </span>
        {errors.amount ? (
          <p className="mt-1 text-[11px] font-medium text-type-expense">{errors.amount}</p>
        ) : null}
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="grid gap-1.5">
          <Label htmlFor="tx-account" className="text-xs font-semibold text-soft">
            Account
          </Label>
          <Select
            surface="v4"
            value={form.accountId || undefined}
            disabled={constraints.areCoreFinancialFieldsLocked || isLoadingOptions}
            onValueChange={(value) => {
              const nextAccount = accountOptions.find(
                (account) => String(account.account_id) === value,
              )
              const nextCurrency = nextAccount?.currency_code?.trim().toUpperCase() || ""
              if (nextAccount?.type === "credit_card" && form.type !== "expense") {
                handleTypeChange("expense")
              }
              setForm((prev) => {
                const currentDest = accountOptions.find(
                  (account) => String(account.account_id) === prev.destinationAccountId,
                )
                const isDestInvalid =
                  prev.destinationAccountId === value ||
                  (prev.destinationAccountId !== "" &&
                    prev.destinationAccountId !== EXTERNAL_TRANSFER_DESTINATION_VALUE &&
                    (currentDest?.type === "credit_card" ||
                      currentDest?.currency_code?.trim().toUpperCase() !== nextCurrency))
                return {
                  ...prev,
                  accountId: value,
                  destinationAccountId: isDestInvalid
                    ? EXTERNAL_TRANSFER_DESTINATION_VALUE
                    : prev.destinationAccountId,
                }
              })
              setErrors((prev) => ({ ...prev, account_id: undefined }))
            }}
          >
            <SelectTrigger
              id="tx-account"
              aria-invalid={errors.account_id ? true : undefined}
              className={cn(
                errors.account_id && "border-destructive",
                constraints.areCoreFinancialFieldsLocked && "opacity-60",
              )}
            >
              <SelectValue
                placeholder={isLoadingOptions ? "Loading accounts…" : "Choose account"}
              />
            </SelectTrigger>
            <SelectContent>
              {sourceAccountOptions.map((account) => (
                <SelectItem key={account.account_id} value={String(account.account_id)}>
                  {account.name}
                  {account.currency_code ? ` (${account.currency_code})` : ""}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {errors.account_id ? (
            <p className="text-[11px] text-type-expense">{errors.account_id}</p>
          ) : null}
        </div>

        <div className="grid gap-1.5">
          <Label htmlFor="tx-category" className="text-xs font-semibold text-soft">
            Category
          </Label>
          <Select
            surface="v4"
            value={form.categoryId || undefined}
            disabled={
              constraints.areCoreFinancialFieldsLocked ||
              isLoadingOptions ||
              isGoalFunding
            }
            onValueChange={(value) => {
              setForm((prev) => ({ ...prev, categoryId: value }))
              setErrors((prev) => ({ ...prev, category_id: undefined }))
            }}
          >
            <SelectTrigger
              id="tx-category"
              aria-invalid={errors.category_id ? true : undefined}
              className={cn(
                errors.category_id && "border-destructive",
                (constraints.areCoreFinancialFieldsLocked || isGoalFunding) &&
                  "opacity-60",
              )}
            >
              <SelectValue
                placeholder={isLoadingOptions ? "Loading categories…" : "Choose category"}
              />
            </SelectTrigger>
            <SelectContent>
              {groupedCategories.map((group) => (
                <SelectGroup key={group.key} className="flex flex-col">
                  <SelectLabel>{group.label}</SelectLabel>
                  {group.items.map((category) => {
                    const Icon = resolveCategoryIcon(
                      category.icon_key,
                      category.group?.icon_key,
                    )
                    return (
                      <SelectItem
                        key={category.category_id}
                        value={String(category.category_id)}
                      >
                        <span className="flex items-center gap-2">
                          {createElement(Icon, {
                            className: "size-4 text-muted-foreground",
                            "aria-hidden": true,
                          })}
                          <span>{category.name}</span>
                        </span>
                      </SelectItem>
                    )
                  })}
                </SelectGroup>
              ))}
            </SelectContent>
          </Select>
          {errors.category_id ? (
            <p className="text-[11px] text-type-expense">{errors.category_id}</p>
          ) : null}
        </div>
      </div>

      <div className="grid gap-1.5">
        <Label htmlFor="tx-payee" className="text-xs font-semibold text-soft">
          Transaction title <span className="font-normal text-muted-foreground">(short & searchable)</span>
        </Label>
          <Input
          id="tx-payee"
          type="text"
          maxLength={80}
          placeholder={
            isGoalFunding && goalContext
              ? `e.g. Contribution toward ${goalContext.goalName}`
              : "e.g. Groceries from Zepto"
          }
          value={form.payee}
          onChange={(event) => setForm((prev) => ({ ...prev, payee: event.target.value }))}
          className="h-11 sm:h-10 scroll-mb-28 rounded-[12px] border-stroke-strong bg-background-alt px-3 text-sm text-foreground"
        />
        <span className="text-[10px] text-muted-foreground">
          Keep this short. The detailed item list goes into Purchase notes below.
        </span>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="grid gap-1.5">
          <Label htmlFor="tx-date" className="text-xs font-semibold text-soft">
            Date
          </Label>
          <TransactionsDatePicker
            id="tx-date"
            value={form.dateValue}
            ariaInvalid={Boolean(errors.date)}
            onChange={(nextDate) => {
              setForm((prev) => ({ ...prev, dateValue: nextDate }))
              setErrors((prev) => ({ ...prev, date: undefined }))
            }}
          />
          {errors.date ? (
            <p className="text-[11px] text-type-expense">{errors.date}</p>
          ) : null}
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="tx-time" className="text-xs font-semibold text-soft">
            Time
          </Label>
          <TransactionsTimePicker
            id="tx-time"
            value={form.timeValue}
            ariaInvalid={Boolean(errors.time)}
            onChange={(nextTime) => {
              setForm((prev) => ({ ...prev, timeValue: nextTime }))
              setErrors((prev) => ({ ...prev, time: undefined }))
            }}
          />
          {errors.time ? (
            <p className="text-[11px] text-type-expense">{errors.time}</p>
          ) : null}
        </div>
      </div>

      {form.type === "savings" ? (
        <div className="space-y-3 rounded-[14px] border border-stroke bg-background-alt p-3.5">
          <div className="grid gap-2">
            <span className="text-xs font-semibold text-soft">Saving method</span>
            <div
              className="grid grid-cols-2 gap-1.5 rounded-[13px] border border-stroke-strong bg-surface-solid p-1"
              role="group"
              aria-label="Saving method"
            >
              {(
                [
                  { value: "allocate", label: "Allocate on this account" },
                  { value: "transfer", label: "Transfer to another account" },
                ] as const
              ).map(({ value, label }) => {
                const isSelected = form.savingsMode === value
                return (
                  <button
                    key={value}
                    type="button"
                    disabled={isSavingsMethodLocked}
                    aria-pressed={isSelected}
                    onClick={() =>
                      setForm((prev) => ({
                        ...prev,
                        savingsMode: value,
                        destinationAccountId:
                          value === "transfer" ? EXTERNAL_TRANSFER_DESTINATION_VALUE : "",
                      }))
                    }
                    className={cn(
                      "min-h-[40px] rounded-[9px] px-2 py-2 text-[11px] font-semibold leading-tight transition-colors",
                      isSelected
                        ? "bg-raised text-foreground shadow-sm"
                        : "text-muted-foreground hover:text-foreground",
                      isSavingsMethodLocked && "cursor-not-allowed opacity-55",
                    )}
                  >
                    {label}
                  </button>
                )
              })}
            </div>
            <p className="text-[11px] leading-snug text-muted-foreground">
              {isSavingsMethodLocked
                ? "Saving method cannot be changed when editing. Delete and recreate to convert into a transfer."
                : form.savingsMode === "allocate"
                  ? "Tracks savings without changing this account balance."
                  : isExternalTransferDestination
                    ? "Records money leaving this account toward an external goal or investment."
                    : "Moves money between your PocketPal accounts atomically; excluded from income/expense."}
            </p>
          </div>

          {form.savingsMode === "transfer" ? (
            <div className="grid gap-1.5">
              <Label htmlFor="tx-destination" className="text-xs font-semibold text-soft">
                Destination account
              </Label>
              <Select
                surface="v4"
                value={form.destinationAccountId || EXTERNAL_TRANSFER_DESTINATION_VALUE}
                disabled={isSavingsMethodLocked}
                onValueChange={(value) => {
                  setForm((prev) => ({ ...prev, destinationAccountId: value }))
                  setErrors((prev) => ({ ...prev, destination_account_id: undefined }))
                }}
              >
                <SelectTrigger
                  id="tx-destination"
                  aria-invalid={errors.destination_account_id ? true : undefined}
                  className={cn(
                    errors.destination_account_id && "border-destructive",
                    isSavingsMethodLocked && "opacity-60",
                  )}
                >
                  <SelectValue
                    placeholder={
                      !form.accountId ? "Select source account first" : "Select destination"
                    }
                  />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={EXTERNAL_TRANSFER_DESTINATION_VALUE}>
                    External / elsewhere (default)
                  </SelectItem>
                  {destinationAccountOptions.map((account) => (
                    <SelectItem key={account.account_id} value={String(account.account_id)}>
                      {account.name}
                      {account.type === "savings" ? " (Savings)" : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {errors.destination_account_id ? (
                <p className="text-[11px] text-type-expense">
                  {errors.destination_account_id}
                </p>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}

      {form.type === "expense" && mode === "edit" && amortizationMeta ? (
        <div className="rounded-[14px] border border-stroke bg-background-alt px-3.5 py-3 text-[11px] leading-relaxed text-soft">
          <div className="mb-1 font-bold text-foreground">
            Spread slice {amortizationMeta.index + 1} of {amortizationMeta.count}
          </div>
          Original total:{" "}
          <span className="font-semibold text-foreground tabular-nums">
            {formatMinorCurrency(
              amortizationMeta.total_minor,
              selectedCurrencyCode || initialTransaction?.currency || "INR",
            )}
          </span>{" "}
          (started {amortizationMeta.start_month}). Spread duration and slice amounts are fixed after creation.
        </div>
      ) : null}

      {form.type !== "savings" && !(form.type === "expense" && mode === "edit") ? (
        <div className="overflow-hidden rounded-[14px] border border-stroke bg-background-alt">
          <button
            type="button"
            onClick={() => setShowBudgetOptions((prev) => !prev)}
            aria-expanded={showBudgetOptions}
            className="flex min-h-[44px] w-full items-center justify-between px-3.5 py-2.5 text-left text-xs font-bold text-foreground transition-colors hover:bg-hover"
          >
            <span>
              More options{" "}
              <span className="font-medium text-muted-foreground">· budget attribution</span>
            </span>
            <ChevronDown
              className={cn(
                "size-4 text-muted-foreground transition-transform",
                showBudgetOptions && "rotate-180",
              )}
              aria-hidden
            />
          </button>

          {showBudgetOptions ? (
            <div className="border-t border-stroke px-3.5 py-3">
              {form.type === "expense" ? (
                <div className="grid gap-1.5">
                  <Label htmlFor="tx-amortize-months" className="text-xs font-semibold text-soft">
                    Spread expense over months
                  </Label>
                  <Input
                    id="tx-amortize-months"
                    type="number"
                    min={1}
                    max={24}
                    step={1}
                    inputMode="numeric"
                    value={form.amortizeMonths}
                    onChange={(event) => {
                      setForm((prev) => ({ ...prev, amortizeMonths: event.target.value }))
                      setErrors((prev) => ({ ...prev, amortize_months: undefined }))
                    }}
                    aria-invalid={errors.amortize_months ? true : undefined}
                    className="h-10 w-28 scroll-mb-28 rounded-[11px] border-stroke-strong bg-surface-solid px-3 text-xs text-foreground"
                  />
                  {errors.amortize_months ? (
                    <p className="text-[11px] text-type-expense">{errors.amortize_months}</p>
                  ) : null}
                  <p className="text-[11px] leading-snug text-muted-foreground">
                    Full amount leaves your account now; budget attribution spreads across 1–24 months.
                  </p>
                  {amortizationSummary ? (
                    <p className="text-[11px] font-medium text-soft tabular-nums">
                      ~{amortizationSummary.perMonthFormatted}/mo · {amortizationSummary.startLabel} –{" "}
                      {amortizationSummary.endLabel}
                    </p>
                  ) : null}
                </div>
              ) : null}

              {form.type === "income" ? (
                <div className="flex items-start gap-3">
                  <Checkbox
                    id="tx-next-month"
                    checked={form.countTowardNextMonth}
                    disabled={constraints.areCoreFinancialFieldsLocked}
                    onCheckedChange={(checked) =>
                      setForm((prev) => ({
                        ...prev,
                        countTowardNextMonth: checked === true,
                      }))
                    }
                    className="mt-0.5"
                  />
                  <div className="grid gap-1">
                    <Label htmlFor="tx-next-month" className="text-xs font-semibold text-foreground">
                      Count toward next month&apos;s budget
                    </Label>
                    <p className="text-[11px] leading-snug text-muted-foreground">
                      Useful for month-end pay credited ahead of next month.
                      {form.countTowardNextMonth && nextMonthLabel
                        ? ` Attributed to ${nextMonthLabel}.`
                        : ""}
                    </p>
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}

      <RichNotesEditor
        id="tx-notes"
        value={form.notes}
        disabled={isSubmitting}
        error={errors.notes}
        onChange={(nextNotes) => {
          setForm((prev) => ({ ...prev, notes: nextNotes }))
          setErrors((prev) => ({ ...prev, notes: undefined }))
        }}
      />
    </div>
  )

  const resolvedCurrency = selectedCurrencyCode || "INR"
  const reviewAmountMinor = parseMajorAmountToMinor(form.amountMajor, resolvedCurrency)
  const reviewFormattedAmount = (() => {
    if (constraints.areCoreFinancialFieldsLocked && initialTransaction) {
      return formatMinorCurrency(
        Number(initialTransaction.amount_minor),
        initialTransaction.currency || resolvedCurrency,
      )
    }
    if (reviewAmountMinor != null) {
      return formatMinorCurrency(reviewAmountMinor, resolvedCurrency)
    }
    const fallbackMajor = Number(form.amountMajor)
    if (Number.isFinite(fallbackMajor) && fallbackMajor > 0) {
      return `${formatMinorToMajorString(Math.round(fallbackMajor * 100), resolvedCurrency)} ${resolvedCurrency}`
    }
    return "—"
  })()

  const reviewStageContent = (
    <div className="space-y-3.5">
      <div className="py-3 text-center">
        <div className="text-[10px] font-bold uppercase tracking-[0.1em] text-muted-foreground">
          {mode === "edit" ? "Updated entry" : mode === "clone" ? "Cloned entry" : form.type}
        </div>
        <div
          className={cn(
            "mt-1 text-[34px] sm:text-[36px] font-extrabold tracking-[-0.055em] tabular-nums",
            TYPE_AMOUNT_CLASSES[form.type],
          )}
        >
          {form.type === "expense"
            ? `${MINUS_SIGN}${reviewFormattedAmount}`
            : form.type === "income"
              ? `+${reviewFormattedAmount}`
              : reviewFormattedAmount}
        </div>
      </div>

      <div className="rounded-[16px] border border-stroke bg-background-alt px-4 py-1">
        {[
          ...(isGoalFunding && goalContext
            ? [{ label: "Goal", value: `${goalContext.goalName} (${goalContext.targetCurrency})` }]
            : []),
          {
            label: "Mode",
            value:
              mode === "edit"
                ? "Update existing"
                : mode === "clone"
                  ? "Create clone"
                  : "Create new",
          },
          {
            label: "Type",
            value:
              form.type === "expense"
                ? "Expense"
                : form.type === "income"
                  ? "Income"
                  : "Savings",
          },
          { label: "Account", value: selectedAccount?.name || "—" },
          ...(form.type === "savings"
            ? [
              {
                label: "Saving method",
                value:
                  form.savingsMode === "transfer"
                    ? "Transfer to another account"
                    : "Allocate on this account",
              },
              ...(form.savingsMode === "transfer"
                ? [
                  {
                    label: "Destination",
                    value: isExternalTransferDestination
                      ? "External / elsewhere"
                      : selectedDestinationAccount?.name || "—",
                  },
                ]
                : []),
            ]
            : []),
          { label: "Category", value: selectedCategory?.name || "—" },
          {
            label: "Title",
            value: form.payee.trim() || selectedCategory?.name || "No description",
          },
          {
            label: "Date & time",
            value: `${form.dateValue || "—"} ${form.timeValue || ""}`.trim(),
          },
          ...(form.type === "income" && form.countTowardNextMonth && nextMonthLabel
            ? [{ label: "Counts toward", value: nextMonthLabel }]
            : []),
          ...(isAmortized && amortizationSummary
            ? [
              {
                label: "Spreads over",
                value: `${amortizeMonthsCount} months · ~${amortizationSummary.perMonthFormatted}/mo (${amortizationSummary.startLabel} – ${amortizationSummary.endLabel})`,
              },
            ]
            : []),
        ].map(({ label, value }) => (
          <div
            key={label}
            className="flex items-start justify-between gap-3 border-b border-stroke py-3 text-xs last:border-b-0"
          >
            <span className="text-muted-foreground">{label}</span>
            <strong className="max-w-[58%] text-right font-semibold text-foreground">
              {value}
            </strong>
          </div>
        ))}
      </div>

      {hasNonEmptyNotes(form.notes) ? (
        <div className="v3-note-preview-card">
          <div className="mb-2 text-[10px] font-bold uppercase tracking-[0.06em] text-muted-foreground">
            Purchase notes
          </div>
          <RichNotesContent notes={form.notes} />
        </div>
      ) : null}

      <div className="v3-outcome-card">
        <b className="mb-1 block text-xs font-bold text-foreground">
          {mode === "edit" ? "Effect of saving changes" : "What will happen?"}
        </b>
        <p className="text-xs leading-relaxed text-soft">{reviewEffectsText}</p>
      </div>
    </div>
  )

  const stageHeaderContent = (
    <>
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="grid size-8 shrink-0 place-items-center rounded-[11px] border border-stroke-strong bg-chip text-v3-accent">
            {mode === "edit" ? (
              <Pencil className="size-3.5" aria-hidden />
            ) : mode === "clone" ? (
              <Copy className="size-3.5" aria-hidden />
            ) : (
              <Plus className="size-4" aria-hidden />
            )}
          </span>
          <div className="min-w-0">
            <h2 className="truncate text-[17px] font-bold tracking-[-0.03em] text-foreground">
              {getModalTitle(mode, isGoalFunding)}
            </h2>
            <p className="text-[10px] font-semibold text-muted-foreground">
              Step {stage === "details" ? "1" : "2"} of 2
            </p>
          </div>
        </div>
        <Button
          type="button"
          variant="outline"
          size="icon"
          disabled={isSubmitting}
          onClick={handleRequestClose}
          aria-label="Close transaction form"
          className="size-[34px] shrink-0 rounded-full border-stroke bg-chip text-foreground hover:border-stroke-strong hover:bg-raised"
        >
          <X className="size-4" aria-hidden />
        </Button>
      </div>

      <div className="mt-4 flex items-center gap-2.5">
        <button
          type="button"
          disabled={isSubmitting}
          onClick={() => stage === "review" && setStage("details")}
          className={cn(
            "inline-flex items-center gap-1.5 text-[11px] font-bold transition-colors",
            stage === "details"
              ? "text-foreground"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          <span
            className={cn(
              "grid size-[22px] place-items-center rounded-full border text-[11px]",
              stage === "details"
                ? "border-transparent bg-v3-accent text-v3-accent-foreground"
                : "border-stroke bg-raised text-v3-accent",
            )}
          >
            {stage === "review" ? <Check className="size-3" aria-hidden /> : "1"}
          </span>
          Details
        </button>

        <span className="h-px flex-1 bg-stroke-strong" aria-hidden />

        <button
          type="button"
          disabled={isSubmitting}
          onClick={() => stage === "details" && goToReview()}
          className={cn(
            "inline-flex items-center gap-1.5 text-[11px] font-bold transition-colors",
            stage === "review"
              ? "text-foreground"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          <span
            className={cn(
              "grid size-[22px] place-items-center rounded-full border text-[11px]",
              stage === "review"
                ? "border-transparent bg-v3-accent text-v3-accent-foreground"
                : "border-stroke bg-raised text-muted-foreground",
            )}
          >
            2
          </span>
          Review
        </button>
      </div>
    </>
  )

  const bodySection = (
    <div
      ref={scrollContainerRef}
      className="min-h-0 flex-1 overflow-y-auto px-5 py-4 sm:px-6"
    >
      {submitError ? (
        <div
          role="alert"
          className="mb-4 rounded-[12px] border border-destructive/30 bg-destructive/10 px-3.5 py-2.5 text-xs text-type-expense"
        >
          {submitError}
        </div>
      ) : null}

      {stage === "details" ? detailsStageContent : reviewStageContent}
    </div>
  )

  const footerSection = (
    <div className="flex shrink-0 items-center justify-between gap-2.5 border-t border-stroke bg-surface-solid px-5 py-3.5 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-6">
      {stage === "details" ? (
        <>
          <Button
            type="button"
            variant="outline"
            onClick={handleRequestClose}
            disabled={isSubmitting}
            className="min-h-[44px] rounded-[12px] border-stroke-strong bg-raised px-4 text-xs font-bold text-soft hover:text-foreground"
          >
            Cancel
          </Button>
          <Button
            type="button"
            onClick={goToReview}
            disabled={isSubmitting}
            className="v3-cta-primary min-h-[44px] flex-1 rounded-[12px] px-4 text-xs font-bold sm:flex-initial sm:min-w-[148px]"
          >
            Review
            <ArrowUpRight className="size-3.5" aria-hidden />
          </Button>
        </>
      ) : (
        <>
          <Button
            type="button"
            variant="outline"
            onClick={() => setStage("details")}
            disabled={isSubmitting}
            className="min-h-[44px] rounded-[12px] border-stroke-strong bg-raised px-4 text-xs font-bold text-soft hover:text-foreground"
          >
            <ChevronLeft className="size-3.5" aria-hidden />
            Back
          </Button>
          <Button
            type="button"
            onClick={handleSubmit}
            disabled={isSubmitting}
            className="v3-cta-primary min-h-[44px] flex-1 rounded-[12px] px-5 text-xs font-bold sm:flex-initial sm:min-w-[164px]"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="size-4 animate-spin" aria-hidden />
                Saving…
              </>
            ) : (
              getSubmitLabel(mode, isGoalFunding)
            )}
          </Button>
        </>
      )}
    </div>
  )

  const discardDialog = (
    <Dialog open={isConfirmDiscardOpen} onOpenChange={setIsConfirmDiscardOpen}>
      <DialogContent
        showCloseButton={false}
        className="v3-modal-glass z-[60] w-[min(390px,calc(100%-2rem))] rounded-[24px] border border-stroke-strong bg-transparent p-6 text-center text-foreground ring-0 shadow-[0_30px_95px_rgba(0,0,0,0.5)]"
      >
        <div className="mx-auto mb-1 grid size-11 place-items-center rounded-[15px] bg-chip text-type-expense">
          <Trash2 className="size-5" aria-hidden />
        </div>
        <DialogHeader className="items-center text-center">
          <DialogTitle className="text-[18px] font-bold tracking-[-0.03em]">
            Discard your changes?
          </DialogTitle>
          <DialogDescription className="text-xs leading-relaxed text-muted-foreground">
            You have unsaved edits in this transaction. Keep editing or discard them cleanly.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter className="mx-0 mb-0 flex-row gap-2 border-0 bg-transparent p-0 pt-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => setIsConfirmDiscardOpen(false)}
            className="min-h-[43px] flex-1 rounded-[12px] border-stroke-strong bg-raised text-xs font-bold"
          >
            Keep editing
          </Button>
          <Button
            type="button"
            variant="destructive"
            onClick={() => {
              setIsConfirmDiscardOpen(false)
              closeAndReset()
            }}
            className="min-h-[43px] flex-1 rounded-[12px] text-xs font-bold"
          >
            Discard changes
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )

  if (isMobile) {
    return (
      <>
        <Sheet
          open={open}
          onOpenChange={(nextOpen) => {
            if (!nextOpen) handleRequestClose()
          }}
        >
          <SheetContent
            side="bottom"
            showCloseButton={false}
            onEscapeKeyDown={(event) => {
              if (isSubmitting || isConfirmDiscardOpen) {
                event.preventDefault()
                return
              }
              if (isTransactionFormDirty(initialFormSnapshot, form)) {
                event.preventDefault()
                setIsConfirmDiscardOpen(true)
              }
            }}
            onInteractOutside={(event) => {
              if (isSubmitting || isConfirmDiscardOpen) {
                event.preventDefault()
                return
              }
              if (isTransactionFormDirty(initialFormSnapshot, form)) {
                event.preventDefault()
                setIsConfirmDiscardOpen(true)
              }
            }}
            className="v3-filter-drawer flex data-[side=bottom]:h-[91dvh] max-h-[91dvh] w-full !max-w-full flex-col gap-0 rounded-t-[28px] rounded-b-none border-x-0 border-b-0 border-t border-stroke-strong bg-transparent p-0 text-foreground"
          >
            <SheetTitle className="sr-only">{getModalTitle(mode, isGoalFunding)}</SheetTitle>
            <SheetDescription className="sr-only">
              Two-stage transaction details and review sheet.
            </SheetDescription>

            <div className="shrink-0 border-b border-stroke px-5 pb-3.5 pt-2.5">
              <div className="mx-auto mb-3 h-1 w-[38px] rounded-full bg-stroke-strong" aria-hidden />
              {stageHeaderContent}
            </div>

            {bodySection}
            {footerSection}
          </SheetContent>
        </Sheet>
        {discardDialog}
      </>
    )
  }

  return (
    <>
      <Dialog
        open={open}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) handleRequestClose()
        }}
      >
        <DialogContent
          showCloseButton={false}
          onEscapeKeyDown={(event) => {
            if (isSubmitting || isConfirmDiscardOpen) {
              event.preventDefault()
              return
            }
            if (isTransactionFormDirty(initialFormSnapshot, form)) {
              event.preventDefault()
              setIsConfirmDiscardOpen(true)
            }
          }}
          onInteractOutside={(event) => {
            if (isSubmitting || isConfirmDiscardOpen) {
              event.preventDefault()
              return
            }
            if (isTransactionFormDirty(initialFormSnapshot, form)) {
              event.preventDefault()
              setIsConfirmDiscardOpen(true)
            }
          }}
          className="v3-modal-glass flex max-h-[88dvh] w-[calc(100%-2rem)] sm:max-w-[540px] xl:max-w-[560px] flex-col gap-0 overflow-hidden rounded-[28px] border border-stroke-strong bg-transparent p-0 text-foreground shadow-[0_28px_90px_rgba(0,0,0,0.45)] ring-0"
        >
          <DialogTitle className="sr-only">{getModalTitle(mode, isGoalFunding)}</DialogTitle>
          <DialogDescription className="sr-only">
            Two-stage transaction details and review modal.
          </DialogDescription>

          <div className="shrink-0 border-b border-stroke px-6 pb-4 pt-5">
            {stageHeaderContent}
          </div>

          {bodySection}
          {footerSection}
        </DialogContent>
      </Dialog>
      {discardDialog}
    </>
  )
}
