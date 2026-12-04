import { parseMajorAmountToMinor } from "@/features/transactions/utils/transactionForm"
import type { AccountListItem } from "@/types/account"
import { getAmortizationMeta, type TransactionListItem } from "@/types/transaction"
import { toMinorNumber } from "./portfolio"

export type CardActivityFilter = "all" | "purchases" | "refunds" | "repayments"

export type CardMovementKind = "purchase" | "refund" | "repayment" | "other"

export type RepaymentPreview = {
  sourceBeforeMinor: number
  sourceAfterMinor: number
  cardDebtBeforeMinor: number
  cardDebtAfterMinor: number
  resultingCardBalanceMinor: number
  resultingOverpaymentMinor: number
  availableCreditBeforeMinor: number | null
  availableCreditAfterMinor: number | null
  isOverpayment: boolean
  netWorthUnchanged: boolean
  expenseAddedMinor: number
}

export const generateIdempotencyKey = (prefix = "cc"): string => {
  if (typeof globalThis.crypto?.randomUUID === "function") {
    return `${prefix}-${globalThis.crypto.randomUUID()}`
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}

export const getCardLedgerBalances = (account: AccountListItem | null | undefined) => {
  const balanceMinor = toMinorNumber(account?.balance_minor)
  const outstandingDebtMinor =
    account?.outstanding_debt_minor != null
      ? Number(account.outstanding_debt_minor)
      : Math.max(0, -balanceMinor)
  const overpaymentCreditMinor =
    account?.overpayment_credit_minor != null
      ? Number(account.overpayment_credit_minor)
      : Math.max(0, balanceMinor)
  const limitMinor =
    account?.credit_limit_minor != null && Number(account.credit_limit_minor) > 0
      ? Number(account.credit_limit_minor)
      : null
  const availableCreditMinor =
    account?.available_credit_minor !== undefined
      ? account.available_credit_minor
      : limitMinor !== null
        ? Math.max(0, limitMinor + balanceMinor)
        : null
  const utilizationPct =
    account?.utilization_pct !== undefined
      ? account.utilization_pct
      : limitMinor !== null && limitMinor > 0
        ? Number(Math.max(0, (outstandingDebtMinor / limitMinor) * 100).toFixed(2))
        : null

  return {
    balanceMinor,
    outstandingDebtMinor,
    overpaymentCreditMinor,
    limitMinor,
    availableCreditMinor,
    utilizationPct,
    isOverLimit: limitMinor !== null ? outstandingDebtMinor > limitMinor : false,
  }
}

export const getEligibleFundingAccounts = (
  accounts: readonly AccountListItem[],
  card: AccountListItem | null | undefined,
): AccountListItem[] => {
  if (!card) return []
  const cardCurrency = card.currency_code?.trim().toUpperCase()
  return accounts.filter(
    (item) =>
      item.is_active &&
      item.account_id !== card.account_id &&
      (item.type === "bank" || item.type === "savings") &&
      item.currency_code?.trim().toUpperCase() === cardCurrency,
  )
}

export const computeRepaymentPreview = ({
  sourceAccount,
  cardAccount,
  amountMinor,
}: {
  sourceAccount: AccountListItem | null | undefined
  cardAccount: AccountListItem | null | undefined
  amountMinor: number
}): RepaymentPreview | null => {
  if (!sourceAccount || !cardAccount) return null
  const normalizedAmount = Number.isFinite(amountMinor) && amountMinor > 0 ? amountMinor : 0
  const sourceBeforeMinor = toMinorNumber(sourceAccount.balance_minor)
  const sourceAfterMinor = sourceBeforeMinor - normalizedAmount

  const cardBefore = getCardLedgerBalances(cardAccount)
  const resultingCardBalanceMinor = cardBefore.balanceMinor + normalizedAmount
  const cardDebtAfterMinor = Math.max(0, -resultingCardBalanceMinor)
  const resultingOverpaymentMinor = Math.max(0, resultingCardBalanceMinor)
  const availableCreditAfterMinor =
    cardBefore.limitMinor !== null
      ? Math.max(0, cardBefore.limitMinor + resultingCardBalanceMinor)
      : null

  return {
    sourceBeforeMinor,
    sourceAfterMinor,
    cardDebtBeforeMinor: cardBefore.outstandingDebtMinor,
    cardDebtAfterMinor,
    resultingCardBalanceMinor,
    resultingOverpaymentMinor,
    availableCreditBeforeMinor: cardBefore.availableCreditMinor,
    availableCreditAfterMinor,
    isOverpayment: normalizedAmount > cardBefore.outstandingDebtMinor,
    netWorthUnchanged: true,
    expenseAddedMinor: 0,
  }
}

export const validateRepaymentDraft = ({
  sourceAccount,
  cardAccount,
  amountMajor,
  allowOverpayment,
}: {
  sourceAccount: AccountListItem | null | undefined
  cardAccount: AccountListItem | null | undefined
  amountMajor: string
  allowOverpayment: boolean
}): { valid: boolean; amountMinor: number | null; error: string } => {
  if (!cardAccount || cardAccount.type !== "credit_card" || !cardAccount.is_active) {
    return { valid: false, amountMinor: null, error: "Choose an active credit-card account." }
  }
  if (
    !sourceAccount ||
    !sourceAccount.is_active ||
    (sourceAccount.type !== "bank" && sourceAccount.type !== "savings")
  ) {
    return {
      valid: false,
      amountMinor: null,
      error: "Choose an active bank or savings funding account.",
    }
  }
  if (sourceAccount.account_id === cardAccount.account_id) {
    return {
      valid: false,
      amountMinor: null,
      error: "Funding account must differ from the credit card.",
    }
  }
  if (sourceAccount.currency_code.toUpperCase() !== cardAccount.currency_code.toUpperCase()) {
    return {
      valid: false,
      amountMinor: null,
      error: "Funding account and credit card must share the same currency.",
    }
  }

  const amountMinor = parseMajorAmountToMinor(amountMajor, cardAccount.currency_code)
  if (amountMinor === null || amountMinor <= 0) {
    return {
      valid: false,
      amountMinor: null,
      error: `Enter a positive amount in ${cardAccount.currency_code}.`,
    }
  }

  const sourceBalanceMinor = toMinorNumber(sourceAccount.balance_minor)
  if (amountMinor > sourceBalanceMinor) {
    return {
      valid: false,
      amountMinor,
      error: `Insufficient funds in ${sourceAccount.name}. Available balance is lower than this payment.`,
    }
  }

  const { outstandingDebtMinor } = getCardLedgerBalances(cardAccount)
  if (!allowOverpayment) {
    if (outstandingDebtMinor <= 0) {
      return {
        valid: false,
        amountMinor,
        error: "This credit card has no outstanding debt. Confirm overpayment to add a credit balance.",
      }
    }
    if (amountMinor > outstandingDebtMinor) {
      return {
        valid: false,
        amountMinor,
        error: "Payment exceeds current card debt. Check intentional overpayment below to proceed.",
      }
    }
  }

  return { valid: true, amountMinor, error: "" }
}

export const classifyCardMovementKind = (tx: TransactionListItem): CardMovementKind => {
  const type = String(tx.type || "").toLowerCase()
  const metadata = tx.metadata
  if (type === "refund") return "refund"
  if (
    type === "transfer" ||
    metadata?.transfer_kind === "credit_card_repayment" ||
    (type === "savings" && metadata?.transfer_leg === "mirror")
  ) {
    return "repayment"
  }
  if (type === "expense") return "purchase"
  return "other"
}

export const filterCreditCardActivity = (
  transactions: readonly TransactionListItem[],
  filter: CardActivityFilter,
): TransactionListItem[] => {
  if (filter === "all") return [...transactions]
  return transactions.filter((tx) => {
    const kind = classifyCardMovementKind(tx)
    if (filter === "purchases") return kind === "purchase"
    if (filter === "refunds") return kind === "refund"
    if (filter === "repayments") return kind === "repayment"
    return true
  })
}

export const computeOriginalPurchaseRefundableMap = (
  transactions: readonly TransactionListItem[],
): Map<number, { alreadyRefundedMinor: number; remainingMinor: number; isAmortized: boolean }> => {
  const refundedTotals = new Map<number, number>()
  for (const tx of transactions) {
    if (String(tx.type || "").toLowerCase() !== "refund") continue
    const rawOriginalId = tx.metadata?.refund_of_transaction_id
    const originalId = Number(rawOriginalId)
    if (Number.isInteger(originalId) && originalId > 0) {
      refundedTotals.set(
        originalId,
        (refundedTotals.get(originalId) ?? 0) + Math.abs(toMinorNumber(tx.amount_minor)),
      )
    }
  }

  const result = new Map<
    number,
    { alreadyRefundedMinor: number; remainingMinor: number; isAmortized: boolean }
  >()
  for (const tx of transactions) {
    if (String(tx.type || "").toLowerCase() !== "expense") continue
    const alreadyRefundedMinor = refundedTotals.get(tx.transaction_id) ?? 0
    const purchaseMinor = Math.abs(toMinorNumber(tx.amount_minor))
    const isAmortized = getAmortizationMeta(tx.metadata) !== null
    result.set(tx.transaction_id, {
      alreadyRefundedMinor,
      remainingMinor: isAmortized ? 0 : Math.max(0, purchaseMinor - alreadyRefundedMinor),
      isAmortized,
    })
  }
  return result
}
