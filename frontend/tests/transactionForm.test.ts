import { describe, it } from "node:test"
import assert from "node:assert/strict"
import {
  buildAccountingDate,
  buildInitialFormState,
  buildTransactionMutationPayload,
  computeAmortizationPreview,
  EXTERNAL_TRANSFER_DESTINATION_VALUE,
  formatMinorToMajorString,
  getCurrencyMinorExponent,
  getTransactionEditConstraints,
  getTransferAccountRelationLabel,
  hasLinkedDeletionEffects,
  isAllowedDecimalAmountKey,
  isNextMonthAttribution,
  isTransactionFormDirty,
  parseMajorAmountToMinor,
  sanitizeDecimalAmountInput,
  validateTransactionDetailsStep,
} from "../src/features/transactions/utils/transactionForm"
import type {
  FormState,
  TransactionEditConstraints,
} from "../src/features/transactions/utils/transactionForm"
import type { TransactionListItem } from "../src/types/transaction"

const makeTx = (overrides: Partial<TransactionListItem> = {}): TransactionListItem => ({
  transaction_id: 1,
  amount_minor: 10000,
  currency: "INR",
  type: "expense",
  source: "manual",
  description: "Groceries from Zepto",
  notes: null,
  metadata: null,
  timestamp: "2024-06-15T10:30:00.000Z",
  accounting_date: null,
  account: { account_id: 2, name: "Checking", currency_code: "INR" },
  category: {
    category_id: 3,
    group_id: 1,
    name: "Food",
    type: "expense",
    icon_key: null,
    group: null,
  },
  ...overrides,
})

const makeForm = (overrides: Partial<FormState> = {}): FormState => ({
  type: "expense",
  payee: "Coffee",
  notes: "",
  amountMajor: "100.00",
  dateValue: "2024-06-15",
  timeValue: "10:30",
  accountId: "2",
  categoryId: "3",
  savingsMode: "allocate",
  destinationAccountId: "",
  countTowardNextMonth: false,
  amortizeMonths: "1",
  ...overrides,
})

const freeConstraints: TransactionEditConstraints = {
  isMirrorLeg: false,
  isInternalTransfer: false,
  isExternalTransfer: false,
  isAmortizedSlice: false,
  areCoreFinancialFieldsLocked: false,
  lockReason: null,
}

describe("title and purchase notes separation", () => {
  it("preserves historical descriptions containing parentheses or dashes verbatim without auto-splitting", () => {
    const legacyParentheses = makeTx({
      description: "Amazon (India)",
      notes: null,
    })
    const editForm = buildInitialFormState("edit", legacyParentheses)
    assert.equal(editForm.payee, "Amazon (India)")
    assert.equal(editForm.notes, "")

    const legacyDash = makeTx({
      description: "Netflix — Family Plan",
      notes: null,
    })
    const dashForm = buildInitialFormState("edit", legacyDash)
    assert.equal(dashForm.payee, "Netflix — Family Plan")
    assert.equal(dashForm.notes, "")
  })

  it("initializes and clones structured notes cleanly without touching description", () => {
    const richNotes = "1. Milk — 2 packets\n2. Bread — 1 loaf\n3. **Organic** Eggs"
    const source = makeTx({
      description: "Groceries from Zepto",
      notes: richNotes,
    })

    const cloneForm = buildInitialFormState("clone", source)
    assert.equal(cloneForm.payee, "Groceries from Zepto")
    assert.equal(cloneForm.notes, richNotes)

    const clonePayload = buildTransactionMutationPayload(cloneForm, "clone", source, "INR")
    assert.equal(clonePayload.description, "Groceries from Zepto")
    assert.equal(clonePayload.notes, richNotes)
  })
})

describe("currency exponent conversions", () => {
  it("detects 0, 2, and 3 decimal currency exponents accurately", () => {
    assert.equal(getCurrencyMinorExponent("JPY"), 0)
    assert.equal(getCurrencyMinorExponent("INR"), 2)
    assert.equal(getCurrencyMinorExponent("USD"), 2)
    assert.equal(getCurrencyMinorExponent("KWD"), 3)
  })

  it("parses major amounts according to currency decimal exponent", () => {
    assert.equal(parseMajorAmountToMinor("100.00", "INR"), 10000)
    assert.equal(parseMajorAmountToMinor("1,250.5", "USD"), 125050)
    assert.equal(parseMajorAmountToMinor("1500", "JPY"), 1500)
    assert.equal(parseMajorAmountToMinor("1500.5", "JPY"), null)
    assert.equal(parseMajorAmountToMinor("1.250", "KWD"), 1250)
    assert.equal(parseMajorAmountToMinor("1.2505", "KWD"), null)
    assert.equal(parseMajorAmountToMinor("0", "INR"), null)
    assert.equal(parseMajorAmountToMinor("-100", "INR"), null)
    assert.equal(parseMajorAmountToMinor("abc", "INR"), null)
  })

  it("formats minor integers back into editable major strings", () => {
    assert.equal(formatMinorToMajorString(10000, "INR"), "100.00")
    assert.equal(formatMinorToMajorString(1500, "JPY"), "1500")
    assert.equal(formatMinorToMajorString(1500, "KWD"), "1.500")
  })
})

describe("transaction edit constraints & linked record helpers", () => {
  it("classifies normal, external transfer, internal transfer, mirror leg, and amortized slice", () => {
    assert.equal(getTransactionEditConstraints(makeTx()).areCoreFinancialFieldsLocked, false)

    const mirror = getTransactionEditConstraints(
      makeTx({
        type: "savings",
        metadata: {
          savings_mode: "transfer",
          transfer_leg: "mirror",
          source_account_id: 2,
          destination_account_id: null,
        },
      }),
    )
    assert.equal(mirror.isMirrorLeg, true)
    assert.equal(mirror.areCoreFinancialFieldsLocked, true)

    const internalPrimary = getTransactionEditConstraints(
      makeTx({
        type: "savings",
        metadata: { savings_mode: "transfer", transfer_leg: "primary", destination_account_id: 5 },
      }),
    )
    assert.equal(internalPrimary.isInternalTransfer, true)
    assert.equal(internalPrimary.areCoreFinancialFieldsLocked, true)

    const externalPrimary = getTransactionEditConstraints(
      makeTx({
        type: "savings",
        metadata: { savings_mode: "transfer", transfer_leg: "primary", destination_account_id: null },
      }),
    )
    assert.equal(externalPrimary.isExternalTransfer, true)
    assert.equal(externalPrimary.areCoreFinancialFieldsLocked, false)

    const amortized = getTransactionEditConstraints(
      makeTx({
        metadata: {
          amortization: {
            group_id: "abc123",
            index: 1,
            count: 3,
            total_minor: 30000,
            start_month: "2024-06",
          },
        },
      }),
    )
    assert.equal(amortized.isAmortizedSlice, true)
    assert.equal(amortized.areCoreFinancialFieldsLocked, true)
  })

  it("flags internal transfers and amortized slices for atomic deletion warning", () => {
    assert.equal(hasLinkedDeletionEffects(makeTx()), false)
    assert.equal(
      hasLinkedDeletionEffects(
        makeTx({
          type: "savings",
          metadata: { savings_mode: "transfer", transfer_leg: "primary", destination_account_id: null },
        }),
      ),
      false,
    )
    assert.equal(
      hasLinkedDeletionEffects(
        makeTx({
          type: "savings",
          metadata: { savings_mode: "transfer", transfer_leg: "mirror" },
        }),
      ),
      true,
    )
    assert.equal(
      hasLinkedDeletionEffects(
        makeTx({
          metadata: {
            amortization: {
              group_id: "g1",
              index: 0,
              count: 4,
              total_minor: 40000,
              start_month: "2024-06",
            },
          },
        }),
      ),
      true,
    )
  })

  it("resolves transfer account relation labels cleanly", () => {
    const accounts = [
      { account_id: 2, name: "Checking", currency_code: "INR" },
      { account_id: 5, name: "Emergency Vault", currency_code: "INR" },
    ]
    assert.deepEqual(
      getTransferAccountRelationLabel(
        makeTx({
          type: "savings",
          metadata: { savings_mode: "transfer", transfer_leg: "primary", destination_account_id: 5 },
        }),
        accounts,
      ),
      { label: "To account", value: "Emergency Vault" },
    )
    assert.deepEqual(
      getTransferAccountRelationLabel(
        makeTx({
          type: "savings",
          metadata: { savings_mode: "transfer", transfer_leg: "mirror", source_account_id: 2 },
        }),
        accounts,
      ),
      { label: "From account", value: "Checking" },
    )
  })
})

describe("date attribution & amortization preview", () => {
  it("computes next-month accounting dates across year boundaries", () => {
    assert.equal(buildAccountingDate("2024-06-15", false), null)
    assert.equal(buildAccountingDate("2024-06-15", true), "2024-07-01")
    assert.equal(buildAccountingDate("2024-12-15", true), "2025-01-01")
    assert.equal(isNextMonthAttribution("2025-01-01", "2024-12-15T10:00:00.000Z"), true)
    assert.equal(isNextMonthAttribution("2024-12-01", "2024-12-15T10:00:00.000Z"), false)
  })

  it("computes amortization previews within 2..24 months", () => {
    assert.equal(computeAmortizationPreview("1200.00", "2024-06-01", 1, "INR"), null)
    assert.equal(computeAmortizationPreview("1200.00", "2024-06-01", 25, "INR"), null)

    const preview = computeAmortizationPreview("3000.00", "2024-06-01", 3, "INR")
    assert.ok(preview !== null)
    assert.equal(preview.perMonthMajor, "1000.00")

    const jpyPreview = computeAmortizationPreview("3000", "2024-06-01", 3, "JPY")
    assert.ok(jpyPreview !== null)
    assert.equal(jpyPreview.perMonthMajor, "1000")
  })
})

describe("validateTransactionDetailsStep", () => {
  it("validates amounts, dates, self-transfers, spread bounds, and 4,000-character notes limits", () => {
    assert.deepEqual(validateTransactionDetailsStep(makeForm(), freeConstraints, "INR", "create"), {})
    assert.deepEqual(
      validateTransactionDetailsStep(makeForm({ amountMajor: "1.250" }), freeConstraints, "KWD", "create"),
      {},
    )
    assert.ok(
      validateTransactionDetailsStep(makeForm({ amountMajor: "1.250" }), freeConstraints, "INR", "create").amount,
    )

    assert.ok(
      validateTransactionDetailsStep(makeForm({ amortizeMonths: "0" }), freeConstraints, "INR", "create")
        .amortize_months,
    )
    assert.ok(
      validateTransactionDetailsStep(makeForm({ amortizeMonths: "25" }), freeConstraints, "INR", "create")
        .amortize_months,
    )
    assert.ok(
      validateTransactionDetailsStep(makeForm({ dateValue: "2024-02-31" }), freeConstraints, "INR", "create").date,
    )
    assert.ok(
      validateTransactionDetailsStep(
        makeForm({ type: "savings", savingsMode: "transfer", destinationAccountId: "2", accountId: "2" }),
        freeConstraints,
        "INR",
        "create",
      ).destination_account_id,
    )
    assert.equal(
      validateTransactionDetailsStep(
        makeForm({
          type: "savings",
          savingsMode: "transfer",
          destinationAccountId: EXTERNAL_TRANSFER_DESTINATION_VALUE,
        }),
        freeConstraints,
        "INR",
        "create",
      ).destination_account_id,
      undefined,
    )
    assert.ok(
      validateTransactionDetailsStep(
        makeForm({ notes: "a".repeat(4001) }),
        freeConstraints,
        "INR",
        "create",
      ).notes,
    )
    assert.equal(
      validateTransactionDetailsStep(
        makeForm({ notes: `**${"a".repeat(4000)}**` }),
        freeConstraints,
        "INR",
        "create",
      ).notes,
      undefined,
    )
  })
})

describe("buildTransactionMutationPayload", () => {
  it("handles PATCH partial-update omission, edits, and explicit clearing of notes safely", () => {
    const withNotes = makeTx({ notes: "1. Milk\n2. Bread" })

    // Unchanged notes -> omitted from PATCH
    const unchangedPatch = buildTransactionMutationPayload(
      makeForm({ payee: "Updated Title", notes: "1. Milk\n2. Bread" }),
      "edit",
      withNotes,
      "INR",
    )
    assert.equal(Object.prototype.hasOwnProperty.call(unchangedPatch, "notes"), false)
    assert.equal(unchangedPatch.description, "Updated Title")

    // Edited notes -> included in PATCH
    const updatedPatch = buildTransactionMutationPayload(
      makeForm({ payee: "Groceries from Zepto", notes: "- **Organic** Rice" }),
      "edit",
      withNotes,
      "INR",
    )
    assert.equal(updatedPatch.notes, "- **Organic** Rice")

    // Cleared notes -> explicit null in PATCH
    const clearedPatch = buildTransactionMutationPayload(
      makeForm({ payee: "Groceries from Zepto", notes: "   " }),
      "edit",
      withNotes,
      "INR",
    )
    assert.equal(Object.prototype.hasOwnProperty.call(clearedPatch, "notes"), true)
    assert.equal(clearedPatch.notes, null)
  })

  it("omits locked fields on PATCH for internal transfers and spread slices while allowing safe notes updates", () => {
    const internalTx = makeTx({
      type: "savings",
      notes: "Initial save note",
      metadata: { savings_mode: "transfer", transfer_leg: "primary", destination_account_id: 5 },
    })
    const transferPatch = buildTransactionMutationPayload(
      makeForm({ notes: "**Updated** save note" }),
      "edit",
      internalTx,
      "INR",
    )
    assert.equal(transferPatch.amount_minor, undefined)
    assert.equal(transferPatch.account_id, undefined)
    assert.equal(transferPatch.category_id, undefined)
    assert.equal(transferPatch.type, undefined)
    assert.equal(transferPatch.savings_mode, undefined)
    assert.equal(transferPatch.destination_account_id, undefined)
    assert.equal(transferPatch.notes, "**Updated** save note")
    assert.ok("description" in transferPatch)
    assert.ok("timestamp" in transferPatch)

    const spreadTx = makeTx({
      notes: "Original spread note",
      metadata: {
        amortization: {
          group_id: "g1",
          index: 0,
          count: 3,
          total_minor: 30000,
          start_month: "2024-06",
        },
      },
    })
    const spreadPatch = buildTransactionMutationPayload(
      makeForm({ amortizeMonths: "3", notes: "Edited spread note" }),
      "edit",
      spreadTx,
      "INR",
    )
    assert.equal(spreadPatch.amount_minor, undefined)
    assert.equal(spreadPatch.account_id, undefined)
    assert.equal(spreadPatch.category_id, undefined)
    assert.equal(spreadPatch.type, undefined)
    assert.equal(spreadPatch.amortization_months, undefined)
    assert.equal(spreadPatch.notes, "Edited spread note")
  })

  it("clears stale accounting_date when editing a normal transaction away from income", () => {
    const incomeTx = makeTx({ type: "income", accounting_date: "2024-07-01" })
    const patch = buildTransactionMutationPayload(makeForm({ type: "expense" }), "edit", incomeTx, "INR")
    assert.equal(patch.accounting_date, null)
  })

  it("resets spread group and preserves notes cleanly on clone", () => {
    const spreadTx = makeTx({
      notes: "1. Laptop\n2. Charger",
      metadata: {
        amortization: {
          group_id: "g1",
          index: 1,
          count: 4,
          total_minor: 40000,
          start_month: "2024-06",
        },
      },
    })
    const clonedForm = buildInitialFormState("clone", spreadTx)
    assert.equal(clonedForm.amortizeMonths, "1")
    assert.equal(clonedForm.notes, "1. Laptop\n2. Charger")
    const clonePayload = buildTransactionMutationPayload(clonedForm, "clone", spreadTx, "INR")
    assert.equal(clonePayload.metadata, undefined)
    assert.equal(clonePayload.amortization_months, undefined)
    assert.equal(clonePayload.notes, "1. Laptop\n2. Charger")
  })
})

describe("isTransactionFormDirty", () => {
  it("tracks title and canonical formatted notes modifications cleanly", () => {
    const base = makeForm({ notes: "**Milk**" })
    assert.equal(isTransactionFormDirty(base, makeForm({ notes: "**Milk**" })), false)
    assert.equal(isTransactionFormDirty(base, makeForm({ payee: "Different" })), true)
    assert.equal(isTransactionFormDirty(base, makeForm({ notes: "**Milk** and Bread" })), true)
  })
})

describe("tx-amount decimal input sanitization and keystroke guard", () => {
  it("sanitizes pasted/typed values to numeric digits and single currency-aware decimal point", () => {
    assert.equal(sanitizeDecimalAmountInput("", "INR"), "")
    assert.equal(sanitizeDecimalAmountInput("1234", "INR"), "1234")
    assert.equal(sanitizeDecimalAmountInput("123.45", "INR"), "123.45")
    assert.equal(sanitizeDecimalAmountInput("123.456", "INR"), "123.45")
    assert.equal(sanitizeDecimalAmountInput("12.34.56", "INR"), "12.34")
    assert.equal(sanitizeDecimalAmountInput(".5", "USD"), "0.5")
    assert.equal(sanitizeDecimalAmountInput(".", "USD"), "0.")
    assert.equal(sanitizeDecimalAmountInput("12e5+-abc", "INR"), "125")
    assert.equal(sanitizeDecimalAmountInput("$1,234.50", "USD"), "1234.50")
    assert.equal(sanitizeDecimalAmountInput("1250.99", "JPY"), "125099")
    assert.equal(sanitizeDecimalAmountInput("12.3456", "KWD"), "12.345")
  })

  it("permits digits, decimal point for decimal currencies, navigation, and modifier shortcuts while blocking letters/signs", () => {
    assert.equal(isAllowedDecimalAmountKey("5", { currency: "INR" }), true)
    assert.equal(isAllowedDecimalAmountKey(".", { currency: "INR" }), true)
    assert.equal(isAllowedDecimalAmountKey(".", { currency: "JPY" }), false)
    assert.equal(isAllowedDecimalAmountKey("Backspace", { currency: "INR" }), true)
    assert.equal(isAllowedDecimalAmountKey("ArrowLeft", { currency: "INR" }), true)
    assert.equal(isAllowedDecimalAmountKey("v", { ctrlKey: true, currency: "INR" }), true)
    assert.equal(isAllowedDecimalAmountKey("e", { currency: "INR" }), false)
    assert.equal(isAllowedDecimalAmountKey("E", { currency: "INR" }), false)
    assert.equal(isAllowedDecimalAmountKey("+", { currency: "INR" }), false)
    assert.equal(isAllowedDecimalAmountKey("-", { currency: "INR" }), false)
    assert.equal(isAllowedDecimalAmountKey("a", { currency: "INR" }), false)
    assert.equal(isAllowedDecimalAmountKey(",", { currency: "INR" }), false)
  })
})
