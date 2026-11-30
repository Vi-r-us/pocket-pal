import assert from "node:assert/strict"
import { describe, it } from "node:test"
import {
  computeCashFlowSparklinePoints,
  formatMinorCurrency,
  formatNetCashFlowCurrency,
  formatSignedMinorCurrency,
  getAmortizationBadgeLabel,
  getCurrencyMinorExponent,
  getSavingsTransferBadgeLabel,
  groupTransactionsByDate,
} from "@/features/transactions/utils/presentation"

describe("transaction presentation helpers", () => {
  it("formats signed currency strings by transaction type", () => {
    const income = formatSignedMinorCurrency(125050, "INR", "income")
    const expense = formatSignedMinorCurrency(49900, "INR", "expense")
    const savings = formatSignedMinorCurrency(300000, "INR", "savings")

    assert.ok(income.startsWith("+"))
    assert.ok(income.includes("1,250.5"))
    assert.ok(expense.startsWith("\u2212"))
    assert.ok(expense.includes("499"))
    assert.ok(!savings.startsWith("+"))
    assert.ok(!savings.startsWith("\u2212"))
  })

  it("scales currency minor units by 0, 2, and 3 decimal exponents", () => {
    assert.equal(getCurrencyMinorExponent("JPY"), 0)
    assert.equal(getCurrencyMinorExponent("INR"), 2)
    assert.equal(getCurrencyMinorExponent("KWD"), 3)

    const jpy = formatMinorCurrency(1500, "JPY")
    const inr = formatMinorCurrency(150000, "INR")
    const kwd = formatMinorCurrency(1500, "KWD")

    assert.ok(jpy.includes("1,500") && !jpy.includes("15.00"))
    assert.ok(inr.includes("1,500"))
    assert.ok(kwd.includes("1.5"))
  })

  it("formats net cash flow with directional sign or balanced zero", () => {
    const positive = formatNetCashFlowCurrency(782700, "INR")
    const negative = formatNetCashFlowCurrency(-150000, "INR")
    const zero = formatNetCashFlowCurrency(0, "INR")

    assert.ok(positive.startsWith("+"))
    assert.ok(negative.startsWith("\u2212"))
    assert.ok(!zero.startsWith("+") && !zero.startsWith("\u2212"))
  })

  it("groups transactions by calendar date while preserving order", () => {
    const groups = groupTransactionsByDate([
      { id: 1, timestamp: "2026-11-28T14:00:00" },
      { id: 2, timestamp: "2026-11-28T09:30:00" },
      { id: 3, timestamp: "2026-11-27T18:15:00" },
      { id: 4, timestamp: "invalid-date" },
    ])

    assert.equal(groups.length, 3)
    assert.deepEqual(
      groups[0].items.map((item) => item.id),
      [1, 2],
    )
    assert.deepEqual(
      groups[1].items.map((item) => item.id),
      [3],
    )
    assert.equal(groups[2].dateKey, "undated")
    assert.equal(groups[2].label, "Undated")
  })

  it("returns null sparkline when non-savings rows are insufficient or mixed currency", () => {
    assert.equal(
      computeCashFlowSparklinePoints([
        { timestamp: "2026-11-28T10:00:00", type: "income", amount_minor: 5000, currency: "INR" },
      ]),
      null,
    )

    assert.equal(
      computeCashFlowSparklinePoints([
        { timestamp: "2026-11-27T10:00:00", type: "savings", amount_minor: 5000, currency: "INR" },
        { timestamp: "2026-11-28T10:00:00", type: "savings", amount_minor: 9000, currency: "INR" },
        { timestamp: "2026-11-28T11:00:00", type: "income", amount_minor: 1000, currency: "INR" },
      ]),
      null,
    )

    assert.equal(
      computeCashFlowSparklinePoints([
        { timestamp: "2026-11-27T10:00:00", type: "income", amount_minor: 5000, currency: "INR" },
        { timestamp: "2026-11-28T10:00:00", type: "expense", amount_minor: 2000, currency: "USD" },
      ]),
      null,
    )
  })

  it("computes valid SVG sparkline paths for two or more single-currency non-savings rows", () => {
    const sparkline = computeCashFlowSparklinePoints([
      { timestamp: "2026-11-28T12:00:00", type: "expense", amount_minor: 3000, currency: "INR" },
      { timestamp: "2026-11-27T09:00:00", type: "income", amount_minor: 10000, currency: "INR" },
    ])

    assert.ok(sparkline !== null)
    assert.ok(sparkline.linePath.startsWith("M8 "))
    assert.ok(sparkline.linePath.includes(" L222 "))
    assert.ok(sparkline.areaPath.endsWith("L8 137 Z"))
  })

  it("derives transfer and amortization metadata labels accurately", () => {
    assert.equal(
      getSavingsTransferBadgeLabel({ savings_mode: "transfer", transfer_leg: "mirror" }),
      "Transfer in",
    )
    assert.equal(
      getSavingsTransferBadgeLabel({
        savings_mode: "transfer",
        transfer_leg: "primary",
        destination_account_id: null,
      }),
      "External",
    )
    assert.equal(
      getSavingsTransferBadgeLabel({
        savings_mode: "transfer",
        transfer_leg: "primary",
        destination_account_id: 4,
      }),
      "Transfer",
    )
    assert.equal(
      getAmortizationBadgeLabel({
        amortization: {
          group_id: "g1",
          index: 1,
          count: 6,
          total_minor: 60000,
          start_month: "2026-10",
        },
      }),
      "2/6",
    )
  })
})
