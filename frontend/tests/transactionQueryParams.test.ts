import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { buildTransactionQueryParams } from "@/features/transactions/utils/queryParams"
import { DEFAULT_ADVANCED_FILTERS, DEFAULT_PERIOD_FILTER } from "@/types/transaction"

describe("buildTransactionQueryParams", () => {
  it("maps valid integer filters and expands month period into date_from and date_to", () => {
    const params = buildTransactionQueryParams({
      appliedFilters: {
        ...DEFAULT_ADVANCED_FILTERS,
        type: "expense",
        source: "manual",
        account_id: " 12 ",
        category_id: "abc",
        amount_min: "100",
        amount_max: "5000",
      },
      searchQuery: "coffee",
      period: { mode: "month", yyyyMm: 202607 },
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

  it("maps custom range and omits date bounds in all-time mode", () => {
    const customBounded = buildTransactionQueryParams({
      appliedFilters: DEFAULT_ADVANCED_FILTERS,
      searchQuery: "",
      period: { mode: "custom", dateFrom: "2026-06-05", dateTo: "2026-06-20" },
    })

    assert.deepEqual(customBounded, {
      date_from: "2026-06-05",
      date_to: "2026-06-20",
    })

    const customStartOnly = buildTransactionQueryParams({
      appliedFilters: DEFAULT_ADVANCED_FILTERS,
      searchQuery: "",
      period: { mode: "custom", dateFrom: "2026-06-05", dateTo: "" },
    })

    assert.deepEqual(customStartOnly, {
      date_from: "2026-06-05",
    })

    const allTime = buildTransactionQueryParams({
      appliedFilters: DEFAULT_ADVANCED_FILTERS,
      searchQuery: "",
      period: DEFAULT_PERIOD_FILTER,
    })

    assert.deepEqual(allTime, {})
  })
})
