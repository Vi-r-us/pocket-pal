import assert from "node:assert/strict"
import { describe, it } from "node:test"
import {
  buildContributionTableRows,
  buildFundingMixSlices,
  buildPaceTableRows,
  formatGoalCompactAxis,
  formatGoalPaceVarianceText,
  formatMixPercentLabel,
  formatReportingScopeCaption,
  selectChartXTicks,
} from "@/features/goals/utils/goalsAnalytics"
import { deriveGoalSmartInsights } from "@/features/goals/utils/goalsInsights"
import {
  addUtcMonths,
  deriveGoalPlannerBounds,
  parsePlannerInputToMinor,
  simulateGoalCompletion,
} from "@/features/goals/utils/goalsPlanner"
import type {
  GoalContributionsSummary,
  GoalFundingMix,
  GoalListItem,
  GoalPaceSeries,
} from "@/types/goal"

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

describe("Goals Phase 3 — analytics formatting, adaptive planner math, and explainable insights", () => {
  it("handles Funding Mix slices, zero-total guards, reporting captions, and X-tick sampling cleanly", () => {
    const emptyMix: GoalFundingMix = {
      window_months: 6,
      reporting_currency: "INR",
      reporting_scope: "single_currency",
      total_minor: 0,
      allocated_minor: 0,
      transferred_minor: 0,
      unclassified_minor: 0,
      allocated_percent: 0,
      transferred_percent: 0,
      unclassified_percent: 0,
    }
    const zeroSlices = buildFundingMixSlices(emptyMix)
    assert.equal(zeroSlices.length, 2)
    assert.equal(zeroSlices[0]?.percent, 0)
    assert.equal(formatMixPercentLabel(0), "0%")

    const mixedWithLegacy: GoalFundingMix = {
      ...emptyMix,
      reporting_scope: "fx_converted",
      total_minor: 10000,
      allocated_minor: 6000,
      transferred_minor: 3000,
      unclassified_minor: 1000,
      allocated_percent: 60,
      transferred_percent: 30,
      unclassified_percent: 10,
    }
    const legacySlices = buildFundingMixSlices(mixedWithLegacy)
    assert.equal(legacySlices.length, 3)
    assert.equal(legacySlices[2]?.key, "unclassified")
    assert.equal(formatMixPercentLabel(33.3), "33.3%")

    const contributions: GoalContributionsSummary = {
      months: 12,
      reporting_currency: "INR",
      reporting_scope: "fx_converted",
      currency_only: false,
      included_currencies: ["INR", "USD"],
      series: [
        {
          month_key: "2026-01",
          label: "Jan '26",
          is_incomplete: false,
          allocated_minor: 10000,
          transferred_minor: 5000,
          unclassified_minor: 0,
          total_minor: 15000,
        },
        {
          month_key: "2026-02",
          label: "Feb '26",
          is_incomplete: false,
          allocated_minor: 0,
          transferred_minor: 0,
          unclassified_minor: 0,
          total_minor: 0,
        },
        {
          month_key: "2026-03",
          label: "Mar '26",
          is_incomplete: true,
          allocated_minor: 20000,
          transferred_minor: 0,
          unclassified_minor: 0,
          total_minor: 20000,
        },
      ],
      totals: {
        allocated_minor: 30000,
        transferred_minor: 5000,
        unclassified_minor: 0,
        total_minor: 35000,
      },
    }

    assert.equal(
      formatReportingScopeCaption(contributions),
      "Converted to INR from USD using transaction-date FX",
    )
    assert.equal(buildContributionTableRows(contributions).length, 3)
    assert.deepEqual(
      selectChartXTicks(contributions.series, 2, (item) => item.label),
      ["Jan '26", "Mar '26"],
    )
    assert.ok(formatGoalCompactAxis(1500000, "USD").includes("$"))

    const pace: GoalPaceSeries = {
      goal_public_id: "g1",
      goal_name: "Trip",
      goal_status: "active",
      target_currency: "INR",
      target_amount_minor: 100000,
      start_date: "2026-01-01",
      end_date: "2026-12-31",
      actual_saved_minor: 60000,
      future_attributed_minor: 0,
      total_goal_progress_minor: 60000,
      even_target_pace_minor: 50000,
      variance_minor: 10000,
      reconstruction_note: "Note",
      points: [
        {
          month_key: "2026-06",
          label: "Jun '26",
          cutoff_date: "2026-06-30",
          is_current_period: true,
          actual_saved_minor: 60000,
          even_target_pace_minor: 50000,
        },
      ],
    }
    assert.equal(buildPaceTableRows(pace).length, 1)
    assert.ok(formatGoalPaceVarianceText(pace).includes("ahead of even pace"))
  })

  it("derives adaptive planner bounds per currency and runs deterministic leap-year/month-end projections", () => {
    const jpyGoal = makeGoal({
      target_currency: "JPY",
      target_amount_minor: 1200000,
      remaining_minor: 800000,
      monthly_plan_minor: 80000,
      required_monthly_minor: 100000,
    })
    const jpyBounds = deriveGoalPlannerBounds(jpyGoal)
    assert.equal(jpyBounds.minorUnit, 0)
    assert.equal(jpyBounds.scale, 1)
    assert.ok(jpyBounds.maxMajor >= 160000)

    const kwdInput = parsePlannerInputToMinor("12.345", "KWD")
    assert.equal(kwdInput.minor, 12345)
    assert.equal(kwdInput.error, "")

    // UTC month-end + leap-year rollover safety (Jan 31 + 1 month -> Feb 29 in 2024 leap year / Feb 28 in 2026)
    assert.equal(addUtcMonths("2024-01-31", 1), "2024-02-29")
    assert.equal(addUtcMonths("2026-01-31", 1), "2026-02-28")
    assert.equal(addUtcMonths("2026-11-30", 2), "2027-01-30")

    // Exact ceiling division: 600000 remaining / 100000 mo -> 6 months
    const timed = simulateGoalCompletion({
      goal: makeGoal({
        remaining_minor: 600000,
        end_date: "2026-12-31",
        is_overdue: false,
        is_completed: false,
      }),
      simulatedMonthlyMinor: 100000,
      todayIso: "2026-06-15",
    })
    assert.equal(timed.status, "projected")
    assert.equal(timed.monthsToGoal, 6)
    assert.equal(timed.estimatedFinishIso, "2026-12-15")
    assert.equal(timed.deadlineStatus, "on_pace")

    // Zero monthly plan -> "No estimate" without Infinity/NaN
    const zeroSim = simulateGoalCompletion({
      goal: makeGoal({ remaining_minor: 600000, end_date: "2026-12-31" }),
      simulatedMonthlyMinor: 0,
      todayIso: "2026-06-15",
    })
    assert.equal(zeroSim.status, "unscheduled")
    assert.equal(zeroSim.monthsToGoal, null)
    assert.equal(zeroSim.estimatedFinishLabel, "No estimate")

    // Completed goal -> 0 months, Completed
    const completedSim = simulateGoalCompletion({
      goal: makeGoal({ remaining_minor: 0, is_completed: true }),
      simulatedMonthlyMinor: 50000,
      todayIso: "2026-06-15",
    })
    assert.equal(completedSim.status, "completed")
    assert.equal(completedSim.monthsToGoal, 0)
    assert.equal(completedSim.estimatedFinishLabel, "Completed")

    // Flexible deadline goal -> flexible deadlineStatus
    const flexibleSim = simulateGoalCompletion({
      goal: makeGoal({ remaining_minor: 50000, end_date: null }),
      simulatedMonthlyMinor: 10000,
      todayIso: "2026-06-15",
    })
    assert.equal(flexibleSim.deadlineStatus, "flexible")
    assert.equal(flexibleSim.monthsToGoal, 5)
  })

  it("derives deduplicated smart insights with deterministic precedence and never warns on completed goals", () => {
    const completedGoal = makeGoal({
      public_id: "done-1",
      name: "Laptop",
      is_completed: true,
      health_status: "completed",
      remaining_minor: 0,
      progress_minor: 150000,
      target_amount_minor: 150000,
      monthly_plan_minor: 0,
      required_monthly_minor: 99999,
      is_overdue: true, // Completed goals should never emit overdue warnings
    })
    const attributionGoal = makeGoal({
      public_id: "attr-1",
      name: "Shared Goal",
      attribution_warning: { code: "shared_category", message: "Shared category" },
      is_overdue: true,
    })
    const shortfallGoal = makeGoal({
      public_id: "short-1",
      name: "Travel",
      monthly_plan_minor: 10000,
      required_monthly_minor: 25000,
      health_status: "needs_attention",
    })
    const archivedGoal = makeGoal({
      public_id: "arch-1",
      name: "Archived Car",
      status: "archived",
      health_status: "archived",
      is_overdue: true,
    })

    const insights = deriveGoalSmartInsights({
      goals: [completedGoal, attributionGoal, shortfallGoal, archivedGoal],
      maxItems: 5,
    })

    // Archived ignored, 1 insight per distinct active goal, strict priority order
    assert.deepEqual(
      insights.map((item) => [item.goalPublicId, item.code]),
      [
        ["attr-1", "attribution_warning"],
        ["short-1", "plan_shortfall"],
        ["done-1", "completed_milestone"],
      ],
    )

    // Healthy workspace returns calm fallback
    const allGood = deriveGoalSmartInsights({
      goals: [makeGoal({ health_status: "on_track", monthly_plan_minor: 100000, required_monthly_minor: 100000 })],
    })
    assert.equal(allGood.length, 1)
    assert.equal(allGood[0]?.code, "all_good")

    // Updates reflect ahead-of-pace & not-started triggers cleanly
    const paceFocusGoal = makeGoal({
      public_id: "pace-1",
      name: "House Reserve",
      health_status: "on_track",
      monthly_plan_minor: 150000,
      required_monthly_minor: 100000,
    })
    const notStartedGoal = makeGoal({
      public_id: "start-1",
      name: "New Camera",
      progress_minor: 0,
      health_status: "not_started",
      monthly_plan_minor: null,
      required_monthly_minor: 20000,
    })
    const dynamicInsights = deriveGoalSmartInsights({
      goals: [paceFocusGoal, notStartedGoal],
      focusPace: {
        goal_public_id: "pace-1",
        goal_name: "House Reserve",
        goal_status: "active",
        target_currency: "INR",
        target_amount_minor: 1000000,
        start_date: "2026-01-01",
        end_date: "2026-12-31",
        actual_saved_minor: 600000,
        future_attributed_minor: 0,
        total_goal_progress_minor: 600000,
        even_target_pace_minor: 500000,
        variance_minor: 100000,
        reconstruction_note: "Note",
        points: [],
      },
    })
    assert.deepEqual(
      dynamicInsights.map((i) => i.code),
      ["not_started", "ahead_of_pace"],
    )
  })
})
