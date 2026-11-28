import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { buildTransactionQueryParams } from "@/features/transactions/utils/queryParams"
import { DEFAULT_ADVANCED_FILTERS } from "@/types/transaction"

describe("buildTransactionQueryParams", () => {
  it("maps valid integer filters and overrides custom dates when selectedYyyyMm is set", () => {
    const params = buildTransactionQueryParams({
      appliedFilters: {
        ...DEFAULT_ADVANCED_FILTERS,
        type: "expense",
        source: "manual",
        account_id: " 12 ",
        category_id: "abc",
        amount_min: "100",
        amount_max: "5000",
        date_from: "2026-01-01",
        date_to: "2026-01-31",
      },
      searchQuery: "coffee",
      selectedYyyyMm: 202607,
      pagination: { page: 2, limit: 25, sort_by: "timestamp", sort_order: "desc" },
    })

    assert.deepEqual(params, {
      page: 2,
      limit: 25,
      sort_by: "timestamp",
      sort_order: "desc",
      type: "expense",
      q: "coffee",
      source: "manual",
      account_id: 12,
      amount_min: 100,
      amount_max: 5000,
      date_from: "2026-07-01",
      date_to: "2026-07-31",
    })
  })

  it("preserves explicit date_from and date_to when selectedYyyyMm is null", () => {
    const params = buildTransactionQueryParams({
      appliedFilters: {
        ...DEFAULT_ADVANCED_FILTERS,
        date_from: "2026-06-05",
        date_to: "2026-06-20",
      },
      searchQuery: "",
      selectedYyyyMm: null,
    })

    assert.deepEqual(params, {
      date_from: "2026-06-05",
      date_to: "2026-06-20",
    })
  })
})
