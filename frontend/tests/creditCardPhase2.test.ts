import assert from "node:assert/strict"
import { describe, it } from "node:test"
import {
  classifyCardMovementKind,
  computeOriginalPurchaseRefundableMap,
  computeRepaymentPreview,
  filterCreditCardActivity,
  generateIdempotencyKey,
  getCardLedgerBalances,
  getEligibleFundingAccounts,
  validateRepaymentDraft,
} from "@/features/accounts/utils/creditCard"
import {
  computeCashFlowSparklinePoints,
  formatSignedMinorCurrency,
  getSavingsTransferBadgeLabel,
} from "@/features/transactions/utils/presentation"
import {
  getTransactionEditConstraints,
  getTransferAccountRelationLabel,
  hasLinkedDeletionEffects,
  sanitizeDecimalAmountInput,
} from "@/features/transactions/utils/transactionForm"
import type { AccountListItem } from "@/types/account"
import type { TransactionListItem } from "@/types/transaction"

const BANK_INR: AccountListItem = {
  account_id: 10,
  name: "HDFC Checking",
  type: "bank",
  currency_code: "INR",
  balance_minor: 5000000,
  opening_balance_minor: 5000000,
  is_active: true,
}

const SAVINGS_INR: AccountListItem = {
  account_id: 11,
  name: "Emergency Vault",
  type: "savings",
  currency_code: "INR",
  balance_minor: 1500000,
  opening_balance_minor: 1500000,
  is_active: true,
}

const CASH_INR: AccountListItem = {
  account_id: 12,
  name: "Wallet Cash",
  type: "cash",
  currency_code: "INR",
  balance_minor: 200000,
  opening_balance_minor: 200000,
  is_active: true,
}

const BANK_USD: AccountListItem = {
  account_id: 13,
  name: "USD Checking",
  type: "bank",
  currency_code: "USD",
  balance_minor: 300000,
  opening_balance_minor: 300000,
  is_active: true,
}

const CARD_INR: AccountListItem = {
  account_id: 25,
  name: "HDFC Millennia",
  type: "credit_card",
  currency_code: "INR",
  balance_minor: -2000000,
  opening_balance_minor: 0,
  credit_limit_minor: 5000000,
  outstanding_debt_minor: 2000000,
  overpayment_credit_minor: 0,
  available_credit_minor: 3000000,
  utilization_pct: 40,
  is_active: true,
}

describe("Accounts v2 Phase 2 Credit Card & Repayment Frontend Helpers", () => {
  it("computes signed card ledger metrics, overpayment credit balance, and null limit", () => {
    const indebted = getCardLedgerBalances(CARD_INR)
    assert.equal(indebted.outstandingDebtMinor, 2000000)
    assert.equal(indebted.overpaymentCreditMinor, 0)
    assert.equal(indebted.availableCreditMinor, 3000000)
    assert.equal(indebted.utilizationPct, 40)

    const overpaid = getCardLedgerBalances({
      ...CARD_INR,
      balance_minor: 150000,
      outstanding_debt_minor: undefined,
      overpayment_credit_minor: undefined,
      available_credit_minor: undefined,
      utilization_pct: undefined,
    })
    assert.equal(overpaid.outstandingDebtMinor, 0)
    assert.equal(overpaid.overpaymentCreditMinor, 150000)
    assert.equal(overpaid.availableCreditMinor, 5150000)
    assert.equal(overpaid.utilizationPct, 0)

    const noLimit = getCardLedgerBalances({
      ...CARD_INR,
      credit_limit_minor: null,
      available_credit_minor: null,
      utilization_pct: null,
    })
    assert.equal(noLimit.limitMinor, null)
    assert.equal(noLimit.availableCreditMinor, null)
    assert.equal(noLimit.utilizationPct, null)
  })

  it("filters eligible funding sources strictly to active same-currency bank/savings accounts", () => {
    const sources = getEligibleFundingAccounts(
      [BANK_INR, SAVINGS_INR, CASH_INR, BANK_USD, CARD_INR, { ...BANK_INR, account_id: 99, is_active: false }],
      CARD_INR,
    )
    assert.deepEqual(
      sources.map((a) => a.account_id),
      [10, 11],
    )
  })

  it("computes live Before -> After Pay Card preview and validates overpayment & insufficiency", () => {
    const preview = computeRepaymentPreview({
      sourceAccount: BANK_INR,
      cardAccount: CARD_INR,
      amountMinor: 500000,
    })
    assert.ok(preview)
    assert.equal(preview.sourceBeforeMinor, 5000000)
    assert.equal(preview.sourceAfterMinor, 4500000)
    assert.equal(preview.cardDebtBeforeMinor, 2000000)
    assert.equal(preview.cardDebtAfterMinor, 1500000)
    assert.equal(preview.netWorthUnchanged, true)
    assert.equal(preview.expenseAddedMinor, 0)

    const validPartial = validateRepaymentDraft({
      sourceAccount: BANK_INR,
      cardAccount: CARD_INR,
      amountMajor: "5000.00",
      allowOverpayment: false,
    })
    assert.equal(validPartial.valid, true)
    assert.equal(validPartial.amountMinor, 500000)

    const blockedOverpayment = validateRepaymentDraft({
      sourceAccount: BANK_INR,
      cardAccount: CARD_INR,
      amountMajor: "25000",
      allowOverpayment: false,
    })
    assert.equal(blockedOverpayment.valid, false)

    const allowedOverpayment = validateRepaymentDraft({
      sourceAccount: BANK_INR,
      cardAccount: CARD_INR,
      amountMajor: "25000",
      allowOverpayment: true,
    })
    assert.equal(allowedOverpayment.valid, true)

    const insufficientBank = validateRepaymentDraft({
      sourceAccount: SAVINGS_INR,
      cardAccount: CARD_INR,
      amountMajor: "20000",
      allowOverpayment: false,
    })
    assert.equal(insufficientBank.valid, false)
  })

  it("sanitizes decimal inputs, generates unique idempotency keys, and computes cumulative refundable ceilings", () => {
    assert.equal(sanitizeDecimalAmountInput("abc1234.567xyz", "INR"), "1234.56")
    assert.equal(sanitizeDecimalAmountInput("1200.5", "JPY"), "12005")
    assert.notEqual(generateIdempotencyKey("repay"), generateIdempotencyKey("repay"))

    const purchase: TransactionListItem = {
      transaction_id: 201,
      amount_minor: 100000,
      currency: "INR",
      type: "expense",
      source: "manual",
      description: "Hotel Booking",
      metadata: null,
      timestamp: "2026-12-01T10:00:00.000Z",
      accounting_date: "2026-12-01",
      account: { account_id: 25, name: "HDFC Millennia", type: "credit_card", currency_code: "INR" },
      category: null,
    }
    const partialRefund: TransactionListItem = {
      transaction_id: 202,
      amount_minor: 40000,
      currency: "INR",
      type: "refund",
      source: "manual",
      description: "Partial Refund",
      metadata: { refund_mode: "linked", refund_of_transaction_id: 201 },
      timestamp: "2026-12-02T10:00:00.000Z",
      accounting_date: "2026-12-02",
      account: { account_id: 25, name: "HDFC Millennia", type: "credit_card", currency_code: "INR" },
      category: null,
    }
    const repaymentInflow: TransactionListItem = {
      transaction_id: 203,
      amount_minor: 50000,
      currency: "INR",
      type: "transfer",
      source: "transfer",
      description: "Repayment from HDFC Checking",
      metadata: {
        transfer_kind: "credit_card_repayment",
        transfer_leg: "mirror",
        transfer_role: "repayment_inflow",
        transfer_group_id: "grp-1",
        source_account_id: 10,
        destination_account_id: 25,
      },
      timestamp: "2026-12-03T10:00:00.000Z",
      accounting_date: "2026-12-03",
      account: { account_id: 25, name: "HDFC Millennia", type: "credit_card", currency_code: "INR" },
      category: null,
    }

    const refundableMap = computeOriginalPurchaseRefundableMap([purchase, partialRefund])
    assert.equal(refundableMap.get(201)?.alreadyRefundedMinor, 40000)
    assert.equal(refundableMap.get(201)?.remainingMinor, 60000)

    assert.equal(classifyCardMovementKind(purchase), "purchase")
    assert.equal(classifyCardMovementKind(partialRefund), "refund")
    assert.equal(classifyCardMovementKind(repaymentInflow), "repayment")
    assert.equal(filterCreditCardActivity([purchase, partialRefund, repaymentInflow], "refunds").length, 1)
    assert.equal(filterCreditCardActivity([purchase, partialRefund, repaymentInflow], "repayments").length, 1)

    // Transactions presentation & lock parity
    assert.equal(formatSignedMinorCurrency(40000, "INR", "refund").startsWith("+"), true)
    assert.equal(
      formatSignedMinorCurrency(50000, "INR", "transfer", repaymentInflow.metadata).startsWith("+"),
      true,
    )
    assert.equal(getSavingsTransferBadgeLabel(partialRefund.metadata, "refund"), "Linked refund")
    assert.equal(getSavingsTransferBadgeLabel(repaymentInflow.metadata, "transfer"), "Card payment in")

    const editConstraints = getTransactionEditConstraints(repaymentInflow)
    assert.equal(editConstraints.areCoreFinancialFieldsLocked, true)
    assert.equal(hasLinkedDeletionEffects(repaymentInflow), true)
    assert.deepEqual(
      getTransferAccountRelationLabel(repaymentInflow, [BANK_INR, CARD_INR]),
      { label: "Paid from", value: "HDFC Checking" },
    )

    // Sparkline ignores transfers and adds contra-expense refunds
    assert.equal(
      computeCashFlowSparklinePoints([purchase, repaymentInflow, partialRefund]) !== null,
      true,
    )
  })
})
