import assert from "node:assert/strict"
import { describe, it } from "node:test"
import {
  dateToYyyyMm,
  inputValueToYyyyMm,
  yyyyMmToDate,
  yyyyMmToDateRange,
  yyyyMmToInputValue,
} from "@/lib/month"

describe("month date utilities", () => {
  it("converts between YYYYMM integers, Date objects, and input strings", () => {
    const date = yyyyMmToDate(202607)
    assert.ok(date instanceof Date)
    assert.equal(dateToYyyyMm(date), 202607)
    assert.equal(yyyyMmToInputValue(202607), "2026-07")
    assert.equal(inputValueToYyyyMm("2026-07"), 202607)

    assert.equal(yyyyMmToDate(20267), undefined)
    assert.equal(yyyyMmToInputValue(99), "")
    assert.equal(inputValueToYyyyMm("invalid"), null)
  })

  it("computes inclusive month date ranges including leap years", () => {
    assert.deepEqual(yyyyMmToDateRange(202402), {
      date_from: "2024-02-01",
      date_to: "2024-02-29",
    })
    assert.deepEqual(yyyyMmToDateRange(202602), {
      date_from: "2026-02-01",
      date_to: "2026-02-28",
    })
    assert.deepEqual(yyyyMmToDateRange(0), {
      date_from: "",
      date_to: "",
    })
  })
})
