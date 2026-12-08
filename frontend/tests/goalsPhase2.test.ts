import assert from "node:assert/strict"
import { describe, it } from "node:test"
import {
  ALLOWED_GOAL_ICON_KEYS,
  FEATURED_GOAL_ICON_KEYS,
  formatGoalIconLabel,
  isAllowedGoalIconKey,
} from "@/constants/goalIconAllowlist"
import { DEFAULT_GOAL_FILTERS } from "@/features/goals/types"
import {
  buildGoalFilterChips,
  computeGoalTabCounts,
  filterAndSortGoals,
  getGoalAppliedFilterCount,
} from "@/features/goals/utils/goalsFilters"
import {
  buildGoalTransactionsUrl,
  formatGoalDateLabel,
  formatGoalPercent,
  getGoalFundabilityState,
  getGoalHealthBadgeLabel,
  getGoalProgressBarWidth,
  sortContributingTransactionsDesc,
} from "@/features/goals/utils/goalsPresentation"
import { deriveGoalWorkspaceSummary } from "@/features/goals/utils/goalsSummary"
import {
  buildCreateGoalPayload,
  buildInitialGoalFormState,
  buildUpdateGoalPayload,
  isGoalFormDirty,
  validateGoalForm,
} from "@/features/goals/utils/goalForm"
import {
  buildInitialFormState,
  EXTERNAL_TRANSFER_DESTINATION_VALUE,
  type TransactionGoalContext,
} from "@/features/transactions/utils/transactionForm"
import type { GoalContributingTransaction, GoalListItem } from "@/types/goal"

function makeGoal(overrides: Partial<GoalListItem> = {}): GoalListItem {
  return {
    public_id: overrides.public_id ?? "11111111-1111-4111-8111-111111111111",
    name: overrides.name ?? "Emergency Fund",
    target_amount_minor: overrides.target_amount_minor ?? 1000000,
    target_currency: overrides.target_currency ?? "INR",
    category_id: overrides.category_id === undefined ? 41 : overrides.category_id,
    category:
      overrides.category === undefined
        ? {
            category_id: 41,
            name: "Goal: Emergency Fund",
            type: "savings",
            icon_key: "ShieldCheck",
            is_active: true,
          }
        : overrides.category,
    start_date: overrides.start_date ?? "2026-01-01",
    end_date: overrides.end_date === undefined ? "2026-12-31" : overrides.end_date,
    priority: overrides.priority ?? "high",
    monthly_plan_minor:
      overrides.monthly_plan_minor === undefined ? 100000 : overrides.monthly_plan_minor,
    icon_key: overrides.icon_key === undefined ? "ShieldCheck" : overrides.icon_key,
    status: overrides.status ?? "active",
    progress_minor: overrides.progress_minor ?? 400000,
    allocated_minor: overrides.allocated_minor ?? 300000,
    transferred_minor: overrides.transferred_minor ?? 100000,
    on_time_progress_minor: overrides.on_time_progress_minor ?? 400000,
    post_deadline_minor: overrides.post_deadline_minor ?? 0,
    remaining_minor: overrides.remaining_minor ?? 600000,
    completion_percent: overrides.completion_percent ?? 40,
    required_monthly_minor:
      overrides.required_monthly_minor === undefined
        ? 100000
        : overrides.required_monthly_minor,
    months_remaining: overrides.months_remaining === undefined ? 6 : overrides.months_remaining,
    estimated_months_to_goal:
      overrides.estimated_months_to_goal === undefined
        ? 6
        : overrides.estimated_months_to_goal,
    estimated_completion_date:
      overrides.estimated_completion_date === undefined
        ? "2026-12-01"
        : overrides.estimated_completion_date,
    is_completed: overrides.is_completed ?? false,
    is_overdue: overrides.is_overdue ?? false,
    health_status: overrides.health_status ?? "on_track",
    attribution_warning:
      overrides.attribution_warning === undefined ? null : overrides.attribution_warning,
    created_at: overrides.created_at ?? "2026-01-01T00:00:00.000Z",
    updated_at: overrides.updated_at ?? "2026-12-01T00:00:00.000Z",
  }
}

function makeContribution(
  overrides: Partial<GoalContributingTransaction> = {},
): GoalContributingTransaction {
  return {
    transaction_id: overrides.transaction_id ?? 1,
    account_id: overrides.account_id ?? 10,
    account_name: overrides.account_name ?? "Salary Account",
    amount_minor: overrides.amount_minor ?? 50000,
    currency: overrides.currency ?? "INR",
    amount_base_minor: overrides.amount_base_minor ?? 50000,
    base_currency: overrides.base_currency ?? "INR",
    amount_in_target_minor: overrides.amount_in_target_minor ?? 50000,
    savings_mode: overrides.savings_mode ?? "allocate",
    transfer_destination: overrides.transfer_destination ?? null,
    timestamp: overrides.timestamp ?? "2026-06-01T10:00:00.000Z",
    accounting_date: overrides.accounting_date ?? null,
    effective_date: overrides.effective_date ?? "2026-06-01",
    description: overrides.description ?? "Monthly transfer",
  }
}

describe("Goals Phase 2 — allowlist, summary, multi-currency, filters, and presentation", () => {
  it("keeps the 49-key icon allowlist aligned with backend including Camera and ShieldCheck", () => {
    assert.equal(ALLOWED_GOAL_ICON_KEYS.length, 49)
    assert.equal(isAllowedGoalIconKey("Camera"), true)
    assert.equal(isAllowedGoalIconKey("ShieldCheck"), true)
    assert.equal(isAllowedGoalIconKey("Target"), true)
    assert.equal(isAllowedGoalIconKey(null), true)
    assert.equal(isAllowedGoalIconKey("UnknownIcon"), false)
    assert.equal(formatGoalIconLabel("ShieldCheck"), "Shield Check")

    for (const featuredKey of FEATURED_GOAL_ICON_KEYS) {
      assert.equal(isAllowedGoalIconKey(featuredKey), true)
    }
  })

  it("aggregates single-currency summary accurately and excludes archived goals from active totals", () => {
    const activeA = makeGoal({
      public_id: "a",
      target_amount_minor: 100000,
      progress_minor: 25000,
      remaining_minor: 75000,
      monthly_plan_minor: 15000,
      required_monthly_minor: 12500,
      health_status: "on_track",
    })
    const activeB = makeGoal({
      public_id: "b",
      priority: "medium",
      target_amount_minor: 200000,
      progress_minor: 50000,
      remaining_minor: 150000,
      monthly_plan_minor: 10000,
      required_monthly_minor: 25000,
      health_status: "needs_attention",
    })
    const archivedGoal = makeGoal({
      public_id: "c",
      status: "archived",
      health_status: "archived",
      target_amount_minor: 9999999,
      progress_minor: 8888888,
      remaining_minor: 1111111,
      monthly_plan_minor: 500000,
    })

    const summary = deriveGoalWorkspaceSummary(
      [activeA, activeB, archivedGoal],
      null,
      "INR",
    )

    assert.equal(summary.activeCount, 2)
    assert.equal(summary.archivedCount, 1)
    assert.equal(summary.isMultiCurrency, false)
    assert.equal(summary.scopedCurrency, "INR")
    assert.equal(summary.scopedMetrics.savedMinor, 75000)
    assert.equal(summary.scopedMetrics.targetMinor, 300000)
    assert.equal(summary.scopedMetrics.remainingMinor, 225000)
    assert.equal(summary.scopedMetrics.weightedProgressPercent, 25)
    assert.equal(summary.scopedMetrics.monthlyPlanMinor, 25000)
    assert.equal(summary.scopedMetrics.requiredMonthlyMinor, 37500)
    assert.equal(summary.topAttentionGoal?.public_id, "b")
  })

  it("never sums unlike currencies together when active goals span multiple currencies", () => {
    const inrGoal = makeGoal({
      public_id: "inr-1",
      target_currency: "INR",
      target_amount_minor: 500000,
      progress_minor: 200000,
      remaining_minor: 300000,
      monthly_plan_minor: 50000,
    })
    const usdGoal = makeGoal({
      public_id: "usd-1",
      target_currency: "USD",
      target_amount_minor: 100000,
      progress_minor: 60000,
      remaining_minor: 40000,
      monthly_plan_minor: 20000,
    })

    const scopedUsd = deriveGoalWorkspaceSummary([inrGoal, usdGoal], "USD", "INR")
    assert.equal(scopedUsd.isMultiCurrency, true)
    assert.deepEqual(scopedUsd.currencies.slice().sort(), ["INR", "USD"])
    assert.equal(scopedUsd.scopedCurrency, "USD")
    assert.equal(scopedUsd.scopedMetrics.savedMinor, 60000)
    assert.equal(scopedUsd.scopedMetrics.targetMinor, 100000)
    assert.equal(scopedUsd.otherCurrencyBuckets.length, 1)
    assert.equal(scopedUsd.otherCurrencyBuckets[0]?.currency, "INR")
    assert.equal(scopedUsd.otherCurrencyBuckets[0]?.savedMinor, 200000)
  })

  it("prioritizes attribution warnings and overdue goals cleanly in the attention strip", () => {
    const behindGoal = makeGoal({
      public_id: "behind",
      priority: "high",
      health_status: "needs_attention",
      is_overdue: false,
    })
    const overdueGoal = makeGoal({
      public_id: "overdue",
      priority: "medium",
      health_status: "needs_attention",
      is_overdue: true,
    })
    const legacyWarningGoal = makeGoal({
      public_id: "legacy",
      priority: "low",
      health_status: "completed",
      is_completed: true,
      attribution_warning: {
        code: "shared_category",
        message: "Shared category",
      },
    })

    const summary = deriveGoalWorkspaceSummary(
      [behindGoal, overdueGoal, legacyWarningGoal],
      null,
      "INR",
    )

    assert.deepEqual(
      summary.attentionGoals.map((g) => g.public_id),
      ["legacy", "overdue", "behind"],
    )
    assert.equal(summary.topAttentionGoal?.public_id, "legacy")
  })

  it("counts tabs, filters by status/search/attributes, sorts reliably, and builds filter chips", () => {
    const activeOnTrack = makeGoal({
      public_id: "1",
      name: "Japan Trip",
      priority: "medium",
      completion_percent: 60,
      remaining_minor: 40000,
      end_date: "2027-04-01",
      category_id: 11,
      category: {
        category_id: 11,
        name: "Goal: Japan Trip",
        type: "savings",
        icon_key: "Plane",
        is_active: true,
      },
    })
    const completedGoal = makeGoal({
      public_id: "2",
      name: "Laptop",
      priority: "high",
      is_completed: true,
      health_status: "completed",
      progress_minor: 150000,
      target_amount_minor: 150000,
      remaining_minor: 0,
      completion_percent: 100,
      category_id: 12,
    })
    const archivedGoal = makeGoal({
      public_id: "3",
      name: "Old Camera",
      status: "archived",
      health_status: "archived",
      category_id: 13,
      attribution_warning: { code: "missing_category", message: "Missing" },
    })

    const allGoals = [activeOnTrack, completedGoal, archivedGoal]
    assert.deepEqual(computeGoalTabCounts(allGoals), {
      active: 2,
      completed: 1,
      archived: 1,
      all: 3,
    })

    const filters = {
      ...DEFAULT_GOAL_FILTERS,
      priority: "high" as const,
      health: "completed" as const,
    }
    const filtered = filterAndSortGoals(allGoals, {
      tab: "active",
      searchQuery: "lap",
      filters,
      sortBy: "priority",
    })
    assert.deepEqual(
      filtered.map((g) => g.public_id),
      ["2"],
    )
    assert.equal(getGoalAppliedFilterCount(filters), 2)
    const chips = buildGoalFilterChips(filters, "lap", allGoals)
    assert.deepEqual(
      chips.map((c) => c.key),
      ["priority", "health", "search"],
    )
  })

  it("handles date formatting, fundability guards, deep-links, and newest-first activity sorting", () => {
    assert.equal(formatGoalDateLabel("2026-05-09"), "9 May 2026")
    assert.equal(formatGoalDateLabel(null), "Flexible timeline")
    assert.equal(formatGoalPercent(125.67), "125.7%")
    assert.equal(getGoalProgressBarWidth(140), 100)
    assert.equal(getGoalProgressBarWidth(-5), 0)

    const overdue = makeGoal({ is_overdue: true, health_status: "needs_attention" })
    assert.equal(getGoalHealthBadgeLabel(overdue), "Overdue")

    const unlinked = makeGoal({ category_id: null, category: null })
    assert.equal(getGoalFundabilityState(unlinked).canFund, false)
    assert.equal(buildGoalTransactionsUrl(unlinked), null)

    const deactivated = makeGoal({
      category: {
        category_id: 41,
        name: "Goal: Emergency Fund",
        type: "savings",
        icon_key: "ShieldCheck",
        is_active: false,
      },
    })
    assert.equal(getGoalFundabilityState(deactivated).canFund, false)

    const active = makeGoal({ category_id: 41 })
    assert.equal(getGoalFundabilityState(active).canFund, true)
    assert.equal(
      buildGoalTransactionsUrl(active, 99),
      "/transactions?type=savings&category_id=41&transaction_id=99",
    )

    const sorted = sortContributingTransactionsDesc([
      makeContribution({ transaction_id: 1, timestamp: "2026-05-01T10:00:00.000Z" }),
      makeContribution({ transaction_id: 3, timestamp: "2026-06-15T10:00:00.000Z" }),
      makeContribution({ transaction_id: 2, timestamp: "2026-06-15T10:00:00.000Z" }),
    ])
    assert.deepEqual(
      sorted.map((item) => item.transaction_id),
      [3, 2, 1],
    )
  })

  it("validates goal forms across currency exponents, timeline constraints, and null vs zero monthly plan", () => {
    const jpyCreate = buildInitialGoalFormState("create", null, "JPY")
    assert.equal(jpyCreate.targetCurrency, "JPY")
    jpyCreate.name = "Camera Gear"
    jpyCreate.targetAmountInput = "150000"
    jpyCreate.startDate = "2026-05-01"
    jpyCreate.endDate = "2026-04-30"
    jpyCreate.monthlyPlanInput = "1000"
    jpyCreate.iconKey = "Camera"

    const badDateErrors = validateGoalForm(jpyCreate, "create")
    assert.ok(badDateErrors.endDate)

    jpyCreate.endDate = "2026-10-01"
    assert.deepEqual(validateGoalForm(jpyCreate, "create"), {})
    const createPayload = buildCreateGoalPayload(jpyCreate)
    assert.equal(createPayload.target_amount_minor, 150000)
    assert.equal(createPayload.monthly_plan_minor, 1000)
    assert.equal(createPayload.icon_key, "Camera")

    const editNullPlanGoal = makeGoal({
      target_amount_minor: 500000,
      target_currency: "INR",
      start_date: "2026-01-01",
      end_date: null,
      monthly_plan_minor: null,
      icon_key: "ShieldCheck",
    })
    const editNullForm = buildInitialGoalFormState("edit", editNullPlanGoal, "INR")
    assert.equal(editNullForm.monthlyPlanInput, "")
    assert.equal(isGoalFormDirty(editNullForm, editNullForm), false)
    const editNullPayload = buildUpdateGoalPayload(editNullForm)
    assert.equal(editNullPayload.monthly_plan_minor, null)
    assert.equal("start_date" in editNullPayload, false)

    const editZeroPlanGoal = makeGoal({ monthly_plan_minor: 0 })
    const editZeroForm = buildInitialGoalFormState("edit", editZeroPlanGoal, "INR")
    assert.equal(editZeroForm.monthlyPlanInput, "0.00")
    const modified = { ...editZeroForm, name: "Renamed Goal" }
    assert.equal(isGoalFormDirty(editZeroForm, modified), true)
  })

  it("prefills CreateTransactionModal initial state safely for goal Add Savings without affecting standard transactions", () => {
    const standardCreate = buildInitialFormState("create", null)
    assert.equal(standardCreate.type, "expense")
    assert.equal(standardCreate.categoryId, "")
    assert.equal(standardCreate.savingsMode, "allocate")

    const goalContext: TransactionGoalContext = {
      goalPublicId: "goal-uuid-1",
      goalName: "House Down Payment",
      categoryId: 77,
      targetCurrency: "INR",
      remainingMinor: 250000,
      startDate: "2026-03-01",
      endDate: "2027-03-01",
    }
    const allocatePrefill = buildInitialFormState("create", null, goalContext)
    assert.equal(allocatePrefill.type, "savings")
    assert.equal(allocatePrefill.categoryId, "77")
    assert.equal(allocatePrefill.savingsMode, "allocate")
    assert.equal(allocatePrefill.destinationAccountId, "")

    const transferPrefill = buildInitialFormState("create", null, {
      ...goalContext,
      defaultSavingsMode: "transfer",
    })
    assert.equal(transferPrefill.type, "savings")
    assert.equal(transferPrefill.savingsMode, "transfer")
    assert.equal(transferPrefill.destinationAccountId, EXTERNAL_TRANSFER_DESTINATION_VALUE)
  })

  it("covers empty goals, archived-only goals, all sort comparators, 3-decimal currencies, and max bounds", () => {
    const emptySummary = deriveGoalWorkspaceSummary([], null, "INR")
    assert.equal(emptySummary.activeCount, 0)
    assert.equal(emptySummary.isMultiCurrency, false)
    assert.equal(emptySummary.scopedMetrics.savedMinor, 0)
    assert.equal(emptySummary.topAttentionGoal, null)

    const archivedOnly = deriveGoalWorkspaceSummary(
      [
        makeGoal({
          status: "archived",
          health_status: "archived",
          progress_minor: 50000,
          target_amount_minor: 100000,
        }),
      ],
      null,
      "INR",
    )
    assert.equal(archivedOnly.activeCount, 0)
    assert.equal(archivedOnly.archivedCount, 1)
    assert.equal(archivedOnly.scopedMetrics.savedMinor, 0)

    const g1 = makeGoal({
      public_id: "g1",
      name: "Beta",
      completion_percent: 20,
      remaining_minor: 80000,
      end_date: "2027-01-01",
    })
    const g2 = makeGoal({
      public_id: "g2",
      name: "Alpha",
      completion_percent: 90,
      remaining_minor: 10000,
      end_date: "2026-09-01",
    })

    assert.deepEqual(
      filterAndSortGoals([g1, g2], {
        tab: "active",
        searchQuery: "",
        filters: DEFAULT_GOAL_FILTERS,
        sortBy: "completion",
      }).map((g) => g.public_id),
      ["g2", "g1"],
    )
    assert.deepEqual(
      filterAndSortGoals([g1, g2], {
        tab: "active",
        searchQuery: "",
        filters: DEFAULT_GOAL_FILTERS,
        sortBy: "target_date",
      }).map((g) => g.public_id),
      ["g2", "g1"],
    )
    assert.deepEqual(
      filterAndSortGoals([g1, g2], {
        tab: "active",
        searchQuery: "",
        filters: DEFAULT_GOAL_FILTERS,
        sortBy: "remaining",
      }).map((g) => g.public_id),
      ["g1", "g2"],
    )
    assert.deepEqual(
      filterAndSortGoals([g1, g2], {
        tab: "active",
        searchQuery: "",
        filters: DEFAULT_GOAL_FILTERS,
        sortBy: "name",
      }).map((g) => g.public_id),
      ["g2", "g1"],
    )

    const kwdForm = buildInitialGoalFormState("create", null, "KWD")
    kwdForm.name = "Kuwaiti Reserve"
    kwdForm.targetAmountInput = "12.345"
    kwdForm.startDate = "2026-02-30"
    const invalidDateErrors = validateGoalForm(kwdForm, "create")
    assert.ok(invalidDateErrors.startDate)

    kwdForm.startDate = "2026-02-28"
    assert.deepEqual(validateGoalForm(kwdForm, "create"), {})
    assert.equal(buildCreateGoalPayload(kwdForm).target_amount_minor, 12345)

    kwdForm.targetAmountInput = "99999999999999"
    assert.ok(validateGoalForm(kwdForm, "create").targetAmount)
  })
})
