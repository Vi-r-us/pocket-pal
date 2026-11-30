import assert from "node:assert/strict"
import { describe, it } from "node:test"
import {
  buildActiveFilterChips,
  formatMinorStringToMajorInput,
  formatPeriodChipLabel,
  formatPeriodTriggerLabel,
  getAdvancedFilterCount,
  getCurrencyMinorExponent,
  parseMajorAmountToMinorString,
  resolveAmountCurrencyScope,
  validateCustomPeriod,
} from "@/features/transactions/utils/periodAndFilters"
import { DEFAULT_ADVANCED_FILTERS, DEFAULT_PERIOD_FILTER } from "@/types/transaction"

describe("transaction period and filter helpers", () => {
  it("formats period trigger and chip labels across all, month, and custom modes", () => {
    assert.equal(formatPeriodTriggerLabel(DEFAULT_PERIOD_FILTER), "All time")
    assert.equal(formatPeriodTriggerLabel({ mode: "month", yyyyMm: 202611 }), "Nov 2026")
    assert.equal(formatPeriodTriggerLabel({ mode: "month", yyyyMm: 202512 }), "Dec 2025")
    assert.equal(formatPeriodTriggerLabel({ mode: "month", yyyyMm: 202601 }), "Jan 2026")

    const sameYear = formatPeriodTriggerLabel({
      mode: "custom",
      dateFrom: "2026-11-01",
      dateTo: "2026-11-15",
    })
    assert.ok(sameYear.includes("01 Nov") && sameYear.includes("15 Nov"))

    assert.equal(
      formatPeriodChipLabel({ mode: "custom", dateFrom: "2026-11-01", dateTo: "" }),
      "2026-11-01 – Any",
    )
  })

  it("validates custom date ranges for emptiness, format, and ordering", () => {
    assert.equal(validateCustomPeriod("", ""), "Select a start and/or end date.")
    assert.equal(validateCustomPeriod("2026-02-30", ""), "Start date must be valid (YYYY-MM-DD).")
    assert.equal(
      validateCustomPeriod("2026-11-20", "2026-11-10"),
      "Start date must be on or before end date.",
    )
    assert.equal(validateCustomPeriod("2026-11-01", "2026-11-30"), "")
    assert.equal(validateCustomPeriod("2026-11-01", ""), "")
    assert.equal(validateCustomPeriod("", "2026-11-30"), "")
  })

  it("converts major decimal inputs to integer minor units and formats back accurately", () => {
    assert.equal(getCurrencyMinorExponent("INR"), 2)
    assert.equal(getCurrencyMinorExponent("JPY"), 0)

    assert.deepEqual(parseMajorAmountToMinorString("1000", 2), {
      minorString: "100000",
      error: "",
    })
    assert.deepEqual(parseMajorAmountToMinorString("249.50", 2), {
      minorString: "24950",
      error: "",
    })
    assert.deepEqual(parseMajorAmountToMinorString("500", 0), {
      minorString: "500",
      error: "",
    })
    assert.ok(parseMajorAmountToMinorString("-5", 2).error)
    assert.ok(parseMajorAmountToMinorString("12.345", 2).error)
    assert.ok(parseMajorAmountToMinorString("12.5", 0).error)

    assert.equal(formatMinorStringToMajorInput("100000", 2), "1000")
    assert.equal(formatMinorStringToMajorInput("24950", 2), "249.5")
    assert.equal(formatMinorStringToMajorInput("", 2), "")
  })

  it("enforces single-currency scope vs ambiguous multi-currency guard", () => {
    const accounts = [
      { account_id: 1, name: "Bank INR", currency_code: "INR" },
      { account_id: 2, name: "Wallet USD", currency_code: "USD" },
    ]

    assert.deepEqual(resolveAmountCurrencyScope([], "", true), { status: "loading" })

    assert.deepEqual(resolveAmountCurrencyScope(accounts, "", false), {
      status: "multi",
      currencies: ["INR", "USD"],
    })

    assert.deepEqual(resolveAmountCurrencyScope(accounts, "2", false), {
      status: "single",
      currencyCode: "USD",
      fractionDigits: 2,
      scale: 100,
    })

    assert.deepEqual(
      resolveAmountCurrencyScope([{ account_id: 1, name: "Main", currency_code: "INR" }], "", false),
      {
        status: "single",
        currencyCode: "INR",
        fractionDigits: 2,
        scale: 100,
      },
    )
  })

  it("builds removable active filter chips cleanly and counts advanced filters", () => {
    const applied = {
      type: "expense" as const,
      source: "manual" as const,
      account_id: "1",
      category_id: "3",
      amount_min: "100000",
      amount_max: "500000",
    }

    assert.equal(getAdvancedFilterCount(DEFAULT_ADVANCED_FILTERS), 0)
    assert.equal(getAdvancedFilterCount(applied), 6)

    const chips = buildActiveFilterChips({
      period: { mode: "month", yyyyMm: 202611 },
      appliedFilters: applied,
      searchQuery: "Zepto",
      accountOptions: [{ account_id: 1, name: "Bank Account 1", currency_code: "INR" }],
      categoryOptions: [{ category_id: 3, group_id: 2, name: "Groceries", type: "expense" }],
      amountCurrencyCode: "INR",
    })

    assert.deepEqual(
      chips.map((c) => `${c.key}:${c.categoryLabel}=${c.valueLabel}`),
      [
        "period:Period=Nov 2026",
        "type:Type=Expense",
        "account_id:Account=Bank Account 1",
        "category_id:Category=Groceries",
        "source:Source=Manual",
        `amount_min:Min=${chips.find((c) => c.key === "amount_min")?.valueLabel}`,
        `amount_max:Max=${chips.find((c) => c.key === "amount_max")?.valueLabel}`,
        "search:Search=Zepto",
      ],
    )
    assert.ok(chips.find((c) => c.key === "amount_min")?.valueLabel.includes("1,000"))
  })
})
