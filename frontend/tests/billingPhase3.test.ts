import assert from "node:assert/strict"
import { describe, it } from "node:test"
import {
  formatDateOnlyShort,
  formatSignedAccountAmountOrMask,
  formatStatementCountdown,
  formatStatementCycleLabel,
  getStatementStatusBadgeMeta,
  isValidIsoDateOnly,
  simulateClientRepaymentAllocation,
  validateStatementForm,
} from "@/features/accounts/utils/billing"
import type { CreditCardStatement } from "@/types/account"

const makeStatement = (
  partial: Partial<CreditCardStatement> & { statement_id: number },
): CreditCardStatement => ({
  user_id: 1,
  account_id: 20,
  currency_code: "INR",
  period_start: "2026-11-01",
  period_end: "2026-11-30",
  statement_date: "2026-12-01",
  due_date: "2026-12-20",
  billed_amount_minor: 2000000,
  minimum_due_minor: 100000,
  paid_amount_minor: 0,
  remaining_amount_minor: 2000000,
  over_allocated_minor: 0,
  minimum_due_remaining_minor: 100000,
  minimum_satisfied: false,
  status: "unpaid",
  days_until_due: 5,
  is_paid: false,
  is_overdue: false,
  is_due_today: false,
  is_due_soon: true,
  ledger_cycle_purchases_minor: 2000000,
  ledger_cycle_refunds_minor: 0,
  ledger_cycle_net_minor: 2000000,
  ledger_cycle_tx_count: 1,
  discrepancy_minor: 0,
  reconciliation_status: "reconciled",
  discrepancy_direction: "matched",
  discrepancy_reasons: [],
  discrepancy_explanation: "",
  allocation_count: 0,
  source: "manual",
  notes: null,
  ...partial,
})

describe("Accounts v2 Phase 3 — Client Billing & Allocation Preview Helpers", () => {
  it("validates strict calendar dates including leap years and rejects invalid ordering or minimum > billed", () => {
    assert.equal(isValidIsoDateOnly("2024-02-29"), true)
    assert.equal(isValidIsoDateOnly("2025-02-29"), false)
    assert.equal(isValidIsoDateOnly("2026-04-31"), false)

    const valid = validateStatementForm({
      periodStart: "2026-11-01",
      periodEnd: "2026-11-30",
      statementDate: "2026-12-01",
      dueDate: "2026-12-20",
      billedAmountMajor: "20000.00",
      minimumDueMajor: "1000.00",
      currencyCode: "INR",
    })
    assert.equal(valid.valid, true)
    assert.equal(valid.billedMinor, 2000000)
    assert.equal(valid.minimumMinor, 100000)

    const minExceeds = validateStatementForm({
      periodStart: "2026-11-01",
      periodEnd: "2026-11-30",
      statementDate: "2026-12-01",
      dueDate: "2026-12-20",
      billedAmountMajor: "500.00",
      minimumDueMajor: "600.00",
      currencyCode: "INR",
    })
    assert.equal(minExceeds.valid, false)
    assert.match(minExceeds.error, /Minimum due cannot exceed/i)

    const dueBeforeStmt = validateStatementForm({
      periodStart: "2026-11-01",
      periodEnd: "2026-11-30",
      statementDate: "2026-12-05",
      dueDate: "2026-12-02",
      billedAmountMajor: "500.00",
      minimumDueMajor: "",
      currencyCode: "INR",
    })
    assert.equal(dueBeforeStmt.valid, false)
    assert.match(dueBeforeStmt.error, /due date must be on or after the statement issue date/i)
  })

  it("formats billing cycle labels, date-only values, status badges, and due countdowns deterministically", () => {
    assert.equal(formatDateOnlyShort("2026-12-01"), "1 Dec 2026")
    assert.equal(formatStatementCycleLabel("2026-11-01", "2026-11-30"), "1 Nov – 30 Nov 2026")
    assert.equal(formatStatementCycleLabel("2025-12-15", "2026-01-14"), "15 Dec 2025 – 14 Jan 2026")

    const overdueStmt = makeStatement({
      statement_id: 1,
      status: "overdue",
      is_overdue: true,
      days_until_due: -3,
    })
    assert.equal(formatStatementCountdown(overdueStmt), "3 days overdue")
    assert.deepEqual(getStatementStatusBadgeMeta("overdue"), {
      label: "Overdue",
      tone: "past-due",
    })
    assert.equal(
      formatStatementCountdown(
        makeStatement({ statement_id: 2, is_due_today: true, days_until_due: 0 }),
      ),
      "Due today",
    )
    assert.equal(
      formatStatementCountdown(
        makeStatement({ statement_id: 3, status: "paid", remaining_amount_minor: 0 }),
      ),
      "Paid in full",
    )
  })

  it("simulates oldest-due-first, target-statement, and unallocated repayment previews identically to backend allocator", () => {
    const stmtOct = makeStatement({
      statement_id: 10,
      period_start: "2026-10-01",
      period_end: "2026-10-31",
      statement_date: "2026-11-01",
      due_date: "2026-11-20",
      billed_amount_minor: 500000,
      remaining_amount_minor: 500000,
    })
    const stmtNov = makeStatement({
      statement_id: 11,
      period_start: "2026-11-01",
      period_end: "2026-11-30",
      statement_date: "2026-12-01",
      due_date: "2026-12-20",
      billed_amount_minor: 800000,
      remaining_amount_minor: 800000,
    })

    const autoPlan = simulateClientRepaymentAllocation({
      amountMinor: 900000,
      unpaidStatements: [stmtNov, stmtOct],
      allocationMode: "auto_oldest",
    })
    assert.equal(autoPlan.allocatedTotalMinor, 900000)
    assert.equal(autoPlan.unallocatedMinor, 0)
    assert.equal(autoPlan.allocations[0].statement_id, 10)
    assert.equal(autoPlan.allocations[0].remaining_after_minor, 0)
    assert.equal(autoPlan.allocations[1].statement_id, 11)
    assert.equal(autoPlan.allocations[1].remaining_after_minor, 400000)

    const targetedPlan = simulateClientRepaymentAllocation({
      amountMinor: 1500000,
      unpaidStatements: [stmtNov, stmtOct],
      allocationMode: "statement",
      targetStatementId: 11,
    })
    assert.equal(targetedPlan.allocatedTotalMinor, 1300000)
    assert.equal(targetedPlan.unallocatedMinor, 200000)
    assert.equal(targetedPlan.allocations[0].statement_id, 11)

    const unallocPlan = simulateClientRepaymentAllocation({
      amountMinor: 500000,
      unpaidStatements: [stmtNov, stmtOct],
      allocationMode: "unallocated",
    })
    assert.equal(unallocPlan.allocatedTotalMinor, 0)
    assert.equal(unallocPlan.unallocatedMinor, 500000)
  })

  it("formats signed deltas cleanly when Privacy Mode is off and masks strictly when on", () => {
    const posUnmasked = formatSignedAccountAmountOrMask(2700000, "INR", false, true, 2)
    assert.ok(posUnmasked.startsWith("+") && posUnmasked.includes("27,000.00"))
    assert.equal(formatSignedAccountAmountOrMask(2700000, "INR", true, true, 2), "••••••")

    const negUnmasked = formatSignedAccountAmountOrMask(-500000, "INR", false, true, 2)
    assert.ok(negUnmasked.startsWith("−") && negUnmasked.includes("5,000.00"))
    assert.equal(formatSignedAccountAmountOrMask(-500000, "INR", true, true, 2), "••••••")

    const zeroSigned = formatSignedAccountAmountOrMask(0, "INR", false, true, 2)
    assert.ok(!zeroSigned.startsWith("+"))
  })
})
