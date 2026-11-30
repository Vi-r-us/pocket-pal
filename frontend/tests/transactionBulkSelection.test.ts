import assert from "node:assert/strict"
import { describe, it } from "node:test"
import {
  activateAllMatchingScope,
  buildBulkApiScope,
  EMPTY_SELECTION_SCOPE,
  getEffectiveSelectedCount,
  getVisiblePageCheckState,
  isAllMatchingActive,
  isRowSelectedInScope,
  removeIdsFromSelectionScope,
  summarizeCachedRowsForBulk,
  toBulkFilterPayload,
  togglePageInScope,
  toggleTransactionInScope,
} from "../src/features/transactions/utils/bulkSelection.js"
import type { TransactionTableRow } from "../src/features/transactions/utils/presentation.js"
import type { TransactionSelectionScope } from "../src/types/transaction.js"

const makeRow = (
  id: number,
  type: "expense" | "income" | "savings",
  categoryId = 3,
  metadata: Record<string, unknown> | null = null,
): TransactionTableRow => ({
  transaction_id: id,
  timestamp: "2026-11-28T10:00:00.000Z",
  description: `Tx ${id}`,
  notes: null,
  amount_minor: 1000,
  currency: "INR",
  type,
  source: "manual",
  account_name: "Bank 1",
  account_currency_code: "INR",
  category_name: "General",
  category_icon_key: null,
  category_group_icon_key: null,
  account_id: 1,
  category_id: categoryId,
  raw_transaction: {
    transaction_id: id,
    amount_minor: 1000,
    currency: "INR",
    type,
    source: "manual",
    description: `Tx ${id}`,
    notes: null,
    metadata,
    timestamp: "2026-11-28T10:00:00.000Z",
    accounting_date: null,
    account: { account_id: 1, name: "Bank 1", currency_code: "INR" },
    category: {
      category_id: categoryId,
      group_id: 1,
      name: "General",
      type,
      icon_key: null,
      group: null,
    },
  },
})

describe("transaction bulk selection scope & eligibility helpers", () => {
  it("supports toggling individual transactions, current page, and cross-page persistence", () => {
    let scope = EMPTY_SELECTION_SCOPE
    assert.equal(getEffectiveSelectedCount(scope), 0)
    assert.equal(getVisiblePageCheckState(scope, [1, 2, 3]), "none")

    // Single selection
    scope = toggleTransactionInScope(scope, 1)
    assert.equal(getEffectiveSelectedCount(scope), 1)
    assert.equal(isRowSelectedInScope(scope, 1), true)
    assert.equal(getVisiblePageCheckState(scope, [1, 2, 3]), "some")

    // Select current page 1
    scope = togglePageInScope(scope, [1, 2, 3])
    assert.equal(getEffectiveSelectedCount(scope), 3)
    assert.equal(getVisiblePageCheckState(scope, [1, 2, 3]), "all")

    // Navigate to page 2 ([4, 5, 6]) and select item 5: page 1 IDs remain preserved!
    assert.equal(getVisiblePageCheckState(scope, [4, 5, 6]), "none")
    scope = toggleTransactionInScope(scope, 5)
    assert.deepEqual(scope, { kind: "ids", ids: [1, 2, 3, 5] })
    assert.equal(getEffectiveSelectedCount(scope), 4)

    // Deselect page 1 while keeping page 2 item 5
    scope = togglePageInScope(scope, [1, 2, 3])
    assert.deepEqual(scope, { kind: "ids", ids: [5] })
  })

  it("handles server-backed all-matching scope with per-row exclusions and auto-downgrade when all excluded", () => {
    let scope = activateAllMatchingScope(46)
    assert.equal(isAllMatchingActive(scope), true)
    assert.equal(getEffectiveSelectedCount(scope), 46)
    assert.equal(isRowSelectedInScope(scope, 10), true)

    // Unchecking one row adds it to exclusions
    scope = toggleTransactionInScope(scope, 10)
    assert.equal(isAllMatchingActive(scope), false)
    assert.equal(getEffectiveSelectedCount(scope), 45)
    assert.equal(isRowSelectedInScope(scope, 10), false)

    // Toggle page [10, 11, 12] when only some selected adds missing [10] back cleanly
    scope = togglePageInScope(scope, [10, 11, 12])
    assert.equal(isAllMatchingActive(scope), true)
    assert.equal(getEffectiveSelectedCount(scope), 46)

    // Downgrades to empty if every item in expectedTotal=2 is excluded
    const smallAll = activateAllMatchingScope(2)
    const oneLeft = toggleTransactionInScope(smallAll, 1)
    const zeroLeft = toggleTransactionInScope(oneLeft, 2)
    assert.deepEqual(zeroLeft, EMPTY_SELECTION_SCOPE)
  })

  it("reconciles deleted IDs cleanly and builds strict API scopes", () => {
    const scope: TransactionSelectionScope = { kind: "ids", ids: [11, 12, 13] }
    assert.deepEqual(removeIdsFromSelectionScope(scope, [12]), {
      kind: "ids",
      ids: [11, 13],
    })

    const allScope = toggleTransactionInScope(activateAllMatchingScope(10), 4)
    assert.deepEqual(removeIdsFromSelectionScope(allScope, [4]), EMPTY_SELECTION_SCOPE)

    const filterPayload = toBulkFilterPayload({
      q: "zepto",
      type: "expense",
      page: 2,
      limit: 10,
      sort_by: "timestamp",
      sort_order: "desc",
    })
    assert.deepEqual(filterPayload, { q: "zepto", type: "expense" })

    assert.deepEqual(buildBulkApiScope(allScope, filterPayload, true), {
      mode: "filter",
      filters: { q: "zepto", type: "expense" },
      exclude_ids: [4],
      expected_total: 10,
    })
  })

  it("detects mixed types, linked transfers, amortized slices, and uniform categories cleanly", () => {
    const uniformExpense = summarizeCachedRowsForBulk([
      makeRow(1, "expense", 7),
      makeRow(2, "expense", 7),
    ])
    assert.equal(uniformExpense?.can_bulk_recategorize, true)
    assert.equal(uniformExpense?.common_category_id, 7)

    const mixed = summarizeCachedRowsForBulk([
      makeRow(1, "expense", 7),
      makeRow(2, "income", 8),
    ])
    assert.equal(mixed?.can_bulk_recategorize, false)
    assert.equal(mixed?.recategorize_block_reason, "mixed_types")

    const amortized = summarizeCachedRowsForBulk([
      makeRow(1, "expense", 7, { amortization: { group_id: "g1", index: 0, count: 3 } }),
    ])
    assert.equal(amortized?.can_bulk_recategorize, false)
    assert.equal(amortized?.recategorize_block_reason, "linked_transactions")

    const transfer = summarizeCachedRowsForBulk([
      makeRow(1, "savings", 9, { savings_mode: "transfer", transfer_leg: "primary", destination_account_id: 2 }),
    ])
    assert.equal(transfer?.can_bulk_recategorize, false)
    assert.equal(transfer?.recategorize_block_reason, "linked_transactions")
  })
})
