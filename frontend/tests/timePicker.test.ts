import assert from "node:assert/strict"
import { describe, it } from "node:test"
import {
  composeTime24From12Parts,
  formatTime24ToDisplayLabel,
  getCurrentTime12Parts,
  parseTime24To12Parts,
} from "@/features/transactions/utils/timePicker"

describe("transaction time picker helpers", () => {
  it("converts 24-hour HH:mm strings to 12-hour parts across midnight, noon, and evening", () => {
    assert.deepEqual(parseTime24To12Parts("00:05"), {
      hour: 12,
      minute: 5,
      period: "AM",
    })
    assert.deepEqual(parseTime24To12Parts("12:00"), {
      hour: 12,
      minute: 0,
      period: "PM",
    })
    assert.deepEqual(parseTime24To12Parts("20:15"), {
      hour: 8,
      minute: 15,
      period: "PM",
    })
    assert.deepEqual(parseTime24To12Parts("09:30"), {
      hour: 9,
      minute: 30,
      period: "AM",
    })
    assert.deepEqual(parseTime24To12Parts("invalid"), {
      hour: 9,
      minute: 0,
      period: "AM",
    })
  })

  it("composes 12-hour parts back to canonical 24-hour HH:mm format accurately", () => {
    assert.equal(composeTime24From12Parts({ hour: 12, minute: 0, period: "AM" }), "00:00")
    assert.equal(composeTime24From12Parts({ hour: 12, minute: 45, period: "PM" }), "12:45")
    assert.equal(composeTime24From12Parts({ hour: 8, minute: 15, period: "PM" }), "20:15")
    assert.equal(composeTime24From12Parts({ hour: 7, minute: 5, period: "AM" }), "07:05")
  })

  it("formats display labels and reads current local clock cleanly", () => {
    assert.equal(formatTime24ToDisplayLabel("20:15"), "08:15 PM")
    assert.equal(formatTime24ToDisplayLabel("00:09"), "12:09 AM")

    const evening = getCurrentTime12Parts(new Date(2026, 10, 28, 21, 4))
    assert.deepEqual(evening, { hour: 9, minute: 4, period: "PM" })
  })
})
