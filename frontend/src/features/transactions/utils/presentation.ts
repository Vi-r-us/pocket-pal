import {
  getAmortizationMeta,
  type TransactionListItem,
  type TransactionType,
} from "@/types/transaction"

export type TransactionTableRow = {
  transaction_id: number
  timestamp: string
  description: string
  notes: string | null
  amount_minor: number
  currency: string
  type: TransactionType
  source: string
  account_name: string
  account_currency_code: string | null
  category_name: string
  category_icon_key: string | null
  category_group_icon_key: string | null
  account_id: number | null
  category_id: number | null
  raw_transaction: TransactionListItem
}

export type TransactionDateGroup<T extends { timestamp: string } = TransactionTableRow> = {
  dateKey: string
  label: string
  items: T[]
}

export type SparklinePaths = {
  linePath: string
  areaPath: string
}

const MINUS_SIGN = "\u2212"

export const getCurrencyMinorExponent = (currencyCode: string): number => {
  const normalized = currencyCode?.trim().toUpperCase()
  if (!normalized) return 2
  try {
    const digits = new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: normalized,
    }).resolvedOptions().maximumFractionDigits
    return typeof digits === "number" && digits >= 0 ? digits : 2
  } catch {
    return 2
  }
}

const currencyFormatterCache = new Map<string, Intl.NumberFormat>()

const getCurrencyFormatter = (currency: string): Intl.NumberFormat => {
  const normalizedCurrency = currency?.trim().toUpperCase() || "USD"
  const cached = currencyFormatterCache.get(normalizedCurrency)
  if (cached) return cached

  const fractionDigits = getCurrencyMinorExponent(normalizedCurrency)

  try {
    const formatter = new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: normalizedCurrency,
      maximumFractionDigits: fractionDigits,
    })
    currencyFormatterCache.set(normalizedCurrency, formatter)
    return formatter
  } catch {
    const fallback = new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: "USD",
      maximumFractionDigits: 2,
    })
    currencyFormatterCache.set(normalizedCurrency, fallback)
    return fallback
  }
}

export const toMinorNumber = (value: number | string): number => {
  if (typeof value === "number") return Number.isFinite(value) ? value : 0
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : 0
}

export const formatMinorCurrency = (value: number | string, currency: string): string => {
  const normalizedCurrency = currency?.trim().toUpperCase() || "USD"
  const exponent = getCurrencyMinorExponent(normalizedCurrency)
  const formatter = getCurrencyFormatter(normalizedCurrency)
  return formatter.format(toMinorNumber(value) / 10 ** exponent)
}

export const formatSignedMinorCurrency = (
  value: number | string,
  currency: string,
  type: TransactionType,
  metadata?: Record<string, unknown> | null,
): string => {
  const magnitude = Math.abs(toMinorNumber(value))
  const formatted = formatMinorCurrency(magnitude, currency)
  if (type === "income" || type === "refund") return `+${formatted}`
  if (type === "expense") return `${MINUS_SIGN}${formatted}`
  if (type === "transfer") {
    const isInflow =
      metadata?.transfer_role === "repayment_inflow" || metadata?.transfer_leg === "mirror"
    const isOutflow =
      metadata?.transfer_role === "repayment_outflow" || metadata?.transfer_leg === "primary"
    if (isInflow) return `+${formatted}`
    if (isOutflow) return `${MINUS_SIGN}${formatted}`
  }
  return formatted
}

export const formatNetCashFlowCurrency = (value: number | string, currency: string): string => {
  const amount = toMinorNumber(value)
  if (amount > 0) return `+${formatMinorCurrency(amount, currency)}`
  if (amount < 0) return `${MINUS_SIGN}${formatMinorCurrency(Math.abs(amount), currency)}`
  return formatMinorCurrency(0, currency)
}

export const formatShortDateLabel = (timestamp: string): string => {
  const date = new Date(timestamp)
  if (Number.isNaN(date.getTime())) return "Unknown date"
  return date.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  })
}

export const formatTimeLabel = (timestamp: string): string => {
  const date = new Date(timestamp)
  if (Number.isNaN(date.getTime())) return ""
  return date.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  })
}

export const formatSectionDateLabel = (timestamp: string): string => {
  const date = new Date(timestamp)
  if (Number.isNaN(date.getTime())) return "Undated"
  return date.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  })
}

const toLocalCalendarKey = (timestamp: string): string => {
  const date = new Date(timestamp)
  if (Number.isNaN(date.getTime())) return "undated"
  const year = String(date.getFullYear())
  const month = String(date.getMonth() + 1).padStart(2, "0")
  const day = String(date.getDate()).padStart(2, "0")
  return `${year}-${month}-${day}`
}

export const groupTransactionsByDate = <T extends { timestamp: string }>(
  rows: T[],
): TransactionDateGroup<T>[] => {
  const groups: TransactionDateGroup<T>[] = []
  const byKey = new Map<string, TransactionDateGroup<T>>()

  for (const row of rows) {
    const dateKey = toLocalCalendarKey(row.timestamp)
    const existing = byKey.get(dateKey)
    if (existing) {
      existing.items.push(row)
      continue
    }

    const group: TransactionDateGroup<T> = {
      dateKey,
      label: formatSectionDateLabel(row.timestamp),
      items: [row],
    }
    byKey.set(dateKey, group)
    groups.push(group)
  }

  return groups
}

export const computeCashFlowSparklinePoints = (
  rows: Array<{
    timestamp: string
    type: TransactionType
    amount_minor: number | string
    currency: string
  }>,
): SparklinePaths | null => {
  const cashFlowRows = rows.filter((row) => row.type !== "savings" && row.type !== "transfer")
  if (cashFlowRows.length < 2) return null

  const currencies = new Set(
    cashFlowRows.map((row) => row.currency.trim().toUpperCase()).filter(Boolean),
  )
  if (currencies.size > 1) return null

  const chronological = [...cashFlowRows]
    .sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime())
    .slice(-16)

  const cumulative: number[] = [0]
  for (const row of chronological) {
    const delta =
      row.type === "income" || row.type === "refund"
        ? Math.abs(toMinorNumber(row.amount_minor))
        : -Math.abs(toMinorNumber(row.amount_minor))
    cumulative.push(cumulative[cumulative.length - 1] + delta)
  }

  const minVal = Math.min(...cumulative)
  const maxVal = Math.max(...cumulative)
  const spread = Math.max(maxVal - minVal, 1)

  const coords = cumulative.map((val, index) => {
    const x = 8 + (index / (cumulative.length - 1)) * 214
    const y = 115 - ((val - minVal) / spread) * 95
    return [Number(x.toFixed(1)), Number(y.toFixed(1))] as const
  })

  const linePath = coords
    .map(([x, y], index) => `${index === 0 ? "M" : "L"}${x} ${y}`)
    .join(" ")
  const lastX = coords[coords.length - 1][0]
  const areaPath = `${linePath} L${lastX} 137 L8 137 Z`

  return { linePath, areaPath }
}

export const formatSourceLabel = (source: string): string => {
  if (!source) return "Manual"
  return source.charAt(0).toUpperCase() + source.slice(1)
}

export const getSavingsTransferBadgeLabel = (
  metadata: Record<string, unknown> | null | undefined,
  type?: TransactionType,
): string | null => {
  if (type === "refund") {
    return metadata?.refund_of_transaction_id != null ? "Linked refund" : "Contra-expense"
  }
  if (type === "transfer" || metadata?.transfer_kind === "credit_card_repayment") {
    if (metadata?.transfer_role === "repayment_outflow" || metadata?.transfer_leg === "primary") {
      return "Card payment out"
    }
    return "Card payment in"
  }
  if (!metadata || metadata.savings_mode !== "transfer") return null
  if (metadata.transfer_leg === "mirror") return "Transfer in"
  if (
    metadata.transfer_destination === "external" ||
    (metadata.transfer_leg === "primary" && metadata.destination_account_id == null)
  ) {
    return "External"
  }
  if (metadata.transfer_leg === "primary") return "Transfer"
  return null
}

export const getAmortizationBadgeLabel = (
  metadata: Record<string, unknown> | null | undefined,
): string | null => {
  const amortization = getAmortizationMeta(metadata)
  if (!amortization) return null
  return `${amortization.index + 1}/${amortization.count}`
}
