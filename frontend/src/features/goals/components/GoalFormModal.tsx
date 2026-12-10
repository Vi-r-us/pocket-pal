import { useMemo, useRef, useState } from "react"
import { Loader2, Pencil, Target } from "lucide-react"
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
import { CreateModalShell, DiscardDraftDialog } from "@/features/create"
import { getCurrencyMinorExponent } from "@/features/transactions/utils/presentation"
import { isAllowedDecimalAmountKey } from "@/features/transactions/utils/transactionForm"
import { getInlineErrorMessage } from "@/lib/errors/normalize"
import {
  ALLOWED_GOAL_ICON_KEYS,
  FEATURED_GOAL_ICON_KEYS,
  formatGoalIconLabel,
  resolveGoalIcon,
  type GoalIconKey,
} from "@/lib/goalIcons"
import { cn } from "@/lib/utils"
import type { GoalDetail, GoalListItem, GoalPriority } from "@/types/goal"
import { createGoal, updateGoal } from "../api/goalsApi"
import {
  buildCreateGoalPayload,
  buildGoalCurrencyOptions,
  buildInitialGoalFormState,
  buildUpdateGoalPayload,
  isGoalFormDirty,
  sanitizeDecimalAmountInput,
  validateGoalForm,
  type GoalFormErrors,
  type GoalFormMode,
  type GoalFormState,
} from "../utils/goalForm"
import { GOAL_PRIORITY_LABELS } from "../utils/goalsPresentation"

type GoalFormModalProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  mode: GoalFormMode
  goal: GoalListItem | null
  preferredCurrency: string
  onCompleted: (savedGoal: GoalDetail, mode: GoalFormMode) => void
}

const PRIORITIES: readonly GoalPriority[] = ["high", "medium", "low"]

export const GoalFormModal = ({
  open,
  onOpenChange,
  mode,
  goal,
  preferredCurrency,
  onCompleted,
}: GoalFormModalProps) => {
  const initialSnapshot = useMemo(
    () => buildInitialGoalFormState(mode, goal, preferredCurrency),
    // Remounted via `key` per open session.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  )
  const [form, setForm] = useState<GoalFormState>(initialSnapshot)
  const [showAllIcons, setShowAllIcons] = useState(
    () =>
      Boolean(initialSnapshot.iconKey) &&
      !(FEATURED_GOAL_ICON_KEYS as readonly string[]).includes(
        initialSnapshot.iconKey!,
      ),
  )
  const [errors, setErrors] = useState<GoalFormErrors>({})
  const [submitError, setSubmitError] = useState("")
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isConfirmDiscardOpen, setIsConfirmDiscardOpen] = useState(false)
  const submittingRef = useRef(false)

  const currencyOptions = useMemo(
    () =>
      buildGoalCurrencyOptions([preferredCurrency, goal?.target_currency ?? null]),
    [preferredCurrency, goal?.target_currency],
  )

  const minorUnit = getCurrencyMinorExponent(form.targetCurrency)
  const visibleIcons: readonly GoalIconKey[] = showAllIcons
    ? ALLOWED_GOAL_ICON_KEYS
    : FEATURED_GOAL_ICON_KEYS

  const handleRequestClose = () => {
    if (isSubmitting) return
    if (isGoalFormDirty(initialSnapshot, form)) {
      setIsConfirmDiscardOpen(true)
      return
    }
    onOpenChange(false)
  }

  const focusFirstError = (nextErrors: GoalFormErrors) => {
    const order: Array<{ key: keyof GoalFormErrors; id: string }> = [
      { key: "name", id: "goal-name" },
      { key: "targetAmount", id: "goal-target-amount" },
      { key: "targetCurrency", id: "goal-currency" },
      { key: "startDate", id: "goal-start-date" },
      { key: "endDate", id: "goal-end-date" },
      { key: "monthlyPlan", id: "goal-monthly-plan" },
    ]
    const first = order.find((item) => Boolean(nextErrors[item.key]))
    if (!first) return
    requestAnimationFrame(() => {
      const target = document.getElementById(first.id)
      target?.scrollIntoView({ block: "center", behavior: "smooth" })
      target?.focus()
    })
  }

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (submittingRef.current || isSubmitting) return

    const nextErrors = validateGoalForm(form, mode)
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length > 0) {
      focusFirstError(nextErrors)
      return
    }

    setSubmitError("")
    setIsSubmitting(true)
    submittingRef.current = true

    try {
      let savedGoal: GoalDetail
      if (mode === "edit" && goal) {
        savedGoal = await updateGoal(goal.public_id, buildUpdateGoalPayload(form))
      } else {
        savedGoal = await createGoal(buildCreateGoalPayload(form))
      }
      onCompleted(savedGoal, mode)
      onOpenChange(false)
    } catch (error) {
      setSubmitError(
        getInlineErrorMessage(
          error,
          mode === "edit" ? "Could not update goal" : "Could not create goal",
        ),
      )
    } finally {
      setIsSubmitting(false)
      submittingRef.current = false
    }
  }

  const formId = "goal-form-submit"

  const bodyContent = (
    <form
      id={formId}
      onSubmit={handleSubmit}
      className="space-y-4"
      noValidate
    >
      {submitError ? (
        <div
          role="alert"
          className="rounded-[12px] border border-[color-mix(in_srgb,var(--trend-negative)_40%,transparent)] bg-[color-mix(in_srgb,var(--trend-negative)_11%,transparent)] px-3.5 py-2.5 text-xs font-medium text-trend-negative"
        >
          {submitError}
        </div>
      ) : null}

      <div className="space-y-1.5">
        <Label htmlFor="goal-name" className="text-xs font-bold text-soft">
          Goal name
        </Label>
        <Input
          id="goal-name"
          type="text"
          maxLength={80}
          value={form.name}
          onChange={(event) => {
            setForm((prev) => ({ ...prev, name: event.target.value }))
            setErrors((prev) => ({ ...prev, name: undefined }))
          }}
          placeholder="e.g., Emergency Fund, Japan Trip, MacBook Pro"
          aria-invalid={Boolean(errors.name)}
          aria-describedby={errors.name ? "goal-name-error" : undefined}
          className="h-10 rounded-[12px] border-stroke-strong bg-card text-sm"
        />
        {errors.name ? (
          <p id="goal-name-error" className="text-[11px] text-trend-negative">
            {errors.name}
          </p>
        ) : null}
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1.3fr_0.9fr]">
        <div className="space-y-1.5">
          <Label htmlFor="goal-target-amount" className="text-xs font-bold text-soft">
            Target amount
          </Label>
          <Input
            id="goal-target-amount"
            type="text"
            inputMode={minorUnit === 0 ? "numeric" : "decimal"}
            value={form.targetAmountInput}
            onKeyDown={(event) => {
              if (
                !isAllowedDecimalAmountKey(event.key, {
                  ctrlKey: event.ctrlKey,
                  metaKey: event.metaKey,
                  altKey: event.altKey,
                  currency: form.targetCurrency,
                })
              ) {
                event.preventDefault()
              }
            }}
            onChange={(event) => {
              const sanitized = sanitizeDecimalAmountInput(
                event.target.value,
                form.targetCurrency,
              )
              setForm((prev) => ({ ...prev, targetAmountInput: sanitized }))
              setErrors((prev) => ({ ...prev, targetAmount: undefined }))
            }}
            placeholder={minorUnit === 0 ? "10000" : "50000.00"}
            aria-invalid={Boolean(errors.targetAmount)}
            aria-describedby={
              errors.targetAmount ? "goal-target-amount-error" : undefined
            }
            className="h-10 rounded-[12px] border-stroke-strong bg-card text-sm tabular-nums"
          />
          {errors.targetAmount ? (
            <p
              id="goal-target-amount-error"
              className="text-[11px] text-trend-negative"
            >
              {errors.targetAmount}
            </p>
          ) : null}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="goal-currency" className="text-xs font-bold text-soft">
            Currency
          </Label>
          <Select
            value={form.targetCurrency}
            onValueChange={(value) => {
              setForm((prev) => ({ ...prev, targetCurrency: value }))
              setErrors((prev) => ({ ...prev, targetCurrency: undefined }))
            }}
          >
            <SelectTrigger
              id="goal-currency"
              className="h-10 rounded-[12px] border-stroke-strong bg-card text-xs font-semibold"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {currencyOptions.map((currency) => (
                <SelectItem
                  key={currency.code}
                  value={currency.code}
                  className="text-xs"
                >
                  {currency.code} · {currency.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {errors.targetCurrency ? (
            <p className="text-[11px] text-trend-negative">
              {errors.targetCurrency}
            </p>
          ) : null}
        </div>
      </div>

      {mode === "edit" &&
      goal &&
      form.targetCurrency !== goal.target_currency ? (
        <p className="rounded-[11px] border border-[color-mix(in_srgb,var(--warning)_40%,transparent)] bg-warning-wash px-3 py-2 text-[11px] text-warning">
          Changing currency recalculates historical savings progress into{" "}
          {form.targetCurrency} using recorded exchange rates.
        </p>
      ) : null}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="goal-start-date" className="text-xs font-bold text-soft">
            Start date
          </Label>
          <Input
            id="goal-start-date"
            type="date"
            value={form.startDate}
            disabled={mode === "edit"}
            onChange={(event) => {
              setForm((prev) => ({ ...prev, startDate: event.target.value }))
              setErrors((prev) => ({ ...prev, startDate: undefined }))
            }}
            aria-invalid={Boolean(errors.startDate)}
            className="v3-date-input h-10 rounded-[12px] border-stroke-strong bg-card text-xs disabled:opacity-65"
          />
          {mode === "edit" ? (
            <p className="text-[10px] text-muted-foreground">
              Start date cannot be changed after creation.
            </p>
          ) : errors.startDate ? (
            <p className="text-[11px] text-trend-negative">{errors.startDate}</p>
          ) : (
            <p className="text-[10px] text-muted-foreground">
              Only savings on or after this date count toward this goal.
            </p>
          )}
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <Label htmlFor="goal-end-date" className="text-xs font-bold text-soft">
              Target date <span className="font-normal">(optional)</span>
            </Label>
            {form.endDate ? (
              <button
                type="button"
                onClick={() => {
                  setForm((prev) => ({ ...prev, endDate: "" }))
                  setErrors((prev) => ({ ...prev, endDate: undefined }))
                }}
                className="cursor-pointer text-[10px] font-semibold text-v3-accent hover:underline"
              >
                Clear
              </button>
            ) : null}
          </div>
          <Input
            id="goal-end-date"
            type="date"
            value={form.endDate}
            min={form.startDate || undefined}
            onChange={(event) => {
              setForm((prev) => ({ ...prev, endDate: event.target.value }))
              setErrors((prev) => ({ ...prev, endDate: undefined }))
            }}
            aria-invalid={Boolean(errors.endDate)}
            aria-describedby={errors.endDate ? "goal-end-date-error" : undefined}
            className="v3-date-input h-10 rounded-[12px] border-stroke-strong bg-card text-xs"
          />
          {errors.endDate ? (
            <p id="goal-end-date-error" className="text-[11px] text-trend-negative">
              {errors.endDate}
            </p>
          ) : null}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label className="text-xs font-bold text-soft">Priority</Label>
          <div
            className="grid grid-cols-3 gap-1.5"
            role="group"
            aria-label="Goal priority"
          >
            {PRIORITIES.map((priority) => {
              const isSelected = form.priority === priority
              return (
                <button
                  key={priority}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() =>
                    setForm((prev) => ({ ...prev, priority }))
                  }
                  className={cn(
                    "min-h-[40px] cursor-pointer rounded-[11px] border px-2 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    isSelected
                      ? "border-v3-accent bg-[color-mix(in_srgb,var(--v3-accent)_16%,transparent)] text-foreground"
                      : "border-stroke bg-card text-muted-foreground hover:text-foreground",
                  )}
                >
                  {GOAL_PRIORITY_LABELS[priority]}
                </button>
              )
            })}
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="goal-monthly-plan" className="text-xs font-bold text-soft">
            Monthly savings plan{" "}
            <span className="font-normal">(optional)</span>
          </Label>
          <Input
            id="goal-monthly-plan"
            type="text"
            inputMode={minorUnit === 0 ? "numeric" : "decimal"}
            value={form.monthlyPlanInput}
            onKeyDown={(event) => {
              if (
                !isAllowedDecimalAmountKey(event.key, {
                  ctrlKey: event.ctrlKey,
                  metaKey: event.metaKey,
                  altKey: event.altKey,
                  currency: form.targetCurrency,
                })
              ) {
                event.preventDefault()
              }
            }}
            onChange={(event) => {
              const sanitized = sanitizeDecimalAmountInput(
                event.target.value,
                form.targetCurrency,
              )
              setForm((prev) => ({ ...prev, monthlyPlanInput: sanitized }))
              setErrors((prev) => ({ ...prev, monthlyPlan: undefined }))
            }}
            placeholder={`Optional (${form.targetCurrency}/mo)`}
            aria-invalid={Boolean(errors.monthlyPlan)}
            aria-describedby={
              errors.monthlyPlan ? "goal-monthly-plan-error" : undefined
            }
            className="h-10 rounded-[12px] border-stroke-strong bg-card text-sm tabular-nums"
          />
          {errors.monthlyPlan ? (
            <p
              id="goal-monthly-plan-error"
              className="text-[11px] text-trend-negative"
            >
              {errors.monthlyPlan}
            </p>
          ) : null}
        </div>
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <Label className="text-xs font-bold text-soft">
            Icon{" "}
            <span className="font-normal">
              ({form.iconKey ? formatGoalIconLabel(form.iconKey) : "None"})
            </span>
          </Label>
          <div className="flex items-center gap-3">
            {form.iconKey !== null ? (
              <button
                type="button"
                onClick={() => setForm((prev) => ({ ...prev, iconKey: null }))}
                className="cursor-pointer text-[11px] font-medium text-muted-foreground hover:text-foreground"
              >
                Clear
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => setShowAllIcons((prev) => !prev)}
              className="cursor-pointer text-[11px] font-semibold text-v3-accent hover:underline"
            >
              {showAllIcons
                ? "Show featured"
                : `Browse all (${ALLOWED_GOAL_ICON_KEYS.length})`}
            </button>
          </div>
        </div>

        <div
          className={cn(
            "grid grid-cols-6 gap-2 rounded-[14px] border border-stroke bg-card p-2.5 sm:grid-cols-8",
            showAllIcons && "max-h-[188px] overflow-y-auto",
          )}
          role="group"
          aria-label="Choose goal icon"
        >
          {visibleIcons.map((iconKey) => {
            const IconComponent = resolveGoalIcon(iconKey)
            const isSelected = form.iconKey === iconKey
            const label = formatGoalIconLabel(iconKey)
            return (
              <button
                key={iconKey}
                type="button"
                title={label}
                aria-label={label}
                aria-pressed={isSelected}
                onClick={() => {
                  setForm((prev) => ({ ...prev, iconKey }))
                  setErrors((prev) => ({ ...prev, iconKey: undefined }))
                }}
                className={cn(
                  "grid size-10 cursor-pointer place-items-center rounded-[11px] border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  isSelected
                    ? "border-v3-accent bg-[color-mix(in_srgb,var(--v3-accent)_16%,transparent)] text-v3-accent"
                    : "border-transparent bg-chip text-soft hover:border-stroke-strong hover:text-foreground",
                )}
              >
                <IconComponent className="size-4" aria-hidden />
              </button>
            )
          })}
        </div>
        {errors.iconKey ? (
          <p className="text-[11px] text-trend-negative">{errors.iconKey}</p>
        ) : null}
      </div>
    </form>
  )

  const isDirty = isGoalFormDirty(initialSnapshot, form)

  const footerContent = (
    <>
      <Button
        type="button"
        variant="outline"
        disabled={isSubmitting}
        onClick={handleRequestClose}
        className="h-10 rounded-[12px] border-stroke-strong bg-chip px-4 text-xs font-semibold text-soft hover:bg-raised"
      >
        Cancel
      </Button>
      <Button
        type="submit"
        form={formId}
        disabled={isSubmitting}
        className="v3-cta-primary h-10 rounded-[12px] px-5 text-xs font-bold"
      >
        {isSubmitting ? (
          <>
            <Loader2 className="mr-1.5 size-3.5 animate-spin" aria-hidden />
            Saving...
          </>
        ) : mode === "edit" ? (
          "Save changes"
        ) : (
          "Create goal"
        )}
      </Button>
    </>
  )

  return (
    <>
      <CreateModalShell
        open={open}
        onRequestClose={handleRequestClose}
        isSubmitting={isSubmitting}
        isDirty={isDirty}
        isDiscardConfirmOpen={isConfirmDiscardOpen}
        size="md"
        entityTone="violet"
        icon={
          mode === "edit" ? (
            <Pencil className="size-5" aria-hidden />
          ) : (
            <Target className="size-5" aria-hidden />
          )
        }
        eyebrow={mode === "edit" ? "Edit Goal" : "New Goal"}
        title={mode === "edit" ? "Edit goal" : "New savings goal"}
        description={
          mode === "edit"
            ? "Update target, deadline, priority, monthly plan, or icon."
            : "Creates a dedicated personal savings category automatically."
        }
        closeAriaLabel="Close goal form"
        footer={footerContent}
        footerHint={
          mode === "create"
            ? "Dedicated savings category created automatically"
            : "Contribution history stays linked to this goal"
        }
      >
        {bodyContent}
      </CreateModalShell>

      <DiscardDraftDialog
        open={isConfirmDiscardOpen}
        onOpenChange={setIsConfirmDiscardOpen}
        entityLabel="goal edits"
        onConfirmDiscard={() => {
          setIsConfirmDiscardOpen(false)
          onOpenChange(false)
        }}
      />
    </>
  )
}
