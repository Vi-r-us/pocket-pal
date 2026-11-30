import { type FormEvent, useMemo, useState } from "react"
import { Check, Info, RotateCcw, X } from "lucide-react"
import { useMediaQuery } from "@/hooks/useMediaQuery"
import {
  formatMinorStringToMajorInput,
  parseMajorAmountToMinorString,
  resolveAmountCurrencyScope,
} from "@/features/transactions/utils/periodAndFilters"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "@/components/ui/sheet"
import { DEFAULT_ADVANCED_FILTERS } from "@/types/transaction"
import type {
  AccountFilterOption,
  AdvancedFilterState,
  CategoryFilterOption,
  TransactionSourceFilter,
  TransactionTypeFilter,
} from "@/types/transaction"

const ALL_SELECT_VALUE = "__all__"

const SOURCE_LABELS: Record<Exclude<TransactionSourceFilter, "all">, string> = {
  manual: "Manual",
  recurring: "Recurring",
  transfer: "Transfer",
  external: "External",
}

type TransactionsFiltersSheetProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  appliedFilters: AdvancedFilterState
  onApplyFilters: (nextFilters: AdvancedFilterState) => void
  filterOptionsError: string
  isLoadingFilterOptions: boolean
  accountOptions: AccountFilterOption[]
  categoryOptions: CategoryFilterOption[]
  summaryCurrencyCode?: string | null
}

const buildPlaceholderForDigits = (fractionDigits: number): string => {
  if (fractionDigits <= 0) return "0"
  return `0.${"0".repeat(fractionDigits)}`
}

export const TransactionsFiltersSheet = ({
  open,
  onOpenChange,
  appliedFilters,
  onApplyFilters,
  filterOptionsError,
  isLoadingFilterOptions,
  accountOptions,
  categoryOptions,
  summaryCurrencyCode = null,
}: TransactionsFiltersSheetProps) => {
  const isCompactViewport = useMediaQuery("(max-width: 767px)")
  const [draftFilters, setDraftFilters] = useState<AdvancedFilterState>(appliedFilters)
  const [minTextOverride, setMinTextOverride] = useState<string | null>(null)
  const [maxTextOverride, setMaxTextOverride] = useState<string | null>(null)
  const [validationError, setValidationError] = useState("")

  const amountScope = useMemo(
    () =>
      resolveAmountCurrencyScope(
        accountOptions,
        draftFilters.account_id,
        isLoadingFilterOptions,
        summaryCurrencyCode,
      ),
    [accountOptions, draftFilters.account_id, isLoadingFilterOptions, summaryCurrencyCode],
  )

  const displayedMinText = useMemo(() => {
    if (minTextOverride !== null) return minTextOverride
    if (amountScope.status !== "single") return ""
    return formatMinorStringToMajorInput(draftFilters.amount_min, amountScope.fractionDigits)
  }, [amountScope, draftFilters.amount_min, minTextOverride])

  const displayedMaxText = useMemo(() => {
    if (maxTextOverride !== null) return maxTextOverride
    if (amountScope.status !== "single") return ""
    return formatMinorStringToMajorInput(draftFilters.amount_max, amountScope.fractionDigits)
  }, [amountScope, draftFilters.amount_max, maxTextOverride])

  const handleAccountChange = (nextValue: string) => {
    const nextAccountId = nextValue === ALL_SELECT_VALUE ? "" : nextValue
    const nextScope = resolveAmountCurrencyScope(
      accountOptions,
      nextAccountId,
      isLoadingFilterOptions,
      summaryCurrencyCode,
    )

    setDraftFilters((prev) => ({
      ...prev,
      account_id: nextAccountId,
      ...(nextScope.status !== "single" ? { amount_min: "", amount_max: "" } : {}),
    }))

    if (nextScope.status !== "single") {
      setMinTextOverride(null)
      setMaxTextOverride(null)
    }
    setValidationError("")
  }

  const handleClearDraftFilters = () => {
    setDraftFilters({ ...DEFAULT_ADVANCED_FILTERS })
    setMinTextOverride("")
    setMaxTextOverride("")
    setValidationError("")
  }

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()

    if (amountScope.status !== "single") {
      onApplyFilters({
        ...draftFilters,
        amount_min: "",
        amount_max: "",
      })
      onOpenChange(false)
      return
    }

    const minParsed = parseMajorAmountToMinorString(displayedMinText, amountScope.fractionDigits)
    if (minParsed.error) {
      setValidationError(`Minimum amount: ${minParsed.error}`)
      return
    }

    const maxParsed = parseMajorAmountToMinorString(displayedMaxText, amountScope.fractionDigits)
    if (maxParsed.error) {
      setValidationError(`Maximum amount: ${maxParsed.error}`)
      return
    }

    if (
      minParsed.minorString &&
      maxParsed.minorString &&
      Number(minParsed.minorString) > Number(maxParsed.minorString)
    ) {
      setValidationError("Minimum amount must be less than or equal to maximum amount.")
      return
    }

    onApplyFilters({
      ...draftFilters,
      amount_min: minParsed.minorString,
      amount_max: maxParsed.minorString,
    })
    onOpenChange(false)
  }

  const amountInputsDisabled = amountScope.status !== "single"
  const amountPlaceholder =
    amountScope.status === "single"
      ? buildPlaceholderForDigits(amountScope.fractionDigits)
      : amountScope.status === "loading"
        ? "Loading..."
        : "Select single account"

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side={isCompactViewport ? "bottom" : "right"}
        showCloseButton={false}
        className={cn(
          "v3-filter-drawer flex flex-col gap-0 bg-transparent p-0 text-foreground",
          isCompactViewport
            ? "data-[side=bottom]:h-[91dvh] max-h-[91dvh] w-full !max-w-full rounded-t-[28px] rounded-b-none border-x-0 border-b-0 border-t border-stroke-strong"
            : "h-full rounded-none border-y-0 border-l border-r-0 border-stroke-strong data-[side=right]:sm:max-w-none data-[side=right]:w-full data-[side=right]:md:w-[380px] data-[side=right]:xl:w-[427px]",
        )}
      >
        <div
          className={cn(
            "shrink-0 border-b border-stroke px-5 pb-3.5",
            isCompactViewport ? "pt-2.5" : "pt-5",
          )}
        >
          {isCompactViewport ? (
            <div
              className="mx-auto mb-3 h-1 w-[38px] rounded-full bg-stroke-strong"
              aria-hidden
            />
          ) : null}

          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <SheetTitle className="text-[17px] font-bold tracking-[-0.025em] text-foreground">
                Filter transactions
              </SheetTitle>
              <SheetDescription className="mt-0.5 text-[11px] leading-snug text-muted-foreground">
                Refine the ledger by type, source, account, category, and amount.
              </SheetDescription>
            </div>
            <Button
              type="button"
              variant="outline"
              size="icon"
              onClick={() => onOpenChange(false)}
              aria-label="Close filter drawer"
              className="size-[34px] shrink-0 rounded-full border-stroke bg-chip text-foreground hover:border-stroke-strong hover:bg-raised"
            >
              <X className="size-4" aria-hidden />
            </Button>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
          <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
            <section className="space-y-3" aria-labelledby="filter-section-details">
              <h3
                id="filter-section-details"
                className="text-[10px] font-bold uppercase tracking-[0.07em] text-muted-foreground"
              >
                Transaction details
              </h3>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label
                    htmlFor="tx-filter-type"
                    className="block text-[11px] font-semibold text-soft"
                  >
                    Type
                  </label>
                  <Select
                    value={draftFilters.type}
                    onValueChange={(value) => {
                      setDraftFilters((prev) => ({
                        ...prev,
                        type: value as TransactionTypeFilter,
                      }))
                      setValidationError("")
                    }}
                  >
                    <SelectTrigger
                      id="tx-filter-type"
                      className="h-10 w-full rounded-[11px] border-stroke bg-raised px-3 text-xs text-foreground focus:border-v3-accent"
                    >
                      <SelectValue placeholder="All types" />
                    </SelectTrigger>
                    <SelectContent className="border-stroke-strong bg-surface-solid text-foreground">
                      <SelectItem value="all">All types</SelectItem>
                      <SelectItem value="income">Income</SelectItem>
                      <SelectItem value="expense">Expense</SelectItem>
                      <SelectItem value="savings">Savings</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="tx-filter-source"
                    className="block text-[11px] font-semibold text-soft"
                  >
                    Source
                  </label>
                  <Select
                    value={draftFilters.source}
                    onValueChange={(value) => {
                      setDraftFilters((prev) => ({
                        ...prev,
                        source: value as TransactionSourceFilter,
                      }))
                      setValidationError("")
                    }}
                  >
                    <SelectTrigger
                      id="tx-filter-source"
                      className="h-10 w-full rounded-[11px] border-stroke bg-raised px-3 text-xs text-foreground focus:border-v3-accent"
                    >
                      <SelectValue placeholder="All sources" />
                    </SelectTrigger>
                    <SelectContent className="border-stroke-strong bg-surface-solid text-foreground">
                      <SelectItem value="all">All sources</SelectItem>
                      {(Object.keys(SOURCE_LABELS) as Array<keyof typeof SOURCE_LABELS>).map(
                        (sourceKey) => (
                          <SelectItem key={sourceKey} value={sourceKey}>
                            {SOURCE_LABELS[sourceKey]}
                          </SelectItem>
                        ),
                      )}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="tx-filter-account"
                  className="block text-[11px] font-semibold text-soft"
                >
                  Account
                </label>
                <Select
                  value={draftFilters.account_id || ALL_SELECT_VALUE}
                  onValueChange={handleAccountChange}
                  disabled={isLoadingFilterOptions}
                >
                  <SelectTrigger
                    id="tx-filter-account"
                    className="h-10 w-full rounded-[11px] border-stroke bg-raised px-3 text-xs text-foreground focus:border-v3-accent"
                  >
                    <SelectValue
                      placeholder={isLoadingFilterOptions ? "Loading accounts..." : "All accounts"}
                    />
                  </SelectTrigger>
                  <SelectContent className="border-stroke-strong bg-surface-solid text-foreground">
                    <SelectItem value={ALL_SELECT_VALUE}>All accounts</SelectItem>
                    {accountOptions.map((account) => (
                      <SelectItem key={account.account_id} value={String(account.account_id)}>
                        {account.name} ({account.currency_code})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="tx-filter-category"
                  className="block text-[11px] font-semibold text-soft"
                >
                  Category
                </label>
                <Select
                  value={draftFilters.category_id || ALL_SELECT_VALUE}
                  onValueChange={(value) => {
                    setDraftFilters((prev) => ({
                      ...prev,
                      category_id: value === ALL_SELECT_VALUE ? "" : value,
                    }))
                    setValidationError("")
                  }}
                  disabled={isLoadingFilterOptions}
                >
                  <SelectTrigger
                    id="tx-filter-category"
                    className="h-10 w-full rounded-[11px] border-stroke bg-raised px-3 text-xs text-foreground focus:border-v3-accent"
                  >
                    <SelectValue
                      placeholder={
                        isLoadingFilterOptions ? "Loading categories..." : "All categories"
                      }
                    />
                  </SelectTrigger>
                  <SelectContent className="border-stroke-strong bg-surface-solid text-foreground">
                    <SelectItem value={ALL_SELECT_VALUE}>All categories</SelectItem>
                    {categoryOptions.map((category) => (
                      <SelectItem key={category.category_id} value={String(category.category_id)}>
                        {category.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </section>

            <section className="space-y-3" aria-labelledby="filter-section-amount">
              <div className="flex items-center justify-between gap-2">
                <h3
                  id="filter-section-amount"
                  className="text-[10px] font-bold uppercase tracking-[0.07em] text-muted-foreground"
                >
                  Amount range
                </h3>
                {amountScope.status === "single" && amountScope.currencyCode ? (
                  <span className="rounded-full border border-stroke bg-chip px-2 py-0.5 text-[10px] font-semibold text-soft">
                    {amountScope.currencyCode}
                  </span>
                ) : null}
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label
                    htmlFor="tx-filter-amount-min"
                    className="block text-[11px] font-semibold text-soft"
                  >
                    Minimum amount
                  </label>
                  <Input
                    id="tx-filter-amount-min"
                    type="text"
                    inputMode="decimal"
                    disabled={amountInputsDisabled}
                    placeholder={amountPlaceholder}
                    value={displayedMinText}
                    onChange={(event) => {
                      setMinTextOverride(event.target.value)
                      setValidationError("")
                    }}
                    className="h-10 scroll-mb-24 rounded-[11px] border-stroke bg-raised px-3 text-xs text-foreground tabular-nums placeholder:text-muted-foreground/75 focus-visible:border-v3-accent disabled:cursor-not-allowed disabled:opacity-55"
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="tx-filter-amount-max"
                    className="block text-[11px] font-semibold text-soft"
                  >
                    Maximum amount
                  </label>
                  <Input
                    id="tx-filter-amount-max"
                    type="text"
                    inputMode="decimal"
                    disabled={amountInputsDisabled}
                    placeholder={amountPlaceholder}
                    value={displayedMaxText}
                    onChange={(event) => {
                      setMaxTextOverride(event.target.value)
                      setValidationError("")
                    }}
                    className="h-10 scroll-mb-24 rounded-[11px] border-stroke bg-raised px-3 text-xs text-foreground tabular-nums placeholder:text-muted-foreground/75 focus-visible:border-v3-accent disabled:cursor-not-allowed disabled:opacity-55"
                  />
                </div>
              </div>

              {amountScope.status === "multi" ? (
                <p
                  role="note"
                  className="rounded-[12px] border border-stroke bg-chip px-3 py-2.5 text-[11px] leading-relaxed text-soft"
                >
                  Active accounts span multiple currencies ({amountScope.currencies.join(", ")}).
                  Choose a single Account above to enable amount range filtering.
                </p>
              ) : null}
            </section>

            <div className="flex items-start gap-2.5 rounded-[13px] border border-stroke bg-chip p-[13px] text-[11px] leading-relaxed text-soft">
              <Info className="mt-0.5 size-3.5 shrink-0 text-v3-accent" aria-hidden />
              <p>
                Looking for a specific month or date range? Use the reporting period picker at the
                top and the All / Income / Expense / Savings tabs above the list — both stay
                synchronized with these filters.
              </p>
            </div>

            {filterOptionsError ? (
              <p
                role="alert"
                className="rounded-[12px] border border-destructive/30 bg-destructive/10 px-3 py-2.5 text-xs text-destructive"
              >
                {filterOptionsError}
              </p>
            ) : null}

            {validationError ? (
              <p
                role="status"
                aria-live="polite"
                className="rounded-[12px] border border-destructive/30 bg-destructive/10 px-3 py-2.5 text-xs text-destructive"
              >
                {validationError}
              </p>
            ) : null}
          </div>

          <div
            className={cn(
              "shrink-0 border-t border-stroke bg-glass-strong px-5 pt-3.5 backdrop-blur-md",
              isCompactViewport ? "pb-[max(1rem,env(safe-area-inset-bottom))]" : "pb-4",
            )}
          >
            <div className="flex items-center gap-2.5">
              <Button
                type="button"
                variant="outline"
                onClick={handleClearDraftFilters}
                className="h-10 flex-1 rounded-[12px] border-stroke-strong bg-chip text-xs font-semibold text-soft hover:bg-raised hover:text-foreground"
              >
                <RotateCcw className="size-3.5" aria-hidden />
                Clear filters
              </Button>
              <Button
                type="submit"
                className="v3-cta-primary h-10 flex-[1.35] rounded-[12px] text-xs font-bold"
              >
                <Check className="size-3.5" aria-hidden />
                Apply filters
              </Button>
            </div>
          </div>
        </form>
      </SheetContent>
    </Sheet>
  )
}
