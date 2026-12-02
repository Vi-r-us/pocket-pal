import type { BudgetCategoryType } from "./types"

export const BUDGET_CATEGORY_TYPES: BudgetCategoryType[] = [
  "expense",
  "income",
  "savings",
]

export const BUDGET_TYPE_PALETTES: Record<BudgetCategoryType, string[]> = {
  expense: [
    "var(--alloc-1)",
    "var(--alloc-2)",
    "var(--alloc-3)",
    "var(--alloc-4)",
    "var(--alloc-5)",
    "var(--alloc-6)",
  ],
  income: [
    "var(--alloc-1)",
    "var(--alloc-2)",
    "var(--alloc-3)",
    "var(--alloc-4)",
    "var(--alloc-5)",
    "var(--alloc-6)",
  ],
  savings: [
    "var(--type-savings)",
    "color-mix(in srgb, var(--type-savings) 82%, white)",
    "color-mix(in srgb, var(--type-savings) 68%, white)",
    "color-mix(in srgb, var(--type-savings) 54%, white)",
    "color-mix(in srgb, var(--type-savings) 40%, white)",
    "color-mix(in srgb, var(--type-savings) 28%, white)",
  ],
}

export const BUDGET_BAR_SERIES_COLORS: Record<
  BudgetCategoryType,
  { budget: string; actual: string }
> = {
  expense: {
    budget: "var(--muted-foreground)",
    actual: "var(--trend-positive)",
  },
  income: {
    budget: "var(--muted-foreground)",
    actual: "var(--type-income)",
  },
  savings: {
    budget: "var(--muted-foreground)",
    actual: "var(--type-savings)",
  },
}
