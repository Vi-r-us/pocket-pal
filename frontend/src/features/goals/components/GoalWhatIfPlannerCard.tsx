import { useMemo, useRef, useState } from "react"
import {
  CheckCircle2,
  Loader2,
  RotateCcw,
  TrendingUp,
} from "lucide-react"
import { toast } from "sonner"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Slider } from "@/components/ui/slider"
import { formatMinorCurrency } from "@/features/transactions/utils/presentation"
import { isAllowedDecimalAmountKey } from "@/features/transactions/utils/transactionForm"
import { getInlineErrorMessage } from "@/lib/errors/normalize"
import { cn } from "@/lib/utils"
import type { GoalDetail, GoalListItem } from "@/types/goal"
import { updateGoal } from "../api/goalsApi"
import { sanitizeDecimalAmountInput } from "../utils/goalForm"
import {
  deriveGoalPlannerBounds,
  formatPlannerMinorToInput,
  parsePlannerInputToMinor,
  simulateGoalCompletion,
} from "../utils/goalsPlanner"
import { getTodayIsoDate } from "../utils/goalsPresentation"

type GoalWhatIfPlannerCardProps = {
  goals: readonly GoalListItem[]
  selectedGoalId: string | null
  onSelectGoalId: (publicId: string) => void
  onPlanSaved: (updated: GoalDetail) => void
}

type GoalPlannerControlsProps = {
  goal: GoalListItem
  onPlanSaved: (updated: GoalDetail) => void
}

const DEADLINE_STATUS_STYLES = {
  completed: "text-trend-positive",
  on_pace: "text-trend-positive",
  behind_pace: "text-warning",
  overdue: "text-trend-negative",
  flexible: "text-soft",
} as const

const GoalPlannerControls = ({ goal, onPlanSaved }: GoalPlannerControlsProps) => {
  const bounds = useMemo(() => deriveGoalPlannerBounds(goal), [goal])
  const [simulatedMinor, setSimulatedMinor] = useState(
    () => bounds.defaultMonthlyMinor,
  )
  const [numericInput, setNumericInput] = useState(() =>
    formatPlannerMinorToInput(bounds.defaultMonthlyMinor, bounds.currencyCode),
  )
  const [inputError, setInputError] = useState("")
  const [saveError, setSaveError] = useState("")
  const [isSaving, setIsSaving] = useState(false)
  const savingRef = useRef(false)

  const todayIso = getTodayIsoDate()
  const simulation = useMemo(
    () =>
      simulateGoalCompletion({
        goal,
        simulatedMonthlyMinor: simulatedMinor,
        todayIso,
      }),
    [goal, simulatedMinor, todayIso],
  )

  const savedMinor = goal.monthly_plan_minor
  const isDirtyVsSaved =
    savedMinor === null ? simulatedMinor > 0 : simulatedMinor !== savedMinor
  const sliderMajor = Math.min(
    bounds.maxMajor,
    Math.max(bounds.minMajor, simulatedMinor / bounds.scale),
  )

  const handleSliderChange = (nextValues: number[]) => {
    const nextMajor = nextValues[0] ?? 0
    const nextMinor = Math.round(nextMajor * bounds.scale)
    setSimulatedMinor(nextMinor)
    setNumericInput(formatPlannerMinorToInput(nextMinor, bounds.currencyCode))
    setInputError("")
    setSaveError("")
  }

  const handleNumericChange = (raw: string) => {
    const sanitized = sanitizeDecimalAmountInput(raw, bounds.currencyCode)
    setNumericInput(sanitized)
    setSaveError("")
    if (!sanitized.trim()) {
      setSimulatedMinor(0)
      setInputError("")
      return
    }
    const parsed = parsePlannerInputToMinor(sanitized, bounds.currencyCode)
    if (parsed.error || parsed.minor === null) {
      setInputError(parsed.error)
      return
    }
    setInputError("")
    setSimulatedMinor(parsed.minor)
  }

  const handleResetToSaved = () => {
    const fallbackMinor = bounds.defaultMonthlyMinor
    setSimulatedMinor(fallbackMinor)
    setNumericInput(formatPlannerMinorToInput(fallbackMinor, bounds.currencyCode))
    setInputError("")
    setSaveError("")
  }

  const handleSavePlan = async () => {
    if (savingRef.current || isSaving || goal.status === "archived") return

    let minorToSave = simulatedMinor
    if (numericInput.trim() !== "") {
      const parsed = parsePlannerInputToMinor(numericInput, bounds.currencyCode)
      if (parsed.error || parsed.minor === null) {
        setInputError(parsed.error)
        return
      }
      minorToSave = parsed.minor
    } else {
      minorToSave = 0
    }

    setSaveError("")
    setIsSaving(true)
    savingRef.current = true

    try {
      const updated = await updateGoal(goal.public_id, {
        monthly_plan_minor: minorToSave,
      })
      onPlanSaved(updated)
      toast.success(
        `Saved ${formatMinorCurrency(minorToSave, bounds.currencyCode)}/mo plan for "${goal.name}".`,
      )
    } catch (error) {
      setSaveError(
        getInlineErrorMessage(error, "Could not update monthly savings plan"),
      )
    } finally {
      setIsSaving(false)
      savingRef.current = false
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[16px] border border-stroke bg-card p-3.5">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-muted-foreground">
            Simulated monthly contribution
          </p>
          <p className="mt-1 text-2xl font-bold tracking-[-0.035em] text-foreground tabular-nums">
            {formatMinorCurrency(simulatedMinor, bounds.currencyCode)}
            <span className="ml-1 text-xs font-medium text-muted-foreground">
              /mo
            </span>
          </p>
          <p className="mt-1 text-[11px] text-soft tabular-nums">
            Saved monthly plan:{" "}
            <strong className="font-semibold text-foreground">
              {savedMinor !== null
                ? `${formatMinorCurrency(savedMinor, bounds.currencyCode)}/mo`
                : "Not set"}
            </strong>
          </p>
        </div>

        <span className="grid size-10 shrink-0 place-items-center rounded-[13px] border border-stroke-strong bg-chip text-v3-accent">
          <TrendingUp className="size-4" aria-hidden />
        </span>
      </div>

      <div className="space-y-2.5 rounded-[16px] border border-stroke bg-card p-3.5">
        <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-soft">
          <span>Adjust monthly slider</span>
          {isDirtyVsSaved ? (
            <button
              type="button"
              onClick={handleResetToSaved}
              className="inline-flex cursor-pointer items-center gap-1 text-v3-accent hover:underline"
            >
              <RotateCcw className="size-3" aria-hidden />
              Reset
            </button>
          ) : null}
        </div>

        <Slider
          aria-label={`Monthly savings amount for ${goal.name} in ${bounds.currencyCode}`}
          min={bounds.minMajor}
          max={bounds.maxMajor}
          step={bounds.stepMajor}
          value={[sliderMajor]}
          disabled={isSaving || goal.status === "archived"}
          onValueChange={handleSliderChange}
        />

        <div className="flex items-center justify-between text-[10.5px] font-medium text-muted-foreground tabular-nums">
          <span>
            {formatMinorCurrency(0, bounds.currencyCode)}
          </span>
          <span>
            {formatMinorCurrency(
              Math.round(bounds.maxMajor * bounds.scale),
              bounds.currencyCode,
            )}
          </span>
        </div>

        <div className="pt-1">
          <Label
            htmlFor="planner-exact-input"
            className="text-[11px] font-bold text-soft"
          >
            Or enter an exact amount ({bounds.currencyCode})
          </Label>
          <Input
            id="planner-exact-input"
            type="text"
            inputMode={bounds.minorUnit === 0 ? "numeric" : "decimal"}
            value={numericInput}
            disabled={isSaving || goal.status === "archived"}
            onKeyDown={(event) => {
              if (
                !isAllowedDecimalAmountKey(event.key, {
                  ctrlKey: event.ctrlKey,
                  metaKey: event.metaKey,
                  altKey: event.altKey,
                  currency: bounds.currencyCode,
                })
              ) {
                event.preventDefault()
              }
            }}
            onChange={(event) => handleNumericChange(event.target.value)}
            aria-invalid={Boolean(inputError)}
            className="mt-1.5 h-9 rounded-[11px] border-stroke-strong bg-background-alt text-xs font-semibold tabular-nums"
          />
          {inputError ? (
            <p className="mt-1 text-[11px] text-trend-negative">{inputError}</p>
          ) : null}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
        <div className="rounded-[14px] border border-stroke bg-card p-3">
          <p className="text-[10px] font-semibold uppercase tracking-[0.05em] text-muted-foreground">
            Estimated finish
          </p>
          <p className="mt-1 text-sm font-bold text-foreground">
            {simulation.estimatedFinishLabel}
          </p>
        </div>

        <div className="rounded-[14px] border border-stroke bg-card p-3">
          <p className="text-[10px] font-semibold uppercase tracking-[0.05em] text-muted-foreground">
            Time to goal
          </p>
          <p className="mt-1 text-sm font-bold text-foreground tabular-nums">
            {simulation.monthsToGoal === null
              ? "—"
              : simulation.monthsToGoal === 0
                ? "0 mo"
                : `${simulation.monthsToGoal} mo`}
          </p>
        </div>

        <div className="rounded-[14px] border border-stroke bg-card p-3">
          <p className="text-[10px] font-semibold uppercase tracking-[0.05em] text-muted-foreground">
            Against deadline
          </p>
          <p
            className={cn(
              "mt-1 text-sm font-bold",
              DEADLINE_STATUS_STYLES[simulation.deadlineStatus],
            )}
          >
            {simulation.deadlineComparisonLabel}
          </p>
        </div>
      </div>

      {saveError ? (
        <div
          role="alert"
          className="rounded-[12px] border border-[color-mix(in_srgb,var(--trend-negative)_40%,transparent)] bg-[color-mix(in_srgb,var(--trend-negative)_11%,transparent)] px-3 py-2 text-xs text-trend-negative"
        >
          {saveError}
        </div>
      ) : null}

      <div className="flex flex-col gap-3 border-t border-stroke pt-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-[10.5px] leading-relaxed text-muted-foreground">
          Estimate assumes fixed monthly savings starting this cycle with no
          interest, inflation, FX rate changes, or automatic deposits.
        </p>

        <Button
          type="button"
          size="sm"
          disabled={isSaving || Boolean(inputError) || goal.status === "archived"}
          onClick={() => void handleSavePlan()}
          className="v3-cta-primary h-9 shrink-0 rounded-[11px] px-4 text-xs font-bold"
        >
          {isSaving ? (
            <>
              <Loader2 className="mr-1.5 size-3.5 animate-spin" aria-hidden />
              Saving...
            </>
          ) : (
            <>
              <CheckCircle2 className="mr-1.5 size-3.5" aria-hidden />
              Save monthly plan
            </>
          )}
        </Button>
      </div>
    </div>
  )
}

export const GoalWhatIfPlannerCard = ({
  goals,
  selectedGoalId,
  onSelectGoalId,
  onPlanSaved,
}: GoalWhatIfPlannerCardProps) => {
  const selectableGoals = useMemo(
    () =>
      goals
        .filter((goal) => goal.status === "active")
        .sort((left, right) => {
          if (left.is_completed !== right.is_completed) {
            return left.is_completed ? 1 : -1
          }
          return left.name.localeCompare(right.name)
        }),
    [goals],
  )

  const selectedGoal =
    selectableGoals.find((goal) => goal.public_id === selectedGoalId) ??
    selectableGoals[0] ??
    null

  return (
    <article
      id="goal-planner"
      aria-labelledby="planner-heading"
      className="v3-panel flex h-full min-w-0 flex-col overflow-hidden rounded-[22px] border border-stroke"
    >
      <div className="flex flex-wrap items-start justify-between gap-2.5 border-b border-stroke px-4 py-4 md:px-5">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3
              id="planner-heading"
              className="text-[14px] font-bold tracking-[-0.025em] text-foreground"
            >
              What-if savings planner
            </h3>
            <Badge
              variant="outline"
              className="rounded-full border-stroke bg-chip px-2 py-0.5 text-[10px] font-semibold text-soft"
            >
              Simulation only
            </Badge>
          </div>
          <p className="mt-0.5 text-[11px] leading-snug text-muted-foreground">
            Experiment freely. Accounts and progress never change until you
            record real savings.
          </p>
        </div>

        {selectableGoals.length > 0 ? (
          <Select
            value={selectedGoal?.public_id ?? undefined}
            onValueChange={onSelectGoalId}
          >
            <SelectTrigger
              aria-label="Select goal for planning"
              className="h-9 w-full rounded-[10px] border-stroke-strong bg-card px-2.5 text-xs font-semibold sm:w-[190px]"
            >
              <SelectValue placeholder="Choose goal" />
            </SelectTrigger>
            <SelectContent align="end">
              {selectableGoals.map((goal) => (
                <SelectItem
                  key={goal.public_id}
                  value={goal.public_id}
                  className="text-xs"
                >
                  {goal.name} ({goal.target_currency})
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : null}
      </div>

      <div className="flex flex-1 flex-col justify-between p-4 md:p-5">
        {!selectedGoal ? (
          <div className="flex min-h-[240px] flex-col items-center justify-center rounded-[16px] border border-dashed border-stroke bg-card px-4 py-6 text-center">
            <p className="text-xs font-bold text-foreground">
              No active goals to simulate
            </p>
            <p className="mt-1 max-w-[260px] text-[11px] text-muted-foreground">
              Create or restore an active goal to explore completion timelines
              and save monthly targets.
            </p>
          </div>
        ) : (
          <GoalPlannerControls
            key={`${selectedGoal.public_id}:${selectedGoal.monthly_plan_minor ?? "none"}:${selectedGoal.target_amount_minor}:${selectedGoal.target_currency}`}
            goal={selectedGoal}
            onPlanSaved={onPlanSaved}
          />
        )}
      </div>
    </article>
  )
}
