import type {
  AccountFilterOption,
  SavingsMode,
  TransactionListItem,
  TransactionType,
} from "@/types/transaction"
import { getAmortizationMeta } from "@/types/transaction"
import {
  MAX_TRANSACTION_NOTES_VISIBLE_LENGTH,
  normalizeAndValidateTransactionNotes,
} from "@/features/transactions/utils/noteMarkdown"
import { isValidIsoDate } from "@/features/transactions/utils/periodAndFilters"
import {
  formatMinorCurrency,
  getCurrencyMinorExponent,
} from "@/features/transactions/utils/presentation"

export { getCurrencyMinorExponent, MAX_TRANSACTION_NOTES_VISIBLE_LENGTH }

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type TransactionModalMode = "create" | "edit" | "clone"

export type TransactionGoalContext = {
  goalPublicId: string
  goalName: string
  categoryId: number
  targetCurrency: string
  remainingMinor: number
  startDate: string
  endDate: string | null
  defaultSavingsMode?: SavingsMode
}

export type FormState = {
  type: TransactionType
  payee: string
  notes: string
  amountMajor: string
  dateValue: string
  timeValue: string
  accountId: string
  categoryId: string
  savingsMode: SavingsMode
  destinationAccountId: string
  countTowardNextMonth: boolean
  amortizeMonths: string
}

export type FormErrors = {
  amount?: string
  account_id?: string
  category_id?: string
  date?: string
  time?: string
  amortize_months?: string
  destination_account_id?: string
  notes?: string
}

export type TransactionEditConstraints = {
  isMirrorLeg: boolean
  isInternalTransfer: boolean
  isExternalTransfer: boolean
  isAmortizedSlice: boolean
  areCoreFinancialFieldsLocked: boolean
  lockReason: string | null
}

/** Sentinel for outbound savings to an external payee (not another PocketPal account). */
export const EXTERNAL_TRANSFER_DESTINATION_VALUE = "__external__"

const MAX_SAFE_MAJOR_VALUE = 1_000_000_000

// ---------------------------------------------------------------------------
// Currency minor/major conversion helpers
// ---------------------------------------------------------------------------

export const sanitizeDecimalAmountInput = (
  rawValue: string,
  currency = "INR",
): string => {
  const maxDecimals = getCurrencyMinorExponent(currency)
  const digitsAndDots = rawValue.replace(/[^0-9.]/g, "")
  if (maxDecimals === 0) {
    return digitsAndDots.replace(/\./g, "")
  }

  const firstDotIndex = digitsAndDots.indexOf(".")
  if (firstDotIndex === -1) {
    return digitsAndDots
  }

  const integerPart = digitsAndDots.slice(0, firstDotIndex)
  const fractionalPart = digitsAndDots
    .slice(firstDotIndex + 1)
    .replace(/\./g, "")
    .slice(0, maxDecimals)

  return `${integerPart || "0"}.${fractionalPart}`
}

const ALLOWED_DECIMAL_NAVIGATION_KEYS = new Set([
  "Backspace",
  "Delete",
  "Tab",
  "Escape",
  "Enter",
  "ArrowLeft",
  "ArrowRight",
  "ArrowUp",
  "ArrowDown",
  "Home",
  "End",
])

export const isAllowedDecimalAmountKey = (
  key: string,
  options: { ctrlKey?: boolean; metaKey?: boolean; altKey?: boolean; currency?: string } = {},
): boolean => {
  if (options.ctrlKey || options.metaKey || options.altKey) return true
  if (ALLOWED_DECIMAL_NAVIGATION_KEYS.has(key)) return true
  if (key.length > 1) return true
  if (/^[0-9]$/.test(key)) return true
  if (key === ".") {
    return getCurrencyMinorExponent(options.currency || "INR") > 0
  }
  return false
}

export const parseMajorAmountToMinor = (
  rawAmount: string,
  currency = "INR",
): number | null => {
  const exponent = getCurrencyMinorExponent(currency)
  const normalized = rawAmount.trim().replace(/,/g, "")
  if (!normalized) return null
  const regex =
    exponent === 0 ? /^\d+$/ : new RegExp(`^\\d+(\\.\\d{1,${exponent}})?$`)
  if (!regex.test(normalized)) return null
  const parsed = Number(normalized)
  if (!Number.isFinite(parsed) || parsed <= 0 || parsed > MAX_SAFE_MAJOR_VALUE) return null
  return Math.round(parsed * 10 ** exponent)
}

export const formatMinorToMajorString = (minor: number, currency = "INR"): string => {
  const exponent = getCurrencyMinorExponent(currency)
  if (!Number.isFinite(minor)) return ""
  if (exponent === 0) return String(Math.round(minor))
  return (minor / 10 ** exponent).toFixed(exponent)
}

// ---------------------------------------------------------------------------
// Edit constraints & linked record classifiers
// ---------------------------------------------------------------------------

export const getTransactionEditConstraints = (
  transaction: TransactionListItem,
): TransactionEditConstraints => {
  const metadata = transaction.metadata
  const hasMetadata =
    metadata != null && typeof metadata === "object" && !Array.isArray(metadata)

  const isRepaymentLeg =
    transaction.type === "transfer" ||
    (hasMetadata && metadata.transfer_kind === "credit_card_repayment")

  const isMirrorLeg = !isRepaymentLeg && hasMetadata && metadata.transfer_leg === "mirror"

  const isInternalTransfer =
    isRepaymentLeg ||
    (!isMirrorLeg &&
      hasMetadata &&
      metadata.savings_mode === "transfer" &&
      metadata.destination_account_id != null)

  const isExternalTransfer =
    !isRepaymentLeg &&
    !isMirrorLeg &&
    !isInternalTransfer &&
    hasMetadata &&
    metadata.savings_mode === "transfer" &&
    metadata.destination_account_id == null

  const amortizationMeta = getAmortizationMeta(metadata)
  const isAmortizedSlice = amortizationMeta != null

  const areCoreFinancialFieldsLocked =
    isMirrorLeg || isInternalTransfer || isAmortizedSlice || isRepaymentLeg

  let lockReason: string | null = null
  if (isRepaymentLeg) {
    lockReason =
      "Amount, type, account, and category cannot be changed on a credit-card repayment. Delete the repayment to reverse both accounts safely."
  } else if (isMirrorLeg) {
    lockReason =
      "This is the mirror leg of an internal transfer. Edit the primary transaction instead."
  } else if (isInternalTransfer) {
    lockReason =
      "Amount, type, account, and category cannot be changed on an internal transfer. Only title, notes, and date/time can be updated."
  } else if (isAmortizedSlice) {
    lockReason =
      "Amount, type, account, category, and spread duration cannot be changed on a spread expense slice."
  }

  return {
    isMirrorLeg,
    isInternalTransfer,
    isExternalTransfer,
    isAmortizedSlice,
    areCoreFinancialFieldsLocked,
    lockReason,
  }
}

export const hasLinkedDeletionEffects = (
  transaction: TransactionListItem | null | undefined,
): boolean => {
  if (!transaction) return false
  if (transaction.type === "transfer") return true
  const metadata = transaction.metadata
  if (metadata && typeof metadata === "object" && !Array.isArray(metadata)) {
    if (
      metadata.transfer_group_id != null ||
      (metadata.savings_mode === "transfer" &&
        (metadata.transfer_leg === "mirror" || metadata.destination_account_id != null))
    ) {
      return true
    }
  }
  return getAmortizationMeta(metadata) != null
}

export const getTransferAccountRelationLabel = (
  transaction: TransactionListItem,
  accountOptions: AccountFilterOption[] = [],
): { label: string; value: string } | null => {
  const metadata = transaction.metadata
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) return null
  if (transaction.type === "transfer" || metadata.transfer_kind === "credit_card_repayment") {
    const isInflow =
      metadata.transfer_role === "repayment_inflow" || metadata.transfer_leg === "mirror"
    if (isInflow) {
      const src = accountOptions.find(
        (a) => Number(a.account_id) === Number(metadata.source_account_id),
      )
      return {
        label: "Paid from",
        value: src?.name || (metadata.source_account_id != null ? `Account #${String(metadata.source_account_id)}` : "Funding account"),
      }
    }
    const dst = accountOptions.find(
      (a) => Number(a.account_id) === Number(metadata.destination_account_id),
    )
    return {
      label: "Card settled",
      value: dst?.name || (metadata.destination_account_id != null ? `Account #${String(metadata.destination_account_id)}` : "Credit card"),
    }
  }
  if (metadata.savings_mode !== "transfer") return null

  if (metadata.transfer_leg === "mirror") {
    const sourceAccountId = metadata.source_account_id
    const sourceAccount =
      sourceAccountId != null
        ? accountOptions.find((a) => Number(a.account_id) === Number(sourceAccountId))
        : undefined
    return {
      label: "From account",
      value: sourceAccount?.name || "Primary PocketPal account",
    }
  }

  if (metadata.destination_account_id != null) {
    const destAccount = accountOptions.find(
      (a) => Number(a.account_id) === Number(metadata.destination_account_id),
    )
    return {
      label: "To account",
      value: destAccount?.name || `Account #${String(metadata.destination_account_id)}`,
    }
  }

  return {
    label: "To account",
    value: "External / elsewhere",
  }
}

// ---------------------------------------------------------------------------
// Date/time helpers
// ---------------------------------------------------------------------------

const toDateString = (value: Date): string => {
  const y = value.getFullYear()
  const m = String(value.getMonth() + 1).padStart(2, "0")
  const d = String(value.getDate()).padStart(2, "0")
  return `${y}-${m}-${d}`
}

const toTimeString = (value: Date): string => {
  const hh = String(value.getHours()).padStart(2, "0")
  const mm = String(value.getMinutes()).padStart(2, "0")
  return `${hh}:${mm}`
}

export const buildAccountingDate = (dateValue: string, on: boolean): string | null => {
  if (!on || !dateValue || !isValidIsoDate(dateValue)) return null
  const parsed = new Date(`${dateValue}T00:00`)
  if (Number.isNaN(parsed.getTime())) return null
  return toDateString(new Date(parsed.getFullYear(), parsed.getMonth() + 1, 1))
}

export const isNextMonthAttribution = (
  accountingDate: string | null,
  timestamp: string,
): boolean => {
  if (!accountingDate) return false
  const accounting = new Date(`${accountingDate.slice(0, 10)}T00:00`)
  const transaction = new Date(timestamp)
  if (Number.isNaN(accounting.getTime()) || Number.isNaN(transaction.getTime())) return false
  const expected = new Date(transaction.getFullYear(), transaction.getMonth() + 1, 1)
  return (
    accounting.getFullYear() === expected.getFullYear() &&
    accounting.getMonth() === expected.getMonth()
  )
}

export const buildTimestampIso = (dateValue: string, timeValue: string): string | null => {
  if (!dateValue || !isValidIsoDate(dateValue)) return null
  const normalizedTime = timeValue || "00:00"
  const timestamp = new Date(`${dateValue}T${normalizedTime}`)
  if (Number.isNaN(timestamp.getTime())) return null
  return timestamp.toISOString()
}

// ---------------------------------------------------------------------------
// Amortization preview
// ---------------------------------------------------------------------------

export const computeAmortizationPreview = (
  amountMajor: string,
  dateValue: string,
  months: number,
  currencyCode: string,
): { perMonthMajor: string; perMonthFormatted: string; startLabel: string; endLabel: string } | null => {
  if (!Number.isInteger(months) || months < 2 || months > 24) return null
  const resolvedCurrency = currencyCode || "INR"
  const totalMinor = parseMajorAmountToMinor(amountMajor, resolvedCurrency)
  if (totalMinor === null || !dateValue || !isValidIsoDate(dateValue)) return null

  const exponent = getCurrencyMinorExponent(resolvedCurrency)
  const divisor = 10 ** exponent
  const perMonthMinor = Math.round(totalMinor / months)
  const perMonthMajor = (perMonthMinor / divisor).toFixed(exponent)
  const perMonthFormatted = formatMinorCurrency(perMonthMinor, resolvedCurrency)

  const start = new Date(`${dateValue}T00:00`)
  if (Number.isNaN(start.getTime())) return null

  const startLabel = new Date(start.getFullYear(), start.getMonth(), 1).toLocaleDateString(
    undefined,
    { month: "short", year: "numeric" },
  )
  const endLabel = new Date(
    start.getFullYear(),
    start.getMonth() + months - 1,
    1,
  ).toLocaleDateString(undefined, { month: "short", year: "numeric" })

  return { perMonthMajor, perMonthFormatted, startLabel, endLabel }
}

// ---------------------------------------------------------------------------
// Form validation
// ---------------------------------------------------------------------------

export const validateTransactionDetailsStep = (
  form: FormState,
  constraints: TransactionEditConstraints,
  currencyCode = "INR",
  mode: TransactionModalMode = "create",
): FormErrors => {
  const errors: FormErrors = {}
  const resolvedCurrency = currencyCode || "INR"

  if (!constraints.areCoreFinancialFieldsLocked) {
    const amountMinor = parseMajorAmountToMinor(form.amountMajor, resolvedCurrency)
    if (amountMinor === null) {
      const exponent = getCurrencyMinorExponent(resolvedCurrency)
      errors.amount =
        exponent === 0
          ? `Enter a positive whole-number amount in ${resolvedCurrency}`
          : `Enter a positive amount (up to ${exponent} decimal places)`
    }
  }

  if (!form.accountId) {
    errors.account_id = "Select an account"
  }

    if (!form.categoryId && form.type !== "transfer") {
      errors.category_id = "Select a category"
    }

  if (!form.dateValue || !isValidIsoDate(form.dateValue)) {
    errors.date = "Enter a valid date"
  }

  if (!form.timeValue || !/^\d{2}:\d{2}$/.test(form.timeValue)) {
    errors.time = "Enter a valid time"
  }

  if (form.type === "expense" && mode !== "edit") {
    const parsedMonths = Number(form.amortizeMonths)
    if (
      !form.amortizeMonths.trim() ||
      !Number.isInteger(parsedMonths) ||
      parsedMonths < 1 ||
      parsedMonths > 24
    ) {
      errors.amortize_months = "Spread duration must be an integer between 1 and 24 months"
    }
  }

  if (
    form.type === "savings" &&
    form.savingsMode === "transfer" &&
    !constraints.isInternalTransfer &&
    mode !== "edit"
  ) {
    if (!form.destinationAccountId) {
      errors.destination_account_id = "Select a destination account"
    } else if (
      form.destinationAccountId !== EXTERNAL_TRANSFER_DESTINATION_VALUE &&
      form.destinationAccountId === form.accountId
    ) {
      errors.destination_account_id = "Destination account must differ from source account"
    }
  }

  const notesCheck = normalizeAndValidateTransactionNotes(form.notes)
  if (notesCheck.error) {
    errors.notes = notesCheck.error
  }

  return errors
}

// ---------------------------------------------------------------------------
// Mutation payload builder
// ---------------------------------------------------------------------------

export const buildTransactionMutationPayload = (
  form: FormState,
  mode: TransactionModalMode,
  initialTransaction: TransactionListItem | null,
  selectedCurrencyCode: string,
): Record<string, unknown> => {
  const description = form.payee.trim()
  const timestampIso = buildTimestampIso(form.dateValue, form.timeValue)
  const source = mode === "edit" ? (initialTransaction?.source ?? "manual") : "manual"
  const resolvedCurrency = selectedCurrencyCode || initialTransaction?.currency || "INR"
  const isExternalTransferDestination =
    form.destinationAccountId === EXTERNAL_TRANSFER_DESTINATION_VALUE

  const normalizedNextNotes = normalizeAndValidateTransactionNotes(form.notes).canonical

  if (mode === "edit" && initialTransaction) {
    const constraints = getTransactionEditConstraints(initialTransaction)
    const normalizedInitialNotes = normalizeAndValidateTransactionNotes(
      initialTransaction.notes ?? "",
    ).canonical

    const payload: Record<string, unknown> = {
      description,
      source,
      ...(timestampIso ? { timestamp: timestampIso } : {}),
      // Partial-update rule: omit `notes` unless changed; explicitly pass `null` when cleared.
      ...(normalizedNextNotes !== normalizedInitialNotes ? { notes: normalizedNextNotes } : {}),
    }

    if (!constraints.areCoreFinancialFieldsLocked) {
      const amountMinor = parseMajorAmountToMinor(form.amountMajor, resolvedCurrency)
      if (amountMinor !== null) {
        payload.amount_minor = amountMinor
        payload.currency = selectedCurrencyCode || undefined
      }
      payload.type = form.type
      payload.account_id = Number(form.accountId) || undefined
      payload.category_id = Number(form.categoryId) || undefined
      payload.accounting_date =
        form.type === "income"
          ? buildAccountingDate(form.dateValue, form.countTowardNextMonth)
          : null
    }

    // Never send savings_mode, destination_account_id, or amortization_months on PATCH
    return payload
  }

  // POST (create or clone)
  const amountMinor = parseMajorAmountToMinor(form.amountMajor, resolvedCurrency)
  const amortizeMonthsCount = Number(form.amortizeMonths) || 1
  const isAmortized = form.type === "expense" && amortizeMonthsCount > 1

  return {
    account_id: Number(form.accountId),
    category_id: Number(form.categoryId),
    amount_minor: amountMinor ?? 0,
    currency: selectedCurrencyCode || undefined,
    type: form.type,
    source,
    description,
    ...(normalizedNextNotes != null ? { notes: normalizedNextNotes } : {}),
    accounting_date: buildAccountingDate(
      form.dateValue,
      form.type === "income" && form.countTowardNextMonth,
    ),
    ...(isAmortized ? { amortization_months: amortizeMonthsCount } : {}),
    ...(timestampIso ? { timestamp: timestampIso } : {}),
    ...(form.type === "savings"
      ? {
          savings_mode: form.savingsMode,
          ...(form.savingsMode === "transfer" &&
          !isExternalTransferDestination &&
          form.destinationAccountId
            ? { destination_account_id: Number(form.destinationAccountId) }
            : {}),
        }
      : {}),
  }
}

// ---------------------------------------------------------------------------
// Review summary
// ---------------------------------------------------------------------------

export const describeReviewFinancialEffects = (
  form: FormState,
  constraints: TransactionEditConstraints,
  selectedAccount: AccountFilterOption | undefined,
  selectedDestAccount: AccountFilterOption | undefined,
  currencyCode: string,
  mode: TransactionModalMode,
): string => {
  const accountName = selectedAccount?.name || "selected account"
  const resolvedCurrency = currencyCode || "INR"
  const amountMinor = parseMajorAmountToMinor(form.amountMajor, resolvedCurrency)
  const amountDisplay =
    amountMinor != null
      ? formatMinorCurrency(amountMinor, resolvedCurrency)
      : "the entered amount"

  if (mode === "edit" && constraints.isMirrorLeg) {
    return "This is a mirror transfer leg. Direct editing is blocked — update the primary transfer transaction instead."
  }

  if (mode === "edit" && constraints.isInternalTransfer) {
    return `Saves updated description, notes, and date/time on this internal transfer. Amount, type, source account, category, and destination remain locked to keep both account balances synchronized.`
  }

  if (mode === "edit" && constraints.isAmortizedSlice) {
    return `Saves updated description, notes, and date/time on this spread expense slice. Amount, account, category, type, and spread months remain locked across the spread schedule.`
  }

  if (form.type === "expense") {
    const amortizeMonthsCount = Number(form.amortizeMonths) || 1
    const isCreditCard = selectedAccount?.type === "credit_card"
    if (amortizeMonthsCount > 1 && mode !== "edit") {
      return `The full ${amountDisplay} ${isCreditCard ? `increases "${accountName}" debt` : `leaves "${accountName}"`} immediately. For monthly budgets, the expense is spread evenly across ${amortizeMonthsCount} monthly slices.`
    }
    if (mode === "edit") {
      return `${amountDisplay} on "${accountName}" will recalculate the account balance delta atomically if the amount, type, or account changed.`
    }
    if (isCreditCard) {
      return `${amountDisplay} increases outstanding debt on "${accountName}" and counts once as an expense without debiting any bank account.`
    }
    return `${amountDisplay} will be deducted from "${accountName}" as an expense.`
  }

  if (form.type === "income") {
    const nextAccountingDate = buildAccountingDate(form.dateValue, form.countTowardNextMonth)
    if (form.countTowardNextMonth && nextAccountingDate) {
      const nextMonthLabel = new Date(`${nextAccountingDate}T00:00`).toLocaleDateString(
        undefined,
        { month: "long", year: "numeric" },
      )
      return `${amountDisplay} will be added to "${accountName}" and counted toward ${nextMonthLabel}'s budget.`
    }
    return `${amountDisplay} will be added to "${accountName}" as income in the transaction month.`
  }

  if (form.type === "savings") {
    if (form.savingsMode === "transfer") {
      if (form.destinationAccountId === EXTERNAL_TRANSFER_DESTINATION_VALUE) {
        return `${amountDisplay} will be deducted from "${accountName}" as an external savings transfer (not counted as an expense).`
      }
      const destName = selectedDestAccount?.name || "the destination account"
      return `${amountDisplay} will move from "${accountName}" to "${destName}". Both account balances update together without counting as income or expense.`
    }
    return `${amountDisplay} will be allocated toward savings inside "${accountName}" without changing the account balance.`
  }

  return "Review the transaction details above before saving."
}

// ---------------------------------------------------------------------------
// Dirty check
// ---------------------------------------------------------------------------

export const isTransactionFormDirty = (
  initial: FormState,
  current: FormState,
): boolean => {
  const normalizeForDirty = (state: FormState): FormState => ({
    ...state,
    notes: normalizeAndValidateTransactionNotes(state.notes).canonical ?? "",
  })
  return JSON.stringify(normalizeForDirty(initial)) !== JSON.stringify(normalizeForDirty(current))
}

// ---------------------------------------------------------------------------
// Initial form state builder
// ---------------------------------------------------------------------------

export const toMajorAmountString = (minor: number | string, currency = "INR"): string => {
  const normalizedMinor = typeof minor === "number" ? minor : Number(minor)
  if (!Number.isFinite(normalizedMinor)) return ""
  return formatMinorToMajorString(normalizedMinor, currency)
}

const parseSavingsFormFields = (
  initialTransaction: TransactionListItem | null,
): { savingsMode: SavingsMode; destinationAccountId: string } => {
  const metadata = initialTransaction?.metadata
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) {
    return { savingsMode: "allocate", destinationAccountId: "" }
  }
  const savingsMode: SavingsMode =
    metadata.savings_mode === "transfer" ? "transfer" : "allocate"
  const destinationAccountId =
    metadata.destination_account_id != null
      ? String(metadata.destination_account_id)
      : savingsMode === "transfer"
        ? EXTERNAL_TRANSFER_DESTINATION_VALUE
        : ""
  return { savingsMode, destinationAccountId }
}

export const buildInitialFormState = (
  mode: TransactionModalMode,
  initialTransaction: TransactionListItem | null,
  goalContext: TransactionGoalContext | null = null,
): FormState => {
  const now = new Date()

  if (mode === "create" && goalContext) {
    const initialSavingsMode: SavingsMode = goalContext.defaultSavingsMode ?? "allocate"
    return {
      type: "savings",
      payee: "",
      notes: "",
      amountMajor: "",
      dateValue: toDateString(now),
      timeValue: toTimeString(now),
      accountId: "",
      categoryId: String(goalContext.categoryId),
      savingsMode: initialSavingsMode,
      destinationAccountId:
        initialSavingsMode === "transfer" ? EXTERNAL_TRANSFER_DESTINATION_VALUE : "",
      countTowardNextMonth: false,
      amortizeMonths: "1",
    }
  }

  if (!initialTransaction || mode === "create") {
    return {
      type: "expense",
      payee: "",
      notes: "",
      amountMajor: "",
      dateValue: toDateString(now),
      timeValue: toTimeString(now),
      accountId: "",
      categoryId: "",
      savingsMode: "allocate",
      destinationAccountId: "",
      countTowardNextMonth: false,
      amortizeMonths: "1",
    }
  }

  const savingsFields = parseSavingsFormFields(initialTransaction)
  const parsedTimestamp = new Date(initialTransaction.timestamp)
  const hasValidTimestamp = !Number.isNaN(parsedTimestamp.getTime())
  const currency =
    initialTransaction.account?.currency_code || initialTransaction.currency || "INR"

  return {
    type: initialTransaction.type,
    payee: (initialTransaction.description ?? "").trim(),
    notes: initialTransaction.notes ?? "",
    amountMajor: toMajorAmountString(initialTransaction.amount_minor, currency),
    dateValue: hasValidTimestamp ? toDateString(parsedTimestamp) : toDateString(now),
    timeValue: hasValidTimestamp ? toTimeString(parsedTimestamp) : toTimeString(now),
    accountId: String(initialTransaction.account?.account_id ?? ""),
    categoryId: String(initialTransaction.category?.category_id ?? ""),
    savingsMode: savingsFields.savingsMode,
    destinationAccountId: savingsFields.destinationAccountId,
    countTowardNextMonth: isNextMonthAttribution(
      initialTransaction.accounting_date,
      initialTransaction.timestamp,
    ),
    amortizeMonths: "1",
  }
}
