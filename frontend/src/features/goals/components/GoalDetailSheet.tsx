import { createElement, useState } from "react"
import { useQuery } from "@tanstack/react-query"
import {
  AlertTriangle,
  Archive,
  ArchiveRestore,
  ArrowUpRight,
  Calendar,
  Loader2,
  Pencil,
  PiggyBank,
  PlusCircle,
  RefreshCw,
} from "lucide-react"
import { toast } from "sonner"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "@/components/ui/sheet"
import { Skeleton } from "@/components/ui/skeleton"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import {
  formatMinorToDecimalInput,
  parseDecimalToAccountMinor,
} from "@/features/accounts/utils/portfolio"
import {
  formatMinorCurrency,
  getCurrencyMinorExponent,
} from "@/features/transactions/utils/presentation"
import { isAllowedDecimalAmountKey } from "@/features/transactions/utils/transactionForm"
import { useMediaQuery } from "@/hooks/useMediaQuery"
import { getInlineErrorMessage } from "@/lib/errors/normalize"
import { getGoalVisualTone, resolveGoalIcon } from "@/lib/goalIcons"
import { cn } from "@/lib/utils"
import type { GoalDetail, GoalListItem } from "@/types/goal"
import {
  fetchGoalDetail,
  goalsQueryKeys,
  updateGoal,
} from "../api/goalsApi"
import { MAX_GOAL_AMOUNT_MINOR, sanitizeDecimalAmountInput } from "../utils/goalForm"
import {
  buildGoalTransactionsUrl,
  formatGoalContributionMethodLabel,
  formatGoalDateLabel,
  formatGoalPercent,
  getGoalFundabilityState,
  getGoalHealthBadgeLabel,
  getGoalPaceSummaryText,
  getGoalProgressBarWidth,
  GOAL_PRIORITY_LABELS,
  sortContributingTransactionsDesc,
} from "../utils/goalsPresentation"

type GoalDetailSheetProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  goalSummary: GoalListItem | null
  activeTab: "overview" | "activity" | "plan"
  onActiveTabChange: (tab: "overview" | "activity" | "plan") => void
  onEdit: (goal: GoalListItem) => void
  onAddSavings: (goal: GoalListItem) => void
  onArchiveOrRestore: (goal: GoalListItem) => void
  onPlanSaved: (updated: GoalDetail) => void
  onOpenPlanner?: (goal: GoalListItem) => void
  onNavigateTransactions: (url: string) => void
}

type GoalPlanSectionProps = {
  goal: GoalListItem
  isArchived: boolean
  onPlanSaved: (updated: GoalDetail) => void
}

const GoalPlanSection = ({
  goal,
  isArchived,
  onPlanSaved,
}: GoalPlanSectionProps) => {
  const minorUnit = getCurrencyMinorExponent(goal.target_currency)
  const [planInput, setPlanInput] = useState(() =>
    goal.monthly_plan_minor !== null
      ? formatMinorToDecimalInput(goal.monthly_plan_minor, minorUnit)
      : "",
  )
  const [planError, setPlanError] = useState("")
  const [isSavingPlan, setIsSavingPlan] = useState(false)

  const handleSaveMonthlyPlan = async (
    event?: React.FormEvent,
    clearPlan = false,
  ) => {
    event?.preventDefault()
    if (isSavingPlan) return

    let nextPlanMinor: number | null = null
    if (!clearPlan && planInput.trim() !== "") {
      const parsed = parseDecimalToAccountMinor(planInput, minorUnit)
      if (parsed === null || parsed < 0) {
        setPlanError("Enter a valid monthly amount of 0 or more.")
        return
      }
      if (parsed > MAX_GOAL_AMOUNT_MINOR) {
        setPlanError("Monthly plan exceeds the supported maximum.")
        return
      }
      nextPlanMinor = parsed
    }

    setPlanError("")
    setIsSavingPlan(true)
    try {
      const updated = await updateGoal(goal.public_id, {
        monthly_plan_minor: nextPlanMinor,
      })
      onPlanSaved(updated)
      toast.success(
        nextPlanMinor === null
          ? "Monthly savings plan cleared."
          : "Monthly savings plan updated.",
      )
    } catch (error) {
      setPlanError(
        getInlineErrorMessage(error, "Could not update monthly savings plan"),
      )
    } finally {
      setIsSavingPlan(false)
    }
  }

  return (
    <form
      onSubmit={(event) => void handleSaveMonthlyPlan(event, false)}
      className="space-y-3 rounded-[18px] border border-stroke bg-card p-4"
      noValidate
    >
      <div>
        <Label
          htmlFor="detail-monthly-plan"
          className="text-xs font-bold text-soft"
        >
          Saved monthly savings plan ({goal.target_currency})
        </Label>
        <p className="mt-0.5 text-[11px] text-muted-foreground">
          Set or update your recurring savings target. Leave blank or clear to
          keep this goal unscheduled.
        </p>
      </div>

      <Input
        id="detail-monthly-plan"
        type="text"
        inputMode={minorUnit === 0 ? "numeric" : "decimal"}
        value={planInput}
        disabled={isSavingPlan || isArchived}
        onKeyDown={(event) => {
          if (
            !isAllowedDecimalAmountKey(event.key, {
              ctrlKey: event.ctrlKey,
              metaKey: event.metaKey,
              altKey: event.altKey,
              currency: goal.target_currency,
            })
          ) {
            event.preventDefault()
          }
        }}
        onChange={(event) => {
          setPlanInput(
            sanitizeDecimalAmountInput(event.target.value, goal.target_currency),
          )
          setPlanError("")
        }}
        placeholder={`e.g., ${minorUnit === 0 ? "1000" : "5000.00"}`}
        aria-invalid={Boolean(planError)}
        className="h-10 rounded-[12px] border-stroke-strong bg-background-alt text-sm tabular-nums"
      />

      {planError ? (
        <p className="text-[11px] text-trend-negative">{planError}</p>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-2">
        {goal.monthly_plan_minor !== null ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={isSavingPlan || isArchived}
            onClick={() => void handleSaveMonthlyPlan(undefined, true)}
            className="h-9 rounded-[10px] px-3 text-xs font-semibold text-soft"
          >
            Clear plan
          </Button>
        ) : (
          <span />
        )}

        <Button
          type="submit"
          size="sm"
          disabled={isSavingPlan || isArchived}
          className="v3-cta-primary h-9 rounded-[11px] px-4 text-xs font-bold"
        >
          {isSavingPlan ? (
            <>
              <Loader2 className="mr-1.5 size-3.5 animate-spin" aria-hidden />
              Saving...
            </>
          ) : (
            "Save plan"
          )}
        </Button>
      </div>
    </form>
  )
}

export const GoalDetailSheet = ({
  open,
  onOpenChange,
  goalSummary,
  activeTab,
  onActiveTabChange,
  onEdit,
  onAddSavings,
  onArchiveOrRestore,
  onPlanSaved,
  onOpenPlanner,
  onNavigateTransactions,
}: GoalDetailSheetProps) => {
  const isMobile = useMediaQuery("(max-width: 767px)")
  const publicId = goalSummary?.public_id ?? null

  const detailQuery = useQuery({
    queryKey: goalsQueryKeys.detail(publicId),
    queryFn: () => fetchGoalDetail(publicId!),
    enabled: open && Boolean(publicId),
    staleTime: 15_000,
  })

  const goal = detailQuery.data ?? goalSummary

  if (!goal) return null

  const tone = getGoalVisualTone(goal.health_status, goal.is_overdue)
  const barWidth = getGoalProgressBarWidth(goal.completion_percent)
  const healthLabel = getGoalHealthBadgeLabel(goal)
  const fundability = getGoalFundabilityState(goal)
  const isArchived = goal.status === "archived"
  const transactionsUrl = buildGoalTransactionsUrl(goal)

  const sortedContributions = detailQuery.data
    ? sortContributingTransactionsDesc(detailQuery.data.contributing_transactions)
    : []

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side={isMobile ? "bottom" : "right"}
        className={cn(
          "v3-filter-drawer flex flex-col gap-0 border-stroke-strong bg-transparent p-0 text-foreground",
          isMobile
            ? "h-[92dvh] max-h-[92dvh] rounded-t-[28px] rounded-b-none border-x-0 border-b-0"
            : "w-full sm:max-w-[540px]",
        )}
      >
        <SheetTitle className="sr-only">{goal.name} details</SheetTitle>
        <SheetDescription className="sr-only">
          Review progress, contribution history, and monthly savings plan for{" "}
          {goal.name}.
        </SheetDescription>

        <div className="shrink-0 border-b border-stroke px-5 pb-4 pt-3 md:px-6 md:pt-5">
          {isMobile ? (
            <div
              className="mx-auto mb-3 h-1 w-[38px] rounded-full bg-stroke-strong"
              aria-hidden
            />
          ) : null}

          <div className="flex items-start gap-3 pr-8">
            <span
              className={cn(
                "grid size-11 shrink-0 place-items-center rounded-[14px] border",
                tone.bubbleClassName,
              )}
            >
              {createElement(
                resolveGoalIcon(goal.icon_key, goal.category?.icon_key),
                { className: "size-5", "aria-hidden": true },
              )}
            </span>

            <div className="min-w-0 flex-1">
              <h2 className="truncate text-[18px] font-bold tracking-[-0.03em] text-foreground">
                {goal.name}
              </h2>
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                <Badge
                  variant="outline"
                  className={cn(
                    "rounded-full px-2 py-0.5 text-[10px] font-bold",
                    tone.badgeClassName,
                  )}
                >
                  {healthLabel}
                </Badge>
                <Badge
                  variant="outline"
                  className="rounded-full border-stroke-strong bg-chip px-2 py-0.5 text-[10px] font-semibold text-soft"
                >
                  {GOAL_PRIORITY_LABELS[goal.priority]} priority
                </Badge>
                <span className="text-[11px] font-medium text-muted-foreground">
                  {goal.target_currency}
                </span>
              </div>
            </div>
          </div>
        </div>

        <Tabs
          value={activeTab}
          onValueChange={(value) => {
            if (value === "overview" || value === "activity" || value === "plan") {
              onActiveTabChange(value)
            }
          }}
          className="flex min-h-0 flex-1 flex-col"
        >
          <div className="shrink-0 border-b border-stroke px-5 py-2.5 md:px-6">
            <TabsList className="grid w-full grid-cols-3 rounded-[12px] bg-background-alt p-1">
              <TabsTrigger value="overview" className="rounded-[9px] text-xs font-semibold">
                Overview
              </TabsTrigger>
              <TabsTrigger value="activity" className="rounded-[9px] text-xs font-semibold">
                Activity
                {detailQuery.data ? ` (${detailQuery.data.contributing_transactions.length})` : ""}
              </TabsTrigger>
              <TabsTrigger value="plan" className="rounded-[9px] text-xs font-semibold">
                Plan
              </TabsTrigger>
            </TabsList>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4 md:px-6">
            {detailQuery.isError ? (
              <div
                role="alert"
                className="mb-4 flex items-center justify-between gap-3 rounded-[14px] border border-[color-mix(in_srgb,var(--trend-negative)_40%,transparent)] bg-[color-mix(in_srgb,var(--trend-negative)_11%,transparent)] px-3.5 py-2.5 text-xs text-trend-negative"
              >
                <span>
                  {getInlineErrorMessage(
                    detailQuery.error,
                    "Could not load full goal activity",
                  )}
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void detailQuery.refetch()}
                  className="h-7 shrink-0 rounded-[8px] px-2.5 text-[11px]"
                >
                  <RefreshCw className="mr-1 size-3" aria-hidden />
                  Retry
                </Button>
              </div>
            ) : null}

            <TabsContent value="overview" className="mt-0 space-y-4">
              {goal.attribution_warning ? (
                <div className="flex items-start gap-2.5 rounded-[14px] border border-[color-mix(in_srgb,var(--warning)_40%,transparent)] bg-warning-wash p-3.5 text-xs text-warning">
                  <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
                  <div>
                    <p className="font-bold">Category attribution warning</p>
                    <p className="mt-0.5 leading-relaxed">
                      {goal.attribution_warning.message}
                    </p>
                  </div>
                </div>
              ) : null}

              {goal.category?.is_active === false ? (
                <div className="flex items-start gap-2.5 rounded-[14px] border border-stroke bg-card p-3.5 text-xs text-muted-foreground">
                  <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
                  <div>
                    <p className="font-bold text-foreground">
                      Linked category is inactive
                    </p>
                    <p className="mt-0.5 leading-relaxed">
                      Existing historical progress remains intact, but new savings
                      attribution requires reactivating{" "}
                      <strong>{goal.category.name}</strong> in Settings.
                    </p>
                  </div>
                </div>
              ) : null}

              <div className="rounded-[18px] border border-stroke bg-card p-4">
                <div className="flex items-baseline justify-between gap-2">
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-muted-foreground">
                      Saved toward target
                    </p>
                    <p className="mt-1 text-2xl font-bold tracking-[-0.035em] text-foreground tabular-nums">
                      {formatMinorCurrency(goal.progress_minor, goal.target_currency)}
                    </p>
                    <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
                      Target:{" "}
                      {formatMinorCurrency(goal.target_amount_minor, goal.target_currency)}
                    </p>
                  </div>

                  <Badge
                    variant="outline"
                    className="rounded-full border-stroke-strong bg-chip px-2.5 py-1 text-xs font-bold tabular-nums text-foreground"
                  >
                    {formatGoalPercent(goal.completion_percent)}
                  </Badge>
                </div>

                <div
                  className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-[color-mix(in_srgb,var(--stroke-strong)_55%,transparent)]"
                  role="progressbar"
                  aria-label={`${goal.name} completion`}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.round(barWidth)}
                >
                  <div
                    className={cn("h-full rounded-full", tone.progressFillClassName)}
                    style={{ width: `${barWidth}%` }}
                  />
                </div>

                <div className="mt-3 grid grid-cols-2 gap-2.5 border-t border-stroke pt-3 text-xs tabular-nums">
                  <div>
                    <p className="text-[11px] text-muted-foreground">Remaining</p>
                    <p className="mt-0.5 font-bold text-foreground">
                      {formatMinorCurrency(goal.remaining_minor, goal.target_currency)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-muted-foreground">
                      Required monthly
                    </p>
                    <p className="mt-0.5 font-bold text-foreground">
                      {goal.required_monthly_minor != null && !goal.is_completed
                        ? `${formatMinorCurrency(goal.required_monthly_minor, goal.target_currency)}/mo`
                        : "—"}
                    </p>
                  </div>
                </div>
              </div>

              <div className="rounded-[18px] border border-stroke bg-card p-4 space-y-2.5 text-xs">
                <h3 className="text-[11px] font-bold uppercase tracking-[0.06em] text-muted-foreground">
                  Funding breakdown &amp; schedule
                </h3>

                <div className="flex items-center justify-between border-b border-stroke py-2 tabular-nums">
                  <span className="text-muted-foreground">Allocated in accounts</span>
                  <span className="font-semibold text-foreground">
                    {formatMinorCurrency(goal.allocated_minor, goal.target_currency)}
                  </span>
                </div>

                <div className="flex items-center justify-between border-b border-stroke py-2 tabular-nums">
                  <span className="text-muted-foreground">Transferred savings</span>
                  <span className="font-semibold text-foreground">
                    {formatMinorCurrency(goal.transferred_minor, goal.target_currency)}
                  </span>
                </div>

                {goal.post_deadline_minor > 0 ? (
                  <>
                    <div className="flex items-center justify-between border-b border-stroke py-2 tabular-nums">
                      <span className="text-muted-foreground">On-time contributions</span>
                      <span className="font-semibold text-foreground">
                        {formatMinorCurrency(
                          goal.on_time_progress_minor,
                          goal.target_currency,
                        )}
                      </span>
                    </div>
                    <div className="flex items-center justify-between border-b border-stroke py-2 tabular-nums">
                      <span className="text-warning">Post-deadline contributions</span>
                      <span className="font-semibold text-warning">
                        {formatMinorCurrency(goal.post_deadline_minor, goal.target_currency)}
                      </span>
                    </div>
                  </>
                ) : null}

                <div className="flex items-center justify-between border-b border-stroke py-2">
                  <span className="text-muted-foreground">Timeline</span>
                  <span className="inline-flex items-center gap-1 font-semibold text-foreground">
                    <Calendar className="size-3 text-soft" aria-hidden />
                    {formatGoalDateLabel(goal.start_date)} →{" "}
                    {goal.end_date
                      ? formatGoalDateLabel(goal.end_date)
                      : "Flexible"}
                  </span>
                </div>

                <div className="flex items-center justify-between py-2">
                  <span className="text-muted-foreground">Linked category</span>
                  <span className="font-semibold text-foreground">
                    {goal.category?.name ?? "None"}
                  </span>
                </div>

                <p className="rounded-[12px] border border-stroke bg-chip px-3 py-2.5 text-[11px] leading-relaxed text-soft">
                  {getGoalPaceSummaryText(goal)}
                </p>

                {transactionsUrl ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => onNavigateTransactions(transactionsUrl)}
                    className="mt-1 h-9 w-full rounded-[11px] border-stroke-strong text-xs font-semibold"
                  >
                    View savings history in Transactions
                    <ArrowUpRight className="ml-1.5 size-3.5" aria-hidden />
                  </Button>
                ) : null}
              </div>
            </TabsContent>

            <TabsContent value="activity" className="mt-0 space-y-3">
              {detailQuery.isLoading && !detailQuery.data ? (
                <div className="space-y-2.5">
                  {Array.from({ length: 3 }).map((_, idx) => (
                    <div
                      key={idx}
                      className="rounded-[15px] border border-stroke bg-card p-3.5"
                    >
                      <Skeleton className="h-4 w-40" />
                      <Skeleton className="mt-2 h-3 w-28" />
                    </div>
                  ))}
                </div>
              ) : sortedContributions.length === 0 ? (
                <div className="flex flex-col items-center justify-center rounded-[18px] border border-dashed border-stroke-strong bg-card px-5 py-10 text-center">
                  <PiggyBank className="size-8 text-v3-accent" aria-hidden />
                  <h3 className="mt-3 text-sm font-bold text-foreground">
                    No contributions recorded yet
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                    Posted primary savings transactions dated on or after{" "}
                    {formatGoalDateLabel(goal.start_date)} will appear here.
                  </p>
                  {fundability.canFund ? (
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => onAddSavings(goal)}
                      className="v3-cta-primary mt-4 h-9 rounded-[11px] px-4 text-xs font-bold"
                    >
                      <PlusCircle className="mr-1.5 size-3.5" aria-hidden />
                      Add savings
                    </Button>
                  ) : null}
                </div>
              ) : (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                    <span>
                      Newest first · {sortedContributions.length}{" "}
                      {sortedContributions.length === 1 ? "entry" : "entries"}
                    </span>
                    {transactionsUrl ? (
                      <button
                        type="button"
                        onClick={() => onNavigateTransactions(transactionsUrl)}
                        className="inline-flex cursor-pointer items-center gap-1 font-semibold text-v3-accent hover:underline"
                      >
                        Open all in Transactions
                        <ArrowUpRight className="size-3" aria-hidden />
                      </button>
                    ) : null}
                  </div>

                  {sortedContributions.map((tx) => {
                    const sourceCurrency = (tx.currency || goal.target_currency).toUpperCase()
                    const sourceDiffersFromTarget =
                      sourceCurrency !== goal.target_currency.toUpperCase()
                    const txUrl = buildGoalTransactionsUrl(goal, tx.transaction_id)

                    return (
                      <article
                        key={tx.transaction_id}
                        className="rounded-[15px] border border-stroke bg-card p-3.5 text-xs"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="truncate font-bold text-foreground">
                              {tx.description.trim() || "Savings contribution"}
                            </p>
                            <p className="mt-0.5 text-[11px] text-muted-foreground">
                              {formatGoalDateLabel(tx.effective_date)} ·{" "}
                              {tx.account_name ?? "Account"}
                            </p>
                          </div>

                          <div className="shrink-0 text-right tabular-nums">
                            <p className="font-bold text-type-savings">
                              +
                              {formatMinorCurrency(
                                tx.amount_in_target_minor,
                                goal.target_currency,
                              )}
                            </p>
                            {sourceDiffersFromTarget && tx.amount_minor != null ? (
                              <p className="mt-0.5 text-[10px] text-muted-foreground">
                                Orig:{" "}
                                {formatMinorCurrency(tx.amount_minor, sourceCurrency)}
                              </p>
                            ) : null}
                          </div>
                        </div>

                        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                          <Badge
                            variant="outline"
                            className="v3-pill-savings rounded-full px-2 py-0.5 text-[10px] font-semibold"
                          >
                            {formatGoalContributionMethodLabel(tx)}
                          </Badge>

                          {txUrl ? (
                            <button
                              type="button"
                              onClick={() => onNavigateTransactions(txUrl)}
                              className="inline-flex cursor-pointer items-center gap-1 text-[11px] font-semibold text-soft hover:text-foreground"
                            >
                              Inspect transaction
                              <ArrowUpRight className="size-3" aria-hidden />
                            </button>
                          ) : null}
                        </div>
                      </article>
                    )
                  })}
                </div>
              )}
            </TabsContent>

            <TabsContent value="plan" className="mt-0 space-y-4">
              <div className="rounded-[18px] border border-stroke bg-card p-4 space-y-3 text-xs">
                <h3 className="text-[11px] font-bold uppercase tracking-[0.06em] text-muted-foreground">
                  Savings pace snapshot
                </h3>

                <div className="grid grid-cols-2 gap-3 tabular-nums">
                  <div className="rounded-[13px] border border-stroke bg-chip p-3">
                    <p className="text-[10px] font-semibold uppercase tracking-[0.05em] text-muted-foreground">
                      Remaining
                    </p>
                    <p className="mt-1 text-base font-bold text-foreground">
                      {formatMinorCurrency(goal.remaining_minor, goal.target_currency)}
                    </p>
                  </div>
                  <div className="rounded-[13px] border border-stroke bg-chip p-3">
                    <p className="text-[10px] font-semibold uppercase tracking-[0.05em] text-muted-foreground">
                      Required monthly
                    </p>
                    <p className="mt-1 text-base font-bold text-foreground">
                      {goal.required_monthly_minor != null && !goal.is_completed
                        ? `${formatMinorCurrency(goal.required_monthly_minor, goal.target_currency)}/mo`
                        : "Open-ended"}
                    </p>
                  </div>
                  <div className="rounded-[13px] border border-stroke bg-chip p-3">
                    <p className="text-[10px] font-semibold uppercase tracking-[0.05em] text-muted-foreground">
                      Time remaining
                    </p>
                    <p className="mt-1 text-sm font-bold text-foreground">
                      {goal.months_remaining != null
                        ? `${goal.months_remaining} mo`
                        : "No deadline"}
                    </p>
                  </div>
                  <div className="rounded-[13px] border border-stroke bg-chip p-3">
                    <p className="text-[10px] font-semibold uppercase tracking-[0.05em] text-muted-foreground">
                      Est. completion
                    </p>
                    <p className="mt-1 text-sm font-bold text-foreground">
                      {goal.estimated_completion_date
                        ? formatGoalDateLabel(goal.estimated_completion_date)
                        : goal.is_completed
                          ? "Completed"
                          : "Add monthly plan"}
                    </p>
                  </div>
                </div>

                <p className="text-[11px] leading-relaxed text-soft">
                  {getGoalPaceSummaryText(goal)}
                </p>
              </div>

              <GoalPlanSection
                key={`${goal.public_id}-${goal.monthly_plan_minor ?? "none"}-${goal.target_currency}`}
                goal={goal}
                isArchived={isArchived}
                onPlanSaved={onPlanSaved}
              />

              {onOpenPlanner && !isArchived ? (
                <div className="rounded-[15px] border border-stroke bg-card p-3.5 text-xs">
                  <p className="font-bold text-foreground">
                    Compare monthly scenarios first
                  </p>
                  <p className="mt-0.5 text-[11px] leading-relaxed text-muted-foreground">
                    Try different monthly amounts interactively in the What-If
                    planner without affecting your saved plan or account balances.
                  </p>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => onOpenPlanner(goal)}
                    className="mt-2.5 h-8 rounded-[10px] border-stroke-strong text-[11px] font-semibold"
                  >
                    Open in What-If planner
                    <ArrowUpRight className="ml-1.5 size-3.5" aria-hidden />
                  </Button>
                </div>
              ) : null}
            </TabsContent>
          </div>
        </Tabs>

        <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 border-t border-stroke px-5 py-3.5 pb-[max(0.875rem,env(safe-area-inset-bottom))] md:px-6">
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onEdit(goal)}
              className="h-9 rounded-[11px] border-stroke-strong px-3 text-xs font-semibold"
            >
              <Pencil className="mr-1.5 size-3.5" aria-hidden />
              Edit
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onArchiveOrRestore(goal)}
              className="h-9 rounded-[11px] border-stroke-strong px-3 text-xs font-semibold"
            >
              {isArchived ? (
                <>
                  <ArchiveRestore className="mr-1.5 size-3.5 text-v3-accent" aria-hidden />
                  Restore
                </>
              ) : (
                <>
                  <Archive className="mr-1.5 size-3.5" aria-hidden />
                  Archive
                </>
              )}
            </Button>
          </div>

          {!isArchived ? (
            <Button
              type="button"
              size="sm"
              disabled={!fundability.canFund}
              title={fundability.reason ?? undefined}
              onClick={() => onAddSavings(goal)}
              className="v3-cta-primary h-9 rounded-[11px] px-4 text-xs font-bold disabled:opacity-50"
            >
              <PlusCircle className="mr-1.5 size-3.5" aria-hidden />
              Add savings
            </Button>
          ) : null}
        </div>
      </SheetContent>
    </Sheet>
  )
}
