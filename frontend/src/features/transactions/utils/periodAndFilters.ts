import {
  formatMinorCurrency,
  formatSourceLabel,
  getCurrencyMinorExponent,
} from "@/features/transactions/utils/presentation"
import { yyyyMmToDate } from "@/lib/month"
import type {
  AccountFilterOption,
  AdvancedFilterState,
  CategoryFilterOption,
  TransactionPeriodFilter,
} from "@/types/transaction"

export type AmountCurrencyScope =
  | { status: "loading" }
  | { status: "single"; currencyCode: string; fractionDigits: number; scale: number }
  | { status: "multi"; currencies: string[] }

export type ActiveFilterChipKey =
  | "period"
  | "type"
  | "account_id"
  | "category_id"
  | "source"
  | "amount_min"
  | "amount_max"
  | "search"

export type ActiveFilterChip = {
  key: ActiveFilterChipKey
  categoryLabel: string
  valueLabel: string
}

const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/
const MAX_SAFE_MAJOR_VALUE = 1_000_000_000

const TYPE_CHIP_LABELS = {
  income: "Income",
  expense: "Expense",
  savings: "Savings",
} as const

export const isValidIsoDate = (value: string): boolean => {
  const match = ISO_DATE_PATTERN.exec(value.trim())
  if (!match) return false
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const probe = new Date(Date.UTC(year, month - 1, day))
  return (
    probe.getUTCFullYear() === year &&
    probe.getUTCMonth() === month - 1 &&
    probe.getUTCDate() === day
  )
}

const formatCompactDateLabel = (isoDate: string, includeYear: boolean): string => {
  if (!isValidIsoDate(isoDate)) return isoDate
  const [y, m, d] = isoDate.split("-").map(Number)
  const dt = new Date(y, m - 1, d)
  return dt.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    ...(includeYear ? { year: "2-digit" } : {}),
  })
}

export const formatPeriodTriggerLabel = (period: TransactionPeriodFilter): string => {
  if (period.mode === "all") return "All time"

  if (period.mode === "month") {
    const dt = yyyyMmToDate(period.yyyyMm)
    if (!dt) return "Selected month"
    return dt.toLocaleDateString("en-IN", { month: "short", year: "numeric" })
  }

  const { dateFrom, dateTo } = period
  if (dateFrom && dateTo) {
    const sameYear = dateFrom.slice(0, 4) === dateTo.slice(0, 4)
    return `${formatCompactDateLabel(dateFrom, !sameYear)} – ${formatCompactDateLabel(dateTo, !sameYear)}`
  }
  if (dateFrom) return `From ${formatCompactDateLabel(dateFrom, true)}`
  if (dateTo) return `Until ${formatCompactDateLabel(dateTo, true)}`
  return "Custom range"
}

export const formatPeriodChipLabel = (period: TransactionPeriodFilter): string => {
  if (period.mode === "month") {
    return formatPeriodTriggerLabel(period)
  }
  if (period.mode === "custom") {
    const start = period.dateFrom || "Any"
    const end = period.dateTo || "Any"
    return `${start} – ${end}`
  }
  return "All time"
}

export const validateCustomPeriod = (dateFrom: string, dateTo: string): string => {
  const from = dateFrom.trim()
  const to = dateTo.trim()

  if (!from && !to) {
    return "Select a start and/or end date."
  }
  if (from && !isValidIsoDate(from)) {
    return "Start date must be valid (YYYY-MM-DD)."
  }
  if (to && !isValidIsoDate(to)) {
    return "End date must be valid (YYYY-MM-DD)."
  }
  if (from && to && from > to) {
    return "Start date must be on or before end date."
  }
  return ""
}

export { getCurrencyMinorExponent }

export const resolveAmountCurrencyScope = (
  accountOptions: AccountFilterOption[],
  selectedAccountId: string,
  isLoadingOptions: boolean,
  summaryCurrencyCode?: string | null,
): AmountCurrencyScope => {
  if (selectedAccountId) {
    const match = accountOptions.find(
      (account) => String(account.account_id) === selectedAccountId,
    )
    const currencyCode = match?.currency_code?.trim().toUpperCase() || ""
    if (currencyCode) {
      const fractionDigits = getCurrencyMinorExponent(currencyCode)
      return {
        status: "single",
        currencyCode,
        fractionDigits,
        scale: 10 ** fractionDigits,
      }
    }
  }

  if (isLoadingOptions && accountOptions.length === 0) {
    return { status: "loading" }
  }

  const distinctCurrencies = Array.from(
    new Set(
      accountOptions
        .map((account) => account.currency_code?.trim().toUpperCase())
        .filter((code): code is string => Boolean(code)),
    ),
  ).sort()

  if (distinctCurrencies.length > 1) {
    return { status: "multi", currencies: distinctCurrencies }
  }

  const resolvedCurrency =
    distinctCurrencies[0] || summaryCurrencyCode?.trim().toUpperCase() || ""
  const fractionDigits = getCurrencyMinorExponent(resolvedCurrency)

  return {
    status: "single",
    currencyCode: resolvedCurrency,
    fractionDigits,
    scale: 10 ** fractionDigits,
  }
}

export const parseMajorAmountToMinorString = (
  rawMajor: string,
  fractionDigits: number,
): { minorString: string; error: string } => {
  const trimmed = rawMajor.trim()
  if (!trimmed) {
    return { minorString: "", error: "" }
  }

  if (!/^\d+(\.\d+)?$/.test(trimmed)) {
    return {
      minorString: "",
      error: "Amounts must be zero or greater numeric values.",
    }
  }

  const decimalPart = trimmed.split(".")[1] ?? ""
  if (decimalPart.length > fractionDigits) {
    return {
      minorString: "",
      error:
        fractionDigits === 0
          ? "This currency uses whole-unit amounts without decimals."
          : `Use at most ${fractionDigits} decimal places.`,
    }
  }

  const parsed = Number(trimmed)
  if (!Number.isFinite(parsed) || parsed < 0 || parsed > MAX_SAFE_MAJOR_VALUE) {
    return {
      minorString: "",
      error: "Amount is outside the supported filter range.",
    }
  }

  const minorInteger = Math.round(parsed * 10 ** fractionDigits)
  return { minorString: String(minorInteger), error: "" }
}

export const formatMinorStringToMajorInput = (
  minorString: string,
  fractionDigits: number,
): string => {
  const trimmed = minorString.trim()
  if (!trimmed || !/^-?\d+$/.test(trimmed)) return ""
  const minor = Number(trimmed)
  if (!Number.isFinite(minor)) return ""
  if (fractionDigits === 0) return String(minor)

  const major = minor / 10 ** fractionDigits
  const fixed = major.toFixed(fractionDigits)
  return fixed.replace(/\.?0+$/, "")
}

export const getAdvancedFilterCount = (filters: AdvancedFilterState): number => {
  let count = 0
  if (filters.type !== "all") count += 1
  if (filters.source !== "all") count += 1
  if (filters.account_id) count += 1
  if (filters.category_id) count += 1
  if (filters.amount_min) count += 1
  if (filters.amount_max) count += 1
  return count
}

type BuildActiveFilterChipsArgs = {
  period: TransactionPeriodFilter
  appliedFilters: AdvancedFilterState
  searchQuery: string
  accountOptions: AccountFilterOption[]
  categoryOptions: CategoryFilterOption[]
  amountCurrencyCode?: string | null
}

const formatChipAmount = (minorString: string, currencyCode?: string | null): string => {
  if (currencyCode) {
    return formatMinorCurrency(minorString, currencyCode)
  }
  return `${minorString} minor`
}

export const buildActiveFilterChips = ({
  period,
  appliedFilters,
  searchQuery,
  accountOptions,
  categoryOptions,
  amountCurrencyCode,
}: BuildActiveFilterChipsArgs): ActiveFilterChip[] => {
  const chips: ActiveFilterChip[] = []

  if (period.mode !== "all") {
    chips.push({
      key: "period",
      categoryLabel: period.mode === "month" ? "Period" : "Dates",
      valueLabel: formatPeriodChipLabel(period),
    })
  }

  if (appliedFilters.type !== "all") {
    chips.push({
      key: "type",
      categoryLabel: "Type",
      valueLabel: TYPE_CHIP_LABELS[appliedFilters.type],
    })
  }

  if (appliedFilters.account_id) {
    const account = accountOptions.find(
      (item) => String(item.account_id) === appliedFilters.account_id,
    )
    chips.push({
      key: "account_id",
      categoryLabel: "Account",
      valueLabel: account?.name || `#${appliedFilters.account_id}`,
    })
  }

  if (appliedFilters.category_id) {
    const category = categoryOptions.find(
      (item) => String(item.category_id) === appliedFilters.category_id,
    )
    chips.push({
      key: "category_id",
      categoryLabel: "Category",
      valueLabel: category?.name || `#${appliedFilters.category_id}`,
    })
  }

  if (appliedFilters.source !== "all") {
    chips.push({
      key: "source",
      categoryLabel: "Source",
      valueLabel: formatSourceLabel(appliedFilters.source),
    })
  }

  const effectiveCurrency =
    (appliedFilters.account_id
      ? accountOptions.find(
          (item) => String(item.account_id) === appliedFilters.account_id,
        )?.currency_code
      : null) ||
    amountCurrencyCode ||
    null

  if (appliedFilters.amount_min) {
    chips.push({
      key: "amount_min",
      categoryLabel: "Min",
      valueLabel: formatChipAmount(appliedFilters.amount_min, effectiveCurrency),
    })
  }

  if (appliedFilters.amount_max) {
    chips.push({
      key: "amount_max",
      categoryLabel: "Max",
      valueLabel: formatChipAmount(appliedFilters.amount_max, effectiveCurrency),
    })
  }

  if (searchQuery) {
    chips.push({
      key: "search",
      categoryLabel: "Search",
      valueLabel: searchQuery,
    })
  }

  return chips
}
