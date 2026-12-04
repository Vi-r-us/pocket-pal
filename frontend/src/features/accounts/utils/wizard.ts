import type {
  AccountListItem,
  AccountType,
  UpsertAccountPayload,
} from "@/types/account"
import {
  formatMinorToDecimalInput,
  getAccountMinorExponent,
  parseDecimalToAccountMinor,
  toMinorNumber,
} from "./portfolio"

export type AccountModalMode = "create" | "edit"
export type AccountWizardStep = "details" | "financial" | "review"

export const ACCOUNT_WIZARD_STEPS: readonly AccountWizardStep[] = [
  "details",
  "financial",
  "review",
]

export const ACCOUNT_WIZARD_STEP_LABELS: Record<AccountWizardStep, string> = {
  details: "Account details",
  financial: "Financial setup",
  review: "Review & preferences",
}

export type AccountWizardFormState = {
  name: string
  type: AccountType
  currencyCode: string
  institutionName: string
  accountNumberLast4: string
  iconKey: string
  openingBalanceMajor: string
  displayOrder: string
  creditLimitMajor: string
  statementDay: string
  paymentDueDay: string
  notes: string
  includeInNetWorth: boolean
  isActive: boolean
}

export const buildInitialAccountWizardState = (
  mode: AccountModalMode,
  initialAccount: AccountListItem | null,
  defaultCurrencyCode = "INR",
  nextDisplayOrder = 0,
  defaultAccountType: AccountType = "bank",
): AccountWizardFormState => {
  if (mode === "edit" && initialAccount) {
    const currencyCode =
      initialAccount.currency_code?.trim().toUpperCase() || "INR"
    const minorUnit = getAccountMinorExponent(currencyCode, initialAccount)

    return {
      name: initialAccount.name,
      type: initialAccount.type,
      currencyCode,
      institutionName: initialAccount.institution_name ?? "",
      accountNumberLast4: initialAccount.account_number_last4 ?? "",
      iconKey: initialAccount.icon_key ?? "",
      openingBalanceMajor: formatMinorToDecimalInput(
        initialAccount.opening_balance_minor,
        minorUnit,
      ),
      displayOrder: String(initialAccount.display_order ?? 0),
      creditLimitMajor:
        initialAccount.credit_limit_minor != null &&
        initialAccount.credit_limit_minor !== ""
          ? formatMinorToDecimalInput(initialAccount.credit_limit_minor, minorUnit)
          : "",
      statementDay:
        initialAccount.statement_day != null
          ? String(initialAccount.statement_day)
          : "",
      paymentDueDay:
        initialAccount.payment_due_day != null
          ? String(initialAccount.payment_due_day)
          : "",
      notes: initialAccount.notes ?? "",
      includeInNetWorth: initialAccount.include_in_net_worth ?? true,
      isActive: initialAccount.is_active,
    }
  }

  const normalizedDefaultCurrency =
    defaultCurrencyCode.trim().toUpperCase() || "INR"
  const defaultMinorUnit = getAccountMinorExponent(normalizedDefaultCurrency)

  return {
    name: "",
    type: defaultAccountType,
    currencyCode: normalizedDefaultCurrency,
    institutionName: "",
    accountNumberLast4: "",
    iconKey: "",
    openingBalanceMajor: formatMinorToDecimalInput(0, defaultMinorUnit),
    displayOrder: String(Math.max(0, Math.trunc(nextDisplayOrder) || 0)),
    creditLimitMajor: "",
    statementDay: "",
    paymentDueDay: "",
    notes: "",
    includeInNetWorth: true,
    isActive: true,
  }
}

export const isAccountWizardDirty = (
  current: AccountWizardFormState,
  initial: AccountWizardFormState,
): boolean => JSON.stringify(current) !== JSON.stringify(initial)

const parseOptionalDay = (raw: string): number | null | "invalid" => {
  const trimmed = raw.trim()
  if (!trimmed) return null
  if (!/^\d+$/.test(trimmed)) return "invalid"
  const parsed = Number(trimmed)
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 31) return "invalid"
  return parsed
}

export const validateAccountWizardStep = (
  step: AccountWizardStep,
  state: AccountWizardFormState,
  minorUnit: number,
): string | null => {
  if (step === "details") {
    const trimmedName = state.name.trim()
    if (!trimmedName) {
      return "Account name is required."
    }
    if (trimmedName.length > 120) {
      return "Account name must be at most 120 characters."
    }
    const currencyCode = state.currencyCode.trim().toUpperCase()
    if (!/^[A-Z]{3}$/.test(currencyCode)) {
      return "Choose a valid 3-letter currency code."
    }
    if (state.institutionName.trim().length > 120) {
      return "Institution name must be at most 120 characters."
    }
    const last4 = state.accountNumberLast4.trim()
    if (last4 && !/^\d{4}$/.test(last4)) {
      return "Account number last 4 must be exactly 4 digits."
    }
    return null
  }

  if (step === "financial") {
    const openingMinor = parseDecimalToAccountMinor(
      state.openingBalanceMajor,
      minorUnit,
      { allowNegative: true },
    )
    if (openingMinor === null) {
      return minorUnit <= 0
        ? "Enter a whole-number opening balance (zero-decimal currency)."
        : `Enter a valid opening balance with up to ${minorUnit} decimal places.`
    }

    const orderTrimmed = state.displayOrder.trim()
    if (!/^\d+$/.test(orderTrimmed)) {
      return "Display order must be a whole number of 0 or greater."
    }

    if (state.type === "credit_card") {
      if (state.creditLimitMajor.trim()) {
        const creditLimitMinor = parseDecimalToAccountMinor(
          state.creditLimitMajor,
          minorUnit,
          { allowNegative: false },
        )
        if (creditLimitMinor === null) {
          return minorUnit <= 0
            ? "Credit limit must be a non-negative whole number."
            : `Credit limit must be non-negative with up to ${minorUnit} decimal places.`
        }
      }

      if (parseOptionalDay(state.statementDay) === "invalid") {
        return "Statement closing day must be between 1 and 31."
      }
      if (parseOptionalDay(state.paymentDueDay) === "invalid") {
        return "Payment due day must be between 1 and 31."
      }
    }
    return null
  }

  const detailsErr = validateAccountWizardStep("details", state, minorUnit)
  if (detailsErr) return detailsErr
  const financialErr = validateAccountWizardStep("financial", state, minorUnit)
  if (financialErr) return financialErr

  if (state.notes.trim().length > 1000) {
    return "Notes must be at most 1000 characters."
  }
  return null
}

export type OpeningBalanceShiftPreview = {
  oldOpeningMinor: number
  newOpeningMinor: number
  openingDeltaMinor: number
  currentBalanceMinor: number
  projectedBalanceMinor: number
  hasShift: boolean
}

export const computeOpeningBalanceShiftPreview = (
  mode: AccountModalMode,
  initialAccount: AccountListItem | null,
  state: AccountWizardFormState,
  minorUnit: number,
): OpeningBalanceShiftPreview | null => {
  if (mode !== "edit" || !initialAccount) return null
  const parsedOpening = parseDecimalToAccountMinor(
    state.openingBalanceMajor,
    minorUnit,
    { allowNegative: true },
  )
  if (parsedOpening === null) return null

  const oldOpeningMinor = toMinorNumber(initialAccount.opening_balance_minor)
  const currentBalanceMinor = toMinorNumber(initialAccount.balance_minor)
  const openingDeltaMinor = parsedOpening - oldOpeningMinor

  return {
    oldOpeningMinor,
    newOpeningMinor: parsedOpening,
    openingDeltaMinor,
    currentBalanceMinor,
    projectedBalanceMinor: currentBalanceMinor + openingDeltaMinor,
    hasShift: openingDeltaMinor !== 0,
  }
}

export const buildAccountUpsertPayload = (
  mode: AccountModalMode,
  state: AccountWizardFormState,
  minorUnit: number,
): UpsertAccountPayload => {
  const openingBalanceMinor =
    parseDecimalToAccountMinor(state.openingBalanceMajor, minorUnit, {
      allowNegative: true,
    }) ?? 0
  const displayOrder = Number(state.displayOrder.trim()) || 0
  const institutionName = state.institutionName.trim()
  const accountNumberLast4 = state.accountNumberLast4.trim()
  const notes = state.notes.trim()
  const iconKey = state.iconKey.trim()

  const isCreditCard = state.type === "credit_card"
  const creditLimitMinor =
    isCreditCard && state.creditLimitMajor.trim()
      ? parseDecimalToAccountMinor(state.creditLimitMajor, minorUnit, {
          allowNegative: false,
        })
      : null
  const statementDayRaw = isCreditCard ? parseOptionalDay(state.statementDay) : null
  const paymentDueDayRaw = isCreditCard ? parseOptionalDay(state.paymentDueDay) : null
  const statementDay =
    typeof statementDayRaw === "number" ? statementDayRaw : null
  const paymentDueDay =
    typeof paymentDueDayRaw === "number" ? paymentDueDayRaw : null

  if (mode === "edit") {
    return {
      name: state.name.trim(),
      type: state.type,
      currency_code: state.currencyCode.trim().toUpperCase(),
      opening_balance_minor: openingBalanceMinor,
      include_in_net_worth: state.includeInNetWorth,
      display_order: displayOrder,
      is_active: state.isActive,
      institution_name: institutionName || "",
      account_number_last4: accountNumberLast4 || "",
      notes,
      icon_key: iconKey || "",
      ...(isCreditCard
        ? {
            ...(creditLimitMinor !== null
              ? { credit_limit_minor: creditLimitMinor }
              : {}),
            statement_day: statementDay,
            payment_due_day: paymentDueDay,
          }
        : {}),
    }
  }

  return {
    name: state.name.trim(),
    type: state.type,
    currency_code: state.currencyCode.trim().toUpperCase(),
    opening_balance_minor: openingBalanceMinor,
    include_in_net_worth: state.includeInNetWorth,
    display_order: displayOrder,
    is_active: state.isActive,
    ...(institutionName ? { institution_name: institutionName } : {}),
    ...(accountNumberLast4 ? { account_number_last4: accountNumberLast4 } : {}),
    ...(notes ? { notes } : {}),
    ...(iconKey ? { icon_key: iconKey } : {}),
    ...(isCreditCard && creditLimitMinor !== null
      ? { credit_limit_minor: creditLimitMinor }
      : {}),
    ...(isCreditCard && statementDay !== null
      ? { statement_day: statementDay }
      : {}),
    ...(isCreditCard && paymentDueDay !== null
      ? { payment_due_day: paymentDueDay }
      : {}),
  }
}
