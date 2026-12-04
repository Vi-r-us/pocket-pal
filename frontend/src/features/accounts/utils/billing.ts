import { parseMajorAmountToMinor } from "@/features/transactions/utils/transactionForm"
import type {
  CardRepaymentAllocationMode,
  CreditCardStatement,
  RepaymentAllocationSummaryItem,
  StatementLifecycleStatus,
} from "@/types/account"
import {
  BALANCE_PRIVACY_MASK,
  formatAccountAmountOrMask,
  getAccountMinorExponent,
  toMinorNumber,
} from "./portfolio"

export const formatSignedAccountAmountOrMask = (
  minor: number | string,
  currencyCode: string,
  hideBalances: boolean,
  showSign = true,
  minorUnit = getAccountMinorExponent(currencyCode),
): string => {
  if (hideBalances) return BALANCE_PRIVACY_MASK
  const numericMinor = toMinorNumber(minor)
  const formatted = formatAccountAmountOrMask(
    numericMinor,
    currencyCode,
    false,
    minorUnit,
  )
  if (!showSign || numericMinor <= 0) return formatted
  return `+${formatted}`
}

const MONTHS_SHORT = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const

export const formatDateOnlyShort = (dateOnly?: string | null): string => {
  if (!dateOnly) return "—"
  const match = String(dateOnly).trim().match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (!match) return String(dateOnly)
  const [, yearStr, monthStr, dayStr] = match
  const mIdx = Number(monthStr) - 1
  const monthLabel = MONTHS_SHORT[mIdx] ?? monthStr
  return `${Number(dayStr)} ${monthLabel} ${yearStr}`
}

export const formatStatementCycleLabel = (
  periodStart?: string | null,
  periodEnd?: string | null,
): string => {
  if (!periodStart || !periodEnd) return "—"
  const startMatch = String(periodStart).trim().match(/^(\d{4})-(\d{2})-(\d{2})/)
  const endMatch = String(periodEnd).trim().match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (!startMatch || !endMatch) return `${periodStart} – ${periodEnd}`
  const sMonth = MONTHS_SHORT[Number(startMatch[2]) - 1] ?? startMatch[2]
  const eMonth = MONTHS_SHORT[Number(endMatch[2]) - 1] ?? endMatch[2]
  if (startMatch[1] === endMatch[1]) {
    return `${Number(startMatch[3])} ${sMonth} – ${Number(endMatch[3])} ${eMonth} ${endMatch[1]}`
  }
  return `${Number(startMatch[3])} ${sMonth} ${startMatch[1]} – ${Number(endMatch[3])} ${eMonth} ${endMatch[1]}`
}

export const formatStatementCountdown = (stmt: Pick<
  CreditCardStatement,
  "status" | "days_until_due" | "is_due_today" | "is_overdue" | "remaining_amount_minor"
>): string => {
  if (stmt.status === "paid" || stmt.remaining_amount_minor <= 0) {
    return "Paid in full"
  }
  if (stmt.is_overdue || stmt.days_until_due < 0) {
    const days = Math.abs(stmt.days_until_due)
    return `${days} day${days === 1 ? "" : "s"} overdue`
  }
  if (stmt.is_due_today || stmt.days_until_due === 0) {
    return "Due today"
  }
  return `Due in ${stmt.days_until_due} day${stmt.days_until_due === 1 ? "" : "s"}`
}

export const getStatementStatusBadgeMeta = (
  status: StatementLifecycleStatus,
): { label: string; tone: "settled" | "due" | "past-due" } => {
  if (status === "paid") return { label: "Paid", tone: "settled" }
  if (status === "overdue") return { label: "Overdue", tone: "past-due" }
  if (status === "partial") return { label: "Partial", tone: "due" }
  if (status === "over_allocated_review") {
    return { label: "Over-allocated", tone: "past-due" }
  }
  return { label: "Unpaid", tone: "due" }
}

export const simulateClientRepaymentAllocation = ({
  amountMinor,
  unpaidStatements,
  allocationMode = "auto_oldest",
  targetStatementId = null,
}: {
  amountMinor: number
  unpaidStatements: readonly CreditCardStatement[]
  allocationMode?: CardRepaymentAllocationMode
  targetStatementId?: number | null
}): {
  allocatedTotalMinor: number
  unallocatedMinor: number
  allocations: RepaymentAllocationSummaryItem[]
} => {
  if (amountMinor <= 0 || allocationMode === "unallocated") {
    return {
      allocatedTotalMinor: 0,
      unallocatedMinor: Math.max(0, amountMinor),
      allocations: [],
    }
  }

  const open = unpaidStatements
    .filter((s) => s.remaining_amount_minor > 0)
    .sort((a, b) => {
      const dueCmp = a.due_date.localeCompare(b.due_date)
      if (dueCmp !== 0) return dueCmp
      const stmtCmp = a.statement_date.localeCompare(b.statement_date)
      if (stmtCmp !== 0) return stmtCmp
      return a.statement_id - b.statement_id
    })

  const queue =
    allocationMode === "statement" && targetStatementId != null
      ? [
          ...open.filter((s) => s.statement_id === targetStatementId),
          ...open.filter((s) => s.statement_id !== targetStatementId),
        ]
      : open

  let remainingCash = amountMinor
  const allocations: RepaymentAllocationSummaryItem[] = []

  for (const stmt of queue) {
    if (remainingCash <= 0) break
    const slice = Math.min(remainingCash, stmt.remaining_amount_minor)
    allocations.push({
      statement_id: stmt.statement_id,
      period_start: stmt.period_start,
      period_end: stmt.period_end,
      due_date: stmt.due_date,
      allocated_amount_minor: slice,
      remaining_before_minor: stmt.remaining_amount_minor,
      remaining_after_minor: stmt.remaining_amount_minor - slice,
      allocation_source: allocationMode === "statement" ? "statement" : "auto_oldest",
    })
    remainingCash -= slice
  }

  return {
    allocatedTotalMinor: allocations.reduce((s, x) => s + x.allocated_amount_minor, 0),
    unallocatedMinor: remainingCash,
    allocations,
  }
}

export const isValidIsoDateOnly = (value: string): boolean => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value.trim())) return false
  const [y, m, d] = value.trim().split("-").map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d))
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  )
}

export const validateStatementForm = ({
  periodStart,
  periodEnd,
  statementDate,
  dueDate,
  billedAmountMajor,
  minimumDueMajor,
  currencyCode,
}: {
  periodStart: string
  periodEnd: string
  statementDate: string
  dueDate: string
  billedAmountMajor: string
  minimumDueMajor: string
  currencyCode: string
}): {
  valid: boolean
  error: string
  billedMinor: number | null
  minimumMinor: number | null
} => {
  if (!isValidIsoDateOnly(periodStart) || !isValidIsoDateOnly(periodEnd)) {
    return {
      valid: false,
      error: "Enter valid billing period start and end calendar dates.",
      billedMinor: null,
      minimumMinor: null,
    }
  }
  if (periodStart > periodEnd) {
    return {
      valid: false,
      error: "Billing period start date must be on or before the end date.",
      billedMinor: null,
      minimumMinor: null,
    }
  }
  if (!isValidIsoDateOnly(statementDate)) {
    return {
      valid: false,
      error: "Enter a valid statement issue date.",
      billedMinor: null,
      minimumMinor: null,
    }
  }
  if (statementDate < periodEnd) {
    return {
      valid: false,
      error: "Statement issue date must be on or after the billing period end date.",
      billedMinor: null,
      minimumMinor: null,
    }
  }
  if (!isValidIsoDateOnly(dueDate)) {
    return {
      valid: false,
      error: "Enter a valid payment due date.",
      billedMinor: null,
      minimumMinor: null,
    }
  }
  if (dueDate < statementDate) {
    return {
      valid: false,
      error: "Payment due date must be on or after the statement issue date.",
      billedMinor: null,
      minimumMinor: null,
    }
  }

  const billedMinor = parseMajorAmountToMinor(billedAmountMajor, currencyCode)
  if (billedMinor === null || billedMinor < 0) {
    return {
      valid: false,
      error: `Enter a valid issued statement amount in ${currencyCode}.`,
      billedMinor: null,
      minimumMinor: null,
    }
  }

  let minimumMinor: number | null = null
  if (minimumDueMajor.trim() !== "") {
    minimumMinor = parseMajorAmountToMinor(minimumDueMajor, currencyCode)
    if (minimumMinor === null || minimumMinor < 0) {
      return {
        valid: false,
        error: `Enter a valid minimum due amount in ${currencyCode}.`,
        billedMinor,
        minimumMinor: null,
      }
    }
    if (minimumMinor > billedMinor) {
      return {
        valid: false,
        error: "Minimum due cannot exceed the issued statement amount.",
        billedMinor,
        minimumMinor,
      }
    }
  }

  return {
    valid: true,
    error: "",
    billedMinor,
    minimumMinor,
  }
}
